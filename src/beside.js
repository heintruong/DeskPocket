// The cards that stand beside a piece of work and show what came of it: documents, Thành quả (changed files), Tiến độ (marks).
// Here is what they say; putting them on the desk and taking them off (attach, pin, autoPin) is in src/app.js.
import { cards, alive, nameOf, cardOf } from './state.js';
import { stateOf } from './life.js';
import { I, esc, chip } from './ui.js';
import { md, reveal } from './md.js';
import { frameDoc } from './artifact.js';
import { worth } from './marks.js';
import { attsTpl } from './att-view.js';
import { html } from './vendor/lit-html/lit-html.js';
import { unsafeHTML } from './vendor/lit-html/directives/unsafe-html.js';

// what the agent made (desk.attach): one chip each, opens the viewer in the expanded card
export const AICON={md:I.doc,html:I.web,diff:I.doc},AKIND={md:'Tài liệu',html:'HTML',diff:'Thành quả'};
export const artChips=c=>c.artifacts?.length||c.changes?.length?`<div class="arts">${(c.artifacts||[]).map(a=>`<button class="art" data-act="art" data-a="${esc(a.id)}" title="${esc(a.path||a.title)}">${AICON[a.kind]}<span>${esc(a.title)}</span>${a.versions.length>1?`<small>v${a.versions.length}</small>`:''}</button>`).join('')}${c.changes?.length?`<button class="art" data-act="art" data-a="changes">${I.doc}<span>Thành quả</span><small>${c.changes.length} file</small></button>`:''}</div>`:'';
// a card's artifact by id; 'changes' is the files a card changed, shown in the same viewer (no versions)
export const artOf=(c,id)=>id==='progress'?worked(c)&&{id,kind:'progress',title:nameOf(c),versions:[{content:''}]}:id==='changes'?c?.changes?.length&&{id,kind:'diff',title:c.title||'Kết quả',path:`${c.changes.length} file`,changes:c.changes,versions:[{content:''}]}:c?.artifacts?.find(a=>a.id===id);
export const docArt=d=>artOf(cards.get(d.src),d.art);
// changed files: [{path, from?, status, lines, add?, del?}] (docs/UI-SPEC.md §2)
const FST={modified:['M','Sửa'],added:['A','Thêm'],deleted:['D','Xóa'],renamed:['R','Đổi tên']};
const fAdd=f=>f.add??f.lines?.filter(l=>l.k==='+').length??0,fDel=f=>f.del??f.lines?.filter(l=>l.k==='-').length??0;
export const fStat=f=>{const [k,t]=FST[f.status]||FST.modified;return `<span class="fst ${f.status||'modified'}" title="${t}">${k}</span>`};
export const fPath=f=>f.from?`${esc(f.from)} → ${esc(f.path)}`:esc(f.path);
const NOLINES={lon:['file lớn','File quá lớn để so từng dòng.'],nhiphan:['nhị phân','File nhị phân, không so từng dòng được.'],bash:['qua lệnh','Đổi qua lệnh, không có bản cũ để so.']};
export const noLines=f=>f.lines?.length?null:NOLINES[f.hidden||f.via]; // why a changed file has no diff to show
export const fNums=f=>noLines(f)?`<small>${noLines(f)[0]}</small>`:f.status==='renamed'&&!f.lines?.length?'':`<span class="add">+${fAdd(f)}</span><span class="del">−${fDel(f)}</span>`; // a pure rename has no numbers to show
// An agent's HTML runs in src/frame.html (its own origin and CSP, never the desk's): the frame asks for its document once it is up.
export const frame=(cls,a,v)=>`<iframe class="${cls}" sandbox="allow-scripts" title="${esc(a.title)}" src="src/frame.html" data-doc="${esc(frameDoc(v.content))}"${cls==='thumbf'?' tabindex="-1"':''}></iframe>`;
addEventListener('message',e=>{if(e.data!=='dp-frame')return;const f=[...document.querySelectorAll('iframe[data-doc]')].find(f=>f.contentWindow===e.source);f?.contentWindow.postMessage(f.dataset.doc,'*')});

const SOME=8; // files listed on a Thành quả card; the rest are one click away
// Thành quả và Tiến độ không chép lại tên việc: card nguồn ở ngay bên cạnh, tên nằm ở title của đầu card
export function docHtml(c){ // a pinned artifact: always its latest version
 if(c.art==='progress')return progHtml(c);
 const a=docArt(c),v=a?.versions.at(-1),s=cards.get(c.src),said=c.art==='changes'&&s?.changed?.body; // what Claude said in the turn that last changed the files
 return c.art==='changes'?`<div class="head" title="${esc(s?nameOf(s):'Việc đã đóng')}">${chip('id',AKIND.diff)}${a?`<span class="time">${a.changes.length} file</span>`:''}<span class="sp"></span>${a?`<button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button>`:''}<button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  ${said?`<div class="planbox md docbox said">${md(said)}</div>`:''}
  ${a?`<div class="flist">${a.changes.slice(0,SOME).map(f=>`<div>${fStat(f)}<code title="${fPath(f)}">${fPath(f)}</code><span class="sp"></span>${fNums(f)}</div>`).join('')}${a.changes.length>SOME?`<button class="art" data-act="expand">và ${a.changes.length-SOME} file nữa</button>`:''}</div>`:'<div class="sum">Không còn thay đổi nào: các file đã về như trước khi card này sửa.</div>'}`
  :a?`<div class="head">${chip('id',AKIND[a.kind])}${a.versions.length>1?`<span class="time">v${a.versions.length}</span>`:''}<span class="sp"></span><button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button><button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  <div class="title">${AICON[a.kind]}${esc(a.title)}</div>${a.path&&a.path!==a.title?`<div class="fold">${esc(a.path)}</div>`:''}
  ${a.kind==='md'?`<div class="planbox md docbox">${md(v.content)}</div>`:`<div class="thumb">${frame('thumbf',a,v)}</div>`}`:'';
}
/* ===== Tiến độ: what happened to a piece of work, one line each (docs/UI-SPEC.md §2). The desk notes most of it by itself; Claude adds
   what the desk cannot see (desk.mark). Claude's own lines have a hollow dot, so its words never pass for something the desk saw. ===== */
const MK={ask:'peri',you:'butter',todo:'mint',files:'peach',doc:'peri',done:'mint',bad:'rose',claude:'peri'};
export const worked=c=>worth(c?.marks);
export const mark=(c,add,...a)=>{if(alive(c)&&c.type==='work')add(c.marks??=[],...a)}; // add: one of the functions of src/marks.js
const hhmm=t=>new Date(t).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
function progHtml(c){
 const s=cards.get(c.src),ms=s?.marks||[],busy=s&&stateOf(s.status).busy;
 return `<div class="head" title="${esc(s?nameOf(s):'Việc đã đóng')}">${chip('id','Tiến độ')}<span class="time">${ms.length} mốc</span><span class="sp"></span><button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  <div class="marksw"><div class="marks">${ms.map((m,i,l)=>`<div class="mk${m.k==='claude'?' ai':''}${i===l.length-1&&!busy?' cur':''}" style="--c:var(--${MK[m.k]})" title="${m.k==='claude'?'Claude ghi: ':''}${esc(m.t)}"><i></i><span>${reveal(m.t)}</span><time>${hhmm(m.at)}</time></div>`).join('')}${
   busy?`<div class="mk cur now" style="--c:var(--${stateOf(s.status).color})"><i></i><span>${esc(s.decide?'Đang chờ bạn…':s.busy||busy)}</span></div>`:''}</div></div>`;
}
// a long list scrolls in its box and follows the newest mark until you scroll up; "⋯" at an edge says there is more that way
export const markEdges=m=>{const w=m.parentElement;w.classList.toggle('up',m.scrollTop>2);w.classList.toggle('down',m.scrollHeight-m.scrollTop-m.clientHeight>2)};
document.addEventListener('scroll',e=>{const m=e.target;if(!m.matches?.('.marks'))return;const c=cardOf(m);if(c){c.mfree=m.scrollHeight-m.scrollTop-m.clientHeight>24;c.mtop=m.scrollTop}markEdges(m)},true);

// A pinned document takes what you type: it goes to the card that made it, saying which document you mean (onPrompt).
// Thành quả and Tiến độ have no box: typing there would add nothing to typing on the card itself.
export const docAsk=c=>c.type==='doc'&&!['changes','progress'].includes(c.art);
export const docFoot=c=>html`${attsTpl(c.atts,true)}<div class="promptbox"><textarea class="prompt" rows="1" aria-label="Nhắn cho Claude về tài liệu này" placeholder="Hỏi hoặc nhờ sửa tài liệu này…"></textarea><button class="ico clip" data-act="clip" title="Đính kèm ảnh, PDF hoặc file chữ (kéo thả, dán cũng được)" aria-label="Đính kèm file">${unsafeHTML(I.clip)}</button><button class="send" data-act="send" aria-label="Gửi">${unsafeHTML(I.send)}</button></div>`;
