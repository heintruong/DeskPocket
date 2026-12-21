// DeskPocket canvas: cards, edges, camera, characters. It knows nothing about Claude:
// a backend (src/mock.js today) drives it through the `desk` API below. See docs/UI-SPEC.md.
import { settings, set, apply, onChange, sound, roster, pack, charAt } from './look.js';
import { life, STATES, stateOf } from './life.js';
import './themes/clean.js';
import { mount } from './sprite.js';
import { initPanel, togglePanel } from './panel.js';
import { backend } from './mock.js';
import { md } from './md.js';
import { CFG, label, cfgMenu, initTopBar, attachInput, folderMenu, folderName } from './controls.js';
apply();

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
 world.appendChild(c.el);cards.set(c.id,c);c.fresh=true;$('#empty').classList.add('gone'); // the desk has work on it now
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
// chip in a state's colors; label defaults to the state's own (src/life.js)
const stChip=(id,t)=>{const s=stateOf(id);return `<span class="chip st ${s.id}" style="--c:var(--${s.color});--ct:var(--${s.color}-t)">${t??s.label}</span>`};
const WORKS=['root','task','report','reply']; // cards Claude works on: they get a prompt box, settings and Stop
function foot(c,ph){
 if(c.locked)return `<div class="locked-l">${I.lock}Chỉ đọc · đã tiếp tục ở card sau</div>`;
 const st=stateOf(c.status);
 if(st.busy)return `<div class="promptbox busy"><span class="dots"><i></i><i></i><i></i></span><span class="bt">${esc(c.decide?'Đang chờ bạn…':c.busy||st.busy)}</span><button class="stop" data-act="stop" title="Dừng">${I.stop}Dừng</button></div>`;
 const err=c.status==='error'?`<div class="errbox"><span>${esc(c.error||'Có lỗi xảy ra')}</span><button class="btn" data-act="retry">Thử lại</button></div>`:'';
 const own=c.cfg.model!==c.baseModel;
 return `${err}<div class="promptbox"><button class="mchip${own?' own':''}" data-act="cfg" title="Model, chế độ, effort của card này">${label('model',c.cfg.model)}${c.cfg.mode==='plan'?' · Plan':''}</button><input class="prompt" placeholder="${ph}"><button class="send" data-act="send" aria-label="Gửi">${I.send}</button></div>`;
}
// the folder a root card (and its whole branch) works in; fixed once the question is sent
const folderChip=c=>c.cfg.folder===undefined?'':`<div class="fold" title="${esc(c.cfg.folder??'Không thư mục: Claude chỉ trò chuyện')}">${I.folder}${esc(folderName(c.cfg.folder))}</div>`;
const headBtns=(c,closable=true)=>`<span class="sp"></span>${WORKS.includes(c.type)?`<button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button>`:''}${closable&&!c.locked?`<button class="ico" data-act="close" title="Đóng">${I.close}</button>`:''}`;
const logLine=l=>`<div class="ll ${l[0]==='✓'?'ok':l[0]==='✕'?'bad':''}">${esc(l)}</div>`;
const lastUser=c=>c.events.filter(e=>e.k==='user').at(-1);
const lastNote=c=>{const l=c.logs.at(-1);return l&&(l[0]==='✕'||l[0]==='✓')?`<div class="log">${logLine(l)}</div>`:''}; // e.g. "✕ Đã dừng" on a card that hides its log when idle
function todos(c){
 const t=c.todos||[];if(!t.length)return '';const n=t.filter(x=>x.done).length;
 if(n===t.length)return `<div class="todos all">${I.check}${n}/${n} việc</div>`;
 return `<div class="todos">${t.map(x=>`<div class="td${x.done?' ok':''}"><span class="s">${x.done?I.check:''}</span>${esc(x.t)}</div>`).join('')}</div>`;
}
// what waits on the user, what runs in steps, what Claude suggests next: all on the card itself (docs/UI-SPEC.md §3)
function decideBox(c){
 const d=c.decide;if(!d)return '';
 if(d.kind==='perm')return `<div class="decide"><div class="dh">${stChip('wait','Xin quyền')}${chip('id',esc(d.tool))}</div>
  <div class="sum">Claude muốn chạy lệnh:</div><code class="cmd">${esc(d.command)}</code>
  <div class="btns"><button class="btn pri" data-act="allow">Cho phép</button><button class="btn danger" data-act="deny">Từ chối</button></div></div>`;
 if(d.kind==='choice')return `<div class="decide"><div class="dq">${esc(d.question)}</div>
  <div class="opts">${d.options.map((o,i)=>`<button class="opt${d.sel?.has(i)?' on':''}" data-act="pick" data-i="${i}"><b>${esc(o.label)}</b>${o.hint?`<small>${esc(o.hint)}</small>`:''}</button>`).join('')}</div>
  <div class="other"><input class="other-in" placeholder="Khác… (gõ rồi Enter)">${d.multi?`<button class="btn pri" data-act="pickgo" ${d.sel?.size?'':'disabled'}>Gửi</button>`:''}</div></div>`;
 if(d.kind==='plan')return `<div class="decide"><div class="dh">${stChip('wait','Kế hoạch')}</div><div class="planbox md">${md(d.plan)}</div>
  ${d.editing?`<div class="other"><input class="pnote" placeholder="Góp ý để Claude sửa kế hoạch… (Enter)"></div>`:`<div class="btns wrap"><button class="btn pri" data-act="approve" data-mode="edits">Duyệt · tự nhận sửa file</button><button class="btn" data-act="approve" data-mode="ask">Duyệt · hỏi từng lần</button><button class="btn" data-act="planedit">Sửa</button></div>`}</div>`;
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
function render(c){
 c.el.dataset.status=c.status;c.el.classList.toggle('locked',!!c.locked);life.state(c.el,c.status);
 const busy=!!stateOf(c.status).busy;
 let h='';
 if(c.type==='root'){
  const last=lastUser(c),rev=c.revisions?.at(-1); // the original question always stays on top
  h=`<div class="head">${chip('rootc','Câu hỏi gốc')}<span class="time">vừa xong</span>${headBtns(c)}</div>
  <div class="qtext">${esc(c.text)}</div>
  ${folderChip(c)}
  ${last?`<div class="ubub">${esc(last.t)}</div>`:''}
  <div class="meta"><span class="av" style="--c:var(--peri)">B</span>Bạn<span class="sp"></span>${c.count!=null&&c.status==='done'?`${c.count} task${rev?.added?` <b class="added">+${rev.added}</b>`:''}`:esc(c.meta||'')}</div>
  ${busy&&c.logs.length?`<div class="log">${c.logs.slice(-6).map(logLine).join('')}</div>`:c.count==null?lastNote(c):''}
  ${zones(c)}${foot(c,'Hỏi thêm từ câu gốc…')}`;
 }else if(c.type==='reply'){
  const last=lastUser(c),tools=c.logs.filter(l=>l[0]==='›').length;
  h=`<div class="head">${stChip(c.status)}${c.cfg.model!==c.baseModel?chip('id',label('model',c.cfg.model)):''}${headBtns(c)}</div>
  ${c.title?`<div class="title">${esc(c.title)}</div>`:''}${c.summary?`<div class="sum">${esc(c.summary)}</div>`:''}
  ${todos(c)}
  ${busy&&c.logs.length?`<div class="log">${c.logs.slice(-6).map(logLine).join('')}</div>`:`${lastNote(c)}${tools?`<div class="meta">${chip('id',`🔧 ${tools} tool`)}</div>`:''}`}
  ${last?`<div class="ubub">${esc(last.t)}</div>`:''}
  ${zones(c)}${foot(c,'Hỏi tiếp…')}`;
 }else if(c.type==='task'){
  const last=lastUser(c);
  h=`<div class="head">${c.ref?chip('id',esc(c.ref)):''}${stChip(c.status)}${headBtns(c)}</div>
  <div class="title">${esc(c.title)}</div><div class="sum">${esc(c.summary)}</div>
  ${last?`<div class="ubub">${esc(last.t)}</div>`:''}
  ${todos(c)}${c.logs.length?`<div class="log">${c.logs.slice(-6).map(logLine).join('')}</div>`:''}
  ${c.assignee||c.file?`<div class="meta">${c.assignee?`<span class="av" style="--c:${c.assignee.color}">${esc(c.assignee.name[0])}</span>${esc(c.assignee.name)}`:''}<span class="sp"></span>${c.file?`<code>${esc(c.file)}</code>`:''}</div>`:''}
  ${zones(c)}${foot(c,'Nhờ Claude làm task này…')}`;
 }else if(c.type==='report'){
  h=`<div class="head">${c.status==='working'?stChip('working','Đang làm'):stChip(c.status,c.status==='done'?'Ready':undefined)}${headBtns(c)}</div>
  <div class="rt">${I.check}Xong · ${esc(c.title)}</div>
  <div class="stats" style="margin-top:8px"><span class="add">+${c.add}</span><span class="del">−${c.del}</span><span class="sp"></span>${c.files} files changed</div>
  <div class="sum">${esc(c.summary)}</div>
  ${stateOf(c.status).busy?'':lastNote(c)}
  ${(c.revisions||[]).map(r=>`<div class="rev"><b>Revision #${r.n}</b> <span class="sum">· ${esc(r.text)}</span><div class="sum">Đã cập nhật theo yêu cầu (+${r.add} −${r.del}).</div></div>`).join('')}
  ${zones(c)}${foot(c,'Sửa thêm, commit hay deploy…')}`;
 }else if(c.type==='note'){
  h=`<div class="head" style="margin:0 0 6px"><span class="sum" style="color:inherit;opacity:.6;font-size:11px;font-weight:600">GHI CHÚ</span>${headBtns(c)}</div><div class="txt" contenteditable="true">${esc(c.text||'')}</div>`;
 }
 c.inner.innerHTML=h;
 const inp=c.inner.querySelector('input.prompt');if(inp)attachInput(inp,{commands:commands(),files:backend.files||[],onCommand:n=>runCommand(n,c)});
 requestAnimationFrame(()=>{settle();drawEdges()});
}
function appendLog(c,l){c.logs.push(l);const g=c.el.querySelector('.log');if(g){g.insertAdjacentHTML('beforeend',logLine(l));while(g.children.length>6)g.firstChild.remove()}else render(c)}
function closeCard(c){
 const all=[];(function walk(x){all.push(x);kids(x).forEach(walk)})(c);
 // the whole branch leaves the desk now (backend sees it gone, decisions resolve); only the picture takes its time
 for(const x of all){x.confirm?.cancel();cards.delete(x.id);selected.delete(x.id);x.decide?.settle(x.decide.cancel);x.el.classList.add('burning');
  const g=edgeEls.get('e-'+x.id);if(g){g.setAttribute('class','eg burning');delete g.dataset.fresh;g.querySelector('path').removeAttribute('pathLength')}}
 const own=edgeEls.get('e-'+c.id);if(own){own.classList.replace('burning','fading');setTimeout(()=>{own.remove();edgeEls.delete('e-'+c.id)},300)}
 // a card is read-only only because work continued in a child; with no children left it is the last card again
 const p=cards.get(c.parent);if(p?.locked&&!kids(p).length){p.locked=false;render(p)}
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
function orth(x1,y1,x2,y2){
 if(Math.abs(y2-y1)<1)return `M${x1} ${y1}H${x2}`;
 const mx=x1+Math.max(30,(x2-x1)/2),s=y2>y1?1:-1,r=Math.min(14,Math.abs(y2-y1)/2);
 return `M${x1} ${y1}H${mx-r}Q${mx} ${y1} ${mx} ${y1+s*r}V${y2-s*r}Q${mx} ${y2} ${mx+r} ${y2}H${x2}`;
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
  g.querySelector('path').setAttribute('d',orth(x1,y1,x2,y2));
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
 update(c,patch){if(!alive(c))return;Object.assign(c,patch);render(c)},
 log:(c,line)=>alive(c)&&appendLog(c,line),
 mood:(c,state,bubble)=>alive(c)&&setChibi(c,state,bubble),
 celebrate:c=>alive(c)&&life.celebrate(c.el),
 // decisions sit on the card itself; each resolves with the user's answer, or its cancel value when the card closes or stops
 permission:(c,{tool,command})=>openDecision(c,'perm',{tool,command},false),
 choose:(c,{question,options,multi=false})=>openDecision(c,'choice',{question,options,multi,sel:new Set()},null),
 approve:(c,{plan})=>openDecision(c,'plan',{plan},{ok:false}),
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

// one open decision per card: the card waits (status 'wait'); an answer puts it back to work, a cancel just resolves
function openDecision(c,kind,data,cancel){
 if(!alive(c))return Promise.resolve(cancel);
 c.decide?.settle(c.decide.cancel);
 sound('wait');
 return new Promise(res=>{
  const d={kind,...data,cancel,done:false};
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
 if(!alive(c)||c.locked||stateOf(c.status).busy)return;
 sound('send');c.events.push({k:'user',t:text,at:c.logs.length}); // at: where this turn starts in the log
 c.next=null;c.run=null;c.error=null; // a new turn: the old suggestions, steps and error are done with
 const p=cards.get(c.parent);
 if(p&&p.type!=='root'&&!p.locked){p.locked=true;render(p);setChibi(p,null)} // continuing here freezes the previous card
 render(c);
 backend.prompt(c,text,desk,cfgOf(c,text));
}
const cfgOf=(c,text='',images=[])=>({...c.cfg,files:text.match(/@[\w./-]+/g)||[],images});

/* ===== interactions ===== */
const cardOf=el=>cards.get(el.closest('.card')?.dataset.id);
const ACT={
 send:(c,b)=>{const i=b.closest('.card').querySelector('input.prompt');const v=i.value.trim();if(v)onPrompt(c,v)},
 close:c=>askClose(c), // user ✕ asks first; desk.close (backend) does not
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
 retry:c=>{c.error=null;backend.retry?.(c,desk,cfgOf(c))},
 cfg:(c,b)=>cfgMenu(b,c.cfg,p=>{Object.assign(c.cfg,p);render(c)}),
};
world.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;const c=cardOf(b);if(c)ACT[b.dataset.act]?.(c,b)});
world.addEventListener('keydown',e=>{
 if(e.key!=='Enter'||e.isComposing)return;const t=e.target,v=t.value?.trim(),c=cardOf(t);if(!v||!c)return;
 if(t.matches('input.prompt'))onPrompt(c,v);
 else if(t.matches('input.other-in'))c.decide?.settle(v,`Bạn trả lời: ${v}`);
 else if(t.matches('input.pnote'))c.decide?.settle({ok:false,note:v},`Bạn góp ý kế hoạch: ${v}`);
});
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
 if(cardEl){if(e.target.closest('input,textarea,button,select,a,[contenteditable],.planbox'))return;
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
board.addEventListener('wheel',e=>{
 if(!e.ctrlKey&&!e.metaKey&&e.target.closest('.planbox'))return; // a long plan scrolls by itself
 e.preventDefault();const r=board.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top;
 if(e.ctrlKey||e.metaKey){const k2=Math.min(1.6,Math.max(.35,cam.k*Math.exp(-e.deltaY*.01)));const w=toWorld(mx,my);cam.k=k2;cam.x=mx-w.x*k2;cam.y=my-w.y*k2}
 else{cam.x-=e.deltaX;cam.y-=e.deltaY}
 applyCam();
},{passive:false});

/* composer */
const comp=$('#composer'),ctext=$('#ctext');
let images=[]; // attached image names (UI only: nothing is uploaded yet)
const syncComposer=()=>{
 $('#ccfg').textContent=`${label('model',settings.claude.model)} · ${label('mode',settings.claude.mode)}`;
 const f=settings.claude.folder;$('#cfold').innerHTML=I.folder+esc(folderName(f));$('#cfold').title=f??(f===null?'Không thư mục':'Chọn thư mục làm việc cho câu hỏi này');$('#cfold').classList.toggle('need',f===undefined);
 $('#catt').innerHTML=images.map((n,i)=>`<span class="att">🖼 ${esc(n)}<button data-i="${i}" aria-label="Gỡ ảnh">×</button></span>`).join('');
};
function openComposer(){comp.classList.add('on');ctext.value='';images=[];syncComposer();setTimeout(()=>ctext.focus(),50)}
function closeComposer(){comp.classList.remove('on')}
const pickFolder=then=>folderMenu($('#cfold'),settings.claude.folder,backend.folders||[],f=>{set({claude:{...settings.claude,folder:f}});syncComposer();then?.()},()=>toast('Chọn thư mục — có ở bản thật'));
function submitComposer(){const v=ctext.value.trim();if(!v)return ctext.focus();
 if(settings.claude.folder===undefined)return pickFolder(submitComposer); // like Claude Code: a folder, or explicitly none, before the first question
 closeComposer();backend.ask(v,desk,{...settings.claude,files:v.match(/@[\w./-]+/g)||[],images})}
ctext.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submitComposer()}});
$('#csend').onclick=submitComposer;$('#csend').innerHTML=I.send;
$('#ccfg').onclick=e=>cfgMenu(e.currentTarget,settings.claude,p=>{set({claude:{...settings.claude,...p}});drawTop();syncComposer()});
$('#cfold').onclick=()=>pickFolder();
$('#cclip').innerHTML=I.clip;$('#cclip').onclick=()=>$('#cfile').click();
$('#cfile').onchange=e=>{images.push(...[...e.target.files].map(f=>f.name));e.target.value='';syncComposer();ctext.focus()};
$('#catt').onclick=e=>{const b=e.target.closest('button');if(b){images.splice(+b.dataset.i,1);syncComposer()}};
attachInput(ctext,{commands:commands(),files:backend.files||[],onCommand:n=>runCommand(n,null)});

/* slash commands: the desk handles these itself; a backend command (a skill) is sent as a prompt */
function commands(){return [
 {name:'/model',hint:'Đổi model, chế độ, effort'},{name:'/plan',hint:'Bật Plan mode'},{name:'/compact',hint:'Nén ngữ cảnh'},
 {name:'/clear',hint:'Xóa ngữ cảnh'},{name:'/rewind',hint:'Quay lại một lượt trước'},...(backend.commands||[])]}
function runCommand(name,c){
 const anchor=c?c.el.querySelector('[data-act=cfg]'):$('#ccfg');
 if(name==='/model')return anchor&&cfgMenu(anchor,c?c.cfg:settings.claude,p=>{if(c){Object.assign(c.cfg,p);render(c)}else{set({claude:{...settings.claude,...p}});drawTop();syncComposer()}});
 if(name==='/plan'){if(c){c.cfg.mode='plan';render(c)}else{set({claude:{...settings.claude,mode:'plan'}});drawTop();syncComposer()}return toast('Đã bật Plan mode')}
 if(name==='/compact'){setContext(12);if(c)desk.log(c,'✓ Đã nén ngữ cảnh');return toast('Đã nén ngữ cảnh')}
 if(name==='/clear'||name==='/rewind')return toast('Chưa quyết: phụ thuộc card ↔ session');
 if(c)onPrompt(c,name);else{ctext.value=name;submitComposer()}
}
function setContext(p){const r=$('#ctx');r.querySelector('.v').setAttribute('stroke-dashoffset',(50.3*(1-p/100)).toFixed(1));r.querySelector('b').textContent=p+'%'}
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
 const n=addCard({type:'task',x:p.x,y:p.y,ref:'XEM-THỬ',title:'Xem thử vòng đời',summary:'xuất hiện → mọi trạng thái → ăn mừng → gồng → biến mất',assignee:{name:'Bạn',color:'var(--peri)'},file:'src/life.js'});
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
// cards sink back into the pocket and it fades. ponytail: the prototype has nothing to wait for; a real backend
// should call hideSplash() once it is connected.
const SPLASH=1100;
function hideSplash(){
 const s=$('#splash');if(!s)return;const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
 setTimeout(()=>{s.classList.add('out');setTimeout(()=>{s.classList.add('gone');setTimeout(()=>s.remove(),320)},calm?0:440)},Math.max(0,SPLASH-performance.now()));
}
hideSplash();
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
 if(e.key==='Escape'){closeComposer();closeModal();select([])}
 if(e.key.toLowerCase()==='n'&&!e.target.closest('input,textarea,[contenteditable]')){e.preventDefault();openComposer()}
});

/* expanded card */
const modal=$('#modal');
const tl=(who,color,body,ro)=>`<div class="tl ${ro?'ro':''}"><span class="av" style="--c:var(--${color})">${who[0]}</span><div style="flex:1"><div class="who">${who}</div>${body}</div></div>`;
const userMsg=t=>`<div class="ubub" style="margin:0">${esc(t)}</div>`;
const toolLines=ls=>`<div style="display:flex;flex-direction:column;gap:6px">${ls.map(l=>`<div class="tool">${esc(l)}</div>`).join('')}</div>`;
const ASKED={plan:'Kế hoạch',choice:'Câu hỏi',perm:'Xin quyền'};
const askBody=e=>`<div class="dh" style="margin-bottom:6px">${chip('id',ASKED[e.kind])}</div>`+(
 e.kind==='plan'?`<div class="planbox md" style="max-height:none">${md(e.plan)}</div>`
 :e.kind==='choice'?`<div class="dq">${esc(e.question)}</div><div class="opts">${e.options.map(o=>`<div class="opt"><b>${esc(o.label)}</b>${o.hint?`<small>${esc(o.hint)}</small>`:''}</div>`).join('')}</div>`
 :`<div class="sum">Claude muốn chạy lệnh:</div><code class="cmd">${esc(e.command)}</code>`);
const evItem=(e,ro,c)=>e.k==='decide'?`<div class="rev${ro?' ro':''}">${esc(e.t)}</div>`:e.k==='ask'?tl(claude(c),'mint',askBody(e),ro):tl('Bạn','peri',userMsg(e.t),ro);
const claude=c=>`Claude · ${label('model',c.cfg.model)}`;
function openModal(c){
 const st=`var(--${stateOf(c.status).color})`,items=[];let head,side,ph='Nhờ Claude làm tiếp…';
 if(c.type==='root'){ // the question, how Claude got there, each follow-up; side: the cards it led to
  head=`${chip('rootc','Câu hỏi gốc')}<div class="title wrap">${esc(c.text)}</div>`;
  const ev=c.events.filter(e=>e.k==='user'),cut=[0,...ev.map(e=>e.at),c.logs.length]; // turn i owns logs cut[i]..cut[i+1]
  for(let i=0;i<=ev.length;i++){
   items.push(tl('Bạn','peri',userMsg(i?ev[i-1].t:c.text)));
   const ls=c.logs.slice(cut[i],cut[i+1]);if(ls.length)items.push(tl(claude(c),'mint',toolLines(ls)));
   const r=i&&c.revisions?.[i-1];if(r)items.push(`<div class="rev"><b>Bản sửa #${r.n}</b> · ${r.added?`+${r.added} task mới, nối vào cuối danh sách`:'không có việc mới'}</div>`);
  }
  const ks=kids(c);
  side=`<div class="tabs"><button class="on">Card con (${ks.length})</button></div><div class="tlist">${ks.map(k=>`<button class="trow" data-go="${k.id}">${k.ref?chip('id',esc(k.ref)):''}<span class="tt">${esc(k.title||k.label||k.type)}</span>${stChip(k.status)}</button>`).join('')||'<div class="sum" style="padding:10px">Chưa có card con</div>'}</div>`;
  ph='Hỏi thêm từ câu gốc…';
 }else if(c.type==='reply'){ // what was asked, the full answer, the tools, every decision; side: todo and tools
  const p=cards.get(c.parent),ask=p?.type==='root'&&!lastUser(p)?p.text:p&&lastUser(p)?.t;
  head=`<div class="title wrap">${esc(c.title||'Câu trả lời')}</div>`;
  if(ask)items.push(tl('Bạn','peri',userMsg(ask),c.locked));
  // Claude's answer goes after what it asked (plan, question, permission): the result follows your decision.
  // With nothing asked yet it stays first, as "replying…" while there is no text.
  const asked=c.events.some(e=>e.k==='ask'),ans=c.body||c.summary||!asked?tl(claude(c),'mint',c.body?`<div class="md">${md(c.body)}</div>`:`<div class="sum">${esc(c.summary||'Claude đang trả lời…')}</div>`,c.locked):'';
  if(!asked)items.push(ans);
  c.events.forEach(e=>items.push(evItem(e,c.locked,c)));
  if(asked&&ans)items.push(ans);
  if(c.locked)items.push(`<div class="rolabel">${I.lock}Chỉ đọc · đã tiếp tục ở card sau</div>`);
  const t=c.todos||[];
  side=`<div class="tabs"><button class="on" data-tab="td">Todo (${t.length})</button><button data-tab="tool">Tool (${c.logs.length})</button></div>
   <div class="pane" data-pane="td"><div class="tlist">${t.map(x=>`<div class="trow"><span class="tt">${x.done?'✓ ':'○ '}${esc(x.t)}</span></div>`).join('')||'<div class="sum" style="padding:10px">Không có todo</div>'}</div></div>
   <div class="pane" data-pane="tool" hidden><div class="tlist">${c.logs.map(l=>`<div class="trow mono"><span class="tt">${esc(l)}</span></div>`).join('')||'<div class="sum" style="padding:10px">Chưa dùng tool nào</div>'}</div></div>`;
 }else{
  const task=c.type==='report'?cards.get(c.parent):c;const rep=c.type==='report'?c:kids(c).find(k=>k.type==='report');
  const ro=task?.locked;
  head=`${task?.ref?chip('id',esc(task.ref)):''}<div class="title">${esc(task?.title||c.title||'')}</div>`;
  if(task){
   task.events.forEach(e=>items.push(evItem(e,ro,task)));
   if(task.logs.length)items.push(tl(claude(task),'mint',toolLines(task.logs),ro));
   if(ro)items.push(`<div class="rolabel">${I.lock}Chỉ đọc · đã tiếp tục ở card sau</div>`);
  }
  if(rep){items.push(tl('Claude · báo cáo','mint',`<div>${esc(rep.summary)}</div>`));
   rep.events.forEach(e=>items.push(evItem(e,false,rep)));
   (rep.revisions||[]).forEach(r=>items.push(`<div class="rev"><b>Revision #${r.n}</b> · ${esc(r.text)}</div>`));}
  const diff=rep?.diff?.length?`<div class="fh">${esc(rep.file||'')}  +${rep.add} −${rep.del}</div>`+rep.diff.map(l=>`<div class="${l.k==='+'?'a':l.k==='-'?'d':''}">${l.k===' '?' ':l.k} ${esc(l.t)}</div>`).join(''):'<div class="fh">Chưa có thay đổi</div>';
  side=`<div class="tabs"><button class="on">Diff</button></div><div class="diff">${diff}</div>`;
 }
 if(!items.length)items.push(`<div class="sum">Chưa có hội thoại. Gõ prompt bên dưới để Claude bắt đầu.</div>`);
 const busy=stateOf(c.status).busy;
 modal.innerHTML=`<div class="panel" style="--st:${st}">
  <div class="ph">${head}${stChip(c.status)}<span class="sp"></span>${c.cfg.folder!==undefined?`<span class="badge" title="${esc(c.cfg.folder??'Không thư mục')}">${esc(folderName(c.cfg.folder))}</span>`:''}<span class="badge">${label('model',c.cfg.model)}</span><button class="ico" id="mclose">${I.close}</button></div>
  <div class="pb"><div class="thread">${items.join('')}</div><div class="side">${side}</div></div>
  <div class="pf">${c.locked?`<div class="locked-l" style="margin:0">${I.lock}Card này chỉ đọc. Hãy gõ vào card mới nhất.</div>`
   :busy?`<div class="locked-l" style="margin:0">${c.decide?'Đang chờ bạn trả lời trên card.<span class="sp"></span><button class="btn" id="mgo">Tới card để trả lời</button>':'Claude đang làm… gõ được khi xong.'}</div>`
   :`<div class="promptbox"><input id="minput" placeholder="${ph}"><button class="send" id="msend">${I.send}</button></div>`}</div></div>`;
 modal.classList.add('on');
 $('#mclose').onclick=closeModal;
 $('#mgo')&&($('#mgo').onclick=()=>{closeModal();ensureVisible(c)});
 modal.onclick=e=>{if(e.target===modal)closeModal()};
 const go=v=>{if(!v)return;closeModal();onPrompt(c,v)};
 $('#msend')&&($('#msend').onclick=()=>go($('#minput').value.trim()));
 const mi=$('#minput');
 if(mi){attachInput(mi,{commands:commands(),files:backend.files||[],onCommand:n=>{closeModal();runCommand(n,c)}});
  mi.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)go(e.target.value.trim())})}
 modal.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{modal.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('on',x===b));modal.querySelectorAll('[data-pane]').forEach(p=>p.hidden=p.dataset.pane!==b.dataset.tab)});
 modal.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const k=cards.get(b.dataset.go);closeModal();if(k)ensureVisible(k)});
}
function closeModal(){modal.classList.remove('on')}

applyCam();
