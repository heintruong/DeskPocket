// @ts-check
// Kho của DeskPocket: mỗi khóa một tài liệu JSON trong ~/.deskpocket/. Lớp mỏng, không hiểu nội dung, để sau này thay được bằng kho trên
// máy chủ. Gom thay đổi, ghi trễ, cắt bớt: daemon/saved.js. Plan: docs/plans/2026-12-24-lat-3-luu-tru.md.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { goodId } from './paths.js';

export const MAX_FILE = 128 * 1024 * 1024; // byte. Đọc cả file vào bộ nhớ rồi phát cho trang: lớn hơn thì treo cả hai. Khoảng 64 card ở trần 2 MB
export const FORMAT = 1; // bản của tài liệu; đổi hình dạng mà bản cũ đọc sai thì tăng

/** Windows: chương trình khác đang đọc file đích (diệt virus, sao lưu) thì đổi tên đè lên bị từ chối, thường chỉ trong chốc lát. Thử lại nửa giây: lúc tắt app chỉ có một lần ghi. */
const HELD = process.platform === 'win32' ? ['EPERM', 'EACCES', 'EBUSY'] : [];

/** @param {number} pid */
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return /** @type {any} */ (e).code !== 'ESRCH'; } };

/** @param {string} dir thư mục gốc; chưa có thì tạo lúc ghi, thư mục chứa nó phải có sẵn @param {number} [max] */
export function createStore(dir, max = MAX_FILE) {
  /** Khóa thành tên file nên chỉ nhận đúng các dạng này, tên tab đúng dạng instance. @param {string} key */
  const good = (key) => key === 'trust' || /^remote-\d{1,5}$/.test(key) || goodId(/^(?:desk|closed)-(.+)$/s.exec(key)?.[1]);
  /** @param {string} key */
  function fileOf(key) {
    if (!good(key)) throw new Error('Khóa của kho không hợp lệ.');
    return path.join(dir, key + '.json');
  }
  /** Chỉ ghi vào thư mục thật; là của chính người dùng mà người khác vào được thì siết lại. */
  async function ready() {
    await fsp.mkdir(dir, { mode: 0o700 }).catch((e) => { if (e.code !== 'EEXIST') throw e; });
    const s = await fsp.lstat(dir);
    if (!s.isDirectory()) throw Object.assign(new Error('Chỗ lưu không phải thư mục thật.'), { code: 'ENOTDIR' }); // symlink cũng vậy
    if (s.uid === process.getuid?.() && s.mode & 0o077) await fsp.chmod(dir, 0o700);
  }
  /** File tạm của một daemon đã chết giữa lúc ghi. Daemon còn sống (cổng khác) thì để yên. */
  async function sweep() {
    if (!(await fsp.lstat(dir)).isDirectory()) return;
    for (const f of await fsp.readdir(dir)) {
      const m = /^(.+)\.json\.(\d+)-\d+\.tmp$/.exec(f);
      if (m && good(m[1]) && !alive(Number(m[2]))) await fsp.rm(path.join(dir, f), { force: true });
    }
  }
  const tooBig = () => Object.assign(new Error('File lưu quá lớn.'), { code: 'EFBIG' });
  /** @type {Promise<any>} */ let turn = sweep().catch(() => {}); // lần lượt từng việc: hai lần ghi cùng khóa không đè nhau sai thứ tự
  /** @template T @param {() => Promise<T>} f @returns {Promise<T>} */
  const queue = (f) => (turn = turn.then(f, f));
  let n = 0;

  return {
    /**
     * Không có file thì `doc` null. File hỏng, hoặc do bản DeskPocket mới hơn ghi, thì được để sang bên (đổi tên), không mất. Lỗi đọc khác (quyền, đĩa, quá `max` byte) thì ném, file để yên.
     * @param {string} key @returns {Promise<{doc: any, note: null|'corrupt'|'newer'}>}
     */
    read: async (key) => {
      const file = fileOf(key);
      return queue(async () => {
        let text, doc;
        try { if ((await fsp.stat(file)).size > max) throw tooBig(); text = await fsp.readFile(file, 'utf8'); } catch (e) { if (/** @type {any} */ (e).code === 'ENOENT') return { doc: null, note: null }; throw e; }
        try { doc = JSON.parse(text); } catch {}
        const ok = doc && typeof doc === 'object' && Number.isInteger(doc.version);
        if (ok && doc.version <= FORMAT) return { doc, note: null };
        await ready();
        await fsp.rename(file, `${file}.${ok ? 'moi' : 'hong'}-${Date.now()}`);
        return { doc: null, note: ok ? 'newer' : 'corrupt' };
      });
    },
    /** Ghi cả tài liệu, nguyên tử: chết giữa chừng thì file cũ còn nguyên. Quá `max` byte thì ném: không ghi ra thứ mà lần sau không đọc lại được. @param {string} key @param {object} doc */
    write: async (key, doc) => {
      const file = fileOf(key), text = JSON.stringify({ version: FORMAT, ...doc }), tmp = `${file}.${process.pid}-${++n}.tmp`;
      return queue(async () => {
        if (Buffer.byteLength(text) > max) throw tooBig();
        await ready();
        try {
          await fsp.writeFile(tmp, text, { mode: 0o600, flag: 'wx', flush: true });
          for (let i = 0; ; i++) try { await fsp.rename(tmp, file); break; } catch (e) { if (!HELD.includes(/** @type {any} */ (e).code) || i === 10) throw e; await new Promise((r) => setTimeout(r, 50)); }
        } catch (e) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
      });
    },
  };
}
