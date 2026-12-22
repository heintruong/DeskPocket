// DeskPocket canvas: cards, edges, camera, characters. It knows nothing about Claude:
// a backend (src/bridge.js, or src/mock.js with ?mock) drives it through the `desk` API below. See docs/UI-SPEC.md.
import { settings, set, apply, onChange, sound, roster, pack, charAt } from './look.js';
import { life, STATES, stateOf } from './life.js';
import './themes/clean.js';
import { mount } from './sprite.js';
import { initPanel, togglePanel } from './panel.js';
import { md, reveal } from './md.js';
import { KINDS, lineDiff, frameDoc } from './artifact.js';
import { CFG, label, modeTitle, cfgMenu, initTopBar, attachInput, folderMenu, folderName } from './controls.js';
import { render as paint, html, nothing } from './vendor/lit-html/lit-html.js';
import { unsafeHTML } from './vendor/lit-html/directives/unsafe-html.js';
apply();
const MOCK=new URLSearchParams(location.search).has('mock');
const {backend}=await import(MOCK?'./mock.js':'./bridge.js');
let conn={connected:true}; // the backend's connection (backend.onStatus); a backend without one is always there

/* ===== icons ===== */
const I={
 plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
 send:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
 close:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
 expand:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
 lock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
 check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
 note:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/></svg>',
 stop:'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
 folder:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
 clip:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/></svg>',
 fit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
 sun:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
 gear:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
 play:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
 pause:'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>',
 prev:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18 6v12L9.5 12zM6 6h2.2v12H6z"/></svg>',
 next:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 6v12l8.5-6zM15.8 6H18v12h-2.2z"/></svg>',
 doc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
 web:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><circle cx="6.5" cy="6.5" r=".6" fill="currentColor"/></svg>',
 back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
 moon:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
};
const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const NS='http://www.w3.org/2000/svg';
const board=$('#board'),world=$('#world'),edgesSvg=$('#edges');

/* ===== chibi (sprite from the active character pack, assets/characters/; editable in settings) ===== */
function setChibi(c,state,bubble){
 if(!state){if(c.chibi){c.chibi.el.remove();c.chibi=null}return}
 if(state==='idle'&&!c.chibi)return; // idle calms a character that is there, never adds one
 if(!c.chibi){const el=document.createElement('div');el.className='chibi';const h=mount(()=>({pack:pack(),char:charAt(c.charSlot)}));
  const b=document.createElement('div');b.className='bubble';el.append(h.cv,b);c.el.appendChild(el);c.chibi={el,h,b}}
 c.chibi.el.dataset.s=state;c.chibi.h.set(state);
 const b=c.chibi.b;
 if(bubble){if(b.textContent!==bubble){b.textContent=bubble;b.style.animation='none';b.offsetWidth;b.style.animation=''}b.style.display=''}else b.style.display='none';
}

/* ===== camera ===== */
const cam={x:0,y:0,k:1};
function applyCam(anim){
 world.classList.toggle('anim',!!anim);board.classList.toggle('anim',!!anim);
 world.style.transform=`translate(${cam.x}px,${cam.y}px) scale(${cam.k})`;
 board.style.backgroundPosition=`${cam.x}px ${cam.y}px`;
 const gs=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--grid-size'))||24;
 board.style.backgroundSize=`${gs*cam.k}px ${gs*cam.k}px`;
 $('#zoomlbl').textContent=Math.round(cam.k*100)+'%';
}
const toWorld=(sx,sy)=>({x:(sx-cam.x)/cam.k,y:(sy-cam.y)/cam.k});
// pan (and zoom out if needed) so every card in `list` is on screen
function ensureVisible(...list){requestAnimationFrame(()=>{
 list=list.filter(alive);if(!list.length)return;
 const a=Math.min(...list.map(c=>c.x)),b=Math.min(...list.map(c=>c.y))-50;
 const r=Math.max(...list.map(c=>c.x+c.el.offsetWidth)),d=Math.max(...list.map(c=>c.y+c.el.offsetHeight));
 const W=board.clientWidth,H=board.clientHeight,k=Math.max(.35,Math.min(cam.k,(W-80)/(r-a),(H-150)/(d-b)));
 cam.x+=a*cam.k-a*k;cam.y+=b*cam.k-b*k;cam.k=k; // zoom about the box corner
 const l=a*k+cam.x,t=b*k+cam.y,w=(r-a)*k,h=(d-b)*k;let dx=0,dy=0;
 if(l+w>W-40)dx=W-40-(l+w); if(l+dx<40)dx=40-l;
 if(t+h>H-90)dy=H-90-(t+h); if(t+dy<20)dy=20-t;
 cam.x+=dx;cam.y+=dy;applyCam(true);
})}
function fitView(){
 if(!cards.size)return;let a=1e9,b=1e9,c=-1e9,d=-1e9;
 for(const k of cards.values()){a=Math.min(a,k.x);b=Math.min(b,k.y-50);c=Math.max(c,k.x+k.el.offsetWidth);d=Math.max(d,k.y+k.el.offsetHeight)}
 const W=board.clientWidth,H=board.clientHeight-80;
 cam.k=Math.min(1.1,Math.max(.35,Math.min((W-120)/(c-a),(H-80)/(d-b))));
 cam.x=(W-(c-a)*cam.k)/2-a*cam.k;cam.y=(H-(d-b)*cam.k)/2-b*cam.k+10;applyCam(true);
}

/* ===== cards ===== */
const cards=new Map();let seq=0;
function addCard(o){
 const par=cards.get(o.parent);
 // a card made by hand starts from the top bar; a card made from another one copies that card's settings (docs/UI-SPEC.md §4)
 const c=Object.assign({id:'c'+(++seq),events:[],logs:[],status:'todo',charSlot:0},o);
 c.cfg={...(o.cfg??par?.cfg??settings.claude)};c.baseModel=par?par.cfg.model:settings.claude.model;
 c.el=document.createElement('div');c.el.className=`card ${c.type}`;c.el.dataset.id=c.id;
 c.inner=document.createElement('div');c.el.appendChild(c.inner);
 world.appendChild(c.el);cards.set(c.id,c);$('#empty').classList.add('gone'); // the desk has work on it now
 if(par?.status==='error')render(par); // no Thử lại once it has a child
 render(c);place(c);
 life.appear(c.el,{silent:c.silent});
 if(!c.quiet)ensureVisible(c);return c;
}
function place(c){c.el.style.left=c.x+'px';c.el.style.top=c.y+'px'}
const kids=c=>[...cards.values()].filter(k=>k.parent===c.id);
function spawnChild(p,o){
 const ks=kids(p);const y=ks.length?Math.max(...ks.map(k=>subBottom(k)))+GAP:p.y;
 // children of a root take the next roster slot (2, 3, 4, then wrap); deeper cards keep their parent's slot
 const charSlot=o.charSlot??(p.type==='root'?(ks.length+1)%roster().length:p.charSlot);
 return addCard({...o,parent:p.id,x:p.x+p.el.offsetWidth+110,y,charSlot});
}
function subBottom(c){return Math.max(c.y+c.el.offsetHeight,...kids(c).map(subBottom))}
function shift(c,dy){c.y+=dy;place(c);kids(c).forEach(k=>shift(k,dy))}
const GAP=76; // vertical space between sibling cards: leaves room for the character sitting on the lower card
function settle(){ // push siblings (with their subtrees) down so nothing overlaps
 for(const p of cards.values()){const ks=kids(p).sort((a,b)=>a.y-b.y);
  for(let i=1;i<ks.length;i++){const need=subBottom(ks[i-1])+GAP-ks[i].y;if(need>0)shift(ks[i],need)}}
}
const alive=c=>cards.has(c.id);
const chip=(cls,t)=>`<span class="chip ${cls}">${t}</span>`;
// who a task is assigned to; color is a token name ('peri'), anything else gets no color
const who=a=>`<span class="av"${/^[a-z-]+$/.test(a.color??'')?` style="--c:var(--${a.color})"`:''}>${esc(a.name[0])}</span>${esc(a.name)}`;
// chip in a state's colors; label defaults to the state's own (src/life.js)
const stChip=(id,t)=>{const s=stateOf(id);return `<span class="chip st ${s.id}" style="--c:var(--${s.color});--ct:var(--${s.color}-t)">${t??s.label}</span>`};
const WORKS=['root','task','report','reply']; // cards Claude works on: they get a prompt box, settings and Stop
// Thử lại: the backend can say so itself (c.retry); otherwise not once work went on in a child card, whose session it would change
const canRetry=c=>c.retry??!kids(c).some(k=>k.type!=='doc');
const errBox=c=>c.status==='error'&&!c.locked?`<div class="errbox"><span>${esc(c.error||'Có lỗi xảy ra')}</span>${canRetry(c)?'<button class="btn" data-act="retry">Thử lại</button>':''}</div>`:'';
// the prompt box's string changes only with the card's own state and settings: a rebuilt box would lose the text being typed
function foot(c,ph){
 if(c.locked)return `<div class="locked-l">${I.lock}Chỉ đọc · đã tiếp tục ở card sau</div>`;
 const st=stateOf(c.status);
 if(st.busy)return `<div class="promptbox busy"><span class="dots"><i></i><i></i><i></i></span><span class="bt">${esc(c.decide?'Đang chờ bạn…':c.busy||st.busy)}</span><button class="stop" data-act="stop" title="Dừng">${I.stop}Dừng</button></div>`;
 const own=c.cfg.model!==c.baseModel;
 return `<div class="promptbox"><button class="mchip${own?' own':''}" data-act="cfg" title="${modeTitle('Model, chế độ, effort của card này',c.cfg.mode)}">${label('model',c.cfg.model)}${c.cfg.mode==='plan'?' · Plan':''}</button><input class="prompt" placeholder="${ph}"><button class="send" data-act="send" aria-label="Gửi">${I.send}</button></div>`;
}
// the folder a root card (and its whole branch) works in; fixed once the question is sent
const folderChip=c=>c.cfg.folder===undefined?'':`<div class="fold" title="${esc(c.cfg.folder??'Không thư mục: Claude chỉ trò chuyện')}">${I.folder}${esc(folderName(c.cfg.folder))}</div>`;
const headBtns=(c,closable=true)=>`<span class="sp"></span>${WORKS.includes(c.type)?`<button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button>`:''}${closable&&!c.locked?`<button class="ico" data-act="close" title="Đóng">${I.close}</button>`:''}`;
const logLine=l=>`<div class="ll ${l[0]==='✓'?'ok':l[0]==='✕'?'bad':''}">${reveal(l)}</div>`;
const lastUser=c=>c.events.filter(e=>e.k==='user').at(-1);
const lastNote=c=>{const l=c.logs.at(-1);return l&&(l[0]==='✕'||l[0]==='✓')?`<div class="log">${logLine(l)}</div>`:''}; // e.g. "✕ Đã dừng" on a card that hides its log when idle
function todos(c){
 const t=c.todos||[];if(!t.length)return '';const n=t.filter(x=>x.done).length;
 if(n===t.length)return `<div class="todos all">${I.check}${n}/${n} việc</div>`;
 return `<div class="todos">${t.map(x=>`<div class="td${x.done?' ok':''}"><span class="s">${x.done?I.check:''}</span>${esc(x.t)}</div>`).join('')}</div>`;
}
const planBtns=`<button class="btn pri" data-act="approve" data-mode="edits">Duyệt · tự nhận sửa file</button><button class="btn" data-act="approve" data-mode="ask">Duyệt · hỏi từng lần</button>`;
// A permission request, the same on the card, in the strip and in the history: a verb that fits the tool, then exactly what it will do.
// d = {tool, command, change?} (docs/UI-SPEC.md §5); reveal() spells out characters that would not show.
const VERB={Bash:'chạy lệnh',Write:'ghi file',Edit:'sửa file',NotebookEdit:'sửa notebook',Read:'đọc file',WebFetch:'mở trang web',WebSearch:'tìm trên web'};
const CELL={insert:'thêm ô vào notebook',delete:'xóa ô trong notebook'};
const cutNote=v=>v?.more?`<div class="cut">Còn ${v.more} dòng không hiện hết ở đây</div>`:'';
// What is below the fold gets approved too, so a box that overflows says so, right above the buttons. Only the real layout knows:
// the note starts visible and is hidden once every box is measured to show all of its text. The observer runs again whenever a box
// or its text changes size (first paint, window, browser zoom, late font, a panel that opens); no size yet means not measured.
const fits=b=>b.clientHeight>0&&b.scrollHeight<=b.clientHeight&&b.scrollWidth<=b.clientWidth;
const fitNote=p=>{const n=p?.querySelector('.fold-note');if(n)n.hidden=[...p.querySelectorAll('.ask')].every(fits)};
const sizes=new ResizeObserver(es=>new Set(es.map(e=>e.target.closest('.perm'))).forEach(fitNote));
const watchPerm=root=>root.querySelectorAll('.perm:not([data-seen])').forEach(p=>{p.dataset.seen=1;p.querySelectorAll('.ask,.ask>*').forEach(b=>sizes.observe(b))});
function permBody(d){
 const h=d.change,verb=h?.over?'ghi đè file':CELL[h?.mode]??VERB[d.tool]??'dùng công cụ';
 const top=`<div class="sum">Claude muốn ${verb}:</div><code class="cmd ask"><span>${reveal(d.command)}</span></code>`;
 const all=b=>`<div class="perm">${b}<div class="cut fold-note">Khung trên còn phần chưa hiện: cuộn trong khung để xem hết.</div></div>`;
 if(!h)return all(top);
 const rows=(k,v)=>v?.text?v.text.split('\n').map(t=>({k,t})):[];
 const block=ls=>ls.length?`<div class="diff ask"><div>${diffRows(ls,reveal)}</div></div>`:'';
 // a cut side would make a false diff: then the old text and the new one are shown apart, each with its own note
 const body=h.old?.more||h.new.more?block(rows('-',h.old))+cutNote(h.old)+block(rows('+',h.new))+cutNote(h.new)
  :block(rows('-',h.old).length&&rows('+',h.new).length?lineDiff(h.old.text,h.new.text):[...rows('-',h.old),...rows('+',h.new)]);
 return all(top+(h.outside?`<div class="cut">Nằm ngoài thư mục làm việc: <span class="ltr">${reveal(h.outside)}</span></div>`:'')+(h.cell?`<div class="sum">Ô ${reveal(h.cell)}</div>`:'')
  +(h.all?'<div class="sum">Thay mọi chỗ khớp trong file</div>':'')+(body||(h.mode==='delete'?'':'<div class="sum">Nội dung trống</div>')));
}
// what waits on the user, what runs in steps, what Claude suggests next: all on the card itself (docs/UI-SPEC.md §3)
function decideBox(c){
 const d=c.decide;if(!d)return '';
 if(d.kind==='perm')return `<div class="decide"><div class="dh">${stChip('wait','Xin quyền')}${chip('id',esc(d.tool))}</div>
  ${permBody(d)}
  <div class="btns"><button class="btn pri" data-act="allow">Cho phép</button><button class="btn danger" data-act="deny">Từ chối</button></div></div>`;
 if(d.kind==='choice')return `<div class="decide"><div class="dq">${esc(d.question)}</div>
  <div class="opts">${d.options.map((o,i)=>`<button class="opt${d.sel?.has(i)?' on':''}" data-act="pick" data-i="${i}"><b>${esc(o.label)}</b>${o.hint?`<small>${esc(o.hint)}</small>`:''}</button>`).join('')}</div>
  <div class="other"><input class="other-in" placeholder="Khác… (gõ rồi Enter)">${d.multi?`<button class="btn pri" data-act="pickgo" ${d.sel?.size?'':'disabled'}>Gửi</button>`:''}</div></div>`;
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
 const n=c.next;if(!n?.actions?.length||c.locked||stateOf(c.status).busy)return '';
 return `<div class="next">${n.ask?`<div class="nq">${esc(n.ask)}</div>`:''}<div class="btns wrap">${n.actions.map((a,i)=>`<button class="btn${i?'':' pri'}" data-act="next" data-i="${i}">${esc(a.label)}</button>`).join('')}</div></div>`;
}
const zones=c=>decideBox(c)+runBox(c)+nextBox(c);
// what the agent made (desk.attach): one chip each, opens the viewer in the expanded card
const AICON={md:I.doc,html:I.web,diff:I.doc},AKIND={md:'Tài liệu',html:'HTML',diff:'Thay đổi'};
const artChips=c=>c.artifacts?.length?`<div class="arts">${c.artifacts.map(a=>`<button class="art" data-act="art" data-a="${esc(a.id)}" title="${esc(a.path||a.title)}">${AICON[a.kind]}<span>${esc(a.title)}</span>${a.versions.length>1?`<small>v${a.versions.length}</small>`:''}</button>`).join('')}</div>`:'';
// a card's artifact by id; 'changes' is a report's changed files, shown in the same viewer (no versions)
const artOf=(c,id)=>id==='changes'?c?.changes?.length&&{id,kind:'diff',title:c.title||'Kết quả',path:`${c.changes.length} file`,changes:c.changes,versions:[{content:''}]}:c?.artifacts?.find(a=>a.id===id);
const docArt=d=>artOf(cards.get(d.src),d.art);
// a report's changed files: [{path, from?, status, lines, add?, del?}] (docs/UI-SPEC.md §2)
const FST={modified:['M','Sửa'],added:['A','Thêm'],deleted:['D','Xóa'],renamed:['R','Đổi tên']};
const fAdd=f=>f.add??f.lines?.filter(l=>l.k==='+').length??0,fDel=f=>f.del??f.lines?.filter(l=>l.k==='-').length??0;
const fStat=f=>{const [k,t]=FST[f.status]||FST.modified;return `<span class="fst ${f.status||'modified'}" title="${t}">${k}</span>`};
const fPath=f=>f.from?`${esc(f.from)} → ${esc(f.path)}`:esc(f.path);
const fNums=f=>f.status==='renamed'&&!f.lines?.length?'':`<span class="add">+${fAdd(f)}</span><span class="del">−${fDel(f)}</span>`; // a pure rename has no numbers to show
// An agent's HTML runs in src/frame.html (its own origin and CSP, never the desk's): the frame asks for its document once it is up.
const frame=(cls,a,v)=>`<iframe class="${cls}" sandbox="allow-scripts" title="${esc(a.title)}" src="src/frame.html" data-doc="${esc(frameDoc(v.content))}"${cls==='thumbf'?' tabindex="-1"':''}></iframe>`;
addEventListener('message',e=>{if(e.data!=='dp-frame')return;const f=[...document.querySelectorAll('iframe[data-doc]')].find(f=>f.contentWindow===e.source);f?.contentWindow.postMessage(f.dataset.doc,'*')});
// cards whose "done" is news to you: the "Mới xong" pile of the strip. Cleared when you open, type into or jump to the card.
const NEWS=['reply','report']; // a root's news is the cards it opens, already on the desk
// The card's regions are lit parts: a region whose string did not change keeps its DOM (focus, typed text, iframes).
// The old string helpers escape themselves, so they go in through unsafeHTML; the streaming text is a plain lit text binding.
const syncSend=el=>el.querySelectorAll('.send').forEach(b=>b.disabled=!conn.connected); // by hand, not in the string
function render(c){
 if(c.status!==c.was){if(c.status==='done')c.fresh=NEWS.includes(c.type);else c.fresh=false;c.was=c.status}
 drawAgenda();refreshModal(c);
 c.el.dataset.status=c.status;c.el.classList.toggle('locked',!!c.locked);life.state(c.el,c.status);
 const busy=!!stateOf(c.status).busy;
 let hd='',bd='',bd2='',ac=artChips(c)+zones(c),ft='',sm=nothing; // head, body (around the stream), actions, foot
 if(c.type==='root'){
  const last=lastUser(c),rev=c.revisions?.at(-1); // the original question always stays on top
  hd=`<div class="head">${chip('rootc','Câu hỏi gốc')}<span class="time">vừa xong</span>${headBtns(c)}</div>`;
  bd=`<div class="qtext">${esc(c.text)}</div>
  ${folderChip(c)}
  ${last?`<div class="ubub">${esc(last.t)}</div>`:''}
  <div class="meta"><span class="av" style="--c:var(--peri)">B</span>Bạn<span class="sp"></span>${c.count!=null&&c.status==='done'?`${c.count} task${rev?.added?` <b class="added">+${rev.added}</b>`:''}`:esc(c.meta||'')}</div>
  ${busy&&c.logs.length?`<div class="log">${c.logs.slice(-6).map(logLine).join('')}</div>`:c.count==null?lastNote(c):''}`;
  ft=foot(c,'Hỏi thêm từ câu gốc…');
 }else if(c.type==='reply'){
  const last=lastUser(c),tools=c.logs.filter(l=>l[0]==='›').length;
  if(c.stream)sm=html`<div class="stream">${c.stream}</div>`; // the answer as it comes (or what came before a stop), instead of the summary
  hd=`<div class="head">${stChip(c.status)}${c.cfg.model!==c.baseModel?chip('id',label('model',c.cfg.model)):''}${headBtns(c)}</div>`;
  bd=`${c.title?`<div class="title">${esc(c.title)}</div>`:''}${c.summary&&sm===nothing?`<div class="sum">${esc(c.summary)}</div>`:''}`;
  bd2=`${todos(c)}
  ${busy&&c.logs.length?`<div class="log">${c.logs.slice(-6).map(logLine).join('')}</div>`:`${lastNote(c)}${tools?`<div class="meta">${chip('id',`🔧 ${tools} tool`)}</div>`:''}`}
  ${last?`<div class="ubub">${esc(last.t)}</div>`:''}`;
  ft=foot(c,'Hỏi tiếp…');
 }else if(c.type==='task'){
  const last=lastUser(c);
  hd=`<div class="head">${c.ref?chip('id',esc(c.ref)):''}${stChip(c.status)}${headBtns(c)}</div>`;
  bd=`<div class="title">${esc(c.title)}</div><div class="sum">${esc(c.summary)}</div>
  ${last?`<div class="ubub">${esc(last.t)}</div>`:''}
  ${todos(c)}${c.logs.length?`<div class="log">${c.logs.slice(-6).map(logLine).join('')}</div>`:''}
  ${c.assignee||c.file?`<div class="meta">${c.assignee?who(c.assignee):''}<span class="sp"></span>${c.file?`<code>${esc(c.file)}</code>`:''}</div>`:''}`;
  ft=foot(c,'Nhờ Claude làm task này…');
 }else if(c.type==='report'){
  hd=`<div class="head">${c.status==='working'?stChip('working','Đang làm'):stChip(c.status,c.status==='done'?'Ready':undefined)}${headBtns(c)}</div>`;
  bd=`<div class="rt">${I.check}Xong · ${esc(c.title)}</div>
  <div class="stats" style="margin-top:8px"><span class="add">+${c.add}</span><span class="del">−${c.del}</span><span class="sp"></span>${c.files} files changed</div>
  <div class="sum">${esc(c.summary)}</div>
  ${stateOf(c.status).busy?'':lastNote(c)}
  ${(c.revisions||[]).map(r=>`<div class="rev"><b>Revision #${r.n}</b> <span class="sum">· ${esc(r.text)}</span><div class="sum">Đã cập nhật theo yêu cầu (+${r.add} −${r.del}).</div></div>`).join('')}`;
  ft=foot(c,'Sửa thêm, commit hay deploy…');
 }else if(c.type==='doc'){ // a pinned artifact: always its latest version
  const a=docArt(c),v=a?.versions.at(-1);ac='';
  bd=a?.kind==='diff'?`<div class="head">${chip('id',AKIND.diff)}<span class="sp"></span><button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button><button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  <div class="title">${esc(cards.get(c.src)?.title||'Kết quả')}</div><div class="flist">${a.changes.map(f=>`<div>${fStat(f)}<code>${fPath(f)}</code><span class="sp"></span>${fNums(f)}</div>`).join('')}</div>`
  :a?`<div class="head">${chip('id',AKIND[a.kind])}${a.versions.length>1?`<span class="time">v${a.versions.length}</span>`:''}<span class="sp"></span><button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button><button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  <div class="title">${AICON[a.kind]}${esc(a.title)}</div>${a.path?`<div class="fold">${esc(a.path)}</div>`:''}
  ${a.kind==='md'?`<div class="planbox md docbox">${md(v.content)}</div>`:`<div class="thumb">${frame('thumbf',a,v)}</div>`}`:'';
 }else if(c.type==='note'){
  ac='';bd=`<div class="head" style="margin:0 0 6px"><span class="sum" style="color:inherit;opacity:.6;font-size:11px;font-weight:600">GHI CHÚ</span>${headBtns(c)}</div><div class="txt" contenteditable="true">${esc(c.text||'')}</div>`;
 }
 paint(html`${unsafeHTML(hd)}${unsafeHTML(bd)}${sm}${unsafeHTML(bd2)}${unsafeHTML(ac)}${unsafeHTML(ft&&errBox(c))}${unsafeHTML(ft)}`,c.inner);syncSend(c.inner);watchPerm(c.inner);
 const inp=c.inner.querySelector('input.prompt'); // lit keeps the input across renders: wire it once
 if(inp&&!inp.dataset.wired){inp.dataset.wired=1;attachInput(inp,{commands,files:()=>filesIn(c.cfg.folder),onCommand:n=>runCommand(n,c)})}
 relayout();
 if(settings.autoPin&&(c.artifacts?.length||c.changes?.length))requestAnimationFrame(()=>autoPin(c));
}
// settle cards and redraw edges once per frame, however many cards rendered (R9)
let layQ=0;const relayout=()=>{cancelAnimationFrame(layQ);layQ=requestAnimationFrame(()=>{settle();drawEdges()})};
function appendLog(c,l){c.logs.push(l);const g=c.el.querySelector('.log');if(g){g.insertAdjacentHTML('beforeend',logLine(l));while(g.children.length>6)g.firstChild.remove()}else render(c)}
function closeCard(c){
 const all=[];(function walk(x){all.push(x);kids(x).forEach(walk)})(c);
 // the whole branch leaves the desk now (backend sees it gone, decisions resolve); only the picture takes its time
 for(const x of all){x.confirm?.cancel();cards.delete(x.id);selected.delete(x.id);x.decide?.settle(x.decide.cancel);x.el.classList.add('burning');
  const g=edgeEls.get('e-'+x.id);if(g){g.setAttribute('class','eg burning');delete g.dataset.fresh;g.querySelector('path').removeAttribute('pathLength')}}
 backend.close?.(c,desk);
 drawAgenda();if(mcard&&!alive(mcard))closeModal();
 const own=edgeEls.get('e-'+c.id);if(own){own.classList.replace('burning','fading');setTimeout(()=>{own.remove();edgeEls.delete('e-'+c.id)},300)}
 // a card is read-only only because work continued in a child; with no children left it is the last card again
 const p=cards.get(c.parent);if(p?.locked&&!kids(p).length){p.locked=false;render(p)}else if(p?.status==='error')render(p)
 // fuse: the card goes, a spark runs down each edge, the child goes when it is reached (docs/THEMES.md §4)
 const under=x=>all.filter(k=>k.parent===x.id);
 const depth=(function d(x){const ks=under(x);return ks.length?1+Math.max(...ks.map(d)):0})(c);
 const seg=Math.max(150,Math.min(350,2500/Math.max(1,depth)));
 const heard=new Set(),loud=d=>!heard.has(d)&&heard.add(d); // one disappear and one fuse sound per tier
 const burn=(x,d)=>Promise.all([
  life.disappear(x.el,{silent:!loud('d'+d)}).then(()=>x.el.remove()),
  ...under(x).map(async k=>{const g=edgeEls.get('e-'+k.id);if(g){await life.fuse(g,seg,{silent:!loud('f'+d)});g.remove();edgeEls.delete('e-'+k.id)}return burn(k,d+1)}),
 ]);
 burn(c,0);
}

/* ===== edges ===== */
const edgeEls=new Map();
// a path through these points, straight lines with rounded corners
function rounded(p){
 let d=`M${p[0][0]} ${p[0][1]}`;
 for(let i=1;i<p.length-1;i++){
  const [ax,ay]=p[i-1],[bx,by]=p[i],[cx,cy]=p[i+1],r=Math.min(14,Math.hypot(bx-ax,by-ay)/2,Math.hypot(cx-bx,cy-by)/2);
  d+=`L${bx-Math.sign(bx-ax)*r} ${by-Math.sign(by-ay)*r}Q${bx} ${by} ${bx+Math.sign(cx-bx)*r} ${by+Math.sign(cy-by)*r}`;
 }
 return d+`L${p.at(-1)[0]} ${p.at(-1)[1]}`;
}
// parent's right port (x1,y1) → child's left port (x2,y2); top/bot: the child card's edges
function orth(x1,y1,x2,y2,top,bot){
 if(x2-x1>=60){ // the usual case: the child sits to the right
  if(Math.abs(y2-y1)<1)return `M${x1} ${y1}H${x2}`;
  const mx=x1+Math.max(30,(x2-x1)/2);return rounded([[x1,y1],[mx,y1],[mx,y2],[x2,y2]]);
 }
 // the child was dragged left of (or right up to) its parent: leave to the right, pass above or below the child, come in from its left
 const ym=y2>=y1?top-24:bot+24,ax=x1+24,bx=x2-24;
 return rounded([[x1,y1],[ax,y1],[ax,ym],[bx,ym],[bx,y2],[x2,y2]]);
}
function drawEdges(){
 const seen=new Set();
 for(const c of cards.values()){
  const p=cards.get(c.parent);if(!p)continue;const id='e-'+c.id;seen.add(id);
  let g=edgeEls.get(id);
  if(!g){g=document.createElementNS(NS,'g');
   g.innerHTML=`<path id="${id}" class="edge"/><circle class="port" r="4"/><circle class="port" r="4"/><circle class="flow" r="3.5"><animateMotion dur="1.5s" repeatCount="indefinite"><mpath href="#${id}"/></animateMotion></circle>`;
   edgesSvg.appendChild(g);edgeEls.set(id,g);
   g.dataset.fresh=1;g.querySelector('path').setAttribute('pathLength','1');setTimeout(()=>{delete g.dataset.fresh;g.querySelector('path').removeAttribute('pathLength');g.classList.remove('fresh')},560)}
  const x1=p.x+p.el.offsetWidth,y1=p.y+36,x2=c.x,y2=c.y+36;
  g.querySelector('path').setAttribute('d',orth(x1,y1,x2,y2,c.y,c.y+c.el.offsetHeight));
  const [a,b]=g.querySelectorAll('.port');a.setAttribute('cx',x1);a.setAttribute('cy',y1);b.setAttribute('cx',x2);b.setAttribute('cy',y2);
  const cls=['eg'];if(g.dataset.fresh)cls.push('fresh');
  if(stateOf(c.status).flow)cls.push('active');
  if(g.classList.contains('fading'))cls.push('fading');
  g.setAttribute('class',cls.join(' '));
 }
 const keep=g=>g.classList.contains('fading')||g.classList.contains('burning'); // a closing branch removes its own edges
 for(const [id,g] of edgeEls)if(!seen.has(id)&&!keep(g)){g.remove();edgeEls.delete(id)}
}


/* ===== desk API: the only surface a backend may use ===== */
const desk={
 root(data){ // a new question card, placed left of the screen or under what is already on the desk
  let x,y;
  if(!cards.size){const p=toWorld(90,board.clientHeight/2-70);x=p.x;y=p.y}
  else{x=Math.min(...[...cards.values()].map(k=>k.x));y=Math.max(...[...cards.values()].map(subBottom))+120}
  return addCard({type:'root',...data,x,y,charSlot:0});
 },
 child:(parent,data,opts={})=>alive(parent)?spawnChild(parent,{...data,...opts}):null,
 update(c,patch){
  if(!alive(c))return;
  if(patch.status&&patch.status!=='wait')c.decide?.settle(c.decide.cancel); // no longer waiting on you
  Object.assign(c,patch);if(patch.body!=null)c.stream=''; // the final text replaces what streamed
  if(patch.context!=null)setContext(patch.context);render(c);
 },
 stream(c,text){ // text as it comes: drawn at most once per frame
  if(!alive(c))return;c.stream=(c.stream||'')+text;
  if(!c.sq)c.sq=requestAnimationFrame(()=>{c.sq=0;if(alive(c))render(c)});
 },
 log:(c,line)=>alive(c)&&appendLog(c,line),
 mood:(c,state,bubble)=>alive(c)&&setChibi(c,state,bubble),
 celebrate:c=>alive(c)&&life.celebrate(c.el),
 // decisions sit on the card itself; each resolves with the user's answer, or its cancel value when the card closes or stops
 permission:(c,{tool,command,change})=>openDecision(c,'perm',{tool,command,change},false),
 choose:(c,{question,options,multi=false})=>openDecision(c,'choice',{question,options,multi,sel:new Set()},null),
 approve:(c,{plan})=>{if(alive(c))attach(c,{id:'plan',kind:'md',title:'Kế hoạch',content:plan});return openDecision(c,'plan',{plan},{ok:false})}, // a plan is also an artifact: its versions stay
 attach:(c,a)=>alive(c)?attach(c,a):null,
 run(c,{label,steps}){ // steps shown on the card; returns null if the card is gone
  if(!alive(c))return null;c.run={label,steps,step:0,result:null};c.status='working';render(c);
  const ok=()=>alive(c)&&c.run?.label===label;
  return{step:i=>{if(ok()){c.run.step=i;render(c)}},done:r=>{if(ok()){c.run.step=steps.length;c.run.result=r;c.status='done';render(c)}}};
 },
 close:c=>alive(c)&&closeCard(c),
 alive,
 children:kids,
 focus:(...cs)=>ensureVisible(...cs),
};

// something the agent made, on the card that made it; the same id again is a new version of it
let aseq=0;const odd=new Set();
function attach(c,{id,kind,title,content,path}){
 if(!KINDS.includes(kind)){if(!odd.has(kind)){odd.add(kind);console.warn(`[desk.attach] loại "${kind}" chưa có trình xem, bỏ qua`)}return null}
 const list=c.artifacts??=[];let a=id!=null&&list.find(x=>x.id===String(id));
 if(!a)list.push(a={id:String(id??'a'+(++aseq)),kind,title:title||'Không tên',path,versions:[]});
 else Object.assign(a,{kind,title:title||a.title,path:path??a.path});
 if(a.versions.at(-1)?.content!==String(content??''))a.versions.push({content:String(content??''),at:Date.now()});
 render(c);
 const p=cards.get(c.pins?.[a.id]);if(p){render(p);ping(p)}
 return a.id;
}
// setting "Tự ghim sản phẩm": everything a card can pin goes to the desk by itself, once; one you unpin stays off
function autoPin(c){
 if(!settings.autoPin||!alive(c)||c.type==='doc')return;
 const ids=[...(c.artifacts||[]).map(a=>a.id),...(c.changes?.length?['changes']:[])],pins=c.pins??={};
 for(const id of ids)if(!(id in pins))pins[id]=spawnChild(c,{type:'doc',src:c.id,art:id,quiet:true}).id;
}
onChange(()=>cards.forEach(autoPin)); // turning it on pins what is already on the desk
function pin(c,id){ // put an artifact on the desk, next to its card; once only
 if(!artOf(c,id))return;closeModal();
 const had=cards.get(c.pins?.[id]);if(had)return goTo(had);
 (c.pins??={})[id]=spawnChild(c,{type:'doc',src:c.id,art:id}).id;
}
// one open decision per card: the card waits (status 'wait'); an answer puts it back to work, a cancel just resolves
function openDecision(c,kind,data,cancel){
 if(!alive(c))return Promise.resolve(cancel);
 c.decide?.settle(c.decide.cancel);
 sound('wait');
 return new Promise(res=>{
  const d={kind,...data,cancel,done:false,at:performance.now()};
  d.settle=(v,note)=>{if(d.done)return;d.done=true;if(c.decide===d)c.decide=null;res(v);
   if(!alive(c))return;if(note){c.events.push({k:'decide',t:note});c.status='working'}render(c)};
  c.decide=d;c.status='wait';render(c);
  const {sel,...asked}=data;c.events.push({k:'ask',kind,...asked}); // the plan / question / command stays in the card's history
 });
}

/* ===== destroying a card: the character asks, you hold to smash ===== */
const HOLD=900; // ms of holding to destroy
function askClose(c){
 if(c.confirm)return;
 const n=(function count(x){return 1+kids(x).reduce((a,k)=>a+count(k),0)})(c)-1;
 const had=c.chibi?{s:c.chibi.el.dataset.s,b:c.chibi.b.style.display==='none'?null:c.chibi.b.textContent}:null;
 setChibi(c,'panic','Hủy thật hả?!'); // the card's character shows up to ask, even if it wasn't there
 const box=document.createElement('div');box.className='confirm';
 box.innerHTML=`<div class="cq"><b class="q">Hủy card này? </b>Giữ nút để xóa card${n?`, kèm <b>${n}</b> card nối sau`:''}.</div>
  <div class="cb"><button class="btn" data-no>Thôi</button><button class="btn hold" data-hold><i></i><span>Giữ để xóa</span></button></div>`;
 c.el.appendChild(box);
 const btn=box.querySelector('[data-hold]'),fill=btn.querySelector('i'),charge=life.charge(c.el); // the effect style decides how a card under threat looks; life adds the crack sound
 let p=0,holding=false,last=0,raf=0;
 const loop=now=>{
  const dt=Math.min(50,now-last);last=now;
  p=Math.max(0,Math.min(1,p+(holding?dt/HOLD:-dt/260))); // released early → cracks heal
  fill.style.width=p*100+'%';charge.set(p);
  if(p>=1)return finish();
  raf=holding||p?requestAnimationFrame(loop):0;
 };
 const start=()=>{if(holding)return;holding=true;setChibi(c,'panic','á á á!');last=performance.now();if(!raf)raf=requestAnimationFrame(loop)};
 const stop=()=>{if(!holding)return;holding=false;if(p<1)setChibi(c,'panic','phù… suýt nữa')};
 const cleanup=final=>{cancelAnimationFrame(raf);charge.end(!!final);box.remove();c.confirm=null;
  document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',onEsc)};
 const cancel=()=>{cleanup();if(alive(c))had?setChibi(c,had.s,had.b):setChibi(c,null)};
 const finish=()=>{cleanup(true);closeCard(c)};
 const outside=e=>{if(!box.contains(e.target))cancel()};
 const onEsc=e=>{if(e.key==='Escape')cancel()};
 btn.addEventListener('pointerdown',e=>{e.preventDefault();try{btn.setPointerCapture(e.pointerId)}catch{}start()});
 for(const ev of ['pointerup','pointercancel','lostpointercapture'])btn.addEventListener(ev,stop);
 btn.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();start()}});
 btn.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter')stop()});
 box.querySelector('[data-no]').onclick=cancel;
 setTimeout(()=>{document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',onEsc)});
 c.confirm={cancel};btn.focus();
}

/* user typed into a card: record it, apply the read-only rule, hand it to the backend */
function onPrompt(c,text){
 if(!alive(c)||c.locked||stateOf(c.status).busy||blocked(c))return;
 const inp=c.el.querySelector('input.prompt');if(inp)inp.value=''; // lit keeps the input element: empty it by hand
 c.fresh=false;sound('send');c.events.push({k:'user',t:text,at:c.logs.length}); // at: where this turn starts in the log
 c.next=null;c.run=null; // a new turn: the old suggestions and steps are done with (a turn that failed stays failed)
 if(c.stream){c.body=c.stream;c.stream=''} // what came before a stop stays as the answer; the new turn streams clean
 const p=cards.get(c.parent);
 if(p&&p.type!=='root'&&!p.locked){p.locked=true;render(p);setChibi(p,null)} // continuing here freezes the previous card
 render(c);
 backend.prompt(c,text,desk,cfgOf(c,text));
}
const cfgOf=(c,text='',images=[])=>({...c.cfg,files:text.match(/@[^\s@]+/gu)||[],images});

/* ===== interactions ===== */
const cardOf=el=>cards.get(el.closest('.card')?.dataset.id);
const ACT={
 send:(c,b)=>{const i=b.closest('.card').querySelector('input.prompt');const v=i.value.trim();if(v)onPrompt(c,v)},
 close:c=>c.type==='doc'?closeCard(c):askClose(c), // user ✕ asks first (a pinned artifact runs nothing: it just goes); desk.close (backend) does not
 art:(c,b)=>openModal(c,b.dataset.a),
 expand:c=>openModal(c),
 allow:c=>c.decide?.settle(true,`Bạn đã cho phép: ${c.decide.command}`),
 deny:c=>c.decide?.settle(false,`Bạn đã từ chối: ${c.decide.command}`),
 pick:(c,b)=>{const d=c.decide,i=+b.dataset.i;if(!d)return;
  if(!d.multi)return d.settle(d.options[i].label,`Bạn chọn: ${d.options[i].label}`);
  d.sel.has(i)?d.sel.delete(i):d.sel.add(i);render(c)},
 pickgo:c=>{const d=c.decide;if(!d?.sel.size)return;const v=[...d.sel].map(i=>d.options[i].label);d.settle(v,`Bạn chọn: ${v.join(', ')}`)},
 approve:(c,b)=>{const m=b.dataset.mode;c.cfg.mode=m;c.decide?.settle({ok:true,mode:m},`Bạn đã duyệt kế hoạch · ${label('mode',m)}`)},
 planedit:c=>{if(!c.decide)return;c.decide.editing=true;render(c);c.el.querySelector('input.pnote')?.focus()},
 next:(c,b)=>{const a=c.next?.actions[+b.dataset.i];if(a)onPrompt(c,a.prompt??a.label)},
 stop:c=>{c.decide?.settle(c.decide.cancel);backend.stop?.(c,desk)},
 retry:c=>{if(blocked(c))return;c.stream='';backend.retry?.(c,desk,cfgOf(c))}, // the same turn again: its partial text goes
 cfg:(c,b)=>cfgMenu(b,c.cfg,p=>{Object.assign(c.cfg,p);render(c)}),
};
// Every button goes through here. A double-click must not answer the next decision, which opens right under the pointer:
// a repeated click does nothing, and a decision takes no answer until you had time to see it. Saying no, Stop and ✕ need no such wait.
const SEE=500,ANSWER=['allow','pick','pickgo','approve'];let answered=-SEE;
function act(c,b,e){
 const a=b.dataset.act,d=c.decide;
 if(e.detail>1||ANSWER.includes(a)&&performance.now()-Math.max(answered,d?.at??0)<SEE)return;
 if(a==='next'||a==='stop')closeModal(); // a new turn starts: watch it on the desk
 ACT[a]?.(c,b);
 if(d&&c.decide!==d)answered=performance.now();
}
document.addEventListener('keydown',e=>{if(e.repeat&&e.key==='Enter'&&e.target.closest?.('[data-act]'))e.preventDefault()},true); // Enter held down is one click
world.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;const c=cardOf(b);if(c)act(c,b,e)});
world.addEventListener('keydown',e=>{
 if(e.key!=='Enter'||e.isComposing)return;const t=e.target,v=t.value?.trim(),c=cardOf(t);if(!v||!c)return;
 if(t.matches('input.prompt'))onPrompt(c,v);else zoneKey(t,c,v);
});
function zoneKey(t,c,v){ // Enter in a decision's text box, on the card or in the expanded panel
 if(t.matches('input.other-in'))c.decide?.settle(v,`Bạn trả lời: ${v}`);
 else if(t.matches('input.pnote'))c.decide?.settle({ok:false,note:v},`Bạn góp ý kế hoạch: ${v}`);
}
world.addEventListener('input',e=>{if(e.target.matches('.txt')){const c=cardOf(e.target);c.text=e.target.innerText;requestAnimationFrame(drawEdges)}});
board.addEventListener('mouseover',e=>hilite(cardOf(e.target)));
function hilite(c){ // light up the branch root→card, dim the rest
 const path=new Set();for(let x=c;x;x=cards.get(x.parent))path.add(x.id);
 if(c)(function down(x){kids(x).forEach(k=>{path.add(k.id);down(k)})})(c);
 for(const [id,g] of edgeEls)g.classList.toggle('dim',!!c&&!path.has(id.slice(2)));
}

/* pan / drag */
const capture=e=>{try{board.setPointerCapture(e.pointerId)}catch{}}; // synthetic events have no pointer to capture
let drag=null;
// selection: ⌘/Ctrl + click toggles a card, Shift + drag on the empty desk draws a box; dragging a selected card moves them all
const selected=new Set(),marquee=$('#marquee');
function select(ids){selected.clear();ids.forEach(i=>selected.add(i));for(const c of cards.values())c.el.classList.toggle('selected',selected.has(c.id))}
board.addEventListener('pointerdown',e=>{
 if(e.button!==0)return;
 const cardEl=e.target.closest('.card');
 if(cardEl){if(e.target.closest('input,textarea,button,select,a,[contenteditable],.planbox,.decide .cmd,.decide .diff'))return;
  const c=cardOf(cardEl);if(!c)return;
  if(e.metaKey||e.ctrlKey){selected.has(c.id)?selected.delete(c.id):selected.add(c.id);cardEl.classList.toggle('selected',selected.has(c.id));return}
  if(!selected.has(c.id))select([]);
  const group=selected.size?[...selected].map(id=>cards.get(id)).filter(Boolean):[c];
  drag={group:group.map(k=>({c:k,ox:k.x,oy:k.y})),sx:e.clientX,sy:e.clientY};group.forEach(k=>k.el.classList.add('dragging'));capture(e);return}
 const r=board.getBoundingClientRect();
 if(e.shiftKey){drag={box:true,sx:e.clientX-r.left,sy:e.clientY-r.top};Object.assign(marquee.style,{display:'block',left:drag.sx+'px',top:drag.sy+'px',width:0,height:0});capture(e);return}
 select([]);
 drag={pan:true,sx:e.clientX,sy:e.clientY,ox:cam.x,oy:cam.y};board.classList.add('panning');capture(e);
});
board.addEventListener('pointermove',e=>{
 if(!drag)return;const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;
 if(drag.pan){cam.x=drag.ox+dx;cam.y=drag.oy+dy;applyCam()}
 else if(drag.box){const r=board.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;drag.ex=x;drag.ey=y;
  Object.assign(marquee.style,{left:Math.min(x,drag.sx)+'px',top:Math.min(y,drag.sy)+'px',width:Math.abs(x-drag.sx)+'px',height:Math.abs(y-drag.sy)+'px'})}
 else{for(const g of drag.group){g.c.x=g.ox+dx/cam.k;g.c.y=g.oy+dy/cam.k;place(g.c)}drawEdges()}
});
board.addEventListener('pointerup',()=>{
 if(drag?.box&&drag.ex!=null){ // every card the box touches, in world coordinates
  const a=toWorld(Math.min(drag.sx,drag.ex),Math.min(drag.sy,drag.ey)),b=toWorld(Math.max(drag.sx,drag.ex),Math.max(drag.sy,drag.ey));
  select([...cards.values()].filter(c=>c.x<b.x&&c.x+c.el.offsetWidth>a.x&&c.y<b.y&&c.y+c.el.offsetHeight>a.y).map(c=>c.id));
 }
 marquee.style.display='none';board.classList.remove('panning');document.querySelectorAll('.card.dragging').forEach(h=>h.classList.remove('dragging'));drag=null});
const scrolls=el=>el&&(el.matches('.planbox')||el.scrollHeight>el.clientHeight);
board.addEventListener('wheel',e=>{
 if(!e.ctrlKey&&!e.metaKey&&scrolls(e.target.closest('.planbox,.decide .cmd,.decide .diff')))return; // a long plan or command scrolls by itself
 e.preventDefault();const r=board.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top;
 if(e.ctrlKey||e.metaKey){const k2=Math.min(1.6,Math.max(.35,cam.k*Math.exp(-e.deltaY*.01)));const w=toWorld(mx,my);cam.k=k2;cam.x=mx-w.x*k2;cam.y=my-w.y*k2}
 else{cam.x-=e.deltaX;cam.y-=e.deltaY}
 applyCam();
},{passive:false});

/* composer */
const comp=$('#composer'),ctext=$('#ctext');
let images=[]; // attached image names (UI only: nothing is uploaded yet)
const syncComposer=()=>{
 $('#ccfg').textContent=`${label('model',settings.claude.model)} · ${label('mode',settings.claude.mode)}`;$('#ccfg').title=modeTitle('Model và chế độ cho câu hỏi này',settings.claude.mode);
 const f=settings.claude.folder;$('#cfold').innerHTML=I.folder+esc(folderName(f));$('#cfold').title=f??(f===null?'Không thư mục':'Chọn thư mục làm việc cho câu hỏi này');$('#cfold').classList.toggle('need',f===undefined);
 $('#catt').innerHTML=images.map((n,i)=>`<span class="att">🖼 ${esc(n)}<button data-i="${i}" aria-label="Gỡ ảnh">×</button></span>`).join('');
};
function openComposer(){comp.classList.add('on');ctext.value='';comp.classList.remove('typed');images=[];syncComposer();setTimeout(()=>ctext.focus(),50)}
function closeComposer(){comp.classList.remove('on')}
function pickFolder(then){
 const f=settings.claude.folder,use=f=>{set({claude:{...settings.claude,folder:f}});syncComposer();then?.()};
 folderMenu($('#cfold'),f,[...new Set([...(backend.folders||[]),...(f?[f]:[])])],use,()=>{
  if(MOCK)return toast('Chọn thư mục — có ở bản thật');
  // ponytail: window.prompt, thay bằng hộp chọn của hệ điều hành khi đóng gói app desktop
  const p=window.prompt('Đường dẫn thư mục làm việc')?.trim();if(p)use(p);
 });
}
function submitComposer(){const v=ctext.value.trim();if(!v)return ctext.focus();if(offline())return;
 if(settings.claude.folder===undefined)return pickFolder(submitComposer); // like Claude Code: a folder, or explicitly none, before the first question
 closeComposer();backend.ask(v,desk,{...settings.claude,files:v.match(/@[^\s@]+/gu)||[],images})
  .catch(e=>{if(conn.connected!==false)toast(e.message);if(!comp.classList.contains('on')){openComposer();ctext.value=v;syncTyped()}})} // refused (a wrong folder…): say why, give the question back
ctext.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submitComposer()}});
$('#csend').onclick=submitComposer;$('#csend').innerHTML=I.send;
$('#ccfg').onclick=e=>cfgMenu(e.currentTarget,settings.claude,p=>{set({claude:{...settings.claude,...p}});drawTop();syncComposer()});
$('#cfold').onclick=()=>pickFolder();
$('#cclip').innerHTML=I.clip;$('#cclip').onclick=()=>$('#cfile').click();
$('#cfile').onchange=e=>{images.push(...[...e.target.files].map(f=>f.name));e.target.value='';syncComposer();ctext.focus()};
$('#catt').onclick=e=>{const b=e.target.closest('button');if(b){images.splice(+b.dataset.i,1);syncComposer()}};
attachInput(ctext,{commands,files:()=>filesIn(settings.claude.folder),onCommand:n=>runCommand(n,null)});
// ready-made questions (backend.samples): on the empty desk and in the composer until you type; a click sends one
const samples=backend.samples||[];
for(const el of [$('#csamp'),$('#esamp')])if(samples.length){el.innerHTML=`<span class="sl">Thử nhanh</span>`+samples.map((x,i)=>`<button data-s="${i}" title="${esc(x.text)}">${esc(x.label)}</button>`).join('');
 el.onclick=e=>{const b=e.target.closest('[data-s]');if(!b)return;if(!comp.classList.contains('on'))openComposer();ctext.value=samples[+b.dataset.s].text;syncTyped();submitComposer()}}
const syncTyped=()=>comp.classList.toggle('typed',!!ctext.value.trim());
ctext.addEventListener('input',syncTyped);

// the `@` list of a work folder; a list that arrives later reaches the input you are typing in
const filesIn=folder=>typeof backend.files==='function'?backend.files(folder):backend.files||[];
backend.onFiles?.(()=>document.activeElement?.dispatchEvent(new Event('files')));

/* slash commands: the desk handles these itself; a backend command (a skill) is sent as a prompt */
function commands(){return [
 {name:'/model',hint:'Đổi model, chế độ, effort'},{name:'/plan',hint:'Bật Plan mode'},{name:'/compact',hint:'Nén ngữ cảnh'},
 {name:'/clear',hint:'Xóa ngữ cảnh'},{name:'/rewind',hint:'Quay lại một lượt trước'},...(backend.commands||[])]}
function runCommand(name,c){
 const anchor=c?c.el.querySelector('[data-act=cfg]'):$('#ccfg');
 if(name==='/model')return anchor&&cfgMenu(anchor,c?c.cfg:settings.claude,p=>{if(c){Object.assign(c.cfg,p);render(c)}else{set({claude:{...settings.claude,...p}});drawTop();syncComposer()}});
 if(name==='/plan'){if(c){c.cfg.mode='plan';render(c)}else{set({claude:{...settings.claude,mode:'plan'}});drawTop();syncComposer()}return toast('Đã bật Plan mode')}
 if(name==='/compact'){if(!MOCK)return toast('Nén ngữ cảnh — có ở bản sau');setContext(12);if(c)desk.log(c,'✓ Đã nén ngữ cảnh');return toast('Đã nén ngữ cảnh')}
 if(name==='/clear'||name==='/rewind')return toast('Chưa quyết: phụ thuộc card ↔ session');
 if(c)onPrompt(c,name);else{ctext.value=name;submitComposer()}
}
function setContext(p){p=Math.min(100,Math.round(p));const r=$('#ctx');r.querySelector('.v').setAttribute('stroke-dashoffset',(50.3*(1-p/100)).toFixed(1));r.querySelector('b').textContent=p+'%'}
$('#bigplus').innerHTML=I.plus;$('#bigplus').onclick=openComposer;

/* toolbar & top */
const drawTop=initTopBar($('#cfgbar'));
$('#tb-new').innerHTML=I.plus+'Hỏi Claude';$('#tb-new').onclick=openComposer;
$('#tb-note').innerHTML=I.note+'Ghi chú';
$('#tb-note').onclick=()=>{const p=toWorld(board.clientWidth/2-110,board.clientHeight/2-60);const n=addCard({type:'note',x:p.x,y:p.y,text:''});setTimeout(()=>n.el.querySelector('.txt').focus(),60)};
$('#tb-fit').innerHTML=I.fit+'Vừa màn hình';$('#tb-fit').onclick=fitView;
const syncMode=()=>{$('#theme').innerHTML=document.documentElement.dataset.mode==='dark'?I.sun:I.moon};
$('#theme').onclick=()=>set({mode:document.documentElement.dataset.mode==='dark'?'light':'dark'});
onChange(syncMode);syncMode();
$('#customize').innerHTML=I.gear;$('#customize').onclick=()=>togglePanel();
initPanel({button:$('#customize'),toast:t=>toast(t),preview:async()=>{ // the whole lifecycle of the chosen style, every registered state included
 const p=toWorld(board.clientWidth/2-110,board.clientHeight/2-60);
 const n=addCard({type:'task',x:p.x,y:p.y,ref:'XEM-THỬ',title:'Xem thử vòng đời',summary:'xuất hiện → mọi trạng thái → ăn mừng → gồng → biến mất',assignee:{name:'Bạn',color:'peri'},file:'src/life.js'});
 await sleep(1000);
 for(const id of Object.keys(STATES)){if(!alive(n))return;desk.update(n,{status:id});await sleep(1100)}
 if(!alive(n))return;life.celebrate(n.el);await sleep(900);if(!alive(n))return;
 const ch=life.charge(n.el);const t0=performance.now();
 await new Promise(res=>{const f=now=>{const q=Math.min(1,(now-t0)/800);ch.set(q);q<1?requestAnimationFrame(f):res()};requestAnimationFrame(f)});
 ch.end(true);if(alive(n))closeCard(n);
}});
// a new style or theme may animate states differently: re-apply them (life.state is a no-op when nothing changed)
onChange(()=>cards.forEach(c=>life.state(c.el,c.status)));
// Loading screen (#splash in index.html): shown for at least SPLASH ms after the page starts loading, then the
// cards sink back into the pocket and it fades. It also waits for
// backend.ready (connected, or known not to be).
const SPLASH=1100;
function hideSplash(){
 const s=$('#splash');if(!s)return;const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
 setTimeout(()=>{s.classList.add('out');setTimeout(()=>{s.classList.add('gone');setTimeout(()=>s.remove(),320)},calm?0:440)},Math.max(0,SPLASH-performance.now()));
}
Promise.resolve(backend.ready).then(hideSplash);
// connection: a dot by the context ring; while it is down, a notice says why and nothing can be sent
const offline=()=>!conn.connected&&(conn.connected===null&&toast(conn.note),true); // the notice already says why
// not now, and what you typed stays: no connection, or the backend says why this card takes no prompt now
const blocked=c=>{if(offline())return true;const why=backend.blocked?.(c);if(why)toast(why);return !!why};
backend.onStatus?.(s=>{
 conn=s;
 const dot=$('#conn');dot.hidden=false;dot.title=s.note;dot.setAttribute('aria-label',s.note);
 dot.style.setProperty('--c',`var(--${s.connected===null?'butter':s.connected&&s.auth!==false?'mint':'rose'})`);
 const n=$('#notice'),b=$('button',n);n.hidden=s.connected!==false&&!(s.connected&&s.auth===false);$('span',n).textContent=s.note;
 b.hidden=!s.action;if(s.action){b.textContent=s.action.label;b.onclick=s.action.run}
 syncSend(document);
});
if(!MOCK)setContext(0); // the ring in index.html starts with a demo value
const syncChars=()=>document.body.classList.toggle('no-chars',!settings.showChars);
onChange(syncChars);syncChars();
/* radio: UI only for now — stations have no audio source yet (to be chosen) */
const STATIONS=[{name:'Lofi beats to code to',mood:'84 BPM · chill'},{name:'Synthwave đêm muộn',mood:'100 BPM · retro'},{name:'Mưa và cà phê',mood:'ambient'},{name:'8-bit adventure',mood:'chiptune'}];
let st=0,playing=false;
function syncRadio(){$('#lofi').classList.toggle('playing',playing);$('#rname').textContent=STATIONS[st].name;$('#lofi').title=`${STATIONS[st].name} · ${STATIONS[st].mood}${playing?'':' · tạm dừng'} (chưa phát nhạc thật)`;$('#rplay').innerHTML=playing?I.pause:I.play}
$('#rprev').innerHTML=I.prev;$('#rnext').innerHTML=I.next;
$('#rprev').onclick=()=>{st=(st+STATIONS.length-1)%STATIONS.length;syncRadio()};
$('#rnext').onclick=()=>{st=(st+1)%STATIONS.length;syncRadio()};
$('#rplay').onclick=()=>{playing=!playing;syncRadio()};
syncRadio();
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('on');clearTimeout(el._t);el._t=setTimeout(()=>el.classList.remove('on'),1800)}
document.querySelectorAll('[data-soon]').forEach(b=>b.onclick=()=>toast(b.dataset.soon+' — có ở bản thật'));
// account tabs are a mockup: switching only moves the highlight, every tab shows the same desk
document.querySelectorAll('[data-acct]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-acct]').forEach(x=>x.classList.toggle('on',x===b));toast('Mockup: tab tài khoản chưa có bàn riêng')});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){if(mArt&&mcard)return openModal(mcard,null); // first Esc: from the artifact back to its card
  closeComposer();closeModal();select([])}
 if(e.target.closest?.('input,textarea,[contenteditable]')||e.metaKey||e.ctrlKey||e.altKey)return;
 if(mArt?.id==='changes'&&mcard&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();const n=mcard.changes.length;mArt.f=((mArt.f||0)+(e.key==='ArrowDown'?1:n-1))%n;return openModal(mcard)}
 if(e.key.toLowerCase()==='n'){e.preventDefault();openComposer()}
 if(e.key.toLowerCase()==='g'){e.preventDefault();nextNeedingYou()}
});

/* "Việc của bạn" strip: counts cards by the `group` their state declares (src/life.js), jumps to them */
const agenda=$('#agenda'),TITLE=document.title,PILES=[['you','Cần bạn'],['run','Đang chạy'],['done','Mới xong']];
let agOpen=null,agQ=0,agNext=-1,agHTML='';
const pileOf=c=>{const g=stateOf(c.status).group;return g==='done'&&!c.fresh?null:g};
function piles(){const p={you:[],run:[],done:[]};for(const c of cards.values()){const g=pileOf(c);if(g)p[g].push(c)}return p}
const pileColor=g=>`var(--${Object.values(STATES).find(s=>s.group===g)?.color||'line'})`;
const cardName=c=>c.ref?`${c.ref} · ${c.title||''}`:c.title||c.text||(c.type==='report'?'Kết quả':'Card');
const cardSub=c=>{const s=stateOf(c.status);return c.status==='error'?c.error||s.label:s.busy?(c.decide?'Đang chờ bạn…':c.busy||s.busy):s.label};
// a permission request is answered right in the list (same ACT as on the card); bigger decisions still go to the card
const agRow=c=>{const perm=c.decide?.kind==='perm';
 return `<div class="ag-it"><button data-go="${c.id}"><i style="--c:var(--${stateOf(c.status).color})"></i><span class="tt">${esc(cardName(c))}</span>${perm?'':`<span class="sub">${esc(cardSub(c))}</span>`}</button>`
  +(perm?`<div class="ag-perm">${permBody(c.decide)}</div><div class="btns"><button class="btn pri" data-act="allow" data-id="${c.id}">Cho phép</button><button class="btn danger" data-act="deny" data-id="${c.id}">Từ chối</button></div>`:'')+`</div>`};
function drawAgenda(){cancelAnimationFrame(agQ);agQ=requestAnimationFrame(()=>{
 const p=piles();document.title=(p.you.length?`(${p.you.length}) `:'')+TITLE;
 agenda.classList.toggle('on',cards.size>0);
 if(agOpen&&!p[agOpen].length)agOpen=null;
 const h=!PILES.some(([g])=>p[g].length)?`<span class="ag-calm">${I.check}Bàn yên tĩnh</span>`
  :`<div class="ag-row">${PILES.map(([g,l])=>`<button class="ag${p[g].length?'':' zero'}${agOpen===g?' on':''}" data-g="${g}" style="--c:${pileColor(g)}"><i></i>${l}<b>${p[g].length}</b></button>`).join('')}</div>`
  +(agOpen?`<div class="ag-list">${p[agOpen].map(agRow).join('')}</div>`:'');
 if(h!==agHTML){agenda.innerHTML=agHTML=h;watchPerm(agenda)} // rebuilding under the pointer would swallow a click
})}
function ping(c){c.el.classList.remove('ping');void c.el.offsetWidth;c.el.classList.add('ping');setTimeout(()=>c.el.classList.remove('ping'),1200)}
function goTo(c){
 if(!alive(c))return;agOpen=null;c.fresh=false;drawAgenda();ensureVisible(c);
 ping(c);
}
agenda.addEventListener('click',e=>{
 const g=e.target.closest('[data-g]'),go=e.target.closest('[data-go]'),a=e.target.closest('[data-act]');
 if(a){const c=cards.get(a.dataset.id);if(c)act(c,a,e)}
 else if(g){agOpen=agOpen===g.dataset.g?null:g.dataset.g;drawAgenda()}
 else if(go)goTo(cards.get(go.dataset.go));
});
document.addEventListener('pointerdown',e=>{if(agOpen&&!agenda.contains(e.target)){agOpen=null;drawAgenda()}},true);
function nextNeedingYou(){ // G: the next card that needs you, round and round
 const l=piles().you;if(!l.length)return toast('Không có việc nào cần bạn');
 agNext=(agNext+1)%l.length;goTo(l[agNext]);
}

/* expanded card: result first, then what you can do, then where it leads, then how Claude got there (folded) */
const modal=$('#modal');let mcard=null,mQ=0,mArt=null; // mArt: the artifact on show {id, v: version index or null for the latest, cmp}
const viewKey=()=>mArt?`${mArt.id}:${mArt.v}:${mArt.cmp}`:'';
const tl=(who,color,body,ro)=>`<div class="tl ${ro?'ro':''}"><span class="av" style="--c:var(--${color})">${who[0]}</span><div style="flex:1;min-width:0"><div class="who">${who}</div>${body}</div></div>`;
const userMsg=t=>`<div class="ubub" style="margin:0">${esc(t)}</div>`;
const toolLines=ls=>`<div style="display:flex;flex-direction:column;gap:6px">${ls.map(l=>`<div class="tool">${reveal(l)}</div>`).join('')}</div>`;
const ASKED={plan:'Kế hoạch',choice:'Câu hỏi',perm:'Xin quyền'};
const askBody=e=>`<div class="dh" style="margin-bottom:6px">${chip('id',ASKED[e.kind])}</div>`+(
 e.kind==='plan'?`<div class="planbox md" style="max-height:none">${md(e.plan)}</div>`
 :e.kind==='choice'?`<div class="dq">${esc(e.question)}</div><div class="opts">${e.options.map(o=>`<div class="opt"><b>${esc(o.label)}</b>${o.hint?`<small>${esc(o.hint)}</small>`:''}</div>`).join('')}</div>`
 :permBody(e));
const evItem=(e,ro,c)=>e.k==='decide'?`<div class="rev${ro?' ro':''}">${reveal(e.t)}</div>`:e.k==='ask'?tl(claude(c),'mint',askBody(e),ro):tl('Bạn','peri',userMsg(e.t),ro);
const claude=c=>`Claude · ${label('model',c.cfg.model)}`;
const roLabel=`<div class="rolabel">${I.lock}Chỉ đọc · đã tiếp tục ở card sau</div>`;
const crumbName=c=>c.type==='doc'?docArt(c)?.title||'Bản ghim':c.type==='root'?'Câu hỏi gốc':c.type==='report'?'Kết quả':c.ref||c.title||'Trả lời';
const forCard=(c,h)=>h?`<div data-card="${c.id}">${h}</div>`:''; // actions in the panel run on this card through ACT
const diffRows=(ls,out=esc)=>ls.map(l=>`<div class="${l.k==='+'?'a':l.k==='-'?'d':''}">${l.k===' '?' ':l.k} ${out(l.t)}</div>`).join('');
// one row per changed file; a few files open by themselves, many stay folded
const fileRow=(f,open)=>f.lines?.length?`<details class="cf" data-path="${esc(f.path)}"${open?' open':''}><summary>${fStat(f)}<code>${fPath(f)}</code><span class="sp"></span>${fNums(f)}</summary><div class="diff">${diffRows(f.lines)}</div></details>`
 :`<div class="cf" data-path="${esc(f.path)}"><div class="cfh">${fStat(f)}<code>${fPath(f)}</code><span class="sp"></span>${f.status==='renamed'?'<span class="sum">giữ nội dung</span>':fNums(f)}</div></div>`;
function reportBlock(r){
 const fs=r.changes||[],diff=fs.length?`<div class="chg"><div class="chh">Thay đổi · ${fs.length} file<span class="sp"></span><button class="btn" data-diff="${r.id}">Xem toàn bộ</button></div>${fs.map(f=>fileRow(f,fs.length<=3)).join('')}</div>`:'';
 return `<div class="stats"><span class="add">+${r.add}</span><span class="del">−${r.del}</span><span class="sp"></span>${r.files} files changed</div>
  <div class="md"><p>${esc(r.summary||'')}</p></div>
  ${(r.revisions||[]).map(v=>`<div class="rev"><b>Revision #${v.n}</b> · ${esc(v.text)}<div class="sum">Đã cập nhật theo yêu cầu (+${v.add} −${v.del}).</div></div>`).join('')}${diff}`;
}
// an artifact in the panel: versions, compare with the one before, pin to the desk
function diffView(a){ // file list on the left, the chosen file's diff on the right; ↑ ↓ moves between files
 const fs=a.changes,i=Math.min(mArt.f||0,fs.length-1),f=fs[i];
 return `<div class="dv"><div class="dvl">${fs.map((x,j)=>`<button data-f="${j}"${j===i?' class="on"':''} title="${fPath(x)}">${fStat(x)}<span>${esc(x.path.split('/').pop())}</span>${fNums(x)}</button>`).join('')}</div>
  <div class="dvr" data-path="${esc(f.path)}"><div class="dvh">${fStat(f)}<code>${fPath(f)}</code></div>${f.lines?.length?`<div class="diff">${diffRows(f.lines)}</div>`:`<div class="sum">${f.status==='renamed'?'Chỉ đổi tên, nội dung giữ nguyên.':'Không có dòng nào để hiện.'}</div>`}</div></div>`;
}
function artView(a){
 const n=a.versions.length,vi=mArt.v??n-1,v=a.versions[vi],cmp=mArt.cmp&&vi>0;
 return `<div class="vbar"><button class="ico" id="mback" title="Về card (Esc)">${I.back}</button>${a.path?`<code>${esc(a.path)}</code>`:''}<span class="sp"></span>
  ${n>1?`<div class="vers">${a.versions.map((_,i)=>`<button data-v="${i}"${i===vi?' class="on"':''}>v${i+1}</button>`).join('')}</div>`:''}
  ${a.kind==='md'&&vi>0?`<button class="btn${cmp?' on':''}" id="mcmp">So với v${vi}</button>`:''}
  ${a.kind==='html'?`<button class="btn" id="mfull">Toàn màn hình</button>`:''}
  <button class="btn" id="mpin">${cards.get(mcard.pins?.[a.id])?'Tới bản ghim':'Ghim ra bàn'}</button></div>`
  +(a.kind==='diff'?diffView(a):a.kind==='html'?frame('frame',a,v):cmp?`<div class="diff cmp">${diffRows(lineDiff(a.versions[vi-1].content,v.content))}</div>`:`<div class="md">${md(v.content)}</div>`);
}
// art: an artifact id to show it, null for the card itself, undefined to stay as you were
function openModal(c,art){
 if(!alive(c))return closeModal();
 if(c.type==='doc'){const s=cards.get(c.src);return s?openModal(s,c.art):closeModal()}
 const was=mcard===c&&modal.classList.contains('on')?{v:$('#minput')?.value,pn:modal.querySelector('.pf input.pnote')?.value,top:modal.querySelector('.pb')?.scrollTop,view:viewKey()}:null;
 if(art!==undefined)mArt=art?{id:art,v:null,cmp:false}:null;else if(mcard!==c)mArt=null;
 const A=mArt&&artOf(c,mArt.id);if(!A)mArt=null;
 const keep=was&&{v:was.v,pn:was.pn,top:was.view===viewKey()?was.top:0};
 mcard=c;c.fresh=false;
 const task=c.type==='report'?cards.get(c.parent):c.type==='task'?c:null;
 const rep=c.type==='report'?c:c.type==='task'?kids(c).find(k=>k.type==='report'):null;
 if(rep)rep.fresh=false;drawAgenda();
 const chain=[];for(let x=cards.get(c.parent);x;x=cards.get(x.parent))chain.unshift(x);
 const busy=!!stateOf(c.status).busy;
 let result='',proc=[],ph='Nhờ Claude làm tiếp…',asked=c.type==='root'?1:0,sm=nothing; // asked: the first question, kept outside events
 if(c.type==='root'){
  const rev=c.revisions?.at(-1);
  result=`<div class="qtext">${esc(c.text)}</div>${rev?`<div class="rev"><b>Bản sửa #${rev.n}</b> · ${esc(rev.text)}</div>`:''}${c.meta?`<div class="sum" style="margin-top:8px">${esc(c.meta)}</div>`:''}`;
  const ev=c.events.filter(e=>e.k==='user'),cut=[0,...ev.map(e=>e.at),c.logs.length]; // turn i owns logs cut[i]..cut[i+1]
  for(let i=0;i<=ev.length;i++){
   proc.push(tl('Bạn','peri',userMsg(i?ev[i-1].t:c.text)));
   const ls=c.logs.slice(cut[i],cut[i+1]);if(ls.length)proc.push(tl(claude(c),'mint',toolLines(ls)));
   const r=i&&c.revisions?.[i-1];if(r)proc.push(`<div class="rev"><b>Bản sửa #${r.n}</b> · ${r.added?`+${r.added} task mới, nối vào cuối danh sách`:'không có việc mới'}</div>`);
  }
  ph='Hỏi thêm từ câu gốc…';
 }else if(c.type==='reply'){
  const p=cards.get(c.parent),ask=p?.type==='root'&&!lastUser(p)?p.text:p&&lastUser(p)?.t;
  // the whole answer as it streams, one text node per word: a selection in what is already written survives new text
  if(c.stream)sm=html`<div class="stream">${c.stream.split(/(?<=\s)/)}</div>`; // update({body}) clears it: left over only after a stop or an error
  else result=c.body?`<div class="md">${md(c.body)}</div>`:c.summary||busy?`<div class="md"><p>${esc(c.summary||'Claude đang trả lời…')}</p></div>`:'';
  result+=todos(c);
  if(ask){proc.push(tl('Bạn','peri',userMsg(ask),c.locked));asked=1}
  c.events.forEach(e=>proc.push(evItem(e,c.locked,c)));
  if(c.logs.length)proc.push(tl(claude(c),'mint',toolLines(c.logs),c.locked));
  if(c.locked)proc.push(roLabel);
 }else{ // task, report: the ticket, then what came of it
  const t=task||c;
  result=`<div class="md"><p>${esc(t.summary||'')}</p></div>`+(t.assignee||t.file?`<div class="meta">${t.assignee?who(t.assignee):''}<span class="sp"></span>${t.file?`<code>${esc(t.file)}</code>`:''}</div>`:'')+todos(t);
  if(rep)result+=`<div class="rhead">${I.check}Kết quả · ${esc(rep.title||'')}</div>${reportBlock(rep)}`;
  if(task){task.events.forEach(e=>proc.push(evItem(e,task.locked,task)));
   if(task.logs.length)proc.push(tl(claude(task),'mint',toolLines(task.logs),task.locked));
   if(task.locked)proc.push(roLabel);}
  if(rep)rep.events.forEach(e=>proc.push(evItem(e,false,rep)));
 }
 result+=[...new Set([c,task,rep].filter(Boolean))].map(x=>forCard(x,artChips(x))).join('');
 // what you can do now: the card's own decisions, steps and next step; on a task, its report's too
 const acts=forCard(c,zones(c))+(rep&&rep!==c?forCard(rep,zones(rep)):'');
 const ks=kids(c).filter(k=>k!==rep);
 const mine=[...new Set([c,task,rep].filter(Boolean))],count=f=>mine.reduce((n,x)=>n+f(x),0);
 const users=count(x=>x.events.filter(e=>e.k==='user').length)+asked;
 const tools=count(x=>x.logs.filter(l=>l[0]==='›').length),decides=count(x=>x.events.filter(e=>e.k==='decide').length);
 const sum=[users&&`${users} lượt`,tools&&`${tools} tool`,decides&&`${decides} quyết định`].filter(Boolean).join(' · ')||'chưa có gì';
 const noting=A?.id==='plan'&&c.decide?.kind==='plan'; // the plan waits on you: the box below takes notes on it
 const color=stateOf(c.status).color;
 const head=`<div class="ph"><div class="phm">${chain.length||A?`<div class="crumbs">${(A?[...chain,c]:chain).map(x=>`<button data-go="${x.id}">${esc(crumbName(x))}</button><span>›</span>`).join('')}</div>`:''}
   <div class="pht">${A?`${chip('id',AKIND[A.kind])}<div class="title">${esc(A.title)}</div>`:`${c.ref||task?.ref?chip('id',esc(c.ref||task.ref)):''}<div class="title">${esc(c.type==='root'?'Câu hỏi gốc':c.type==='report'?(task?.title||c.title||'Kết quả'):(c.title||'Câu trả lời'))}</div>${stChip(c.status)}`}</div></div>
   <span class="sp"></span>${c.cfg.folder!==undefined?`<span class="badge" title="${esc(c.cfg.folder??'Không thư mục')}">${esc(folderName(c.cfg.folder))}</span>`:''}<span class="badge">${label('model',c.cfg.model)}</span><button class="ico" id="mclose" aria-label="Đóng">${I.close}</button></div>`;
 const rest=`${acts}
   ${ks.length?`<div class="kids"><span class="kl">Card con</span>${ks.map(k=>`<button data-go="${k.id}"><i style="--c:var(--${stateOf(k.status).color})"></i>${esc(crumbName(k))}${k.type==='task'&&k.title?` · ${esc(k.title)}`:''}</button>`).join('')}</div>`:''}
   <details class="proc"${c.procOpen??busy?' open':''}><summary>Quá trình · ${sum}</summary><div class="thread">${proc.join('')||'<div class="sum">Chưa có hội thoại.</div>'}</div></details>`;
 const pf=c.locked?`<div class="locked-l" style="margin:0">${I.lock}Card này chỉ đọc. Hãy gõ vào card mới nhất.</div>`
   :noting?forCard(c,`<div class="promptbox"><input class="pnote" placeholder="Góp ý để Claude sửa kế hoạch… (Enter)"></div>`)
   :busy?forCard(c,`<div class="promptbox busy"><span class="bt">${c.decide?'Đang chờ bạn trả lời ở trên':esc(c.busy||stateOf(c.status).busy)}</span><button class="stop" data-act="stop">${I.stop}Dừng</button></div>`)
   :`<div class="promptbox"><input id="minput" placeholder="${ph}"><button class="send" id="msend" aria-label="Gửi">${I.send}</button></div>`;
 // lit keeps what did not change (the selection, the text you typed, the "ask about this" button, the scroll)
 paint(html`<div class="panel" style="--st:var(--${color})">${unsafeHTML(head)}
  <div class="pb">${A?unsafeHTML(`<section class="mres view">${artView(A)}</section>${noting?forCard(c,`<div class="btns wrap">${planBtns}</div>`):''}`)
   :html`<section class="mres">${sm}${unsafeHTML(result)}</section>${unsafeHTML(rest)}`}</div>
  <div class="pf">${unsafeHTML(pf)}</div>
  <button class="btn" id="mquote" hidden>Hỏi về đoạn này</button></div>`,modal);syncSend(modal);watchPerm(modal);
 modal.classList.add('on');
 const mi=$('#minput');
 if(mi&&!mi.dataset.wired){mi.dataset.wired=1;attachInput(mi,{commands,files:()=>filesIn(mcard?.cfg.folder),onCommand:n=>{const k=mcard;closeModal();runCommand(n,k)}})} // lit may keep it while you move between cards
 if(mi)mi.value=keep?.v??''; // lit keeps the box: a new card or a new opening starts empty
 const pn=modal.querySelector('.pf input.pnote');if(pn)pn.value=keep?.pn??'';
 modal.querySelector('.pb').scrollTop=keep?.top||0; // lit keeps .pb: a new view starts at the top
 if(!was||was.view!==viewKey())$('#mquote').hidden=true; // ...and keeps the quote button: a new view has no selection
}
// the card on show changed (a decision, a new state, a new child): draw the panel again, once per frame
function refreshModal(c){
 if(!mcard||!modal.classList.contains('on'))return;
 if(c!==mcard&&c.parent!==mcard.id&&c.id!==mcard.parent)return;
 cancelAnimationFrame(mQ);mQ=requestAnimationFrame(()=>openModal(mcard));
}
const mSend=()=>{const v=$('#minput')?.value.trim(),c=mcard;if(!v||!c||blocked(c))return;closeModal();onPrompt(c,v)};
modal.addEventListener('click',e=>{
 if(e.target===modal||e.target.closest('#mclose'))return closeModal();
 if(e.target.closest('#msend'))return mSend();
 if(e.target.closest('#mback'))return openModal(mcard,null);
 const fb=e.target.closest('[data-f]');if(fb&&mArt){mArt.f=+fb.dataset.f;return openModal(mcard)}
 const db=e.target.closest('[data-diff]');if(db){const r=cards.get(db.dataset.diff);if(r)openModal(r,'changes');return}
 const vb=e.target.closest('[data-v]');if(vb&&mArt){const i=+vb.dataset.v,n=artOf(mcard,mArt.id).versions.length;mArt.v=i===n-1?null:i;mArt.cmp=false;return openModal(mcard)} // the latest keeps following new versions
 if(e.target.closest('#mcmp')&&mArt){mArt.cmp=!mArt.cmp;return openModal(mcard)}
 if(e.target.closest('#mfull'))return modal.querySelector('iframe.frame')?.requestFullscreen?.();
 if(e.target.closest('#mpin')&&mArt)return pin(mcard,mArt.id);
 const q=e.target.closest('#mquote');if(q){const i=quoteTo();i.value=`> ${q.dataset.file?q.dataset.file+': ':''}"${q.dataset.t}" · `;q.hidden=true;getSelection().removeAllRanges();i.focus();return}
 const sm=e.target.closest('.proc>summary');if(sm&&mcard){mcard.procOpen=!sm.parentElement.open;return} // your choice wins over "open while running"
 const go=e.target.closest('[data-go]');if(go){const k=cards.get(go.dataset.go);if(k)openModal(k,null);return}
 const b=e.target.closest('[data-act]'),c=b&&cards.get(b.closest('[data-card]')?.dataset.card);if(!c)return;
 act(c,b,e);
 if(b.dataset.act==='planedit')requestAnimationFrame(()=>requestAnimationFrame(()=>modal.querySelector('input.pnote')?.focus()));
});
modal.addEventListener('keydown',e=>{
 if(e.key!=='Enter'||e.isComposing)return;
 if(e.target.id==='minput')return mSend();
 const c=cards.get(e.target.closest('[data-card]')?.dataset.card),v=e.target.value?.trim();if(c&&v){zoneKey(e.target,c,v);e.target.value=''}
});
// select words in the result: offer to ask about just that part (the box only takes one line, so the quote goes inline);
// on a plan that waits on you, the quote goes to the note box instead
const quoteTo=()=>$('#minput')||modal.querySelector('.pf input.pnote');
modal.addEventListener('mousedown',e=>{if(e.target.id==='mquote')e.preventDefault()}); // keep the selection while clicking
modal.addEventListener('mouseup',()=>setTimeout(()=>{
 const q=$('#mquote'),sel=getSelection(),t=sel.toString().replace(/\s+/g,' ').trim(),res=modal.querySelector('.mres');if(!q)return;
 if(!t||!res?.contains(sel.anchorNode)||!quoteTo())return void(q.hidden=true);
 q.textContent=quoteTo().id==='minput'?'Hỏi về đoạn này':'Góp ý đoạn này';
 q.dataset.file=sel.anchorNode.parentElement?.closest('[data-path]')?.dataset.path||''; // a line of a diff: say which file
 const r=sel.getRangeAt(0).getBoundingClientRect(),p=q.parentElement.getBoundingClientRect();
 q.style.left=`${r.left+r.width/2-p.left}px`;q.style.top=`${r.top-p.top-36}px`;q.dataset.t=t.length>200?t.slice(0,200)+'…':t;q.hidden=false;
}));
function closeModal(){modal.classList.remove('on');mcard=null;mArt=null}

applyCam();
