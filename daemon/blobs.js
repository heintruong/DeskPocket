// @ts-check
// Kho file đính kèm. Ảnh, PDF, chữ: chỉ trong bộ nhớ. Loại khác (Word, zip…): trên đĩa, trong thư mục tạm của daemon, vì Claude phải mở
// bằng công cụ. Mỗi file thuộc một tab, có hạn khi chưa câu nào dùng, và tổng có trần.
// Đường vào: `POST /blob` (daemon/server.js); đường ra: khối trong câu gửi Claude (daemon/sessions.js). docs/ARCHITECTURE.md mục 6–7.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_FILE, MAX_OTHER, MAX_ATTS, MAX_ATTS_SIZE, MAX_CARD, fileKind } from '../src/wire.js';
import { runDir } from './rundir.js';
import { WIN, realpath } from './paths.js';

/**
 * @typedef {{id: string, acct: string, name: string, kind: string, mime: string, size: number, data: Buffer|null, file: string|null, box: Box|null, held: boolean, timer: any}} Blob
 * `held`: đang thuộc một câu, không tính hạn · `data`: nội dung, null khi nằm trên đĩa · `file`: đường dẫn thật trên đĩa, null khi nằm trong bộ nhớ hoặc đã xóa
 * @typedef {{dir: string|null, files: Set<Blob>}} Box Chỗ của một card trên đĩa: Claude của card đó đọc được `dir` mà không hỏi. `dir` null: chưa có file nào
 */

/** Chữ của người ngoài thành một dòng, không ký tự điều khiển hay đảo chiều. @param {string} s */
export const oneLine = (s) => s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();
/** Tên file sẽ nằm trong câu gửi Claude. @param {string} s */
const cleanName = (s) => [...oneLine(s)].slice(0, 200).join('') || 'file';
/** Đuôi file để Claude và các lệnh nhận ra loại; chỉ chữ và số, còn lại thì bỏ. @param {string} name */
const extOf = (name) => /\.[a-z0-9]{1,10}$/i.exec(name)?.[0].toLowerCase() ?? '';
/** Thư mục thật, chỉ chủ máy đọc được. Chỗ đó đang là symlink thì ném lỗi, không đi theo. @param {string} dir */
function own(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (realpath(dir) !== dir) throw new Error('Thư mục đính kèm không phải thư mục thật.');
  return dir;
}

/**
 * @param {{ttl?: number, max?: number, maxDisk?: number, root?: () => string}} [o] `ttl`: hạn của file chưa dùng · `max`, `maxDisk`: trần tổng trong bộ nhớ
 * và trên đĩa, tính chung mọi tab · `root`: thư mục chứa mọi file trên đĩa, là đường dẫn thật
 */
export function createBlobs({ ttl = 10 * 60_000, max = 100 * 1024 * 1024, maxDisk = 1024 * 1024 * 1024, root = () => path.join(runDir(), 'att') } = {}) {
  /** @type {Map<string, Blob>} */ const all = new Map(); // các file câu hỏi còn dùng được; file của câu đã gửi nằm lại trong `Box`
  let total = 0, disk = 0;
  /** Chỗ của file chưa thuộc câu nào: không card nào đọc được. */
  const staging = () => own(path.join(own(root()), 'new'));
  /** Xóa hẳn. @param {Blob} b */
  const drop = (b) => {
    clearTimeout(b.timer);
    all.delete(b.id);
    b.box?.files.delete(b);
    if (b.data) { total -= b.size; b.data = null; }
    if (b.file) { fs.rmSync(b.file, { force: true }); disk -= b.size; b.file = null; }
  };
  const age = (/** @type {Blob} */ b) => {
    clearTimeout(b.timer);
    b.held = false;
    b.timer = setTimeout(drop, ttl, b);
    b.timer.unref();
  };
  /** Chuyển file trên đĩa vào chỗ của một card, hoặc về chỗ chờ khi `box` null. @param {Blob} b @param {Box|null} box */
  function move(b, box) {
    if (box && (!box.dir || path.dirname(box.dir) !== root())) box.dir = fs.mkdtempSync(path.join(own(root()), 'card-')); // chưa có, hoặc thư mục tạm vừa được thay (runDir)
    const dir = box ? /** @type {string} */ (box.dir) : staging();
    const to = path.join(own(dir), path.basename(/** @type {string} */ (b.file)));
    fs.renameSync(/** @type {string} */ (b.file), to);
    b.box?.files.delete(b);
    b.file = to;
    b.box = box;
    box?.files.add(b);
  }

  return {
    /** Phần của tab `acct`. @param {string} acct */
    of: (acct) => {
      /**
       * Nhận một file theo từng mẩu. Tới 5 MB thì gom trong bộ nhớ; hơn nữa thì ghi thẳng ra đĩa, nên file lớn không nằm trong RAM.
       * `write` trả mã lỗi, khi đó file đã bị bỏ. Bên gửi bỏ đi giữa chừng thì gọi `abort`. @param {string} raw tên người dùng đặt
       */
      function receive(raw) {
        const id = crypto.randomUUID(), name = cleanName(raw), utf8 = new TextDecoder('utf-8', { fatal: true });
        /** @type {Buffer[]} */ let chunks = [];
        /** @type {string|null} */ let file = null;
        /** @type {number|null} */ let fd = null;
        let size = 0, written = 0, text = true, over = false;
        const close = () => { if (fd !== null) fs.closeSync(fd); fd = null; };
        const abort = () => {
          if (over) return;
          over = true; chunks = [];
          close();
          if (file) fs.rmSync(file, { force: true });
          disk -= written;
        };
        const no = (/** @type {string} */ code) => { abort(); return code; };
        /** Ghi tiếp ra đĩa. @param {Buffer} c @returns {string|null} */
        const spill = (c) => {
          if (disk + c.length > maxDisk) return no('att-full');
          try {
            if (fd === null) {
              const to = path.join(staging(), id + extOf(name));
              fd = fs.openSync(to, 'wx', 0o600); // 'wx': có sẵn thứ gì ở đó, kể cả symlink, thì lỗi
              file = to;
            }
            for (let at = 0; at < c.length;) at += fs.writeSync(fd, c, at);
          } catch (e) { console.error(e); return no('att-disk'); }
          written += c.length; disk += c.length;
          return null;
        };
        const looksText = (/** @type {Buffer} */ c, more = true) => {
          if (text) try { text = !c.includes(0) && (utf8.decode(c, { stream: more }), true); } catch { text = false; }
          return text;
        };
        /** @param {Blob} b */
        const keep = (b) => { over = true; all.set(b.id, b); age(b); return { id: b.id, kind: b.kind, size: b.size }; };
        const other = () => { close(); return keep({ id, acct, name, kind: 'other', mime: '', size, data: null, file, box: null, held: false, timer: null }); };
        return {
          /** @param {Buffer} c @returns {string|null} */
          write(c) {
            size += c.length;
            if (size > MAX_OTHER) return no('att-huge');
            if (fd === null) {
              chunks.push(c);
              if (size <= MAX_FILE) return null;
              c = Buffer.concat(chunks); chunks = [];
              if (['image', 'pdf'].includes(fileKind(c)?.kind ?? '')) return no('att-too-big');
            }
            looksText(c);
            return spill(c);
          },
          /** @returns {{id?: string, kind?: string, size?: number, code?: string}} */
          end() {
            if (fd !== null) return looksText(Buffer.alloc(0), false) ? { code: no('att-too-big') } : other(); // chữ dài quá 5 MB
            const data = Buffer.concat(chunks), k = fileKind(data);
            if (!k) return { code: no('att-empty') };
            if (k.kind === 'other') { const code = spill(data); return code ? { code } : other(); }
            if (total + size > max) return { code: no('att-full') };
            total += size;
            return keep({ id, acct, name, ...k, size, data, file: null, box: null, held: false, timer: null });
          },
          abort,
        };
      }
      return {
        receive,
        /** Cả file một lần. @param {string} name @param {Buffer} data @returns {{id?: string, kind?: string, size?: number, code?: string}} */
        put(name, data) {
          const w = receive(name), code = w.write(data);
          return code ? { code } : w.end();
        },
        /** Chỗ mới cho file trên đĩa của một card. @returns {Box} */
        box: () => ({ dir: null, files: new Set() }),
        /** Card đã đóng: xóa mọi file còn trong chỗ của nó. @param {Box|null} box */
        unbox(box) {
          if (!box) return;
          [...box.files].forEach(drop);
          if (box.dir) fs.rmSync(box.dir, { recursive: true, force: true });
          box.dir = null;
        },
        /**
         * Giữ các file cho một câu: được hết hoặc không file nào. `ids` từ trình duyệt, chưa đáng tin. File trên đĩa chuyển vào `box`; card
         * không có thư mục làm việc thì `box` null và không nhận loại đó. `old`: file sắp bị thay (Thử lại), không tính vào trần của card.
         * @param {any} ids @param {Box|null} [box] @param {Blob[]} [old] @returns {{list: Blob[], code?: undefined}|{list?: undefined, code: string}}
         */
        hold(ids, box = null, old = []) {
          if (!Array.isArray(ids)) return { code: 'att-gone' };
          if (ids.length > MAX_ATTS) return { code: 'att-many' };
          /** @type {Blob[]} */ const list = [];
          for (const id of ids) {
            const b = all.get(id);
            if (!b || b.acct !== acct || b.held || list.includes(b)) return { code: 'att-gone' };
            list.push(b);
          }
          const sum = (/** @type {Blob[]} */ l) => l.reduce((n, b) => n + b.size, 0), files = list.filter((b) => b.file);
          if (sum(list.filter((b) => !b.file)) > MAX_ATTS_SIZE) return { code: 'att-sum' };
          if (files.length && !box) return { code: 'att-folder' };
          if (box && sum(files) + sum([...box.files].filter((b) => !old.includes(b))) > MAX_CARD) return { code: 'att-card' };
          try { for (const b of files) move(b, box); } catch (e) { // hệ điều hành đã dọn thư mục tạm
            console.error(e);
            this.back(files);
            return { code: 'att-gone' };
          }
          for (const b of list) { b.held = true; clearTimeout(b.timer); }
          return { list };
        },
        /** Claude Code đã nhận câu: bỏ file khỏi kho. File trên đĩa ở lại chỗ của card tới khi card đóng, vì Claude còn mở nó. @param {Blob[]} list */
        free(list) {
          for (const b of list) { if (b.box) { clearTimeout(b.timer); all.delete(b.id); } else drop(b); }
        },
        /** Câu không chạy: file rời card, còn lại trong kho thêm một hạn nữa. @param {Blob[]} list */
        back(list) {
          for (const b of list) if (all.has(b.id)) {
            try { if (b.box) move(b, null); age(b); } catch { drop(b); }
          }
        },
        /** Xóa hẳn các file. @param {Blob[]} list */
        remove(list) { list.forEach(drop); },
        /** Tab đã đóng: mọi card của nó đã đóng trước rồi. */
        clear() { for (const b of all.values()) if (b.acct === acct) drop(b); },
        root,
      };
    },
    size: () => total,
    disk: () => disk,
  };
}

/** Các file thành khối nội dung của tin nhắn (kiểu `MessageParam` của SDK). Khối ảnh không có chỗ ghi tên, nên tên đứng ngay trước nó. Windows không có Bash (shell trong daemon/sessions.js) nên không bảo Claude chép file. @param {Blob[]} atts @param {string} [os] @returns {any[]} */
export const blocks = (atts, os = process.platform) => atts.flatMap(({ kind, mime, name, data, file }) =>
  !data ? { type: 'text', text: `[Attached file: ${name}]\n\nSaved at ${file}\nThis is a read-only copy outside your working directory. ${os === 'win32' ? 'If it is plain text such as CSV, read it as usual. Binary formats such as Word, Excel or zip cannot be opened here, wherever the file is: there is no shell to unpack or convert them, and copying the file into the working directory does not help. For those, ask the user to attach a PDF or CSV instead, or to paste the text.' : 'Copy it into the working directory if you need to change it.'}` }
  : kind === 'image' ? [{ type: 'text', text: `[Attached image: ${name}]` }, { type: 'image', source: { type: 'base64', media_type: mime, data: data.toString('base64') } }]
  : kind === 'pdf' ? { type: 'document', title: name, source: { type: 'base64', media_type: 'application/pdf', data: data.toString('base64') } }
  : { type: 'text', text: `[Attached file: ${name}]\n\n${new TextDecoder().decode(data)}` });
