// DeskPocket canvas: cards, edges, camera, characters. It knows nothing about Claude:
// a backend (src/bridge.js, or src/mock.js with ?mock) drives it through the `desk` API below. See docs/UI-SPEC.md.
import { settings, set, apply, onChange, sound, roster, pack, charAt, DEFAULTS } from './look.js';
import { life, STATES, stateOf } from './life.js';
import './themes/clean.js';
import { mount } from './sprite.js';
import { initPanel, togglePanel, drawAccount } from './panel.js';
import { md, blocks, reveal } from './md.js';
import { last, enqueue, begin, finish, unqueue, putList, claim } from './turns.js';
import { KINDS, lineDiff, frameDoc } from './artifact.js';
import { CFG, label, modeTitle, setModels, cfgMenu, closeMenu, initTopBar, attachInput, folderMenu, folderName, addMenu, pickMenu } from './controls.js';
import { tabsHtml, notice, dotStyle, initial, GEAR, MAX, addMenuHtml, newInstance } from './desks.js';
import { pickDir } from './folders.js';
import { CHANNELS, CREDIT, createRadio } from './radio.js';
import { render as paint, html, nothing } from './vendor/lit-html/lit-html.js';
import { unsafeHTML } from './vendor/lit-html/directives/unsafe-html.js';
apply();
const MOCK=new URLSearchParams(location.search).has('mock');
const {backend}=await import(MOCK?'./mock.js':'./bridge.js');
let conn={connected:true}; // the backend's connection (backend.onStatus); a backend without one is always there

/* ===== icons ===== */
const I={
 plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
 minus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
 send:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
 close:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
 expand:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
 branch:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10c0 4-5 3-10 6"/></svg>',
 down:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
 check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
 note:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/></svg>',
 stop:'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
 folder:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
 clip:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/></svg>',
 fit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
 sun:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
 gear:GEAR,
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
const board=$('#board'),world=$('#world');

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

/* ===== desks: one per account (tab). Each is a layer of #world with its own cards, edges, camera and context ring ===== */
const layers=new Map();
let cur=settings.desk,accts=null; // the desk on show · the accounts as the backend lists them (null: not heard yet)
function layer(id){
 let l=layers.get(id);if(l)return l;
 const el=document.createElement('div'),svg=document.createElementNS(NS,'svg');el.className='desk'+(id===cur?'':' off');svg.setAttribute('class','edges');
 el.append(svg);world.append(el);layers.set(id,l={el,svg,cam:{x:0,y:0,k:1},ctx:MOCK&&id==='claude'?42:0,used:false}); // the mock's first desk starts with a demo value
 return l;
}
const here=()=>[...cards.values()].filter(c=>c.desk===cur);
const acct=()=>accts?.find(a=>a.id===cur);

/* ===== camera ===== */
let cam=layer(cur).cam; // the camera of the desk on show: changing desk points this at the other desk's
function applyCam(anim){
 world.classList.toggle('anim',!!anim);board.classList.toggle('anim',!!anim);
 world.style.transform=`translate(${cam.x}px,${cam.y}px) scale(${cam.k})`;
 board.style.backgroundPosition=`${cam.x}px ${cam.y}px`;
 const gs=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--grid-size'))||24;
 board.style.backgroundSize=`${gs*cam.k}px ${gs*cam.k}px`;
 $('#zoomlbl').textContent=Math.round(cam.k*100)+'%';
}
const toWorld=(sx,sy,m=cam)=>({x:(sx-m.x)/m.k,y:(sy-m.y)/m.k});
// pan (and zoom out if needed) so every card in `list` is on screen; a card on a hidden desk moves nothing
function ensureVisible(...list){requestAnimationFrame(()=>{
 list=list.filter(c=>alive(c)&&c.desk===cur);if(!list.length)return;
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
 const l=here();if(!l.length)return;let a=1e9,b=1e9,c=-1e9,d=-1e9;
 for(const k of l){a=Math.min(a,k.x);b=Math.min(b,k.y-50);c=Math.max(c,k.x+k.el.offsetWidth);d=Math.max(d,k.y+k.el.offsetHeight)}
 const W=board.clientWidth,H=board.clientHeight-80;
 cam.k=Math.min(1.1,Math.max(.35,Math.min((W-120)/(c-a),(H-80)/(d-b))));
 cam.x=(W-(c-a)*cam.k)/2-a*cam.k;cam.y=(H-(d-b)*cam.k)/2-b*cam.k+10;applyCam(true);
}

/* ===== cards ===== */
const cards=new Map();let seq=0;
function addCard(o){
 const par=cards.get(o.parent);
 // a card made by hand starts from the top bar; a card made from another one copies that card's settings (docs/UI-SPEC.md §4)
 const c=Object.assign({id:'c'+(++seq),turns:[],queue:[],events:[],status:'todo',charSlot:0},o);
 c.desk=par?.desk??o.desk??cur; // a card belongs to one desk for good; the backend reads this
 const dc=c.desk===cur?settings.claude:{...DEFAULTS.claude,...settings.desks[c.desk]}; // a card that lands on a hidden desk takes that desk's defaults, not those of the one on show
 c.cfg={...(o.cfg??par?.cfg??dc)};c.baseModel=par?par.cfg.model:dc.model;
 c.el=document.createElement('div');c.el.className=`card ${c.type}${par?'':' top'}`;c.el.dataset.id=c.id;
 c.inner=document.createElement('div');c.el.appendChild(c.inner);
 const L=layer(c.desk);L.el.appendChild(c.el);L.used=true;cards.set(c.id,c);if(c.desk===cur)$('#empty').classList.add('gone'); // the desk has work on it now
 render(c);place(c);
 if(c.desk===cur)life.appear(c.el,{silent:c.silent}); // effects draw over the screen: none for a desk that is not on show
 if(!c.quiet)ensureVisible(c);return c;
}
function place(c){c.el.style.left=c.x+'px';c.el.style.top=c.y+'px'}
const kids=c=>[...cards.values()].filter(k=>k.parent===c.id);
function spawnChild(p,o){
 const ks=kids(p);const y=ks.length?Math.max(...ks.map(k=>subBottom(k)))+GAP:p.y;
 // children of a first card take the next roster slot (2, 3, 4, then wrap); deeper cards keep their parent's slot
 const charSlot=o.charSlot??(p.parent?p.charSlot:(ks.length+1)%roster().length);
 return addCard({...o,parent:p.id,x:p.x+p.el.offsetWidth+110,y,charSlot});
}
function subBottom(c){return Math.max(c.y+c.el.offsetHeight,...kids(c).map(subBottom))}
function shift(c,dy){c.y+=dy;place(c);kids(c).forEach(k=>shift(k,dy))}
const GAP=76; // vertical space between sibling cards: leaves room for the character sitting on the lower card
// Push cards (with their subtrees) down so nothing overlaps. Only cards that stand in the same column push each other, and a card you
// dragged (c.moved) stays where you put it: you tidy the desk once, and work going on does not undo it.
const apart=(a,b)=>a.x>=b.x+b.el.offsetWidth||b.x>=a.x+a.el.offsetWidth;
function settle(){
 const tops=[...cards.values()].filter(c=>c.type==='work'&&!c.parent).sort((a,b)=>a.y-b.y); // first cards too, when they share a column: a chat grows where it stands
 tops.forEach((b,i)=>tops.slice(0,i).forEach(a=>{
  if(b.moved||a.desk!==b.desk||apart(a,b))return;
  const need=subBottom(a)+GAP-b.y;if(need>0)shift(b,need)}));
 for(const p of cards.values()){const ks=kids(p).sort((a,b)=>a.y-b.y);
  ks.forEach((b,i)=>{if(!b.moved)ks.slice(0,i).forEach(a=>{if(apart(a,b))return;const need=subBottom(a)+GAP-b.y;if(need>0)shift(b,need)})})}
}
const alive=c=>cards.has(c.id);
const chip=(cls,t)=>`<span class="chip ${cls}">${t}</span>`;
// who a task is assigned to; color is a token name ('peri'), anything else gets no color
const who=a=>`<span class="av"${/^[a-z-]+$/.test(a.color??'')?` style="--c:var(--${a.color});--ct:var(--${a.color}-t)"`:''}>${esc(a.name[0])}</span>${esc(a.name)}`;
// chip in a state's colors; label defaults to the state's own (src/life.js)
const stChip=(id,t)=>{const s=stateOf(id);return `<span class="chip st ${s.id}" style="--c:var(--${s.color});--ct:var(--${s.color}-t)">${t??s.label}</span>`};
/* ===== a card's chat: one block per turn, the same on the card and in the expanded panel ===== */
const canRetry=c=>c.retry??!!last(c); // the backend can say so itself (c.retry)
const errBox=c=>c.status==='error'?`<div class="errbox"><span>${esc(c.error||'Có lỗi xảy ra')}</span>${canRetry(c)?'<button class="btn" data-act="retry">Thử lại</button>':''}</div>`:'';
// Your prompt box is one lit template: the text you are typing (and a Vietnamese syllable half way) lives through every state change
function foot(c){
 const st=stateOf(c.status),own=c.cfg.model!==c.baseModel;
 const ph=st.busy?'Gõ tiếp cho Claude…':c.turns.length?'Hỏi tiếp…':c.meta?'Hỏi tiếp từ lượt đó…':isTask(c)?'Dặn thêm rồi gửi cũng là bắt đầu…':'Nhờ Claude làm việc này…';
 return html`${st.busy?html`<div class="busyline"><span class="dots"><i></i><i></i><i></i></span><span class="bt">${c.decide?'Đang chờ bạn…':c.busy||st.busy}</span></div>`:nothing}
  <div class="promptbox">${unsafeHTML(`<button class="mchip${own?' own':''}" data-act="cfg" title="${modeTitle('Model, chế độ, effort của card này',c.cfg.mode)}">${esc(label('model',c.cfg.model))}${c.cfg.mode==='plan'?' · Plan':''}</button>`)}<textarea class="prompt" rows="1" aria-label="Nhắn cho Claude" placeholder=${ph}></textarea>${st.busy?unsafeHTML(`<button class="stop" data-act="stop" title="Dừng">${I.stop}Dừng</button>`):nothing}<button class="send" data-act="send" aria-label="Gửi">${unsafeHTML(I.send)}</button></div>`;
}
// the folder a card (and its whole branch) works in; fixed once the question is sent
const folderChip=c=>c.cfg.folder===undefined?'':`<div class="fold" title="${esc(c.cfg.folder??'Không thư mục: Claude chỉ trò chuyện')}">${I.folder}<span>${esc(folderName(c.cfg.folder))}</span></div>`;
const headBtns=c=>`<span class="sp"></span>${c.type==='work'?`<button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button>`:''}<button class="ico" data-act="close" title="Đóng">${I.close}</button>`;
const logLine=l=>`<div class="ll ${l[0]==='✓'?'ok':l[0]==='✕'?'bad':''}">${reveal(l)}</div>`;
// The answer as markdown blocks. A finished block keeps its DOM while the next ones stream in, so a selection in it survives;
// the block being written is plain text, one text node per word.
function answer(t){
 const src=t.stream||t.body||'',run=t.state==='running'&&!!t.stream;
 if(t.ans?.src===src&&t.ans.run===run)return t.ans;
 const bs=blocks(src),tail=run?bs.pop()??'':'',old=t.ans?.done??[];
 return t.ans={src,run,tail,done:bs.map((b,i)=>old[i]?.b===b?old[i]:{b,h:md(b)})};
}
// What Claude did in a turn, in order: tools and decisions. Running: the last lines (all of them in the panel). Over: folded.
const ASKED={plan:'Kế hoạch',choice:'Câu hỏi',perm:'Xin quyền'};
const askBody=e=>`<div class="askd"><div class="dh">${chip('id',ASKED[e.kind])}</div>${
 e.kind==='plan'?`<div class="planbox md">${md(e.plan)}</div>`
 :e.kind==='choice'?`<div class="dq">${esc(e.question)}</div><div class="opts">${e.options.map(o=>`<div class="opt"><b>${esc(o.label)}</b>${o.hint?`<small>${esc(o.hint)}</small>`:''}</div>`).join('')}</div>`
 :permBody(e)}</div>`;
function ops(t,all){
 const run=t.state==='running',rows=[];let e=0;
 const till=n=>{for(;e<t.events.length&&t.events[e].at<=n;e++){const x=t.events[e];if(x.k==='decide')rows.push(logLine('· '+x.t));else if(!run)rows.push(askBody(x))}};
 t.logs.forEach((l,i)=>{till(i);rows.push(logLine(l))});till(Infinity);
 if(run)return rows.length?`<div class="log">${rows.slice(all?0:-6).join('')}</div>`:'';
 const n=t.logs.filter(l=>l[0]==='›').length,d=t.events.filter(x=>x.k==='decide').length;
 if(!n&&!d)return t.logs.slice(0,-1).map(logLine).join('');
 return `<details class="ops"><summary>${[n&&`${n} thao tác`,d&&`${d} quyết định`].filter(Boolean).join(' · ')}</summary><div class="log">${rows.join('')}</div></details>`;
}
function endNote(c,t){ // how a turn that is over ended, when it did not just end well
 if(t.state==='running')return '';
 if(t.state==='done'&&!t.body&&t!==last(c))return logLine('· Claude trả lời gộp ở lượt sau'); // it read your next text half way and answered both there
 const l=t.logs.at(-1),h=l&&l[0]!=='›'?logLine(l):'';
 return h+(t.error&&!(t===last(c)&&c.status==='error')?logLine('✕ '+t.error):'');
}
// A list Claude made (desk.list): one row per piece of work, each can become its own card. Its text is Claude's, so reveal() it.
const rowsOpen=l=>l.items.map((i,n)=>n).filter(n=>!l.items[n].asked&&!cards.get(l.items[n].card)); // rows that are not a card yet
function listTpl(t,l){
 const kid=i=>cards.get(i.card),open=rowsOpen,btn=i=>kid(i)?html`<button class="wgo" data-act="lgo" title="Tới card này">${unsafeHTML(stChip(kid(i).status))}</button>`:html`<button class="btn" data-act="lsplit" ?disabled=${i.asked}>Tách ra</button>`;
 return html`<div class="wl" data-turn=${t.id} data-l=${l.id}><div class="wlh" title=${l.title}><small>${l.items.length} việc</small><span class="sp"></span>${open(l).length>1?html`<button class="btn" data-act="lall">${open(l).every(n=>l.sel.has(n))?'Bỏ chọn':'Chọn hết'}</button>`:nothing}${l.sel.size>1?html`<button class="btn pri" data-act="lsplitsel">Tách ${l.sel.size} dòng đã chọn</button>`:nothing}</div>
  ${l.items.map((i,n)=>html`<div class="wr" data-i=${n}><button class="wsel" role="checkbox" data-act="lpick" aria-checked=${l.sel.has(n)} aria-label="Chọn dòng này" ?disabled=${i.asked||!!kid(i)}><i></i></button><div class="wt">${i.ref?html`<span class="chip id">${unsafeHTML(reveal(i.ref))}</span>`:nothing}${unsafeHTML(reveal(i.title))}${i.detail?html`<small>${unsafeHTML(reveal(i.detail))}</small>`:nothing}</div>${btn(i)}</div>`)}</div>`;
}
const turnTpl=(c,t,all)=>{const a=answer(t);
 return html`<div class="turn" data-turn=${t.id}><div class="ubub">${t.text}</div>${unsafeHTML(ops(t,all))}<div class="md">${a.done.map(x=>unsafeHTML(x.h))}</div>${a.tail?html`<div class="stream">${a.tail.split(/(?<=\s)/)}</div>`:nothing}${t.lists.map(l=>listTpl(t,l))}${unsafeHTML(endNote(c,t))}${t.state==='running'?nothing
  :html`<div class="tfoot"><button class="fork" data-act="fork" data-turn=${t.id} title="Mở card mới, Claude nhớ tới hết lượt này">${unsafeHTML(I.branch)}Rẽ nhánh từ đây</button></div>`}</div>`};
// ponytail: turns are keyed by their place in the list, which never changes (they are only added, or the last one starts over)
const threadTpl=(c,all)=>c.turns.length||c.queue.length?html`<div class="tw"><div class="thread" tabindex="0" role="log" aria-label="Hội thoại">${c.turns.map(t=>turnTpl(c,t,all))}${c.queue.map(q=>html`<div class="turn queued"><div class="ubub">${q.text||'Bắt đầu'}</div><small>${stateOf(c.status).busy?'Đang chờ Claude đọc':'Đang gửi…'}</small></div>`)}</div><button class="btn tobottom" data-act="bottom" hidden>${unsafeHTML(I.down)}Xuống cuối</button></div>`:nothing;
// at the bottom, new text scrolls along; once you scroll up, it stays where you read (th.free) and "Xuống cuối" shows
const atEnd=th=>th.scrollHeight-th.scrollTop-th.clientHeight<24;
function stick(root,force){const th=root.querySelector('.thread');if(!th)return;if(force)th.free=false;if(!th.free)th.scrollTop=th.scrollHeight;th.nextElementSibling.hidden=!th.free}
document.addEventListener('scroll',e=>{const th=e.target;if(!th.matches?.('.thread'))return;th.free=!atEnd(th);th.nextElementSibling.hidden=!th.free},true);
function todos(t){
 const l=t?.todos||[];if(!l.length)return '';const n=l.filter(x=>x.done).length;
 if(n===l.length)return `<div class="todos all">${I.check}${n}/${n} việc</div>`;
 return `<div class="todos">${l.map(x=>`<div class="td${x.done?' ok':''}"><span class="s">${x.done?I.check:''}</span>${esc(x.t)}</div>`).join('')}</div>`;
}
// A card split off from another one, not started yet. Its text came from Claude and will be sent as your words, so all of it is here to
// read before you press Bắt đầu: nothing is cut, and a box that scrolls says so (the same note as on a permission request).
const isTask=c=>c.status==='todo'&&!c.turns.length&&!c.meta&&!!c.title;
const taskBox=c=>`<div class="perm">${c.summary?`<div class="cmd ask"><span>${reveal(c.summary)}</span></div>${FOLD}`:''}${c.queue.length?'':'<div class="btns"><button class="btn pri" data-act="start">Bắt đầu</button></div>'}</div>`;
const titleOf=c=>`<div class="title${isTask(c)?' all':''}" title="${esc(c.turns[0]?.text??nameOf(c))}">${isTask(c)?reveal(c.title):esc(nameOf(c))}</div>`;
// what a card says before its first turn: the work itself
const brief=c=>c.turns.length?'':(isTask(c)?taskBox(c):c.summary?`<div class="sum brief">${esc(c.summary)}</div>`:'')+(c.assignee||c.file?`<div class="meta">${c.assignee?who(c.assignee):''}<span class="sp"></span>${c.file?`<code>${esc(c.file)}</code>`:''}</div>`:'');
const nameOf=c=>c.title||(c.meta?'Nhánh mới':'Việc mới');
const planBtns=`<button class="btn pri" data-act="approve" data-mode="edits">Duyệt · tự nhận sửa file</button><button class="btn" data-act="approve" data-mode="ask">Duyệt · hỏi từng lần</button>`;
// A permission request, the same on the card, in the strip and in the history: a verb that fits the tool, then exactly what it will do.
// d = {tool, command, change?} (docs/UI-SPEC.md §5); reveal() spells out characters that would not show.
const VERB={Bash:'chạy lệnh',Write:'ghi file',Edit:'sửa file',NotebookEdit:'sửa notebook',Read:'đọc file',WebFetch:'mở trang web',WebSearch:'tìm trên web'};
const CELL={insert:'thêm ô vào notebook',delete:'xóa ô trong notebook'};
const FOLD='<div class="cut fold-note">Khung trên còn phần chưa hiện: cuộn trong khung để xem hết.</div>';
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
 const all=b=>`<div class="perm">${b}${FOLD}</div>`;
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
const zones=c=>decideBox(c)+runBox(c)+nextBox(c);
// what the agent made (desk.attach): one chip each, opens the viewer in the expanded card
const AICON={md:I.doc,html:I.web,diff:I.doc},AKIND={md:'Tài liệu',html:'HTML',diff:'Thành quả'};
const artChips=c=>c.artifacts?.length||c.changes?.length?`<div class="arts">${(c.artifacts||[]).map(a=>`<button class="art" data-act="art" data-a="${esc(a.id)}" title="${esc(a.path||a.title)}">${AICON[a.kind]}<span>${esc(a.title)}</span>${a.versions.length>1?`<small>v${a.versions.length}</small>`:''}</button>`).join('')}${c.changes?.length?`<button class="art" data-act="art" data-a="changes">${I.doc}<span>Thành quả</span><small>${c.changes.length} file</small></button>`:''}</div>`:'';
// a card's artifact by id; 'changes' is the files a card changed, shown in the same viewer (no versions)
const artOf=(c,id)=>id==='progress'?worked(c)&&{id,kind:'progress',title:nameOf(c),versions:[{content:''}]}:id==='changes'?c?.changes?.length&&{id,kind:'diff',title:c.title||'Kết quả',path:`${c.changes.length} file`,changes:c.changes,versions:[{content:''}]}:c?.artifacts?.find(a=>a.id===id);
const docArt=d=>artOf(cards.get(d.src),d.art);
// changed files: [{path, from?, status, lines, add?, del?}] (docs/UI-SPEC.md §2)
const FST={modified:['M','Sửa'],added:['A','Thêm'],deleted:['D','Xóa'],renamed:['R','Đổi tên']};
const fAdd=f=>f.add??f.lines?.filter(l=>l.k==='+').length??0,fDel=f=>f.del??f.lines?.filter(l=>l.k==='-').length??0;
const fStat=f=>{const [k,t]=FST[f.status]||FST.modified;return `<span class="fst ${f.status||'modified'}" title="${t}">${k}</span>`};
const fPath=f=>f.from?`${esc(f.from)} → ${esc(f.path)}`:esc(f.path);
const NOLINES={lon:['file lớn','File quá lớn để so từng dòng.'],nhiphan:['nhị phân','File nhị phân, không so từng dòng được.'],bash:['qua lệnh','Đổi qua lệnh, không có bản cũ để so.']};
const noLines=f=>f.lines?.length?null:NOLINES[f.hidden||f.via]; // why a changed file has no diff to show
const fNums=f=>noLines(f)?`<small>${noLines(f)[0]}</small>`:f.status==='renamed'&&!f.lines?.length?'':`<span class="add">+${fAdd(f)}</span><span class="del">−${fDel(f)}</span>`; // a pure rename has no numbers to show
// An agent's HTML runs in src/frame.html (its own origin and CSP, never the desk's): the frame asks for its document once it is up.
const frame=(cls,a,v)=>`<iframe class="${cls}" sandbox="allow-scripts" title="${esc(a.title)}" src="src/frame.html" data-doc="${esc(frameDoc(v.content))}"${cls==='thumbf'?' tabindex="-1"':''}></iframe>`;
addEventListener('message',e=>{if(e.data!=='dp-frame')return;const f=[...document.querySelectorAll('iframe[data-doc]')].find(f=>f.contentWindow===e.source);f?.contentWindow.postMessage(f.dataset.doc,'*')});
// The card's regions are lit parts: a region whose string did not change keeps its DOM (focus, typed text, iframes).
// The old string helpers escape themselves, so they go in through unsafeHTML.
const syncSend=el=>el.querySelectorAll('.send').forEach(b=>b.disabled=!conn.connected); // by hand, not in the string
const workTpl=c=>html`${unsafeHTML(`<div class="head">${stChip(c.status)}${c.ref?chip('id',reveal(c.ref)):''}${folderChip(c)}${headBtns(c)}</div>
  ${titleOf(c)}${c.meta?`<div class="from">${I.branch}<span>${esc(c.meta)}</span></div>`:''}`)}${unsafeHTML(brief(c))}${threadTpl(c)}${unsafeHTML(todos(last(c)))}${unsafeHTML(artChips(c))}${unsafeHTML(zones(c))}${unsafeHTML(errBox(c))}${foot(c)}<i class="rsz" title="Kéo để đổi cỡ, bấm đúp để về cỡ thường"></i>`;
const SOME=8; // files listed on a Thành quả card; the rest are one click away
// Thành quả và Tiến độ không chép lại tên việc: card nguồn ở ngay bên cạnh, tên nằm ở title của đầu card
function docHtml(c){ // a pinned artifact: always its latest version
 if(c.art==='progress')return progHtml(c);
 const a=docArt(c),v=a?.versions.at(-1),s=cards.get(c.src),said=c.art==='changes'&&s?.changed?.body; // what Claude said in the turn that last changed the files
 return c.art==='changes'?`<div class="head" title="${esc(s?nameOf(s):'Việc đã đóng')}">${chip('id',AKIND.diff)}${a?`<span class="time">${a.changes.length} file</span>`:''}<span class="sp"></span>${a?`<button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button>`:''}<button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  ${said?`<div class="planbox md docbox said">${md(said)}</div>`:''}
  ${a?`<div class="flist">${a.changes.slice(0,SOME).map(f=>`<div>${fStat(f)}<code title="${fPath(f)}">${fPath(f)}</code><span class="sp"></span>${fNums(f)}</div>`).join('')}${a.changes.length>SOME?`<button class="art" data-act="expand">và ${a.changes.length-SOME} file nữa</button>`:''}</div>`:'<div class="sum">Không còn thay đổi nào: các file đã về như trước khi card này sửa.</div>'}`
  :a?`<div class="head">${chip('id',AKIND[a.kind])}${a.versions.length>1?`<span class="time">v${a.versions.length}</span>`:''}<span class="sp"></span><button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button><button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  <div class="title">${AICON[a.kind]}${esc(a.title)}</div>${a.path&&a.path!==a.title?`<div class="fold">${esc(a.path)}</div>`:''}
  ${a.kind==='md'?`<div class="planbox md docbox">${md(v.content)}</div>`:`<div class="thumb">${frame('thumbf',a,v)}</div>`}`:'';
}
/* BẢN THỬ (chưa có plan): card Tiến độ. Mỗi mốc của một việc là một dòng trên một card đi kèm, tự ra bàn như Thành quả.
   Mốc lấy từ những gì bàn đã biết: câu bạn nhờ, quyết định của bạn, todo xong, file đổi, tài liệu, lượt xong / dừng / lỗi. */
const MK={ask:'peri',you:'butter',todo:'mint',files:'peach',doc:'peri',done:'mint',bad:'rose'};
const worked=c=>!!c?.marks?.some(m=>!['ask','done','bad'].includes(m.k)); // a plain question and its answer need no such card
function mark(c,k,t){
 if(!alive(c)||c.type!=='work')return;const m=c.marks??=[];
 if(k==='files'&&m.at(-1)?.k==='files')m.pop(); // the count grows: one line
 m.push({k,t:String(t).replace(/\s+/g,' ').slice(0,120),at:Date.now()});
}
const hhmm=t=>new Date(t).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
function progHtml(c){
 const s=cards.get(c.src),ms=s?.marks||[],busy=s&&stateOf(s.status).busy;
 return `<div class="head" title="${esc(s?nameOf(s):'Việc đã đóng')}">${chip('id','Tiến độ')}<span class="time">${ms.length} mốc</span><span class="sp"></span><button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  <div class="marksw"><div class="marks">${ms.map((m,i,l)=>`<div class="mk${i===l.length-1&&!busy?' cur':''}" style="--c:var(--${MK[m.k]})"><i></i><span>${esc(m.t)}</span><time>${hhmm(m.at)}</time></div>`).join('')}${
   busy?`<div class="mk cur run" style="--c:var(--${stateOf(s.status).color})"><i></i><span>${esc(s.decide?'Đang chờ bạn…':s.busy||busy)}</span></div>`:''}</div></div>`;
}
// a long list scrolls in its box and follows the newest mark until you scroll up; "⋯" at an edge says there is more that way
const markEdges=m=>{const w=m.parentElement;w.classList.toggle('up',m.scrollTop>2);w.classList.toggle('down',m.scrollHeight-m.scrollTop-m.clientHeight>2)};
document.addEventListener('scroll',e=>{const m=e.target;if(!m.matches?.('.marks'))return;const c=cardOf(m);if(c){c.mfree=m.scrollHeight-m.scrollTop-m.clientHeight>24;c.mtop=m.scrollTop}markEdges(m)},true);
const noteHtml=c=>`<div class="head" style="margin:0 0 6px"><span class="sum" style="color:inherit;opacity:.6;font-size:11px;font-weight:600">GHI CHÚ</span>${headBtns(c)}</div><div class="txt" contenteditable="true">${esc(c.text||'')}</div>`;
// A pinned document takes what you type: it goes to the card that made it, saying which document you mean (onPrompt).
// Thành quả and Tiến độ have no box: typing there would add nothing to typing on the card itself.
const docAsk=c=>c.type==='doc'&&!['changes','progress'].includes(c.art);
const docFoot=c=>html`<div class="promptbox"><textarea class="prompt" rows="1" aria-label="Nhắn cho Claude về tài liệu này" placeholder="Hỏi hoặc nhờ sửa tài liệu này…"></textarea><button class="send" data-act="send" aria-label="Gửi">${unsafeHTML(I.send)}</button></div>`;
function wire(root,c,onCommand){ // lit keeps the prompt box across renders: wire it once
 const inp=root.querySelector('.prompt');if(!inp||inp.dataset.wired)return;inp.dataset.wired=1;
 attachInput(inp,{commands,files:()=>filesIn(c()?.cfg.folder),onCommand});
}
function render(c){
 // "done" is news to you (the "Mới xong" pile of the strip) until you open, type into or jump to the card
 if(c.status!==c.was){c.fresh=c.status==='done'&&c.type==='work';c.was=c.status;rows(c)}
 drawAgenda();refreshModal(c);
 c.el.dataset.status=c.status;life.state(c.el,c.status);
 paint(c.type==='work'?workTpl(c):c.type==='doc'?html`${unsafeHTML(docHtml(c))}${docAsk(c)?docFoot(c):nothing}`:html`${unsafeHTML(noteHtml(c))}`,c.inner);
 syncSend(c.inner);watchPerm(c.inner);wire(c.inner,()=>c,n=>runCommand(n,c.type==='doc'?cards.get(c.src):c));stick(c.inner);
 {const m=c.art==='progress'&&c.inner.querySelector('.marks');if(m){m.scrollTop=c.mfree?c.mtop:m.scrollHeight;markEdges(m)}}
 relayout();
 if(settings.autoPin&&(c.artifacts?.length||c.changes?.length||worked(c)))requestAnimationFrame(()=>autoPin(c));
 {const p=cards.get(c.pins?.progress);if(p)soon(p)} // its Tiến độ card says what it is doing now
}
const rows=c=>{const p=cards.get(c.parent);if(p?.turns.some(t=>t.lists.length))soon(p)}; // the list a card came from shows its state
const soon=c=>{c.sq||=requestAnimationFrame(()=>{c.sq=0;if(alive(c))render(c)})}; // text and log lines as they come: at most one drawing per frame
// settle cards and redraw edges once per frame, however many cards rendered (R9)
let layQ=0;const relayout=()=>{cancelAnimationFrame(layQ);layQ=requestAnimationFrame(()=>{settle();drawEdges()})};
function closeCard(c){
 const all=[];(function walk(x){all.push(x);kids(x).forEach(walk)})(c);
 // the whole branch leaves the desk now (backend sees it gone, decisions resolve); only the picture takes its time
 for(const x of all){x.confirm?.cancel();cards.delete(x.id);selected.delete(x.id);x.decide?.settle(x.decide.cancel);x.el.classList.add('burning');
  const g=edgeEls.get('e-'+x.id);if(g){g.setAttribute('class','eg burning');delete g.dataset.fresh;g.querySelector('path').removeAttribute('pathLength')}}
 backend.close?.(c,desk);
 drawAgenda();if(mcard&&!alive(mcard))closeModal();
 if(c.desk!==cur){for(const x of all){x.el.remove();edgeEls.get('e-'+x.id)?.remove();edgeEls.delete('e-'+x.id)}rows(c);return} // not on show: no effects
 const own=edgeEls.get('e-'+c.id);if(own){own.classList.replace('burning','fading');setTimeout(()=>{own.remove();edgeEls.delete('e-'+c.id)},300)}
 const p=cards.get(c.parent);if(p)refreshModal(p);rows(c);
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
   layer(c.desk).svg.appendChild(g);edgeEls.set(id,g);
   g.dataset.fresh=1;g.querySelector('path').setAttribute('pathLength','1');setTimeout(()=>{delete g.dataset.fresh;g.querySelector('path').removeAttribute('pathLength');g.classList.remove('fresh')},560)}
  const x1=p.x+p.el.offsetWidth,y1=p.y+36,x2=c.x,y2=c.y+36;
  g.querySelector('path').setAttribute('d',orth(x1,y1,x2,y2,c.y,c.y+c.el.offsetHeight));
  const [a,b]=g.querySelectorAll('.port');a.setAttribute('cx',x1);a.setAttribute('cy',y1);b.setAttribute('cx',x2);b.setAttribute('cy',y2);
  const cls=['eg'];if(c.type==='doc')cls.push('doc'); // dashed: a thing to look at, not work
 if(g.dataset.fresh)cls.push('fresh');
  if(stateOf(c.status).flow)cls.push('active');
  if(g.classList.contains('fading'))cls.push('fading');
  g.setAttribute('class',cls.join(' '));
 }
 const keep=g=>g.classList.contains('fading')||g.classList.contains('burning'); // a closing branch removes its own edges
 for(const [id,g] of edgeEls)if(!seen.has(id)&&!keep(g)){g.remove();edgeEls.delete(id)}
}


/* ===== desk API: the only surface a backend may use ===== */
const desk={
 root(data,on=cur){ // a new question card on the desk `on`, placed left of that desk's screen or under what is already on it
  const l=[...cards.values()].filter(k=>k.desk===on);let x,y;
  if(!l.length){const p=toWorld(90,Math.max(110,board.clientHeight/2-310),layer(on).cam);x=p.x;y=p.y} // a full chat is about 620px tall: its prompt box stays in view
  else{x=Math.min(...l.map(k=>k.x));y=Math.max(...l.map(subBottom))+120}
  return addCard({type:'work',...data,x,y,charSlot:0,desk:on});
 },
 child(parent,data,opts={}){
  if(!alive(parent))return null;const c=spawnChild(parent,{...data,...opts});
  if(claim(parent,c))soon(parent);
  if(parent.forking){parent.forking=false;focusPrompt(c)} // you asked for this branch: type right away
  return c;
 },
 turn(c,t){if(alive(c)){begin(c,t);mark(c,'ask',t.text||'Bắt đầu');c.fresh=false;render(c)}}, // Claude starts on this text (docs/UI-SPEC.md §5)
 unsent(c,id){ // texts Claude did not read go back to the prompt box, before what you typed since; id: just that one
  if(!alive(c))return;
  const mine=c.queue.find(q=>q.id===id);let ts;
  if(id){if(!mine)return;c.queue=c.queue.filter(q=>q!==mine);ts=[mine.text]}else ts=unqueue(c);
  if(ts.length)draft(c,[...ts,draftOf(c)].filter(Boolean).join('\n'));render(c);
 },
 update(c,patch){
  if(!alive(c))return;
  if(patch.status&&patch.status!=='wait')c.decide?.settle(c.decide.cancel); // no longer waiting on you
  const {body,todos,...rest}=patch,t=last(c);Object.assign(c,rest); // body and todos belong to the last turn; error to the card and, below, to the turn it ended
  if(t&&todos){const was=new Set(t.todos.filter(x=>x.done).map(x=>x.t));todos.filter(x=>x.done&&!was.has(x.t)).forEach(x=>mark(c,'todo',x.t));t.todos=todos}
  if(patch.changes){c.changed=t;if(patch.changes.length)mark(c,'files',`Đã đổi ${patch.changes.length} file`)}
  if(t&&body!=null){t.body=body;t.stream=''} // the final text replaces what streamed
  if(t?.state==='running'&&['done','error'].includes(patch.status)){const how=patch.status==='error'?'error':body==null?'stopped':'done';finish(c,how,{body,error:patch.error}); // done without an answer: stopped
   mark(c,how==='done'?'done':'bad',how==='done'?'Xong lượt này':how==='stopped'?'Đã dừng':patch.error||'Có lỗi')}
  if(patch.context!=null)setContext(patch.context,c.desk);render(c);
  const d=cards.get(c.pins?.changes);if(d){render(d);if(patch.changes)ping(d)} // its Thành quả card shows the last answer and the files
 },
 list(c,l){if(alive(c)){putList(c,l);render(c)}}, // rows of work, in the turn that is running (docs/UI-SPEC.md §5)
 stream(c,text){const t=last(c);if(alive(c)&&t){t.stream+=text;soon(c)}},
 log(c,line){const t=last(c);if(alive(c)&&t){t.logs.push(line);soon(c)}},
 mood:(c,state,bubble)=>alive(c)&&setChibi(c,state,bubble),
 celebrate:c=>alive(c)&&c.desk===cur&&life.celebrate(c.el), // confetti draws over the screen: none for a desk that is not on show
 // decisions sit on the card itself; each resolves with the user's answer, or its cancel value when the card closes or stops
 permission:(c,{tool,command,change})=>openDecision(c,'perm',{tool,command,change},false),
 choose:(c,{question,options,multi=false,at})=>openDecision(c,'choice',{question,options,multi,at,sel:new Set()},null),
 approve:(c,{plan})=>{if(alive(c))attach(c,{id:'plan',kind:'md',title:'Kế hoạch',content:plan});return openDecision(c,'plan',{plan},{ok:false})}, // a plan is also an artifact: its versions stay
 attach:(c,a)=>alive(c)?attach(c,a):null,
 run(c,{label,steps}){ // steps shown on the card; returns null if the card is gone
  if(!alive(c))return null;c.run={label,steps,step:0,result:null};c.status='working';render(c);
  const ok=()=>alive(c)&&c.run?.label===label;
  return{step:i=>{if(ok()){c.run.step=i;render(c)}},done:r=>{if(ok()){c.run.step=steps.length;c.run.result=r;desk.update(c,{status:'done',body:r})}}};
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
 if(a.versions.at(-1)?.content!==String(content??'')){a.versions.push({content:String(content??''),at:Date.now()});mark(c,'doc',`${AKIND[a.kind]}: ${a.title}${a.versions.length>1?` · v${a.versions.length}`:''}`)}
 render(c);
 const p=cards.get(c.pins?.[a.id]);if(p){render(p);ping(p)}
 return a.id;
}
// setting "Tự đưa ra bàn": documents and the changed files go to the desk by themselves, once, without moving the camera; one you close stays
// closed. At most OUT documents per turn, the rest stay buttons on the card. A plan waits for you on its own card, so it does not come out.
const OUT=3;
function autoPin(c){
 if(!settings.autoPin||!alive(c)||c.type==='doc')return;
 const ids=[...(c.artifacts||[]).map(a=>a.id).filter(id=>id!=='plan'),...(c.changes?.length?['changes']:[]),...(worked(c)?['progress']:[])],pins=c.pins??={},t=last(c)?.id;
 if(c.outTurn!==t){c.outTurn=t;c.outN=0}
 for(const id of ids)if(!(id in pins))pins[id]=id==='changes'||id==='progress'||c.outN++<OUT?spawnChild(c,{type:'doc',src:c.id,art:id,quiet:true}).id:null;
}
onChange(()=>cards.forEach(autoPin)); // turning it on brings out what is already on the desk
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
  const d={kind,...data,cancel,done:false,opened:performance.now()},t=last(c),keep=e=>t?.events.push({...e,at:t.logs.length}); // stays in the turn's history
  d.settle=(v,note)=>{if(d.done)return;d.done=true;if(c.decide===d)c.decide=null;res(v);
   if(!alive(c))return;if(note){keep({k:'decide',t:note});mark(c,'you',note);c.status='working'}render(c)};
  const {sel,...asked}=data;keep({k:'ask',kind,...asked});
  c.decide=d;c.status='wait';render(c);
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

/* what you typed: the prompt box on the card and the one in the expanded panel are one draft */
const boxes=c=>[c.el.querySelector('.prompt'),mcard===c&&modal.querySelector('.prompt')].filter(Boolean);
const draftOf=c=>(boxes(c).at(-1)?.value??'').trim();
const draft=(c,v)=>boxes(c).forEach(b=>b.value=v);
const typing=()=>document.activeElement?.matches('input,textarea,[contenteditable]');
const focusPrompt=c=>{if(!typing())c.el.querySelector('.prompt')?.focus({preventScroll:true})}; // never takes the focus from where you type
// user typed into a card, busy or not: it waits in the card until the backend says Claude reads it (desk.turn)
function onPrompt(c,text,typed){
 if(!alive(c))return;
 if(c.type==='doc'){ // a pinned document runs nothing: its card answers, and has to know which document you mean
  const s=cards.get(c.src),a=docArt(c);if(!s||!a||!docAsk(c)||blocked(s))return;
  draft(c,'');toast(`Đã gửi vào card “${nameOf(s)}”`);
  return onPrompt(s,`Về tài liệu "${a.path||a.title}": ${text}`);
 }
 if(blocked(c))return;
 if(typed)draft(c,'');
 const id=crypto.randomUUID();enqueue(c,{id,text});c.fresh=false;sound('send');
 if(!stateOf(c.status).busy){c.next=null;c.run=null} // a new turn: the old suggestions and steps are done with
 render(c);for(const el of [c.inner,mcard===c&&modal])if(el)stick(el,true);
 backend.prompt(c,text,desk,cfgOf(c,text),id)?.catch(e=>{desk.unsent(c,id);toast(e.message)}); // refused: say why, give the text back
}
// the running turn keeps its settings until you say something: the backend only hears of new ones with your next text
const later=c=>stateOf(c.status).busy?'Claude đang chạy: áp dụng từ câu kế tiếp bạn gửi':'';
const cfgOf=(c,text='',images=[])=>({...c.cfg,files:text.match(/@[^\s@]+/gu)||[],images});

/* ===== interactions ===== */
const cardOf=el=>cards.get(el.closest('.card')?.dataset.id);
const typedIn=b=>b.closest('.decide')?.querySelector('.other-in')?.value.trim()??'';
// a row (or several, or the words you selected) becomes a card that waits for you: nothing runs yet
const listOf=(c,b)=>{const w=b.closest('.wl');return c.turns.find(t=>t.id===w.dataset.turn).lists.find(l=>l.id===w.dataset.l)};
function splitOff(c,turn,items){
 if(blocked(c))return;
 items.forEach(i=>i.asked=true);render(c);
 backend.split(c,{turn,items:items.map(({title,detail,ref})=>({title,detail,ref}))},desk)?.catch(e=>{items.forEach(i=>i.asked=false);if(alive(c))render(c);toast(e.message)});
}
const sendPicks=(d,other)=>{const v=[...[...d.sel].sort((a,b)=>a-b).map(i=>d.options[i].label),...(other?[other]:[])];d.settle(v,`Bạn chọn: ${v.join(', ')}`)}; // several picks, and what you typed yourself
const ACT={
 send:(c,b)=>{const v=b.closest('.promptbox').querySelector('.prompt').value.trim();if(v)onPrompt(c,v,true)},
 fork:(c,b)=>{if(offline())return;c.forking=true;backend.split(c,{turn:b.dataset.turn,items:[]},desk)?.catch(e=>{c.forking=false;toast(e.message)})},
 start:(c,b)=>onPrompt(c,draftOf(c),true), // what you typed goes along; the backend puts the work itself in front
 lpick:(c,b)=>{const l=listOf(c,b),i=+b.closest('.wr').dataset.i;l.sel.has(i)?l.sel.delete(i):l.sel.add(i);render(c)},
 lsplit:(c,b)=>{const l=listOf(c,b),i=+b.closest('.wr').dataset.i;l.sel.delete(i);splitOff(c,b.closest('.wl').dataset.turn,[l.items[i]])},
 lall:(c,b)=>{const l=listOf(c,b),o=rowsOpen(l);o.every(n=>l.sel.has(n))?l.sel.clear():o.forEach(n=>l.sel.add(n));render(c)}, // every row that is not a card yet, or none
 lsplitsel:(c,b)=>{const l=listOf(c,b),is=[...l.sel].sort((x,y)=>x-y).map(i=>l.items[i]);l.sel.clear();splitOff(c,b.closest('.wl').dataset.turn,is)},
 lgo:(c,b)=>{const k=cards.get(listOf(c,b).items[+b.closest('.wr').dataset.i].card);if(k){closeModal();goTo(k)}},
 bottom:(c,b)=>stick(b.parentElement,true),
 close:c=>c.type==='doc'?closeCard(c):askClose(c), // user ✕ asks first (a pinned artifact runs nothing: it just goes); desk.close (backend) does not
 art:(c,b)=>openModal(c,b.dataset.a),
 expand:c=>openModal(c),
 allow:c=>c.decide?.settle(true,`Bạn đã cho phép: ${c.decide.command}`),
 deny:c=>c.decide?.settle(false,`Bạn đã từ chối: ${c.decide.command}`),
 pick:(c,b)=>{const d=c.decide,i=+b.dataset.i;if(!d)return;d.other=typedIn(b); // drawing the box again must not lose it
  if(!d.multi)return d.settle(d.options[i].label,`Bạn chọn: ${d.options[i].label}`);
  d.sel.has(i)?d.sel.delete(i):d.sel.add(i);render(c)},
 pickgo:(c,b)=>{if(c.decide?.sel.size)sendPicks(c.decide,typedIn(b))},
 approve:(c,b)=>{const m=b.dataset.mode;c.cfg.mode=m;c.decide?.settle({ok:true,mode:m},`Bạn đã duyệt kế hoạch · ${label('mode',m)}`)},
 planedit:c=>{if(!c.decide)return;c.decide.editing=true;render(c);c.el.querySelector('input.pnote')?.focus()},
 next:(c,b)=>{const a=c.next?.actions[+b.dataset.i];if(a)onPrompt(c,a.prompt??a.label)},
 stop:c=>{c.decide?.settle(c.decide.cancel);backend.stop?.(c,desk)},
 retry:c=>{if(!blocked(c))backend.retry?.(c,desk,cfgOf(c))?.catch(e=>toast(e.message))}, // the same turn again: desk.turn with its id starts it over
 cfg:(c,b)=>cfgMenu(b,c.cfg,p=>{Object.assign(c.cfg,p);render(c)},later(c)),
};
// Every button goes through here. A double-click must not answer the next decision, which opens right under the pointer:
// a repeated click does nothing, and a decision takes no answer until you had time to see it. Saying no, Stop and ✕ need no such wait.
const SEE=500,ANSWER=['allow','pick','pickgo','approve'];let answered=-SEE;
function act(c,b,e){
 const a=b.dataset.act,d=c.decide;
 if(e.detail>1||ANSWER.includes(a)&&performance.now()-Math.max(answered,d?.opened??0)<SEE)return;
 ACT[a]?.(c,b);
 if(d&&c.decide!==d)answered=performance.now();
}
document.addEventListener('keydown',e=>{if(e.repeat&&e.key==='Enter'&&e.target.closest?.('[data-act]'))e.preventDefault()},true); // Enter held down is one click
world.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;const c=cardOf(b);if(c)act(c,b,e)});
function promptKey(e,c){ // Enter sends, Shift+Enter is a new line; Enter that ends a Vietnamese syllable does neither
 if(e.key!=='Enter'||e.isComposing||e.shiftKey||!c)return;const t=e.target,v=t.value?.trim();
 if(t.matches('.prompt')){e.preventDefault();if(v)onPrompt(c,v,true)}else if(v)zoneKey(t,c,v);
}
world.addEventListener('keydown',e=>promptKey(e,cardOf(e.target)));
function zoneKey(t,c,v){ // Enter in a decision's text box, on the card or in the expanded panel
 if(t.matches('input.other-in')){const d=c.decide;if(d?.sel?.size)sendPicks(d,v);else d?.settle(v,`Bạn trả lời: ${v}`)}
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
 if(cardEl){const c=cardOf(cardEl);if(!c)return;
  if(e.target.closest('.rsz')){const th=c.el.querySelector('.thread');drag={size:c,sx:e.clientX,sy:e.clientY,w:c.el.offsetWidth,h:th?.offsetHeight};e.preventDefault();capture(e);return}
  if(e.target.closest('input,textarea,button,select,a,summary,[contenteditable],.thread,.planbox,.decide .cmd,.decide .diff'))return;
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
 else if(drag.size)resize(drag.size,drag.w+dx/cam.k,Math.abs(dy)>3&&drag.h?drag.h+dy/cam.k:0);
 else if(drag.box){const r=board.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;drag.ex=x;drag.ey=y;
  Object.assign(marquee.style,{left:Math.min(x,drag.sx)+'px',top:Math.min(y,drag.sy)+'px',width:Math.abs(x-drag.sx)+'px',height:Math.abs(y-drag.sy)+'px'})}
 else{for(const g of drag.group){g.c.x=g.ox+dx/cam.k;g.c.y=g.oy+dy/cam.k;g.c.moved=true;place(g.c)}drawEdges()}
});
board.addEventListener('pointerup',()=>{
 if(drag?.box&&drag.ex!=null){ // every card the box touches, in world coordinates
  const a=toWorld(Math.min(drag.sx,drag.ex),Math.min(drag.sy,drag.ey)),b=toWorld(Math.max(drag.sx,drag.ex),Math.max(drag.sy,drag.ey));
  select(here().filter(c=>c.x<b.x&&c.x+c.el.offsetWidth>a.x&&c.y<b.y&&c.y+c.el.offsetHeight>a.y).map(c=>c.id));
 }
 marquee.style.display='none';board.classList.remove('panning');document.querySelectorAll('.card.dragging').forEach(h=>h.classList.remove('dragging'));drag=null});
// the corner of a card: width of the card, height of its chat; kept until the page reloads. No size: back to the usual one
function resize(c,w,h){
 const fit=(v,a,b)=>Math.round(Math.max(a,Math.min(b,v)));
 c.el.style.width=w?fit(w,320,720)+'px':'';
 if(h||!w){c.el.classList.toggle('sized',!!h);c.el.style.setProperty('--th',h?fit(h,160,900)+'px':'')}
 stick(c.inner);relayout();
}
world.addEventListener('dblclick',e=>{if(e.target.closest('.rsz'))resize(cardOf(e.target))});
const scrolls=el=>el&&(el.matches('.planbox')||el.scrollHeight>el.clientHeight);
function* inScroll(el){while(el=el.closest('.prompt,.thread,.planbox,.marks,.decide .cmd,.decide .diff')){yield el;el=el.parentElement}}
board.addEventListener('wheel',e=>{
 if(!e.ctrlKey&&!e.metaKey&&[...inScroll(e.target)].some(scrolls))return; // a chat, a long plan or command scrolls by itself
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
 const d=$('#cdot'),a=acct();d.textContent=a?initial(a):'';d.style.cssText=dotStyle(a);d.title=a?.name??''; // whose desk the question goes to
 $('#catt').innerHTML=images.map((n,i)=>`<span class="att">🖼 ${esc(n)}<button data-i="${i}" aria-label="Gỡ ảnh">×</button></span>`).join('');
};
function openComposer(){comp.classList.add('on');ctext.value='';comp.classList.remove('typed');images=[];syncComposer();setTimeout(()=>ctext.focus(),50)}
function closeComposer(){comp.classList.remove('on')}
function pickFolder(then){
 const f=settings.claude.folder,use=f=>{set({claude:{...settings.claude,folder:f}});syncComposer();then?.()};
 folderMenu($('#cfold'),f,[...new Set([...(backend.folders?.(cur)??[]),...(f?[f]:[])])],use,()=>{
  if(!backend.browse)return toast('Chọn thư mục — có ở bản thật');
  pickDir(backend.browse,f).then(p=>{if(p)use(p);if(comp.classList.contains('on'))ctext.focus()});
 });
}
function submitComposer(){const v=ctext.value.trim();if(!v)return ctext.focus();if(offline())return;
 if(settings.claude.folder===undefined)return pickFolder(submitComposer); // like Claude Code: a folder, or explicitly none, before the first question
 closeComposer();backend.ask(v,desk,{...settings.claude,files:v.match(/@[^\s@]+/gu)||[],images},cur) // the desk on show when you press send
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
 if(name==='/model')return anchor&&cfgMenu(anchor,c?c.cfg:settings.claude,p=>{if(c){Object.assign(c.cfg,p);render(c)}else{set({claude:{...settings.claude,...p}});drawTop();syncComposer()}},c&&later(c));
 if(name==='/plan'){if(c){c.cfg.mode='plan';render(c);if(later(c))return toast('Plan mode từ câu kế tiếp')}else{set({claude:{...settings.claude,mode:'plan'}});drawTop();syncComposer()}return toast('Đã bật Plan mode')}
 if(name==='/compact'){if(!MOCK)return toast('Nén ngữ cảnh — có ở bản sau');setContext(12,c?.desk);if(c)desk.log(c,'✓ Đã nén ngữ cảnh');return toast('Đã nén ngữ cảnh')}
 if(name==='/clear'||name==='/rewind')return toast('Chưa quyết: phụ thuộc card ↔ session');
 if(c)onPrompt(c,name);else{ctext.value=name;submitComposer()}
}
// the context ring: each desk remembers its own number, the ring shows the one of the desk on show
function setContext(p,id=cur){layer(id).ctx=Math.min(100,Math.round(p));if(id===cur)drawCtx()}
function drawCtx(){const p=layer(cur).ctx,r=$('#ctx');r.querySelector('.v').setAttribute('stroke-dashoffset',(50.3*(1-p/100)).toFixed(1));r.querySelector('b').textContent=p+'%'}
$('#bigplus').innerHTML=I.plus;$('#bigplus').onclick=openComposer;

/* toolbar & top */
const drawTop=initTopBar($('#cfgbar'));
$('#tb-new').innerHTML=I.plus+'Hỏi Claude';$('#tb-new').onclick=openComposer;
$('#tb-note').innerHTML=I.note+'Ghi chú';
$('#tb-note').onclick=()=>{const p=toWorld(board.clientWidth/2-110,board.clientHeight/2-60);const n=addCard({type:'note',x:p.x,y:p.y,text:''});setTimeout(()=>n.el.querySelector('.txt').focus(),60)};
// zoom cluster (bottom left): − · the level, a click on it goes back to 100% · + · fit the desk on show. Zooms about the middle of the screen
function zoomTo(k){k=Math.min(1.6,Math.max(.35,k));const mx=board.clientWidth/2,my=board.clientHeight/2,w=toWorld(mx,my);cam.k=k;cam.x=mx-w.x*k;cam.y=my-w.y*k;applyCam(true)}
$('#zout').innerHTML=I.minus;$('#zout').onclick=()=>zoomTo(cam.k/1.2);$('#zin').innerHTML=I.plus;$('#zin').onclick=()=>zoomTo(cam.k*1.2);$('#zoomlbl').onclick=()=>zoomTo(1);
$('#tb-fit').innerHTML=I.fit;$('#tb-fit').onclick=fitView;
const syncMode=()=>{$('#theme').innerHTML=document.documentElement.dataset.mode==='dark'?I.sun:I.moon};
$('#theme').onclick=()=>set({mode:document.documentElement.dataset.mode==='dark'?'light':'dark'});
onChange(syncMode);syncMode();
$('#customize').innerHTML=I.gear;$('#customize').onclick=()=>togglePanel();
initPanel({button:$('#customize'),toast:t=>toast(t),account:()=>({acct:acct(),list:accts}),desks:backend.desks,
 cfg:p=>{set({claude:{...settings.claude,...p}});drawTop();syncComposer()}, // a default for new cards, picked on the account page
 preview:async()=>{ // the whole lifecycle of the chosen style, every registered state included
 const p=toWorld(board.clientWidth/2-110,board.clientHeight/2-60);
 const n=addCard({type:'work',x:p.x,y:p.y,ref:'XEM-THỬ',title:'Xem thử vòng đời',summary:'xuất hiện → mọi trạng thái → ăn mừng → gồng → biến mất',assignee:{name:'Bạn',color:'peri'},file:'src/life.js'});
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
// the connection and the account of the desk on show, as one dot and (when something is wrong) one notice: src/desks.js notice()
function drawNotice(){
 const n=notice(conn,acct()),dot=$('#conn'),el=$('#notice'),b=$('button',el);
 dot.title=n.text;dot.setAttribute('aria-label',n.text);dot.style.setProperty('--c',`var(--${n.color})`);
 el.hidden=!n.show;$('span',el).textContent=n.text;
 const a=n.action==='login'?{label:'Đăng nhập',run:()=>togglePanel(true,'acct')}:conn.action;
 b.hidden=!a;if(a){b.textContent=a.label;b.onclick=a.run}
}
backend.onStatus?.(s=>{conn=s;$('#conn').hidden=false;drawNotice();syncSend(document)});
const syncChars=()=>document.body.classList.toggle('no-chars',!settings.showChars);
onChange(syncChars);syncChars();
/* radio: the player is src/radio.js; here is only the bar */
const radio=createRadio(new Audio(),syncRadio,settings.radio);
function syncRadio(){const t=radio.track,ch=radio.channel.name,st=$('#rnote'),play=$('#rplay'),label=radio.on?'Tạm dừng':'Phát';
 const note=radio.failed?'Không tải được nhạc':radio.busy?(radio.skipping?'Bài lỗi, thử bài khác…':'Đang tải…'):'';
 $('#lofi').classList.toggle('playing',radio.on&&!radio.busy);$('#rname').textContent=t.name;$('#rch').textContent=ch;$('#rpick').setAttribute('aria-label',`Chọn kênh nhạc, đang chọn ${ch}`);
 $('#lofi').title=`${ch}: ${t.name} · ${t.album}\nMusic by ${CREDIT.by}, ${CREDIT.license}, jazzplaylist.com`;
 $('#rby').hidden=!!note;st.textContent=note;st.classList.toggle('bad',radio.failed);
 play.innerHTML=radio.on?I.pause:I.play;play.title=label;play.setAttribute('aria-label',label);
 if(radio.failed)toast('Radio không tải được nhạc. Kiểm tra mạng rồi bấm phát lại.')}
$('#rby').href=CREDIT.source;$('#rby').textContent=`${CREDIT.by} · ${CREDIT.license}`;
$('#rpick').onclick=()=>pickMenu($('#rpick'),'Kênh nhạc',CHANNELS.map(c=>({id:c.id,name:c.name,note:`${c.tracks.length} bài`})),radio.channel.id,id=>{if(id!==radio.channel.id){set({radio:id});radio.tune(id)}},$('#lofi'));
$('#rprev').innerHTML=I.prev;$('#rnext').innerHTML=I.next;
$('#rprev').onclick=()=>radio.step(-1);
$('#rnext').onclick=()=>radio.step(1);
$('#rplay').onclick=()=>radio.toggle();
syncRadio();
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('on');clearTimeout(el._t);el._t=setTimeout(()=>el.classList.remove('on'),1800)}

/* account tabs: one desk each. Work goes on while a desk is hidden; its tab then shows what needs you (drawAgenda) */
const tabs=$('#tabs');let tabHTML='';
for(const g of ['you','run']){const col=Object.values(STATES).find(s=>s.group===g)?.color||'line';tabs.style.setProperty('--'+g,`var(--${col})`);tabs.style.setProperty(`--${g}-t`,`var(--${col}-t)`)}
function drawTabs(counts){
 const h=accts?tabsHtml(accts,cur,counts):'';$('#tabadd').hidden=!accts||accts.length>=MAX;
 if(h!==tabHTML){tabs.innerHTML=tabHTML=h;tabs.querySelector('.on')?.scrollIntoView({block:'nearest',inline:'nearest'})} // rebuilding under the pointer would swallow a click; with many tabs the open one stays in view
}
// everything outside the canvas that speaks about the desk on show
function syncDesk(){setModels(acct()?.models);$('#empty').classList.toggle('gone',layer(cur).used);drawCtx();drawTop();drawAccount();syncComposer();drawNotice();drawAgenda()}
function showDesk(id){ // the composer stays as it is, with what you typed
 if(id===cur||!accts?.some(a=>a.id===id))return;
 closeModal();closeMenu();agOpen=null;select([]);drag=null;board.classList.remove('panning'); // a pan in progress must not move the other desk
 layer(cur).el.classList.add('off');cur=id;cam=layer(id).cam;layer(id).el.classList.remove('off');
 // model, mode, effort and folder are per desk: `settings.claude` is always the ones of the desk on show
 set({desks:{...settings.desks,[settings.desk]:settings.claude},desk:id,claude:{...DEFAULTS.claude,...settings.desks[id]}});
 applyCam();syncDesk();
}
function dropDesk(id){ // its account is gone, and the backend dropped its cards already: they leave at once, no effects
 for(const c of [...cards.values()])if(c.desk===id){c.confirm?.cancel();cards.delete(c.id);selected.delete(c.id);c.decide?.settle(c.decide.cancel);edgeEls.delete('e-'+c.id)}
 layers.get(id).el.remove();layers.delete(id);if(mcard&&!alive(mcard))closeModal();
}
tabs.onclick=e=>{const b=e.target.closest('[data-desk]');if(b)b.dataset.desk===cur?togglePanel(undefined,'acct'):showDesk(b.dataset.desk)}; // the open tab: its account page, or away if that is open
// `+`: a tab for a Claude Code instance, one that is on the machine or a new one. Locked while the backend answers: a double click opens one
$('#tabadd').onclick=e=>{const b=e.currentTarget,wait=p=>{b.disabled=true;return p.catch(e=>toast(e.message)).finally(()=>{b.disabled=false})};
 wait(backend.desks.instances().then(list=>addMenu(b,addMenuHtml(list),newInstance,
  inst=>wait(backend.desks.add(inst).then(id=>{showDesk(id);togglePanel(true,'acct')})),toast)))}; // a new tab opens on its account page, to sign in if it has to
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
function piles(){const p={you:[],run:[],done:[]};for(const c of here()){const g=pileOf(c);if(g)p[g].push(c)}return p} // the desk on show
const pileColor=g=>`var(--${Object.values(STATES).find(s=>s.group===g)?.color||'line'})`;
const cardName=c=>(c.ref?c.ref+' · ':'')+nameOf(c);
const cardSub=c=>{const s=stateOf(c.status);return c.status==='error'?c.error||s.label:s.busy?(c.decide?'Đang chờ bạn…':c.busy||s.busy):s.label};
// a permission request is answered right in the list (same ACT as on the card); bigger decisions still go to the card
const agRow=c=>{const perm=c.decide?.kind==='perm',pickOne=c.decide?.kind==='choice';
 return `<div class="ag-it"><button data-go="${c.id}"><i style="--c:var(--${stateOf(c.status).color})"></i><span class="tt">${esc(cardName(c))}</span>${perm||pickOne?'':`<span class="sub">${esc(cardSub(c))}</span>`}</button>`+(pickOne?`<div data-id="${c.id}">${decideBox(c)}</div>`:'')
  +(perm?`<div class="ag-perm">${permBody(c.decide)}</div><div class="btns"><button class="btn pri" data-act="allow" data-id="${c.id}">Cho phép</button><button class="btn danger" data-act="deny" data-id="${c.id}">Từ chối</button></div>`:'')+`</div>`};
function drawAgenda(){cancelAnimationFrame(agQ);agQ=requestAnimationFrame(()=>{
 const p=piles(),counts={};let need=0; // the strip speaks about the desk on show; the tabs and the page title about every desk
 for(const c of cards.values()){const g=pileOf(c),n=counts[c.desk]??={you:0,run:0};if(g==='you'){n.you++;need++}else if(g==='run')n.run++}
 document.title=(need?`(${need}) `:'')+TITLE;drawTabs(counts);
 agenda.classList.toggle('on',here().length>0);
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
 if(a){const c=cards.get(a.closest('[data-id]')?.dataset.id);if(c)act(c,a,e)}
 else if(g){agOpen=agOpen===g.dataset.g?null:g.dataset.g;drawAgenda()}
 else if(go)goTo(cards.get(go.dataset.go));
});
agenda.addEventListener('keydown',e=>promptKey(e,cards.get(e.target.closest('[data-id]')?.dataset.id)));
document.addEventListener('pointerdown',e=>{if(agOpen&&!agenda.contains(e.target)){agOpen=null;drawAgenda()}},true);
function nextNeedingYou(){ // G: the next card that needs you, round and round
 const l=piles().you;if(!l.length)return toast('Không có việc nào cần bạn');
 agNext=(agNext+1)%l.length;goTo(l[agNext]);
}

/* expanded card: the same chat with more room, or something the agent made */
const modal=$('#modal');let mcard=null,mQ=0,mArt=null; // mArt: the artifact on show {id, v: version index or null for the latest, cmp}
const viewKey=()=>mArt?`${mArt.id}:${mArt.v}:${mArt.cmp}`:'';
const crumbName=c=>c.type==='doc'?docArt(c)?.title||'Bản ghim':c.ref||nameOf(c);
const forCard=(c,h)=>h?`<div data-card="${c.id}">${h}</div>`:''; // actions in the panel run on this card through ACT
const diffRows=(ls,out=esc)=>ls.map(l=>`<div class="${l.k==='+'?'a':l.k==='-'?'d':''}">${l.k===' '?' ':l.k} ${out(l.t)}</div>`).join('');
// an artifact in the panel: versions, compare with the one before, pin to the desk
function diffView(a){ // file list on the left, the chosen file's diff on the right; ↑ ↓ moves between files
 const fs=a.changes,i=Math.min(mArt.f||0,fs.length-1),f=fs[i];
 return `<div class="dv"><div class="dvl">${fs.map((x,j)=>`<button data-f="${j}"${j===i?' class="on"':''} title="${fPath(x)}">${fStat(x)}<span>${esc(x.path.split('/').pop())}</span>${fNums(x)}</button>`).join('')}</div>
  <div class="dvr" data-path="${esc(f.path)}"><div class="dvh">${fStat(f)}<code>${fPath(f)}</code></div>${f.lines?.length?`<div class="diff">${diffRows(f.lines)}</div>`:`<div class="sum">${noLines(f)?.[1]??(f.status==='renamed'?'Chỉ đổi tên, nội dung giữ nguyên.':'Không có dòng nào để hiện.')}</div>`}</div></div>`;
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
 const on=mcard===c&&modal.classList.contains('on'),was=on?{pn:modal.querySelector('.pf input.pnote')?.value,top:modal.querySelector('.pb')?.scrollTop,view:viewKey()}:null;
 saveDraft();
 if(art!==undefined)mArt=art?{id:art,v:null,cmp:false}:null;else if(mcard!==c)mArt=null;
 const A=mArt&&artOf(c,mArt.id);if(!A)mArt=null;
 const same=was?.view===viewKey();
 mcard=c;c.fresh=false;drawAgenda();
 const chain=[];for(let x=cards.get(c.parent);x;x=cards.get(x.parent))chain.unshift(x);
 const ks=kids(c),noting=A?.id==='plan'&&c.decide?.kind==='plan'; // the plan waits on you: the box below takes notes on it
 const head=`<div class="ph"><div class="phm">${chain.length||A?`<div class="crumbs">${(A?[...chain,c]:chain).map(x=>`<button data-go="${x.id}">${esc(crumbName(x))}</button><span>›</span>`).join('')}</div>`:''}
   <div class="pht">${A?`${chip('id',AKIND[A.kind])}<div class="title">${esc(A.title)}</div>`:`${c.ref?chip('id',esc(c.ref)):''}<div class="title">${esc(nameOf(c))}</div>${stChip(c.status)}`}</div></div>
   <span class="sp"></span>${c.cfg.folder!==undefined?`<span class="badge" title="${esc(c.cfg.folder??'Không thư mục')}">${esc(folderName(c.cfg.folder))}</span>`:''}<span class="badge">${esc(label('model',c.cfg.model))}</span><button class="ico" id="mclose" aria-label="Đóng">${I.close}</button></div>`;
 const kidChips=ks.length?`<div class="kids"><span class="kl">Card nối sau</span>${ks.map(k=>`<button data-go="${k.id}"><i style="--c:var(--${stateOf(k.status).color})"></i>${esc(crumbName(k))}</button>`).join('')}</div>`:'';
 // lit keeps what did not change (the selection, the text you typed, the "ask about this" button, the scroll)
 paint(html`<div class="panel" style="--st:var(--${stateOf(c.status).color})">${unsafeHTML(head)}
  ${A?html`<div class="pb">${unsafeHTML(`<section class="mres view">${artView(A)}</section>${noting?forCard(c,`<div class="btns wrap">${planBtns}</div>`):''}`)}</div>`
   :html`<div class="pb chat" data-card=${c.id}>${unsafeHTML(c.meta||brief(c)?`<div class="pbrief">${c.meta?`<div class="from">${I.branch}<span>${esc(c.meta)}</span></div>`:''}${isTask(c)?titleOf(c):''}${brief(c)}</div>`:'')}${threadTpl(c,true)}</div>`}
  <div class="pf" data-card=${c.id}>${noting?unsafeHTML(`<div class="promptbox"><input class="pnote" placeholder="Góp ý để Claude sửa kế hoạch… (Enter)"></div>`)
   :html`${unsafeHTML(A?'':todos(last(c)))}${unsafeHTML(A?'':artChips(c))}${unsafeHTML(A?'':zones(c))}${unsafeHTML(A?'':errBox(c))}${unsafeHTML(A?'':kidChips)}${foot(c)}`}</div></div>`,modal);
 syncSend(modal);watchPerm(modal);
 modal.classList.add('on');
 wire(modal,()=>mcard,n=>{const k=mcard;closeModal();runCommand(n,k)}); // lit may keep the box while you move between cards
 const mi=modal.querySelector('.prompt'),v=c.el.querySelector('.prompt')?.value??'';if(mi&&mi.value!==v)mi.value=v; // the card's own draft
 const pn=modal.querySelector('.pf input.pnote');if(pn)pn.value=was?.pn??'';
 if(A)modal.querySelector('.pb').scrollTop=same?was.top:0; // lit keeps .pb: a new view starts at the top
 else stick(modal,!same); // ...and a chat at its end
 if(!same)hideQuote();
}
const saveDraft=()=>{const v=modal.querySelector('.prompt')?.value,b=mcard?.el.querySelector('.prompt');if(b&&v!=null&&b.value!==v)b.value=v};
// the card on show changed (a decision, a new state, a new child): draw the panel again, once per frame
function refreshModal(c){
 if(!mcard||!modal.classList.contains('on'))return;
 if(c!==mcard&&c.parent!==mcard.id&&c.id!==mcard.parent)return;
 cancelAnimationFrame(mQ);mQ=requestAnimationFrame(()=>mcard&&openModal(mcard)); // it may close within the frame
}
modal.addEventListener('click',e=>{
 if(e.target===modal||e.target.closest('#mclose'))return closeModal();
 if(e.target.closest('#mback'))return openModal(mcard,null);
 const fb=e.target.closest('[data-f]');if(fb&&mArt){mArt.f=+fb.dataset.f;return openModal(mcard)}
 const vb=e.target.closest('[data-v]');if(vb&&mArt){const i=+vb.dataset.v,n=artOf(mcard,mArt.id).versions.length;mArt.v=i===n-1?null:i;mArt.cmp=false;return openModal(mcard)} // the latest keeps following new versions
 if(e.target.closest('#mcmp')&&mArt){mArt.cmp=!mArt.cmp;return openModal(mcard)}
 if(e.target.closest('#mfull'))return modal.querySelector('iframe.frame')?.requestFullscreen?.();
 if(e.target.closest('#mpin')&&mArt)return pin(mcard,mArt.id);
 const go=e.target.closest('[data-go]');if(go){const k=cards.get(go.dataset.go);if(k)openModal(k,null);return}
 const b=e.target.closest('[data-act]'),c=b&&cards.get(b.closest('[data-card]')?.dataset.card);if(!c)return;
 act(c,b,e);
 if(b.dataset.act==='planedit')requestAnimationFrame(()=>requestAnimationFrame(()=>modal.querySelector('input.pnote')?.focus()));
});
modal.addEventListener('keydown',e=>{const t=e.target;promptKey(e,cards.get(t.closest('[data-card]')?.dataset.card));if(e.key==='Enter'&&!e.isComposing&&t.matches('input.pnote,input.other-in'))t.value=''});
// Select words in an answer, on the card or in the panel: ask about just that part (the quote goes in front of what you type), or make
// it a piece of work of its own. On a plan that waits on you, the quote goes to the note box instead.
const qbar=$('#qbar');let quote=null; // {c, input, turn, t: the words, file}
const hideQuote=()=>{quote=null;qbar.hidden=true};
function showQuote(){
 const sel=getSelection(),t=sel.toString().trim(),a=sel.anchorNode,el=a?.nodeType===1?a:a?.parentElement;
 const pane=el?.closest('#modal .pb'),box=pane||el?.closest('.card.work .thread'),c=pane?mcard:box&&cardOf(box),ans=el?.closest('.turn>.md,.turn>.stream');
 const input=pane?modal.querySelector('.prompt')||modal.querySelector('.pf input.pnote'):c?.el.querySelector('.prompt');
 if(!t||!box?.contains(sel.focusNode)||!input||!pane&&!ans)return hideQuote();
 const note=!input.matches('.prompt'),[ask,split]=qbar.children;
 quote={c,input,t,turn:ans?.parentElement.dataset.turn,file:el.closest('[data-path]')?.dataset.path}; // a line of a diff: say which file
 ask.textContent=note?'Góp ý đoạn này':'Hỏi về đoạn này';split.hidden=!quote.turn;qbar.hidden=false;
 const r=sel.getRangeAt(0).getBoundingClientRect(),w=qbar.offsetWidth/2+8;
 qbar.style.left=Math.max(w,Math.min(innerWidth-w,r.left+r.width/2))+'px';qbar.style.top=(r.top>100?r.top-36:r.bottom+6)+'px';
}
document.addEventListener('mouseup',e=>{if(!qbar.contains(e.target))setTimeout(showQuote)});
document.addEventListener('selectionchange',()=>{if(quote&&getSelection().isCollapsed)hideQuote()});
for(const ev of ['scroll','wheel'])document.addEventListener(ev,()=>quote&&hideQuote(),{capture:true,passive:true}); // the words moved away
qbar.addEventListener('mousedown',e=>e.preventDefault()); // keep the selection while clicking
qbar.addEventListener('click',e=>{
 if(!quote)return;const {c,input,t,turn,file}=quote,one=t.replace(/\s+/g,' ');
 if(e.target===qbar.firstElementChild){input.value=`> ${file?file+': ':''}"${one.length>200?one.slice(0,200)+'…':one}" · ${input.value}`;input.focus()}
 else if(t.length>2000)return toast('Đoạn này dài hơn 2.000 ký tự. Hãy chọn ngắn hơn');
 else splitOff(c,turn,[{title:one.length>80?one.slice(0,79)+'…':one,detail:one.length>80||t!==one?t:''}]);
 hideQuote();getSelection().removeAllRanges();
});
function closeModal(){saveDraft();hideQuote();modal.classList.remove('on');mcard=null;mArt=null}

applyCam();drawCtx();
// the accounts, now and whenever one changes. Last: a backend may answer at once, and this touches everything above
backend.desks.on(list=>{
 const has=id=>list.some(a=>a.id===id),near=list[accts?.findIndex(a=>a.id===cur)-1]??list[0];accts=list;
 if(!has(cur))showDesk(near.id); // its tab was closed: the one to its left · the saved desk is not a tab any more: the first one
 for(const id of [...layers.keys()])if(id!==cur&&!has(id))dropDesk(id);
 syncDesk();
});
