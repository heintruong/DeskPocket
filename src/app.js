// DeskPocket canvas: cards, edges, camera, characters. It knows nothing about Claude:
// a backend (src/mock.js today) drives it through the `desk` API below. See docs/UI-SPEC.md.
import { settings, set, apply, onChange, sound, roster, pack, charAt } from './look.js';
import { life, STATES, stateOf } from './life.js';
import './themes/clean.js';
import { mount } from './sprite.js';
import { initPanel, togglePanel } from './panel.js';
import { backend } from './mock.js';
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
 const c=Object.assign({id:'c'+(++seq),events:[],logs:[],status:'todo',charSlot:0},o);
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
function foot(c,ph){
 if(c.locked)return `<div class="locked-l">${I.lock}Chỉ đọc · đã tiếp tục ở card sau</div>`;
 const busy=stateOf(c.status).busy;
 if(busy)return `<div class="promptbox busy"><span class="dots"><i></i><i></i><i></i></span>${busy}</div>`;
 return `<div class="promptbox"><input class="prompt" placeholder="${ph}"><button class="send" data-act="send" aria-label="Gửi">${I.send}</button></div>`;
}
const headBtns=(c,closable=true)=>`<span class="sp"></span>${['root','task','report'].includes(c.type)?`<button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button>`:''}${closable&&!c.locked?`<button class="ico" data-act="close" title="Đóng">${I.close}</button>`:''}`;
const logLine=l=>`<div class="ll ${l[0]==='✓'?'ok':l[0]==='✕'?'bad':''}">${esc(l)}</div>`;
function render(c){
 c.el.dataset.status=c.status;c.el.classList.toggle('locked',!!c.locked);life.state(c.el,c.status);
 let h='';
 if(c.type==='root'){
  const last=c.events.filter(e=>e.k==='user').at(-1),rev=c.revisions?.at(-1); // the original question always stays on top
  h=`<div class="head">${chip('rootc','Câu hỏi gốc')}<span class="time">vừa xong</span>${headBtns(c)}</div>
  <div class="qtext">${esc(c.text)}</div>
  ${last?`<div class="ubub">${esc(last.t)}</div>`:''}
  <div class="meta"><span class="av" style="--c:var(--peri)">B</span>Bạn<span class="sp"></span>${c.status==='done'?`${c.count} task${rev?.added?` <b class="added">+${rev.added}</b>`:''}`:'đang đọc devlog…'}</div>
  ${foot(c,'Sửa hoặc thu hẹp câu hỏi…')}`;
 }else if(c.type==='task'){
  const last=c.events.filter(e=>e.k==='user').slice(-1)[0];
  h=`<div class="head">${chip('id',esc(c.ref))}${stChip(c.status)}${headBtns(c)}</div>
  <div class="title">${esc(c.title)}</div><div class="sum">${esc(c.summary)}</div>
  ${last?`<div class="ubub">${esc(last.t)}</div>`:''}
  ${c.logs.length?`<div class="log">${c.logs.slice(-6).map(logLine).join('')}</div>`:''}
  <div class="meta"><span class="av" style="--c:${c.assignee.color}">${esc(c.assignee.name[0])}</span>${esc(c.assignee.name)}<span class="sp"></span><code>${esc(c.file)}</code></div>
  ${foot(c,'Nhờ Claude làm task này…')}`;
 }else if(c.type==='report'){
  const busy=!!stateOf(c.status).busy||c.locked;
  h=`<div class="head">${c.status==='working'?stChip('working','Đang sửa'):stChip('done','Ready')}${headBtns(c)}</div>
  <div class="rt">${I.check}Xong · ${esc(c.title)}</div>
  <div class="stats" style="margin-top:8px"><span class="add">+${c.add}</span><span class="del">−${c.del}</span><span class="sp"></span>${c.files} files changed</div>
  <div class="sum">${esc(c.summary)}</div>
  ${c.revisions.map(r=>`<div class="rev"><b>Revision #${r.n}</b> <span class="sum">· ${esc(r.text)}</span><div class="sum">Đã cập nhật theo yêu cầu (+${r.add} −${r.del}).</div></div>`).join('')}
  <div class="btns"><button class="btn pri" data-act="commit" ${busy?'disabled':''}>Commit</button><button class="btn" data-act="pr" ${busy?'disabled':''}>Open PR</button><button class="btn" data-act="deploy" ${busy?'disabled':''}>Deploy</button></div>
  ${foot(c,'Sửa thêm, commit hay deploy…')}`;
 }else if(c.type==='perm'){
  h=`<div class="head">${stChip('wait','Xin quyền')}<span class="sp"></span>${chip('id',esc(c.tool))}</div>
  <div class="sum">Claude muốn chạy lệnh:</div><code class="cmd">${esc(c.command)}</code>
  <div class="btns"><button class="btn pri" data-act="allow">Cho phép</button><button class="btn danger" data-act="deny">Từ chối</button></div>`;
 }else if(c.type==='action'){
  h=`<div class="head">${c.status==='done'?stChip('done'):stChip('working','Đang chạy')}${chip('id',esc(c.label))}${headBtns(c)}</div>
  <div class="steps">${c.steps.map((s,i)=>`<div class="step ${i<c.step?'ok':i===c.step?'cur':''}"><span class="s">${i<c.step?I.check:''}</span>${esc(s)}</div>`).join('')}</div>
  <div class="bar"><i style="width:${Math.round(100*c.step/c.steps.length)}%"></i></div>
  ${c.status==='done'?`<div class="result">${esc(c.result)}</div>`:''}`;
 }else if(c.type==='note'){
  h=`<div class="head" style="margin:0 0 6px"><span class="sum" style="color:inherit;opacity:.6;font-size:11px;font-weight:600">GHI CHÚ</span>${headBtns(c)}</div><div class="txt" contenteditable="true">${esc(c.text||'')}</div>`;
 }
 c.inner.innerHTML=h;
 requestAnimationFrame(()=>{settle();drawEdges()});
}
function appendLog(c,l){c.logs.push(l);const g=c.el.querySelector('.log');if(g){g.insertAdjacentHTML('beforeend',logLine(l));while(g.children.length>6)g.firstChild.remove()}else render(c)}
function closeCard(c){
 const all=[];(function walk(x){all.push(x);kids(x).forEach(walk)})(c);
 all.forEach((x,i)=>{x.confirm?.cancel();cards.delete(x.id);x.onGone?.();edgeEls.get('e-'+x.id)?.classList.add('fading');life.disappear(x.el,{silent:i>0}).then(()=>x.el.remove())}); // one sound for the whole branch
 // a card is read-only only because work continued in a child; with no children left it is the last card again
 const p=cards.get(c.parent);if(p?.locked&&!kids(p).length){p.locked=false;render(p)}
 setTimeout(drawEdges,300);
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
   if(c.type!=='perm'){g.dataset.fresh=1;g.querySelector('path').setAttribute('pathLength','1');setTimeout(()=>{delete g.dataset.fresh;g.querySelector('path').removeAttribute('pathLength');g.classList.remove('fresh')},560)}}
  const x1=p.x+p.el.offsetWidth,y1=p.y+36,x2=c.x,y2=c.y+36;
  g.querySelector('path').setAttribute('d',orth(x1,y1,x2,y2));
  const [a,b]=g.querySelectorAll('.port');a.setAttribute('cx',x1);a.setAttribute('cy',y1);b.setAttribute('cx',x2);b.setAttribute('cy',y2);
  const cls=['eg'];if(g.dataset.fresh)cls.push('fresh');
  if(c.type==='perm')cls.push('dashed');
  else if(stateOf(c.status).flow)cls.push('active');
  if(g.classList.contains('fading'))cls.push('fading');
  g.setAttribute('class',cls.join(' '));
 }
 for(const [id,g] of edgeEls)if(!seen.has(id)&&!g.classList.contains('fading')){g.remove();edgeEls.delete(id)}
 for(const [id,g] of edgeEls)if(!seen.has(id)&&g.classList.contains('fading'))setTimeout(()=>{if(!cards.has(id.slice(2))){g.remove();edgeEls.delete(id)}},300);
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
 permission(c,{tool,command}){ // shows a permission card; resolves true (allow) / false (deny or card gone)
  if(!alive(c))return Promise.resolve(false);
  sound('wait');const p=spawnChild(c,{type:'perm',status:'wait',tool,command,silent:true});
  return new Promise(res=>{p.resolve=ok=>{res(ok);closeCard(p)};p.onGone=()=>res(false)}); // first answer wins
 },
 close:c=>alive(c)&&closeCard(c),
 alive,
 children:kids,
 focus:(...cs)=>ensureVisible(...cs),
};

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
 sound('send');c.events.push({k:'user',t:text,at:c.logs.length}); // at: where this turn starts in the log
 const p=cards.get(c.parent);
 if(p&&p.type!=='root'&&!p.locked){p.locked=true;render(p);setChibi(p,null)} // continuing here freezes the previous card
 render(c);
 backend.prompt(c,text,desk);
}

/* ===== interactions ===== */
const cardOf=el=>cards.get(el.closest('.card')?.dataset.id);
const ACT={
 send:(c,b)=>{const i=b.closest('.card').querySelector('input.prompt');const v=i.value.trim();if(v)onPrompt(c,v)},
 close:c=>askClose(c), // user ✕ asks first; desk.close (backend) does not
 expand:c=>openModal(c),
 allow:c=>c.resolve?.(true),deny:c=>c.resolve?.(false),
 commit:c=>onPrompt(c,'commit'),pr:c=>onPrompt(c,'mở PR'),deploy:c=>onPrompt(c,'deploy'),
};
world.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;const c=cardOf(b);if(c)ACT[b.dataset.act]?.(c,b)});
world.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input.prompt')){const v=e.target.value.trim();if(v)onPrompt(cardOf(e.target),v)}});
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
board.addEventListener('pointerdown',e=>{
 if(e.button!==0)return;
 const cardEl=e.target.closest('.card');
 if(cardEl){if(e.target.closest('input,textarea,button,select,a,[contenteditable]'))return;
  const c=cardOf(cardEl);if(!c)return;drag={c,sx:e.clientX,sy:e.clientY,ox:c.x,oy:c.y};cardEl.classList.add('dragging');capture(e);return}
 drag={pan:true,sx:e.clientX,sy:e.clientY,ox:cam.x,oy:cam.y};board.classList.add('panning');capture(e);
});
board.addEventListener('pointermove',e=>{
 if(!drag)return;const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;
 if(drag.pan){cam.x=drag.ox+dx;cam.y=drag.oy+dy;applyCam()}
 else{drag.c.x=drag.ox+dx/cam.k;drag.c.y=drag.oy+dy/cam.k;place(drag.c);drawEdges()}
});
board.addEventListener('pointerup',()=>{board.classList.remove('panning');document.querySelectorAll('.card.dragging').forEach(h=>h.classList.remove('dragging'));drag=null});
board.addEventListener('wheel',e=>{
 e.preventDefault();const r=board.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top;
 if(e.ctrlKey||e.metaKey){const k2=Math.min(1.6,Math.max(.35,cam.k*Math.exp(-e.deltaY*.01)));const w=toWorld(mx,my);cam.k=k2;cam.x=mx-w.x*k2;cam.y=my-w.y*k2}
 else{cam.x-=e.deltaX;cam.y-=e.deltaY}
 applyCam();
},{passive:false});

/* composer */
const comp=$('#composer'),ctext=$('#ctext');
function openComposer(){comp.classList.add('on');ctext.value='';setTimeout(()=>ctext.focus(),50)}
function closeComposer(){comp.classList.remove('on')}
function submitComposer(){const v=ctext.value.trim()||ctext.placeholder;closeComposer();backend.ask(v,desk)}
ctext.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();submitComposer()}});
$('#csend').onclick=submitComposer;$('#csend').innerHTML=I.send;
$('#bigplus').innerHTML=I.plus;$('#bigplus').onclick=openComposer;

/* toolbar & top */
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
 if(e.key==='Escape'){closeComposer();closeModal()}
 if(e.key.toLowerCase()==='n'&&!e.target.closest('input,textarea,[contenteditable]')){e.preventDefault();openComposer()}
});

/* expanded card */
const modal=$('#modal');
const tl=(who,color,body,ro)=>`<div class="tl ${ro?'ro':''}"><span class="av" style="--c:var(--${color})">${who[0]}</span><div style="flex:1"><div class="who">${who}</div>${body}</div></div>`;
const userMsg=t=>`<div class="ubub" style="margin:0">${esc(t)}</div>`;
const toolLines=ls=>`<div style="display:flex;flex-direction:column;gap:6px">${ls.map(l=>`<div class="tool">${esc(l)}</div>`).join('')}</div>`;
function openModal(c){
 const st=`var(--${stateOf(c.status).color})`,items=[];let head,side,ph='Nhờ Claude sửa, commit hay deploy…',quick=true;
 if(c.type==='root'){ // the question, how Claude got the list, each refinement; side: the tasks it found
  head=`${chip('rootc','Câu hỏi gốc')}<div class="title wrap">${esc(c.text)}</div>`;
  const ev=c.events.filter(e=>e.k==='user'),cut=[0,...ev.map(e=>e.at),c.logs.length]; // turn i owns logs cut[i]..cut[i+1]
  for(let i=0;i<=ev.length;i++){
   items.push(tl('Bạn','peri',userMsg(i?ev[i-1].t:c.text)));
   const ls=c.logs.slice(cut[i],cut[i+1]);if(ls.length)items.push(tl('Claude · Opus 5.5','mint',toolLines(ls)));
   const r=i&&c.revisions?.[i-1];if(r)items.push(`<div class="rev"><b>Bản sửa #${r.n}</b> · ${r.added?`+${r.added} task mới, nối vào cuối danh sách`:'không có việc mới'}</div>`);
  }
  const ks=kids(c);
  side=`<div class="tabs"><button class="on">Task (${ks.length})</button></div><div class="tlist">${ks.map(k=>`<button class="trow" data-go="${k.id}">${k.ref?chip('id',esc(k.ref)):''}<span class="tt">${esc(k.title||k.label||k.type)}</span>${stChip(k.status)}</button>`).join('')||'<div class="sum" style="padding:10px">Chưa có task nào</div>'}</div>`;
  ph='Sửa hoặc thu hẹp câu hỏi…';quick=false;
 }else{
  const task=c.type==='report'?cards.get(c.parent):c;const rep=c.type==='report'?c:kids(c).find(k=>k.type==='report');
  const ro=task?.locked;
  head=`${task?chip('id',esc(task.ref)):''}<div class="title">${esc(task?.title||'')}</div>`;
  if(task){
   task.events.forEach(e=>items.push(tl('Bạn','peri',userMsg(e.t),ro)));
   if(task.logs.length)items.push(tl('Claude · Opus 5.5','mint',toolLines(task.logs),ro));
   if(ro)items.push(`<div class="rolabel">${I.lock}Chỉ đọc · đã tiếp tục ở card sau</div>`);
  }
  if(rep){items.push(tl('Claude · báo cáo','mint',`<div>${esc(rep.summary)}</div>`));
   rep.events.forEach(e=>items.push(tl('Bạn','peri',userMsg(e.t))));
   rep.revisions.forEach(r=>items.push(`<div class="rev"><b>Revision #${r.n}</b> · ${esc(r.text)}</div>`));}
  const diff=rep?.diff?.length?`<div class="fh">${esc(rep.file||'')}  +${rep.add} −${rep.del}</div>`+rep.diff.map(l=>`<div class="${l.k==='+'?'a':l.k==='-'?'d':''}">${l.k===' '?' ':l.k} ${esc(l.t)}</div>`).join(''):'<div class="fh">Chưa có thay đổi</div>';
  side=`<div class="tabs"><button class="on">Diff</button><button>Files</button><button>Terminal</button></div><div class="diff">${diff}</div>`;
 }
 if(!items.length)items.push(`<div class="sum">Chưa có hội thoại. Gõ prompt bên dưới để Claude bắt đầu.</div>`);
 modal.innerHTML=`<div class="panel" style="--st:${st}">
  <div class="ph">${head}${stChip(c.status)}<span class="sp"></span><span class="badge">Opus 5.5</span><button class="ico" id="mclose">${I.close}</button></div>
  <div class="pb"><div class="thread">${items.join('')}</div><div class="side">${side}</div></div>
  <div class="pf">${c.locked?`<div class="locked-l" style="margin:0">${I.lock}Card này chỉ đọc. Hãy gõ vào card mới nhất.</div>`:`<div class="promptbox"><input id="minput" placeholder="${ph}"><button class="send" id="msend">${I.send}</button></div>
  ${quick?`<div class="qa"><button class="btn" data-q="commit">Commit</button><button class="btn" data-q="mở PR">Open PR</button><button class="btn" data-q="deploy">Deploy</button></div>`:''}`}</div></div>`;
 modal.classList.add('on');
 $('#mclose').onclick=closeModal;
 modal.onclick=e=>{if(e.target===modal)closeModal()};
 const go=v=>{if(!v)return;closeModal();onPrompt(c,v)};
 $('#msend')&&($('#msend').onclick=()=>go($('#minput').value.trim()));
 $('#minput')?.addEventListener('keydown',e=>{if(e.key==='Enter')go(e.target.value.trim())});
 modal.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>go(b.dataset.q));
 modal.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const k=cards.get(b.dataset.go);closeModal();if(k)ensureVisible(k)});
}
function closeModal(){modal.classList.remove('on')}

applyCam();
