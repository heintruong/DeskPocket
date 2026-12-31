// What a card of work says: its head, the chat, what waits on you, the prompt box; notes too. Every function here takes a card and gives
// back a template or an HTML string (stick and watchPerm tend what is already drawn): none of them changes the desk. src/app.js puts
// them on screen (render, openModal, drawAgenda).
import { cards, nameOf } from './state.js';
import { STATES, stateOf } from './life.js';
import { I, esc, chip, stChip } from './ui.js';
import { md, blocks, reveal, logText } from './md.js';
import { last, resumable } from './turns.js';
import { lineDiff } from './artifact.js';
import { artChips, worked, todoRows, progOut } from './beside.js';
import { label, modeTitle, risky, folderName, homeOf, branchName, copyTitle } from './controls.js';
import { attsTpl, shotsTpl } from './att-view.js';
import { html, nothing } from './vendor/lit-html/lit-html.js';
import { unsafeHTML } from './vendor/lit-html/directives/unsafe-html.js';

/* the piles of the "Việc của bạn" strip, and of a folded frame: cards counted by the `group` their state declares (src/life.js) */
export const PILES=[['you','Cần bạn'],['run','Đang chạy'],['done','Mới xong']];
export const pileOf=c=>{if(c.type==='doc')return null; // what stands beside work is not work
 const g=stateOf(c.status).group;return g==='done'&&!c.fresh?null:g};
export const pileColor=g=>`var(--${Object.values(STATES).find(s=>s.group===g)?.color||'line'})`;

// who a task is assigned to; color is a token name ('peri'), anything else gets no color
const who=a=>`<span class="av"${/^[a-z-]+$/.test(a.color??'')?` style="--c:var(--${a.color});--ct:var(--${a.color}-t)"`:''}>${esc(a.name[0])}</span>${esc(a.name)}`;
/* ===== a card's chat: one block per turn, the same on the card and in the expanded panel ===== */
const canRetry=c=>c.retry??!!last(c); // the backend can say so itself (c.retry)
// the last turn broke or was stopped: what happened, on the state's color, and the button that goes on from there. Stopped is calm:
// plain text, only the ground has the state's color. ro: to read only (src/closed-view.js), here and below: the same words, no button
export const errBox=(c,ro)=>{
 const s=stateOf(c.status),[text,go]=c.status==='error'?[c.error||'Có lỗi xảy ra',canRetry(c)&&['retry','Thử lại']]:c.status==='stopped'?[s.label,resumable(c)&&['resume','Tiếp tục']]:[];
 return text?`<div class="errbox" style="--c:var(--${s.color});--ct:var(--${c.status==='error'?s.color+'-t':'text'})"><span>${esc(text)}</span>${go&&!ro?`<button class="btn" data-act="${go[0]}">${go[1]}</button>`:''}</div>`:'';
};
// the mode is on the button below; what was chosen before does not carry over by itself
const LOWERED='Vừa mở lại nên card này về chế độ Hỏi từng lần. Muốn nới quyền thì chọn lại ở nút model bên dưới.';
const noMcp=names=>`Chưa nối được máy chủ MCP: ${names.join(', ')}. Claude chưa dùng được công cụ ở đó, việc khác vẫn làm được. Chạy claude mcp list trong terminal để kiểm tra, sửa xong thì hỏi lại.`;
const five=l=>l.slice(0,5).join(', ')+(l.length>5?` và ${l.length-5} skill khác`:'');
const noSkills=names=>`Bỏ qua skill: ${five(names)}. Có thể vì tác giả đặt giới hạn mà DeskPocket không đọc chắc được, hoặc vì skill trỏ ra ngoài dự án, quá lớn hay không đọc được. Việc khác vẫn làm được.`;
const lessSkills=l=>`Skill dùng được nhưng thiếu vài khai báo mà DeskPocket không nhận: ${five(l.map(x=>`${x.name} (${x.keys.slice(0,4).map(k=>k==='*'?'phần đầu viết kiểu lạ':k).join(', ')}${x.keys.length>4?'…':''})`))}. Phần hướng dẫn trong skill vẫn đủ, quyền thì vẫn theo chế độ của card.`;
const SKIPPED={ // SKIP_CODES of src/wire.js
 'deny-unread':'Không đọc được .claude/settings.json của dự án nên lượt này không có các luật cấm trong đó. Hãy xem lại file rồi hỏi lại.',
 'deny-unread-local':'Không đọc được .claude/settings.local.json của dự án (ở thư mục này hoặc ở gốc repo) nên lượt này không có các luật cấm trong đó. Hãy xem lại file rồi hỏi lại.',
 'deny-unread-user':'Không đọc được settings.json của riêng bạn (trong thư mục cấu hình Claude Code của tab này) nên lượt này không có các luật cấm trong đó. Hãy xem lại file rồi hỏi lại.',
 'plugins-off':'Claude Code trên máy này không cho nạp plugin cá nhân nên card chạy không có chúng. Việc khác vẫn làm được.',
};
// Your prompt box is one lit template: the text you are typing (and a Vietnamese syllable half way) lives through every state change
export function foot(c){
 const why=c.locked||(c.lowered&&c.cfg.folder&&LOWERED),whys=why?[why]:[c.noMcp?.length&&noMcp(c.noMcp),...(c.skipped??[]).map(k=>SKIPPED[k]),c.noSkills?.length&&noSkills(c.noSkills),c.lessSkills?.length&&lessSkills(c.lessSkills)].filter(Boolean); // lowered: without a folder there is nothing to allow
 const st=stateOf(c.status),own=c.cfg.model!==c.baseModel;
 const ph=st.busy?'Gõ tiếp cho Claude…':c.turns.length?'Hỏi tiếp…':c.meta?'Hỏi tiếp từ lượt đó…':isTask(c)?'Dặn thêm rồi gửi cũng là bắt đầu…':'Nhờ Claude làm việc này…';
 return html`${st.busy?html`<div class="busyline"><span class="dots"><i></i><i></i><i></i></span><span class="bt">${c.decide?'Đang chờ bạn…':c.busy||st.busy}</span></div>`:nothing}${whys.map(t=>html`<div class="sum why">${t}</div>`)}${attsTpl(c.atts,true)}
  <div class="promptbox">${unsafeHTML(`<button class="mchip${own?' own':''}${risky('mode',c.cfg.mode)}" data-act="cfg" title="${modeTitle('Model, chế độ, effort của card này',c.cfg.mode)}">${esc(label('model',c.cfg.model))}${c.cfg.mode==='plan'?' · Plan':''}</button>`)}<textarea class="prompt" rows="1" aria-label="Nhắn cho Claude" placeholder=${ph}></textarea>${c.locked?nothing:html`<button class="ico clip" data-act="clip" title="Đính kèm ảnh, PDF hoặc file chữ (kéo thả, dán cũng được)" aria-label="Đính kèm file">${unsafeHTML(I.clip)}</button>`}${st.busy?unsafeHTML(`<button class="stop" data-act="stop" title="Dừng">${I.stop}Dừng</button>`):nothing}<button class="send" data-act="send" aria-label="Gửi">${unsafeHTML(I.send)}</button></div>`;
}
// the folder a card (and its whole branch) works in; fixed once the question is sent
export const folderChip=c=>c.cfg.folder===undefined?'':`<div class="fold" title="${esc(c.apart?copyTitle(c.apart,c.cfg.folder):c.cfg.folder??'Không thư mục: Claude không đọc hay sửa file')}">${I.folder}<span>${esc(folderName(homeOf(c)))}</span>${c.apart?`${I.branch}<span>${esc(branchName(c.apart))}</span>`:''}</div>`;
// only on the card you asked for, until its second turn: after that you know
const notHere=c=>c.apart?.dirty&&!c.parent&&c.turns.length<2?`<div class="sum">Bản riêng lấy từ commit gần nhất, không có ${c.apart.dirty} file chưa commit.</div>`:'';
const headBtns=c=>`${c.type==='work'?`<button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button>`:''}<button class="ico" data-act="close" title="Đóng">${I.close}</button>`;
// what a line says: logText (src/md.js)
const logLine=l=>`<div class="ll ${l[0]==='✓'?'ok':'✕⊘'.includes(l[0])?'bad':''}">${reveal(logText(l))}</div>`;
// The answer as markdown blocks. A finished block keeps its DOM while the next ones stream in, so a selection in it survives;
// the block being written is plain text, one text node per word.
function answer(t){
 const src=t.stream||t.body||'',run=t.state==='running'&&!!t.stream;
 if(t.ans?.src===src&&t.ans.run===run)return t.ans;
 const bs=blocks(src),tail=run?bs.pop()??'':'',old=t.ans?.done??[];
 return t.ans={src,run,tail,done:bs.map((b,i)=>old[i]?.b===b?old[i]:{b,h:md(b)})};
}
// What Claude did in a turn, in order: tools and decisions. Running: the last lines (all of them in the panel). Over: folded.
const COMPACTED={done:'✓ Đã nén ngữ cảnh',none:'· Chưa có gì để nén',failed:'✕ Chưa nén được, cuộc trò chuyện còn nguyên'};
const compactLine=x=>logLine(x.auto?'· Claude đã tự nén ngữ cảnh':COMPACTED[x.state]);
// DeskPocket stepped in (daemon/watch.js); the tool's name comes from outside, so logLine reveals it
const watchLine=x=>logLine(x.code==='watch-check'?`· Đã chạy ${x.min} phút, DeskPocket nhắc Claude tự kiểm lại`:`· ${x.tool?`${logText('› '+x.tool).slice(2)} đứng im`:'Đứng im'} ${x.min} phút, DeskPocket đã ngắt để Claude tìm cách khác`);
const NOTES={compact:compactLine,watch:watchLine}; // lines of the history that are not a question or an answer
const ASKED={plan:'Kế hoạch',choice:'Câu hỏi',perm:'Xin quyền'};
const askBody=e=>`<div class="askd"><div class="dh">${chip('id',ASKED[e.kind])}</div>${
 e.kind==='plan'?`<div class="planbox md">${md(e.plan)}</div>`
 :e.kind==='choice'?`<div class="dq">${esc(e.question)}</div><div class="opts">${e.options.map(o=>`<div class="opt"><b>${esc(o.label)}</b>${o.hint?`<small>${esc(o.hint)}</small>`:''}</div>`).join('')}</div>`
 :permBody(e)}</div>`;
function ops(t,all){
 const run=t.state==='running',rows=[];let e=0;
 const till=n=>{for(;e<t.events.length&&t.events[e].at<=n;e++){const x=t.events[e];if(x.k==='decide')rows.push(logLine('· '+x.t));else if(NOTES[x.k])rows.push(NOTES[x.k](x));else if(!run)rows.push(askBody(x))}};
 t.logs.forEach((l,i)=>{till(i);rows.push(logLine(l))});till(Infinity);
 if(run)return rows.length?`<div class="log">${rows.slice(all?0:-6).join('')}</div>`:'';
 const n=t.logs.filter(l=>l[0]==='›').length,d=t.events.filter(x=>x.k==='decide').length,w=t.events.filter(x=>x.k==='watch').length;
 if(!n&&!d)return t.logs.slice(0,-1).map(logLine).join('')+t.events.filter(x=>NOTES[x.k]).map(x=>NOTES[x.k](x)).join('');
 return `<details class="ops"><summary>${[n&&`${n} thao tác`,d&&`${d} quyết định`,w&&`DeskPocket can thiệp ${w} lần`].filter(Boolean).join(' · ')}</summary><div class="log">${rows.join('')}</div></details>`;
}
function endNote(c,t){ // how a turn that is over ended, when it did not just end well; boxed: errBox says it already
 if(t.state==='running')return '';
 if(t.state==='done'&&!t.body&&t!==last(c)&&!t.events.some(x=>x.k==='compact'&&!x.auto))return c.trimmed?'': logLine('· Claude trả lời gộp ở lượt sau'); // it read your next text half way and answered both there
 const l=t.logs.at(-1),boxed=l==='✕ Đã dừng'&&t===last(c)&&c.status==='stopped',h=l&&l[0]!=='›'&&!boxed?logLine(l):'';
 return h+(t.error&&!(t===last(c)&&c.status==='error')?logLine('✕ '+t.error):'');
}
// A list Claude made (desk.list): one row per piece of work, each can become its own card. Its text is Claude's, so reveal() it.
export const rowsOpen=l=>l.items.map((i,n)=>n).filter(n=>!l.items[n].asked&&!cards.get(l.items[n].card)); // rows that are not a card yet
function listTpl(t,l,ro){
 const kid=i=>cards.get(i.card),open=rowsOpen,btn=i=>ro?nothing:kid(i)?html`<button class="wgo" data-act="lgo" title="Tới card này">${unsafeHTML(stChip(kid(i).status))}</button>`:html`<button class="btn" data-act="lsplit" ?disabled=${i.asked}>Tách ra</button>`;
 return html`<div class="wl" data-turn=${t.id} data-l=${l.id}><div class="wlh" title=${l.title}><small>${l.items.length} việc</small><span class="sp"></span>${!ro&&open(l).length>1?html`<button class="btn" data-act="lall">${open(l).every(n=>l.sel.has(n))?'Bỏ chọn':'Chọn hết'}</button>`:nothing}${l.sel.size>1?html`<button class="btn pri" data-act="lsplitsel">Tách ${l.sel.size} dòng đã chọn</button>`:nothing}</div>
  ${l.items.map((i,n)=>html`<div class="wr" data-i=${n}>${ro?nothing:html`<button class="wsel" role="checkbox" data-act="lpick" aria-checked=${l.sel.has(n)} aria-label="Chọn dòng này" ?disabled=${i.asked||!!kid(i)}><i></i></button>`}<div class="wt">${i.ref?html`<span class="chip id">${unsafeHTML(reveal(i.ref))}</span>`:nothing}${unsafeHTML(reveal(i.title))}${i.detail?html`<small>${unsafeHTML(reveal(i.detail))}</small>`:nothing}</div>${btn(i)}</div>`)}</div>`;
}
const turnTpl=(c,t,all,ro)=>{const a=answer(t);
 return html`<div class="turn" data-turn=${t.id}><div class="ubub">${attsTpl(t.atts)}${t.text}</div>${unsafeHTML(ops(t,all))}<div class="md">${a.done.map(x=>unsafeHTML(x.h))}</div>${a.tail?html`<div class="stream">${a.tail.split(/(?<=\s)/)}</div>`:nothing}${shotsTpl(t.shots)}${t.lists.map(l=>listTpl(t,l,ro))}${unsafeHTML(endNote(c,t))}${ro||t.state==='running'?nothing
  :html`<div class="tfoot"><button class="fork" data-act="fork" data-turn=${t.id} title="Mở card mới, Claude nhớ tới hết lượt này">${unsafeHTML(I.branch)}Rẽ nhánh từ đây</button></div>`}</div>`};
// ponytail: turns are keyed by their place in the list, which never changes (they are only added, or the last one starts over)
// a card split off from a Claude Code session: under the last turn that came from there, what does not travel between the two
const ORIGIN={terminal:'','terminal-open':' Lúc tách, phiên gốc còn đang mở: hai bên cùng sửa một file thì có thể đè nhau.','terminal-busy':' Câu chưa làm xong ở phiên gốc không có trong card. Hai bên cùng sửa một file thì có thể đè nhau.'};
export const threadTpl=(c,all,ro)=>c.turns.length||c.queue.length?html`<div class="tw"><div class="thread" tabindex=${ro?nothing:0} role="log" aria-label="Hội thoại">${c.trimmed?html`<div class="sum">Một phần lịch sử cũ không còn hiện.</div>`:nothing}${c.turns.map(t=>html`${turnTpl(c,t,all,ro)}${c.origin?.turn===t.id?html`<div class="split">Tách từ phiên Claude Code tới đây. Câu hỏi từ đây không sang phiên gốc.${ORIGIN[c.origin.from]}</div>`:nothing}`)}${c.queue.map(q=>html`<div class="turn queued"><div class="ubub">${attsTpl(q.atts)}${q.text||'Bắt đầu'}</div><small>${stateOf(c.status).busy?'Đang chờ Claude đọc':'Đang gửi…'}</small></div>`)}</div><button class="btn tobottom" data-act="bottom" hidden>${unsafeHTML(I.down)}Xuống cuối</button></div>`:nothing;
// at the bottom, new text scrolls along; once you scroll up, it stays where you read (th.free) and "Xuống cuối" shows
const atEnd=th=>th.scrollHeight-th.scrollTop-th.clientHeight<24;
// The end of a chat is a size, and asking for a size makes the browser lay out the whole desk: once per card, a big desk took seconds to come up. So a chat
// that was just made (`due`) waits: all of them are scrolled together after the layout the frame does anyway, before it is painted. From then on, at once
const toEnd=th=>{th.scrollTop=th.scrollHeight};
const ends=new ResizeObserver(es=>{for(const {target:th} of es){ends.unobserve(th);th.due=false;toEnd(th)}});
export function stick(root,force){const th=root.querySelector('.thread');if(!th)return;if(force)th.free=false;
 if(th.due==null){th.due=true;ends.observe(th)}else if(!th.due&&!th.free)toEnd(th);
 th.nextElementSibling.hidden=!th.free}
document.addEventListener('scroll',e=>{const th=e.target;if(!th.matches?.('.thread')||th.due)return;th.free=!atEnd(th);th.nextElementSibling.hidden=!th.free},true);
// brief: the Tiến độ card next to it has the list, so here one line does: how many, and the step at work
export function todos(t,brief){
 const l=t?.todos||[];if(!l.length)return '';const n=l.filter(x=>x.done).length;
 if(n===l.length)return `<div class="todos all">${I.check}${n}/${n} việc</div>`;
 if(brief){const now=t.state==='running'&&l.find(x=>x.now&&!x.done);return `<div class="todos one"><span>${n}/${l.length} việc</span>${now?`<b title="${esc(now.t)}">${reveal(now.t)}</b>`:''}</div>`}
 return `<div class="todos">${todoRows(l,t.state==='running')}</div>`;
}
// A card split off from another one, not started yet. Its text came from Claude and will be sent as your words, so all of it is here to
// read before you press Bắt đầu: nothing is cut, and a box that scrolls says so (the same note as on a permission request).
export const isTask=c=>c.status==='todo'&&!c.turns.length&&!c.meta&&!!c.title;
const taskBox=(c,ro)=>`<div class="perm">${c.summary?`<div class="cmd ask"><span>${reveal(c.summary)}</span></div>${FOLD}`:''}${ro||c.queue.length?'':'<div class="btns"><button class="btn pri" data-act="start">Bắt đầu</button></div>'}</div>`;
export const titleOf=c=>`<div class="title${isTask(c)?' all':''}" title="${esc(c.turns[0]?.text??nameOf(c))}">${isTask(c)?reveal(c.title):esc(nameOf(c))}</div>`;
// what a card says before its first turn: the work itself
export const brief=(c,ro)=>c.turns.length?'':(isTask(c)?taskBox(c,ro):c.summary?`<div class="sum brief">${esc(c.summary)}</div>`:'')+(c.assignee||c.file?`<div class="meta">${c.assignee?who(c.assignee):''}<span class="sp"></span>${c.file?`<code>${esc(c.file)}</code>`:''}</div>`:'');
export const planBtns=`<button class="btn pri" data-act="approve" data-mode="edits">Duyệt · tự nhận sửa file</button><button class="btn" data-act="approve" data-mode="ask">Duyệt · hỏi từng lần</button>`;
// A permission request, the same on the card, in the strip and in the history: a verb that fits the tool, then exactly what it will do.
// d = {tool, command, change?} (docs/UI-SPEC.md §5); reveal() spells out characters that would not show.
const VERB={Bash:'chạy lệnh',PowerShell:'chạy lệnh PowerShell',Write:'ghi file',Edit:'sửa file',NotebookEdit:'sửa notebook',Read:'đọc file',WebFetch:'mở trang web',WebSearch:'tìm trên web'};
const CELL={insert:'thêm ô vào notebook',delete:'xóa ô trong notebook'};
const FOLD='<div class="cut fold-note">Khung trên còn phần chưa hiện: cuộn trong khung để xem hết.</div>';
const cutNote=v=>v?.more?`<div class="cut">Còn ${v.more} dòng không hiện hết ở đây</div>`:'';
// What is below the fold gets approved too, so a box that overflows says so, right above the buttons. Only the real layout knows:
// the note starts visible and is hidden once every box is measured to show all of its text. The observer runs again whenever a box
// or its text changes size (first paint, window, browser zoom, late font, a panel that opens); no size yet means not measured.
const fits=b=>b.clientHeight>0&&b.scrollHeight<=b.clientHeight&&b.scrollWidth<=b.clientWidth;
const fitNote=p=>{const n=p?.querySelector('.fold-note');if(n)n.hidden=[...p.querySelectorAll('.ask')].every(fits)};
const sizes=new ResizeObserver(es=>new Set(es.map(e=>e.target.closest('.perm'))).forEach(fitNote));
export const watchPerm=root=>root.querySelectorAll('.perm:not([data-seen])').forEach(p=>{p.dataset.seen=1;p.querySelectorAll('.ask,.ask>*').forEach(b=>sizes.observe(b))});
// A tool of an MCP server: which server, which tool, and every argument. All of it was written by Claude or by the server.
// No tool: the project itself asks to start that server, and the arguments are its entry in .mcp.json.
const mcpBody=m=>`<div class="sum">${m.tool?`Claude muốn dùng công cụ <b class="ltr">${reveal(m.tool)}</b>${m.server?` của máy chủ <b class="ltr">${reveal(m.server)}</b>`:''}:`
 :`Dự án này muốn mở máy chủ MCP <b class="ltr">${reveal(m.server)}</b>, khai trong file .mcp.json của nó. ${m.args.every(a=>['type','url','headers'].includes(a.k))?'Những gì Claude gửi cho máy chủ sẽ tới địa chỉ dưới đây':'Máy chủ chạy với toàn quyền của bạn trên máy'}, nên chỉ cho phép khi bạn tin dự án. Cho phép rồi thì ở thư mục này không hỏi lại, tới khi nội dung dưới đây đổi.`}</div>${
 m.args.length?`<div class="cmd ask"><div>${m.args.map(a=>`<div class="arg"><b>${reveal(a.k)}</b>${reveal(a.v.text)}${cutNote(a.v)}</div>`).join('')}</div></div>`:'<div class="sum">Không có tham số</div>'}`;
// forCard: the daemon says whether this tool, or all tools of its server (for a command: see cardWide), may be allowed for the whole card, and checks the answer again
// what "the whole card" covers on a card that is not of an MCP tool: a command → every command, a read of a private name → every such read, any other tool → that tool
const CMDS=['Bash','PowerShell','Monitor'],READS=['Read','Glob','Grep'];
export const cardWide=d=>CMDS.includes(d.tool)?'Cho phép mọi lệnh trong card':READS.includes(d.tool)?'Cho phép đọc file riêng tư trong card':'Cho phép công cụ này trong card';
export const permBtns=(d,id)=>{const on=id?` data-id="${id}"`:'';
 return `<div class="btns${d.forCard?' wrap':''}"><button class="btn pri" data-act="allow"${on}>Cho phép</button><button class="btn danger" data-act="deny"${on}>Từ chối</button>${d.forCard&&!d.mcp?`<button class="btn line" data-act="allowcard"${on}>${cardWide(d)}</button>`:d.forCard?`<button class="btn line" data-act="allowcard"${on}>Cho phép công cụ này trong card</button><button class="btn line" data-act="allowall"${on} title="${esc(d.mcp.server)}">Cho phép mọi công cụ của <span class="ltr">${reveal(d.mcp.server)}</span> trong card</button>`:''}</div>`};
export function permBody(d){
 const h=d.change,verb=h?.over?'ghi đè file':CELL[h?.mode]??VERB[d.tool]??'dùng công cụ';
 const top=`<div class="sum">Claude muốn ${verb}${d.outside?' <b>ngoài vùng an toàn</b>':''}:</div><code class="cmd ask"><span>${reveal(d.command)}</span></code>`;
 const all=b=>`<div class="perm">${b}${FOLD}</div>`;
 if(d.mcp)return d.mcp.args.length?all(mcpBody(d.mcp)):mcpBody(d.mcp); // no argument, no box: nothing below a fold
 if(!h)return all(top+(d.outside?'<div class="cut">Lệnh cần chạm tới thứ mà vùng an toàn chặn, nên sẽ chạy với toàn quyền của bạn trên máy.</div>':''));
 const rows=(k,v)=>v?.text?v.text.split('\n').map(t=>({k,t})):[];
 const block=ls=>ls.length?`<div class="diff ask"><div>${diffRows(ls,reveal)}</div></div>`:'';
 // a cut side would make a false diff: then the old text and the new one are shown apart, each with its own note
 const body=h.old?.more||h.new.more?block(rows('-',h.old))+cutNote(h.old)+block(rows('+',h.new))+cutNote(h.new)
  :block(rows('-',h.old).length&&rows('+',h.new).length?lineDiff(h.old.text,h.new.text):[...rows('-',h.old),...rows('+',h.new)]);
 return all(top+(h.outside?`<div class="cut">Nằm ngoài thư mục làm việc: <span class="ltr">${reveal(h.outside)}</span></div>`:'')+(h.cell?`<div class="sum">Ô ${reveal(h.cell)}</div>`:'')
  +(h.all?'<div class="sum">Thay mọi chỗ khớp trong file</div>':'')+(body||(h.mode==='delete'?'':'<div class="sum">Nội dung trống</div>')));
}
// what waits on the user, what runs in steps, what Claude suggests next: all on the card itself (docs/UI-SPEC.md §3)
export function decideBox(c){
 const d=c.decide;if(!d)return '';
 if(d.kind==='perm')return `<div class="decide"><div class="dh">${stChip('wait','Xin quyền')}${chip('id',d.mcp?.server?reveal(d.mcp.server):esc(d.tool))}</div>
  ${permBody(d)}
  ${permBtns(d)}</div>`;
 if(d.kind==='choice')return `<div class="decide"><div class="dq">${d.at?chip('id','Câu '+esc(d.at)):''}${esc(d.question)}</div>
  <div class="opts">${d.options.map((o,i)=>`<button class="opt${d.sel?.has(i)?' on':''}" data-act="pick" data-i="${i}"><b>${esc(o.label)}</b>${o.hint?`<small>${esc(o.hint)}</small>`:''}</button>`).join('')}</div>
  <div class="other"><input class="other-in" placeholder="Khác… (gõ rồi Enter)" value="${esc(d.other??'')}">${d.multi?`<button class="btn pri" data-act="pickgo" ${d.sel?.size?'':'disabled'}>Gửi</button>`:''}</div></div>`;
 if(d.kind==='plan')return `<div class="decide"><div class="dh">${stChip('wait','Kế hoạch')}</div><div class="planbox md">${md(d.plan)}</div>
  ${d.editing?`<div class="other"><input class="pnote" placeholder="Góp ý để Claude sửa kế hoạch… (Enter)"></div>`:`<div class="btns wrap">${planBtns}<button class="btn" data-act="planedit">Sửa</button></div>`}</div>`;
 return '';
}
function runBox(c){
 const r=c.run;if(!r)return '';
 return `<div class="run"><div class="dh">${chip('id',esc(r.label))}</div><div class="steps">${r.steps.map((s,i)=>`<div class="step ${i<r.step?'ok':i===r.step?'cur':''}"><span class="s">${i<r.step?I.check:''}</span>${esc(s)}</div>`).join('')}</div>
  <div class="bar"><i style="width:${Math.round(100*r.step/r.steps.length)}%"></i></div>${r.result?`<div class="result">${esc(r.result)}</div>`:''}</div>`;
}
function nextBox(c){
 const n=c.next;if(!n?.actions?.length||stateOf(c.status).busy)return '';
 return `<div class="next">${n.ask?`<div class="nq">${esc(n.ask)}</div>`:''}<div class="btns wrap">${n.actions.map((a,i)=>`<button class="btn${i?'':' pri'}" data-act="next" data-i="${i}">${esc(a.label)}</button>`).join('')}</div></div>`;
}
// A card in a copy of the repo (`apart`): what it made there and is not in your folder yet, and the button that brings it (`Bring` of src/wire.js)
const some=l=>`<b class="ltr">${l.files.map(reveal).join('</b>, <b class="ltr">')}</b>${l.more?` và ${l.more} ${l.files.length?'file khác':'file'}`:''}`;
const KEPT=a=>` Kết quả vẫn nguyên ở bản riêng, nhánh <span class="ltr">${esc(a.branch)}</span>.`;
const NOBRING={ // BRING_CODES of src/wire.js; any other code: the last line
 'apart-clash':(n,home,a)=>`Chưa đưa về được: ${some(n)} cũng đã đổi ở ${home}, hoặc có phần chưa commit ở đó mà lần này sẽ thay hay xóa. Chưa file nào ở đó bị thay.${KEPT(a)}`,
 'apart-ignored':(n,home,a)=>`Chưa đưa về được: phần này thay hoặc xóa ${some(n)}, mà git ở ${home} đang bỏ qua file đó (.gitignore) nên sai thì không lấy lại được. Chưa file nào ở đó bị thay; muốn đổi thì chép tay.${KEPT(a)}`,
 'apart-write':(n,home,a)=>`Chưa đưa về được: không ghi được ${some(n)} ở ${home}. File có thể đang mở ở chương trình khác, vừa được sửa, hoặc bạn không có quyền ghi. Mọi file ở đó đã về như cũ.${KEPT(a)}`,
 'apart-half':(n,home)=>`Một lần đưa về ${home} bị ngắt giữa chừng và chưa trả lại hết được. Bản cũ của các file chưa về chỗ nằm ở ${some(n)}, đúng đường dẫn như trong dự án. Chép lại file bạn cần, xóa thư mục ấy rồi bấm lại.`,
 'apart-wait':(n,home,a)=>`Chưa đưa về: có thể một DeskPocket khác đang đưa kết quả về ${home}. Chờ vài phút rồi bấm lại.${KEPT(a)}`,
 'apart-back':(n,home,a)=>`Lần đưa về ${home} trước bị ngắt giữa chừng, và DeskPocket đã trả các file ở đó về như trước lần đó.${KEPT(a)}`,
 'apart-twin':(n,home,a)=>`Chưa đưa về được: ${some(n)} chỉ khác nhau ở chữ hoa, chữ thường hoặc kiểu viết dấu, mà ổ đĩa chứa ${home} coi là một. Đổi tên một bên ở bản riêng rồi bấm lại. Chưa file nào ở ${home} bị thay.${KEPT(a)}`,
 'apart-full':(n,home,a)=>`Chưa đưa về được: lần này phải giữ lại bản cũ của file ở ${home}, mà chỗ giữ đã đầy. Vào Cài đặt → Bản riêng, xóa bản cũ của bản riêng này rồi bấm lại. Chưa file nào ở ${home} bị thay.${KEPT(a)}`,
 'apart-lossy':(n,home,a)=>`Chưa đưa về được: ${some(n)} ở ${home} có phần mà git lược đi (theo bộ lọc khai cho file này), nên thay file là mất phần đó, mà commit cũng không giữ được. Chép file ra chỗ khác, trả nó về đúng bản đã commit, rồi bấm lại. Chưa file nào ở ${home} bị thay.${KEPT(a)}`,
 'apart-other':(n,home,a)=>`Chưa đưa về được: ${home} không còn là repo mà bản riêng này tách ra.${KEPT(a)}`,
 'apart-mark':(n,home,a)=>`Chưa đưa về được: repo đã mất dấu mốc của bản riêng này nên không biết phần nào là mới.${KEPT(a)}`,
 'apart-program':(n,home,a)=>`Chưa đưa về được: cấu hình git của repo này nay khai chương trình riêng (bộ lọc, hook) hoặc nạp thêm file cấu hình khác. Bỏ phần đó rồi thử lại.${KEPT(a)}`,
 'apart-filter':(n,home,a)=>`Chưa đưa về được: cấu hình git của máy này có hook hoặc bộ lọc mà các file này dùng tới, và DeskPocket chặn chương trình chạy cùng git trên macOS.${KEPT(a)}`,
};
const NOBRING0=(n,home,a)=>`Chưa đưa về được, và ${home} vẫn như cũ. Hãy thử lại.${KEPT(a)}`;
export function bringBox(c){
 const b=c.bring;if(!b||!c.apart||c.locked||stateOf(c.status).busy&&!b.going)return ''; // waiting for the folder: its Stop stays while Claude goes on in the copy
 const home=`<b class="ltr">${esc(folderName(homeOf(c)))}</b>`,box=(t,btn='')=>`<div class="next bring">${t}${btn&&`<div class="btns wrap">${btn}</div>`}</div>`;
 if(b.going)return box(`<div class="busyline" role="status"><span class="dots"><i></i><i></i><i></i></span><span class="bt">${b.going==='wait'?`Đang chờ tới lượt sửa ở ${home}…`:`Đang đưa về ${home}…`}</span></div>`,b.going==='wait'?'<button class="btn" data-act="unbring">Thôi</button>':'');
 const t=[b.no&&`<div class="errbox" role="status" style="--c:var(--rose);--ct:var(--text)"><span>${(NOBRING[b.no.code]??NOBRING0)(b.no,home,c.apart)}</span></div>`,
  b.done&&`<div class="bt" role="status">${I.check}<span>Đã đưa ${b.done} file về ${home}, chưa commit.</span></div>`,
  b.old&&`<div class="sum">Đã thay hoặc xóa ${b.old.n} file ở ${home} mà bản cũ cần giữ lại. Bản cũ giữ ở <b class="ltr">${reveal(b.old.at)}</b>, đúng đường dẫn như trong dự án.</div>`,
  b.nested&&`<div class="sum">Không đưa ${some(b.nested)}: đó là repo git riêng nằm bên trong. Phần đổi ở đó vẫn ở bản riêng.</div>`,
  b.auto&&`<div class="sum">${b.done?'Vừa đưa về':'Trong đó có'} file cấu hình: ${some(b.auto)}. Hãy xem qua trước khi commit hay mở dự án bằng công cụ khác: loại file này có thể tự chạy lệnh, hoặc đổi những file mà git bỏ qua.</div>`].filter(Boolean).join('');
 return b.left||t?box(t,b.left?`<button class="btn pri" data-act="bring" title="Thay đổi vào thư mục này ở dạng chưa commit, như thể Claude đã làm ngay ở đó">Đưa ${b.left>0?b.left+' file':'kết quả'} về ${home}</button>`:''):'';
}
export const zones=c=>decideBox(c)+runBox(c)+nextBox(c); // `bringBox` is a part of its own: it changes by itself, and these would blink
// The card's regions are lit parts: a region whose string did not change keeps its DOM (focus, typed text, iframes).
// The old string helpers escape themselves, so they go in through unsafeHTML.
// Is its Tiến độ card on the desk? Only once there is something to see there. A lit part, so the box keeps the keyboard focus
const progTick=c=>worked(c)?html`<label class="tick" title="Hiện card Tiến độ trên bàn"><input type="checkbox" data-act="prog" .checked=${cards.has(c.pins?.progress)}>Tiến độ</label>`:nothing;
export const workTpl=c=>html`<div class="head">${unsafeHTML(stChip(c.status)+(c.ref?chip('id',reveal(c.ref)):'')+folderChip(c)+'<span class="sp"></span>')}${progTick(c)}${unsafeHTML(headBtns(c))}</div>
  ${unsafeHTML(`${titleOf(c)}${c.meta?`<div class="from">${I.branch}<span>${esc(c.meta)}</span></div>`:''}${notHere(c)}`)}${unsafeHTML(brief(c))}${threadTpl(c)}${unsafeHTML(todos(last(c),progOut(c)))}${unsafeHTML(artChips(c))}${unsafeHTML(zones(c))}${unsafeHTML(bringBox(c))}${unsafeHTML(errBox(c))}${foot(c)}<i class="rsz" title="Kéo để đổi cỡ, bấm đúp để về cỡ thường"></i>`;
export const noteHtml=c=>`<div class="head" style="margin:0 0 6px"><span class="sum" style="color:inherit;opacity:.6;font-size:11px;font-weight:600">GHI CHÚ</span><span class="sp"></span>${headBtns(c)}</div><div class="txt" contenteditable="true">${esc(c.text||'')}</div>`;
export const diffRows=(ls,out=esc)=>ls.map(l=>`<div class="${l.k==='+'?'a':l.k==='-'?'d':''}">${l.k===' '?' ':l.k} ${out(l.t)}</div>`).join('');
