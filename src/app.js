// DeskPocket canvas: cards, edges, camera, characters. It knows nothing about Claude:
// a backend (src/bridge.js, or src/mock.js with ?mock) drives it through the `desk` API below. See docs/UI-SPEC.md.
import { settings, set, apply, onChange, sound, roster, pack, charAt, DEFAULTS } from './look.js';
import { life, STATES, stateOf } from './life.js';
import './themes/clean.js';
import { MOCK, phone, world, layers, layer, cur, cam, showLayer, cards, here, onShow, kids, branchOf, alive, nameOf, cardOf } from './state.js';
import { place, shift, subBottom, clearOf, GAP, edgeEls, drawEdges, relayout, onRelayout, dropFrame, tidy, madeOf, nextTo, fan } from './layout.js';
import { steady, pressing } from './still.js';
import { textsOf } from './find.js';
import { drawGroups, loadGroups, saveGroups, dropGroups, gather, join, aim, groupAt, groupOf, groupTops, groupCards, groupBoxes, groupNames, around, tuck, setFold, onGroup, LIFT, rename, kept, heardClosed } from './groups.js';
import { PILES, pileOf, pileColor, workTpl, folderChip, noteHtml, threadTpl, foot, brief, titleOf, todos, zones, bringBox, decideBox, permBody, permBtns, cardWide, planBtns, errBox, diffRows, isTask, rowsOpen, stick, watchPerm } from './card-view.js';
import { AKIND, since, artChips, artOf, docArt, fStat, fPath, noLines, fNums, isFile, files, broken, fileOf, mediaHtml, revealBtn, frame, docHtml, progTpl, liveHtml, liveView, drawLive, worked, docAsk, docFoot } from './beside.js';
import { createLive, connect, probe, wireInput } from './live.js';
import { I, $, esc, sleep, chip, stChip, toast } from './ui.js';
import { mount } from './sprite.js';
import { initPanel, togglePanel, drawAccount, drawApp, setNotify, syncPanel } from './panel.js';
import { md } from './md.js';
import { last, enqueue, claim, resumable, rejoin, repick, rewinds, ownCommand } from './turns.js';
import { apply as record, readCard, worth } from './record.js';
import { uuid } from './wire.js';
import { KINDS, lineDiff } from './artifact.js';
import { COMPACT } from './wire.js';
import { CFG, label, modeTitle, setModels, cfgMenu, pickMenu, closeMenu, initTopBar, attachInput, folderMenu, folderName, homeOf, branchName, copyTitle, addMenu, closedMenu, tidyMenu, termMenu } from './controls.js';
import { tabsHtml, notice, dotStyle, initial, MAX, addMenuHtml, newInstance } from './desks.js';
import { BOX_GUIDE, boxOffer, offer } from './release.js';
import { pickDir } from './folders.js';
import { createSearch } from './search.js';
import { createHome } from './phone.js';
import { viewClosed } from './closed-view.js';
import { add, admit, fresh, forget, uploading, initDrop, SAY } from './attach.js';
import { attsTpl, seeImage, shotName } from './att-view.js';
import { mountWidgets } from './widgets.js';
import * as notify from './notify.js';
import { serve } from './install.js';
import { render as paint, html, nothing } from './vendor/lit-html/lit-html.js';
import { unsafeHTML } from './vendor/lit-html/directives/unsafe-html.js';
apply();
if(!MOCK)serve();
const {backend}=await import(MOCK?'./mock.js':'./bridge.js');
Object.assign(files,{url:(c,p,at)=>backend.made?.(c,p,at)??null,reveal:!!backend.reveal});
let conn={connected:true}; // the backend's connection (backend.onStatus); a backend without one is always there

const board=$('#board');

/* ===== chibi (sprite from the active character pack, assets/characters/; editable in settings) ===== */
// c.mood {s, b} is what the character shows; the one on the card and the one on the expanded panel are both drawn from it
function setChibi(c,state,bubble){
 if(state==='idle'&&!c.mood)return; // idle calms a character that is there, never adds one
 c.mood=state?{s:state,b:bubble}:null;
 c.chibi=seat(c.chibi,c.el,c);
 if(mcard===c)seatPanel();
}
function seat(k,host,c){ // k: the character sitting on `host` now, if any → the one after
 if(!c?.mood){k?.el.remove();return null}
 if(!k){const el=document.createElement('div');el.className='chibi';el.ariaHidden='true';const h=mount(()=>({pack:pack(),char:charAt(c.charSlot)}));
  const b=document.createElement('div');b.className='bubble';el.append(h.cv,b);host.appendChild(el);k={c,el,h,b}}
 const {s,b:text}=c.mood,b=k.b;
 k.el.dataset.s=s;k.h.set(s);
 if(text){if(b.textContent!==text){b.textContent=text;b.style.animation='none';b.offsetWidth;b.style.animation=''}b.style.display=''}else b.style.display='none';
 return k;
}
let pChibi=null,pGone=0; // the character on the expanded panel: the open card's own
function seatPanel(){
 if(pChibi&&pChibi.c!==mcard){pChibi.el.remove();pChibi=null}
 pChibi=seat(pChibi,modal.querySelector('.panel'),mcard);
}

let accts=null; // the accounts as the backend lists them (null: not heard yet)
const acct=()=>accts?.find(a=>a.id===cur);

/* ===== camera ===== */
function applyCam(anim){
 world.classList.toggle('anim',!!anim);board.classList.toggle('anim',!!anim);
 world.style.transform=`translate(${cam.x}px,${cam.y}px) scale(${cam.k})`;
 board.style.backgroundPosition=`${cam.x}px ${cam.y}px`;
 const gs=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--grid-size'))||24;
 board.style.backgroundSize=`${gs*cam.k}px ${gs*cam.k}px`;
 $('#zoomlbl').textContent=Math.round(cam.k*100)+'%';
}
const toWorld=(sx,sy,m=cam)=>({x:(sx-m.x)/m.k,y:(sy-m.y)/m.k});
// pan (and zoom out if needed) so every card in `list` is on screen; a card you cannot see (a hidden desk, a folded frame) moves nothing
function ensureVisible(...list){requestAnimationFrame(()=>{
 list=list.filter(c=>alive(c)&&onShow(c));if(!list.length)return;
 const head=c=>{const g=groupOf(c)?.box;return g&&c.y-g.y<=130?g.y-10:c.y-50}; // a card right under the name of its frame: the name comes on screen too
 const a=Math.min(...list.map(c=>c.x)),b=Math.min(...list.map(head));
 const r=Math.max(...list.map(c=>c.x+c.el.offsetWidth)),d=Math.max(...list.map(c=>c.y+c.el.offsetHeight));
 const W=board.clientWidth,H=board.clientHeight,k=Math.max(.35,Math.min(cam.k,(W-80)/(r-a),(H-150)/(d-b)));
 cam.x+=a*cam.k-a*k;cam.y+=b*cam.k-b*k;cam.k=k; // zoom about the box corner
 const l=a*k+cam.x,t=b*k+cam.y,w=(r-a)*k,h=(d-b)*k;let dx=0,dy=0;
 if(l+w>W-40)dx=W-40-(l+w); if(l+dx<40)dx=40-l;
 if(t+h>H-90)dy=H-90-(t+h); if(t+dy<20)dy=20-t;
 cam.x+=dx;cam.y+=dy;applyCam(true);
})}
function fitView(){
 if(!here().length)return;let a=1e9,b=1e9,c=-1e9,d=-1e9;
 for(const k of here().filter(onShow)){a=Math.min(a,k.x);b=Math.min(b,k.y-50);c=Math.max(c,k.x+k.el.offsetWidth);d=Math.max(d,k.y+k.el.offsetHeight)}
 for(const g of groupBoxes(cur)){a=Math.min(a,g.x);b=Math.min(b,g.y);c=Math.max(c,g.x+g.w);d=Math.max(d,g.y+g.h)}
 const W=board.clientWidth,H=board.clientHeight-80;
 cam.k=Math.min(1.1,Math.max(.35,Math.min((W-120)/(c-a),(H-80)/(d-b))));
 cam.x=(W-(c-a)*cam.k)/2-a*cam.k;cam.y=(H-(d-b)*cam.k)/2-b*cam.k+10;applyCam(true);
}

/* ===== cards ===== */
const drawEmpty=()=>$('#empty').classList.toggle('gone',layer(cur).used||!layer(cur).known); // “the desk is empty”, once we know it is
let seq=0;
function addCard(o){
 const par=cards.get(o.parent);
 // a card made by hand starts from the top bar; a card made from another one copies that card's settings (docs/UI-SPEC.md §4)
 const c=Object.assign({id:'c'+(++seq),turns:[],queue:[],events:[],status:'todo',charSlot:0},o);
 c.desk=par?.desk??o.desk??cur; // a card belongs to one desk for good; the backend reads this
 const dc=c.desk===cur?settings.claude:{...DEFAULTS.claude,...settings.desks[c.desk]}; // a card that lands on a hidden desk takes that desk's defaults, not those of the one on show
 c.cfg={...(o.cfg??par?.cfg??dc),...(o.folder&&{folder:o.folder})};delete c.folder; // folder: where a copy of the repo (`apart`) is, the backend's word
 c.baseModel=par?par.cfg.model:dc.model;
 c.el=document.createElement('div');c.el.className=`card ${c.type}${par?'':' top'}`;c.el.dataset.id=c.id;
 c.inner=document.createElement('div');c.el.appendChild(c.inner);
 const L=layer(c.desk);L.el.appendChild(c.el);L.used=true;cards.set(c.id,c);tuck(c);if(c.desk===cur)drawEmpty(); // the desk has work on it now
 render(c);place(c);
 if(onShow(c)&&!c.still)life.appear(c.el,{silent:c.silent}); // effects draw over the screen: none for a card you cannot see
 if(!c.quiet)ensureVisible(c);return c;
}
function spawnChild(p,o,at){ // at: where it stood on a saved desk. Not known: next to its parent, under the other children
 const ks=kids(p);at=at?.x!=null&&at.y!=null?at:nextTo(p,ks); // measured only when needed: a size asked for right after a card was drawn lays out the whole desk
 // children of a first card take the next roster slot (2, 3, 4, then wrap); deeper cards keep their parent's slot
 const charSlot=o.charSlot??(p.parent?p.charSlot:(ks.length+1)%roster().length);
 return addCard({...o,parent:p.id,x:at.x,y:at.y,charSlot});
}
// by hand, not in the string: no connection, or a file of this box is still on its way
const syncSend=el=>el.querySelectorAll('.send').forEach(b=>b.disabled=!conn.connected||uploading((b.id==='csend'?cbox:cardOf(b)??mcard)?.atts));
function wire(root,c,onCommand){ // lit keeps the prompt box across renders: wire it once
 const inp=root.querySelector('.prompt');if(!inp||inp.dataset.wired)return;inp.dataset.wired=1;
 attachInput(inp,{commands,files:()=>filesIn(c()?.cfg.folder),onCommand,onFiles:fs=>addFiles(c(),fs)});
}
function render(c){
 // "done" is news to you (the "Mới xong" pile of the strip) until you open, type into or jump to the card
 // and, while you are not looking at the app, a system notification: every change of state, on any desk, comes through here
 if(c.status!==c.was){tellAway(c,c.was);c.fresh=stateOf(c.status).group==='done'&&c.type==='work';c.was=c.status;rows(c);queueMicrotask(()=>live.sync())}
 drawAgenda();refreshModal(c);
 c.el.dataset.status=c.status;life.state(c.el,c.status);
 const keep=steady(c.inner);
 paint(c.type==='work'?workTpl(c):c.art==='progress'?progTpl(c):c.art==='browser'?html`${unsafeHTML(liveHtml(c))}`:c.type==='doc'?html`${unsafeHTML(docHtml(c))}${docAsk(c)?docFoot(c):nothing}`:html`${unsafeHTML(noteHtml(c))}`,c.inner);
 syncSend(c.inner);watchPerm(c.inner);wire(c.inner,()=>c,n=>runCommand(n,c.type==='doc'&&n!=='/compact'?cards.get(c.src):c));stick(c.inner);keep();
 if(c.art==='browser'&&alive(cards.get(c.src)))drawLive(cards.get(c.src));
 relayout();
 if(settings.autoPin&&(c.artifacts?.length||c.changes?.length||worked(c)))requestAnimationFrame(()=>autoPin(c));
}
// how a desk is laid out, and back: `place` is what src/record.js calls a place; sizes only when you changed them
const placeOf=c=>({x:c.x,y:c.y,w:parseInt(c.el.style.width)||undefined,h:parseInt(c.el.style.getPropertyValue('--th'))||undefined,moved:c.moved||undefined,slot:c.charSlot,fresh:c.fresh||undefined,draft:boxes(c).at(-1)?.value||undefined});
function putBack(c,at){
 if(at.x!=null&&at.y!=null){c.x=at.x;c.y=at.y;place(c)}
 const was=placeOf(c);c.moved=at.moved;
 if(at.w!=was.w||at.h!=was.h)resize(c,at.w,at.h);if((at.draft??'')!==(was.draft??''))draft(c,at.draft??'');
}
function putPins(c,pins){ // what is pinned next to a card, each at its place; null: closed, it does not come out again
 c.pins??={};
 for(const [a,p] of Object.entries(pins??{})){
  let d=cards.get(c.pins[a]);
  if(!p){c.pins[a]=null;if(d)closeCard(d,true);continue}
  if(!d){
   c.pins[a]=null;if(!(artOf(c,a)||a==='changes'&&c.changes))continue;
   d=spawnChild(c,{type:'doc',src:c.id,art:a,quiet:true,still:true,charSlot:p.slot},p);c.pins[a]=d.id;
  }
  putBack(d,p);
 }
}
let held=null; // what you were at when the desk was taken down: the box you typed in, the open panel
const prog=c=>{const p=cards.get(c.pins?.progress);if(p)soon(p)}; // its Tiến độ card shows the same list
const rows=c=>{const p=cards.get(c.parent);if(p?.turns.some(t=>t.lists.length))soon(p)}; // the list a card came from shows its state
const soon=c=>{c.sq||=requestAnimationFrame(()=>{c.sq=0;if(alive(c))render(c)})}; // text and log lines as they come: at most one drawing per frame
function closeCard(c,told){ // told: the backend already knows (askClose)
 const all=branchOf(c),lines=new Map(); // the edges of this branch: ours from now on, the same cards may be back before they have burned
 const dropLine=id=>{const g=lines.get(id);g?.remove();if(g&&edgeEls.get('e-'+id)===g)edgeEls.delete('e-'+id)};
 // the whole branch leaves the desk now (backend sees it gone, decisions resolve); only the picture takes its time
 for(const x of all){x.confirm?.cancel();cards.delete(x.id);notify.drop(x.id);selected.delete(x.id);x.decide?.settle(x.decide.cancel);x.el.classList.add('burning');delete x.el.dataset.id;
  const g=edgeEls.get('e-'+x.id);if(g){lines.set(x.id,g);g.querySelector('path').removeAttribute('id');g.setAttribute('class','eg burning');delete g.dataset.fresh;g.querySelector('path').removeAttribute('pathLength')}}
 if(!told)Promise.resolve(backend.close?.(c,desk,all)).then(as=>kept(c,as)).catch(()=>{});
 if(c.art==='progress'&&alive(cards.get(c.src)))soon(cards.get(c.src)); // its box on the card loses the tick
 syncSel();relayout(); // its frame fits what is left
 drawAgenda();if(mcard&&!alive(mcard))closeModal();
 if(!onShow(c)){for(const x of all){x.el.remove();dropLine(x.id)}rows(c);return} // not on show: no effects
 const own=lines.get(c.id);if(own){own.classList.replace('burning','fading');setTimeout(()=>dropLine(c.id),300)}
 const p=cards.get(c.parent);if(p)refreshModal(p);rows(c);
 // fuse: the card goes, a spark runs down each edge, the child goes when it is reached (docs/THEMES.md §4)
 const under=x=>all.filter(k=>k.parent===x.id);
 const depth=(function d(x){const ks=under(x);return ks.length?1+Math.max(...ks.map(d)):0})(c);
 const seg=Math.max(150,Math.min(350,2500/Math.max(1,depth)));
 const heard=new Set(),loud=d=>!heard.has(d)&&heard.add(d); // one disappear and one fuse sound per tier
 const burn=(x,d)=>Promise.all([
  life.disappear(x.el,{silent:!loud('d'+d)}).then(()=>x.el.remove()),
  ...under(x).map(async k=>{const g=lines.get(k.id);if(g){await life.fuse(g,seg,{silent:!loud('f'+d)});dropLine(k.id)}return burn(k,d+1)}),
 ]);
 burn(c,0);
}

/* ===== desk API: the only surface a backend may use ===== */
const desk={
 root(data,on=cur){ // a new question card on the desk `on`, placed left of that desk's screen or under what is already on it
  const l=[...cards.values()].filter(k=>k.desk===on);let x,y;
  if(!l.length){const p=toWorld(90,Math.max(110,board.clientHeight/2-310),layer(on).cam);x=p.x;y=p.y} // a full chat is about 620px tall: its prompt box stays in view
  else{const low=[...l.filter(k=>!k.tucked).map(subBottom),...groupBoxes(on).filter(g=>g.folded).map(g=>g.y+g.h)]; // under the pile of a folded frame, not under the cards it hides
   x=Math.min(...l.map(k=>k.x));y=Math.max(...low.length?low:l.map(subBottom))+120}
  return addCard({type:'work',...data,x,y,charSlot:data.charSlot??0,desk:on});
 },
 // The desk as it was saved (docs/UI-SPEC.md §5): layout says how it is laid out, clear takes it down and sets the camera and the notes, restore
 // puts one card back. All of it is quiet: no effects, no sound, no news, the camera stays where it was saved
 layout(on){
  const v={cam:{...layer(on).cam},cards:{},notes:[]};
  for(const c of cards.values())if(c.desk===on){
   if(c.type==='note')v.notes.push({x:c.x,y:c.y,text:c.text||''});
   else if(c.type==='work')v.cards[c.id]={...placeOf(c),pins:c.pins&&Object.fromEntries(Object.entries(c.pins).filter(([a])=>a!=='browser').map(([a,id])=>[a,cards.has(id)?placeOf(cards.get(id)):null]))};
  }
  const groups=saveGroups(on);if(groups.length)v.groups=groups;
  return v;
 },
 // Another page changed the layout: only what is given changes, and as quietly. `cards`: whole places; `notes`, `groups`: all of them
 arrange(on,{cards:places={},notes,groups}){
  for(const [id,at] of Object.entries(places)){
   const c=cards.get(id);if(c?.desk!==on||c.type!=='work')continue;
   putBack(c,at);putPins(c,at.pins);c.fresh=!!at.fresh&&mcard!==c;
   if(at.slot!=null&&at.slot!==c.charSlot){c.charSlot=at.slot;c.chibi?.el.remove();c.chibi=seat(null,c.el,c)}
  }
  if(notes){
   const l=[...cards.values()].filter(c=>c.type==='note'&&c.desk===on),out=new Set(l.slice(notes.length));
   notes.forEach((n,i)=>{const c=l[i];if(!c)return addCard({type:'note',...n,desk:on,quiet:true,still:true});
    c.x=n.x;c.y=n.y;place(c);if((c.text||'')!==n.text)$('.txt',c.el).innerText=c.text=n.text});
   pull(c=>out.has(c));
  }
  if(groups)loadGroups(on,groups,true);
  drawAgenda();relayout();
 },
 writing(on){const b=document.hasFocus()&&document.activeElement;if(!b?.matches?.('.prompt'))return null;const c=modal.contains(b)?mcard:cardOf(b);return c?.desk===on&&c.type==='work'?c.id:null}, // the card whose prompt box you are in
 unsaved:()=>!!ctext.value.trim()||cbox.atts.length>0||[...cards.values()].some(c=>c.atts?.length)||[...document.querySelectorAll('.other-in,.pnote')].some(b=>b.value.trim()), // what a reload would lose
 clear(on,view){
  const box=document.activeElement?.matches?.('.prompt,.txt')?document.activeElement:null,k=box&&(modal.contains(box)?mcard:cardOf(box));
  const note=k?.type==='note'&&k.desk===on?[...cards.values()].filter(c=>c.type==='note'&&c.desk===on).indexOf(k):-1;
  held={type:k?.desk===on&&note<0?{id:k.src??k.id,art:k.src&&k.art,s:box.selectionStart,e:box.selectionEnd}:null,open:mcard?.desk===on?{id:mcard.id,art:mArt?.id??null}:null};
  takeDown(on);if(on===cur){drag=null;aim(null)}
  loadGroups(on,view.groups);
  const L=layer(on);L.known=true;L.used=!!(Object.keys(view.cards).length||view.notes.length);if(on===cur)drawEmpty();
  if(view.cam){Object.assign(L.cam,view.cam);if(on===cur)applyCam()}
  view.notes.forEach((n,i)=>{const c=addCard({type:'note',...n,desk:on,quiet:true,still:true});if(i===note){const t=$('.txt',c.el);t.focus({preventScroll:true});getSelection().selectAllChildren(t);getSelection().collapseToEnd()}}); // the caret goes to the end
  drawAgenda();
 },
 restore(data,{on,parent=null,at={},locked}){ // locked: why this card takes no text, in the backend's words. → the card, or null for data nobody can show
  const r=readCard(data);if(!r||r.type!=='work'||cards.has(r.id))return null;
  delete r.parent;edgeEls.delete('e-'+r.id); // reopened while its old edge still burns: closeCard removes that one
  for(const a of r.artifacts??[])a.title||=UNNAMED(a.id);
  const o={...r,charSlot:at.slot,was:r.status,fresh:!!at.fresh,still:true,quiet:true,...(locked&&{locked,retry:false}),...(!r.cfg&&{cfg:{...settings.claude,mode:'ask'}})}; // nobody knows what it ran with: ask, whatever the default here
  try{
   const c=parent&&alive(parent)?spawnChild(parent,o,at):at.x!=null&&at.y!=null?addCard({...o,x:at.x,y:at.y,charSlot:at.slot??0,desk:on}):desk.root(o,on);
   putBack(c,at);
   putPins(c,at.pins);
   autoPin(c,true);render(c); // the box of its Tiến độ card gets its tick
   rows(c);
   if(held?.open?.id===c.id){openModal(c,held.open.art);held.open=null} // once: a card reopened later stays as it is
   if(held?.type?.id===c.id&&!typing()){const b=boxes(held.type.art?cards.get(c.pins[held.type.art])??c:c).at(-1);b?.focus({preventScroll:true});b?.setSelectionRange(held.type.s,held.type.e);held.type=null}
   return c;
  }catch(e){console.warn(`[desk.restore] bỏ qua card ${r.id}:`,e);pull(c=>c.id===r.id||c.src===r.id);return null} // its pinned cards too
 },
 child(parent,data,opts={}){
  if(!alive(parent))return null;const c=spawnChild(parent,{...data,...opts});
  if(claim(parent,c))soon(parent);
  if(parent.forking&&data.meta&&!opts.quiet){const {text}=parent.forking;parent.forking=null;if(text)draft(c,text);phone.on?goTo(c):focusPrompt(c)} // you asked for this branch: type right away; `/rewind` brings the question along. `meta`: not a row split off meanwhile; `quiet`: another page made it
  return c;
 },
 turn(c,t){if(alive(c)){record(c,{...t,t:'turn'});c.fresh=false;render(c);prog(c)}}, // Claude starts on this text (docs/UI-SPEC.md §5)
 unsent(c,id){ // texts Claude did not read go back to the prompt box, before what you typed since; id: just that one
  if(!alive(c))return;
  const qs=record(c,{t:'unsent',id});
  const text=rejoin(qs.map(q=>q.text)),now=draftOf(c);
  if(!now.startsWith(text))draft(c,rejoin([text,now])); // it is there already: the draft of the page you typed it on has not been emptied here yet
  c.atts=[...qs.flatMap(q=>q.atts).filter(a=>a.file),...(c.atts??[])]; // their files too, on the page that has them
  render(c);
 },
 // what another page did, once it is done there: nothing goes back to the backend
 queued(c,q){if(!alive(c)||c.queue.some(x=>x.id===q.id))return;enqueue(c,q);c.fresh=false;if(!stateOf(c.status).busy){c.next=null;c.run=null}render(c)},
 answered(c,value,note){const d=alive(c)&&c.decide;if(d)d.settle(value,note)},
 cfg(c,cfg){if(alive(c)){record(c,{t:'cfg',cfg});render(c)}}, // chosen on another page
 gone:c=>alive(c)&&closeCard(c,true),
 lock(c,why){if(alive(c)){c.locked=why;c.retry=false;render(c)}}, // its folder is gone: to read only, as `restore` does
 update(c,patch){
  if(!alive(c))return;
  if(patch.status&&patch.status!=='wait')c.decide?.settle(c.decide.cancel); // no longer waiting on you
  record(c,{t:'update',patch}); // the card's data: src/record.js
  if(patch.context!=null)setContext(patch.context,c.desk);render(c);if(patch.todos||patch.status)prog(c);
  const d=cards.get(c.pins?.changes);if(d){render(d);if(patch.changes)ping(d)} // its Thành quả card shows the last answer and the files
 },
 lost(){ // the connection went. The cards stay as they are: what became of the work, the backend says when it is back. One event, one notification
  const text=notify.lostNews([...cards.values()].filter(c=>c.type==='work'&&['working','wait'].includes(c.status)).length,notifyNow());if(text!=null)notify.show('lost','lost',text);
 },
 shot(c,s){if(!alive(c))return;record(c,{...s,t:'shot'});render(c)}, // a picture a tool gave back, in the turn that is running (docs/UI-SPEC.md §5)
 list(c,l){if(alive(c)){record(c,{...l,t:'list'});render(c)}}, // rows of work, in the turn that is running (docs/UI-SPEC.md §5)
 compact(c,x){if(alive(c)){record(c,{...x,t:'compact'});render(c)}}, // the context was squeezed, or not (docs/UI-SPEC.md §5)
 watch(c,x){if(alive(c)){record(c,{...x,t:'watch'});render(c)}}, // DeskPocket stepped in: cut a step that hung, or told Claude to check itself (docs/UI-SPEC.md §5)
 stream(c,text){if(alive(c)&&last(c)){live.text(c);record(c,{t:'stream',text});soon(c)}},
 log(c,line){if(alive(c)&&last(c)){live.tool(c,line);record(c,{t:'log',line});soon(c)}},
 mood:(c,state,bubble)=>alive(c)&&setChibi(c,state,bubble),
 celebrate:c=>alive(c)&&onShow(c)&&life.celebrate(c.el), // confetti draws over the screen: none for a card you cannot see
 // decisions sit on the card itself; each resolves with the user's answer, or its cancel value when the card closes or stops
 // told(words): what the history says about the answer, before the promise resolves; not called for a cancel · again: it was open before this page came, so the
 // history has the question already, and it does not ring
 permission:(c,{tool,command,change,mcp,forCard,outside},told,again)=>openDecision(c,'perm',{tool,command,change,...(mcp&&{mcp}),...((mcp||forCard===true)&&{forCard:forCard===true}),...(outside===true&&{outside})},false,told,again),
 choose:(c,{question,options,multi=false,at},told,again)=>openDecision(c,'choice',{question,options,multi,at,sel:new Set()},null,told,again),
 approve:(c,{plan},told,again)=>{if(alive(c)&&!again)attach(c,{id:'plan',kind:'md',title:UNNAMED('plan'),content:plan});return openDecision(c,'plan',{plan},{ok:false},told,again)}, // a plan is also an artifact: its versions stay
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
 returned:c=>{if(alive(c)){unfoldFor(c);clearOf(c);relayout();ensureVisible(c)}}, // the root of a branch reopened from "Đã đóng", once all of it is back
};

/* the tab an agent is testing, on the Trình duyệt card (src/live.js). One card per piece of work, the next tests use it again; it comes out by
   itself once, like the others, and is not saved with the desk */
const inView=c=>{const r=c.el.getBoundingClientRect(),b=board.getBoundingClientRect();return onShow(c)&&r.right>b.left&&r.left<b.right&&r.bottom>b.top&&r.top<b.bottom};
const live=createLive({
 connect:()=>MOCK?backend.livePort():connect(),on:()=>MOCK||settings.live,cards:()=>[...cards.values()],now:()=>performance.now(),
 level(c){
  if(document.hidden)return 'pause';
  if(mcard===c&&mArt?.id==='browser')return 'full'; // the panel covers the desk: one stream is enough
  const p=cards.get(c.pins?.browser);return p&&inView(p)?'small':'pause';
 },
 changed(c){
  if(!alive(c))return;
  c.pins??={};if(settings.autoPin&&!('browser' in c.pins))c.pins.browser=spawnChild(c,{type:'doc',src:c.id,art:'browser',quiet:true}).id;
  const p=cards.get(c.pins.browser);if(p){p.status=c.live.on?'working':'todo';soon(p)}
  soon(c);
 },
 frame(c){ // drawn, then the next one may come: a slow page gets fewer pictures, never a queue of them
  drawLive(c);const i=document.querySelector(`#modal.on img[data-live="${CSS.escape(c.id)}"]`)??cards.get(c.pins?.browser)?.el.querySelector('img[data-live]');
  i?i.decode().catch(()=>{}).then(()=>live.ack(c)):live.ack(c);
 },
});
setInterval(()=>(MOCK||settings.live)&&live.sync(),500); // you pan, resize, scroll: no single place sees all of it
document.addEventListener('visibilitychange',()=>live.sync());onChange(()=>live.sync());

// something the agent made, on the card that made it; the same id again is a new version of it
let aseq=0;const odd=new Set(),UNNAMED=id=>id==='plan'?'Kế hoạch':'Không tên';
function attach(c,{id,kind,title,content,path,size,at}){
 if(!KINDS.includes(kind)){if(!odd.has(kind)){odd.add(kind);console.warn(`[desk.attach] loại "${kind}" chưa có trình xem, bỏ qua`)}return null}
 const a=record(c,{t:'attach',id,as:id==null?'a'+(++aseq):null,kind,title,content,path,size,at});a.title||=UNNAMED(a.id);
 render(c);
 const p=cards.get(c.pins?.[a.id]);if(p){render(p);ping(p)}
 return a.id;
}
// setting "Tự đưa ra bàn": documents and the changed files go to the desk by themselves, once, without moving the camera; one you close stays
// closed. At most OUT documents per turn, the rest stay buttons on the card. A plan waits for you on its own card, so it does not come out.
const OUT=3;
function autoPin(c,still){
 if(!settings.autoPin||phone.on||!alive(c)||c.type==='doc')return; // a phone puts nothing on the desk
 const ids=[...(c.artifacts||[]).map(a=>a.id).filter(id=>id!=='plan'),...(c.changes?.length?['changes']:[]),...(worked(c)?['progress']:[])],pins=c.pins??={},t=last(c)?.id;
 if(c.outTurn!==t){c.outTurn=t;c.outN=0}
 for(const id of ids)if(!(id in pins)){pins[id]=id==='changes'||id==='progress'||c.outN++<OUT?spawnChild(c,{type:'doc',src:c.id,art:id,quiet:true,still}).id:null;if(id==='progress')soon(c)} // soon: its box gets the tick
}
onChange(()=>cards.forEach(c=>autoPin(c))); // turning it on brings out what is already on the desk
function pin(c,id){ // put an artifact on the desk, next to its card; once only
 if(!artOf(c,id))return;closeModal();
 const had=cards.get(c.pins?.[id]);if(had)return goTo(had);
 (c.pins??={})[id]=spawnChild(c,{type:'doc',src:c.id,art:id}).id;
}
// one open decision per card: the card waits (status 'wait'); an answer puts it back to work, a cancel just resolves
function openDecision(c,kind,data,cancel,told,again){
 if(!alive(c))return Promise.resolve(cancel);
 c.decide?.settle(c.decide.cancel);
 if(!again)sound('wait');
 return new Promise(res=>{
  const d={kind,...data,cancel,done:false,opened:performance.now()},turn=last(c)??null; // both the question and the answer stay in the turn's history
  d.settle=(v,note)=>{if(d.done)return;d.done=true;if(c.decide===d)c.decide=null;if(note)told?.(note);res(v);
   if(!alive(c))return;record(c,{t:'decide',note,turn});render(c)};
  again?c.status='wait':record(c,{t:'ask',kind,data});c.decide=d;render(c);
 });
}

/* ===== closing a card: the character asks, you hold the button. Its branch goes to "Đã đóng"; a note or an empty branch is gone for good ===== */
const HOLD=900; // ms of holding
let undo=()=>{};
const reopen=(on,id)=>{if(!conn.connected)return toast('Đang mất kết nối nên chưa mở lại được. Việc này vẫn nằm trong Đã đóng.');undo();backend.closed.reopen(on,id).catch(e=>toast(e.message))};
// a closed piece of work, to read only: it stays where it is until "Mở lại" in there is pressed twice
let viewing=null; // {on, id, dlg}
function lookAt(on,x){
 const gone=e=>{if(e.code==='closed-gone'&&viewing?.dlg===dlg){dlg.close();toast(e.message)}throw e};
 const dlg=viewClosed(x,{load:()=>backend.closed.peek(on,x.id).catch(gone),reopen:()=>reopen(on,x.id),shot:ACT.shot,back:phone.on});
 viewing={on,id:x.id,dlg};dlg.addEventListener('close',()=>{if(viewing?.dlg===dlg)viewing=null});
}
function askClose(c){
 if(c.confirm)return;
 const work=branchOf(c).filter(x=>x.type==='work'),n=work.length-1; // what is pinned next to a card goes with it, it is not work
 const keep=!!backend.closed&&c.type==='work'&&work.some(x=>worth({...x,draft:draftOf(x)}));
 const W=keep?{q:'Cất card này vào Đã đóng?',b:'Giữ nút để cất',go:'Giữ để cất',m:'wait',ask:'cất mình đi hả?',hold:'vào ngăn đây…',off:'ở lại thêm chút nè'}
  :{q:c.type==='note'?'Bỏ ghi chú này?':'Bỏ card này?',b:'Không mở lại được. Giữ nút để bỏ',go:'Giữ để bỏ',m:'panic',ask:'bỏ thật hả?!',hold:'á á á!',off:'phù… suýt nữa'};
 const had=c.mood;
 setChibi(c,W.m,W.ask); // the card's character shows up to ask, even if it wasn't there
 const box=document.createElement('div');box.className='confirm';
 box.innerHTML=`<div class="cq"><b class="q">${W.q}</b>${W.b}${n>0?`, kèm <b>${n}</b> card nối sau`:''}.</div>
  <div class="cb"><button class="btn" data-no>Thôi</button><button class="btn hold${keep?' keep':''}" data-hold><i></i><span>${W.go}</span></button></div>`;
 const host=phone.on&&mcard===c?modal.querySelector('.panel'):c.el;host.appendChild(box); // on a phone you only see the open card
 if(host!==c.el&&pChibi)box.append(pChibi.el); // its character stands on the question
 const btn=box.querySelector('[data-hold]'),fill=btn.querySelector('i'),charge=life.charge(host); // the effect style decides how a card under threat looks; life adds the crack sound
 let p=0,holding=false,last=0,raf=0;
 const loop=now=>{
  const dt=Math.min(50,now-last);last=now;
  p=Math.max(0,Math.min(1,p+(holding?dt/HOLD:-dt/260))); // released early → cracks heal
  fill.style.width=p*100+'%';charge.set(p);
  if(p>=1)return finish();
  raf=holding||p?requestAnimationFrame(loop):0;
 };
 const start=()=>{if(holding)return;holding=true;setChibi(c,keep?'type':'panic',W.hold);last=performance.now();if(!raf)raf=requestAnimationFrame(loop)};
 const stop=()=>{if(!holding)return;holding=false;if(p<1)setChibi(c,W.m,W.off)};
 const cleanup=()=>{cancelAnimationFrame(raf);if(box.contains(pChibi?.el))modal.querySelector('.panel').append(pChibi.el);box.remove();c.confirm=null;
  document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',onEsc)};
 const cancel=()=>{cleanup();charge.end(false);if(alive(c))had?setChibi(c,had.s,had.b):setChibi(c,null)};
 const finish=async()=>{ // the backend answers first (a few ms): when it cannot keep the branch, the card stays
  const on=c.desk;let id;cleanup();c.confirm={cancel(){}};
  try{id=await backend.close?.(c,desk,branchOf(c))}catch(e){c.confirm=null;charge.end(false);if(alive(c))setChibi(c,had?.s??null,had?.b);return toast(e.message)}
  c.confirm=null;charge.end(true);if(alive(c)){closeCard(c,true);kept(c,id)} // not there any more: another page was first
  if(id)undo=toast('Đã cất vào Đã đóng',{label:'Hoàn tác',run:()=>reopen(on,id)});
 };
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
// atts: the files that go along; what you typed takes those of its box, a suggested step leaves them there · auto: when refused, it does not come back to the box
function onPrompt(c,text,typed,atts=typed&&c?.atts||[],auto,mute){
 if(!alive(c))return;
 const own=ownCommand(text,()=>c.type!=='doc'); // `/new`, `/reset`: a skill may have that name, which only the backend knows. A document sends no command
 if(own){ // typed with more behind it, or with the menu closed. What follows `/clear` is the new question
  if(typed&&!(own[0]==='rewind'&&own[1]))draft(c,'');
  return runCommand('/'+own[0],c.type==='doc'?cards.get(c.src):c,own[1]);
 }
 if(notYet(atts,hasFolder(c)))return;
 if(COMPACT.test(text)){ // a card that talked, or a branch that goes on from one
  const no=c.type==='doc'||!(c.turns.length||c.meta)?'compact-none':atts.length?'compact-files':'';if(no)return toast(SAY[no]);
 }
 if(c.type==='doc'){ // a pinned document runs nothing: its card answers, and has to know which document you mean
  const s=cards.get(c.src),a=docArt(c);if(!s||!a||!docAsk(c)||blocked(s))return;
  draft(c,'');c.atts=[];render(c);toast(`Đã gửi vào card “${nameOf(s)}”`);
  return onPrompt(s,`${isFile(a)?`Về file "${a.path}" (mở file đó ra xem)`:`Về tài liệu "${a.path||a.title}"`}: ${text}`,false,atts);
 }
 if(blocked(c))return;
 if(typed){draft(c,'');c.atts=[]}
 const id=uuid();enqueue(c,{id,text,atts,auto});c.fresh=false;if(!mute)sound('send');
 if(!stateOf(c.status).busy){c.next=null;c.run=null} // a new turn: the old suggestions and steps are done with
 render(c);for(const el of [c.inner,mcard===c&&modal])if(el)stick(el,true);
 const go=()=>backend.prompt(c,text,desk,cfgOf(c,text),id,atts),again=fresh(atts,c.desk,backend.upload);
 (again?again.then(()=>{if(alive(c)&&c.queue.some(q=>q.id===id))return go()}):go()) // Stop while the files went up again: nothing to send
  ?.catch(e=>{if(e.code==='att-gone')forget(atts);desk.unsent(c,id);
   if(e.code==='desk-command'){draft(c,draftOf(c).replace(text,()=>'').trim());return askLike(c,ownCommand(text)[1])} // no such skill: another name of `/clear`
   toast(e.message)}); // refused: say why, give the text and the files back
}
// the running turn keeps its settings until you say something: the backend only hears of new ones with your next text
const pick=(c,p)=>{const kept=repick(c,p,p=>backend.pick?.(c,p));render(c);kept.catch(e=>{if(alive(c))render(c);toast(e.message)})}; // the chip of a card: the backend keeps it (refused: back to the one it has), the next question carries it
const later=c=>stateOf(c.status).busy?'Claude đang chạy: áp dụng từ câu kế tiếp bạn gửi':'';
const cfgOf=(c,text='')=>({...c.cfg,files:text.match(/@[^\s@]+/gu)||[]});
/* files along with a question (src/attach.js): `c` is the card whose box they go to, null the composer */
// other kinds than pictures, PDF and text need a work folder; a pinned document has the one of its card
const noFiles=c=>c&&backend.blocked?.(c.type==='doc'?cards.get(c.src):c); // why this card takes none: nothing goes up for a question that cannot be sent
const hasFolder=c=>!!(c?(c.type==='doc'?cards.get(c.src):c)?.cfg.folder:asked().folder);
function addFiles(c,files){
 const why=noFiles(c);if(why)return toast(why);
 (c?boxes(c).at(-1):ctext)?.focus({preventScroll:true});
 add(c??cbox,files,{folder:hasFolder(c),on:c?.desk??cur,upload:backend.upload,draw:()=>c?alive(c)&&render(c):syncComposer(),say:toast});
 if(c&&mcard!==c)ensureVisible(c); // the chips push its prompt box down
}
let clipTo=null;const pickFiles=c=>{const why=noFiles(c);if(why)return toast(why);clipTo=c;$('#cfile').click()};
// files that cannot go now: still on their way up, too many since a question came back to the box with its own, or the composer lost its folder
const notYet=(atts,folder)=>{const why=uploading(atts)?'Đang tải file lên, chờ một chút':SAY[admit([],atts,folder).why[0]];if(why)toast(why);return !!why};
const sendBox=(c,v)=>{if(v)onPrompt(c,v,true);else if(c.atts?.length)toast(NOTEXT)},NOTEXT='Viết câu hỏi cho file rồi gửi';

/* ===== interactions ===== */
const typedIn=b=>b.closest('.decide')?.querySelector('.other-in')?.value.trim()??'';
// a row (or several, or the words you selected) becomes a card that waits for you: nothing runs yet
const listOf=(c,b)=>{const w=b.closest('.wl');return c.turns.find(t=>t.id===w.dataset.turn).lists.find(l=>l.id===w.dataset.l)};
function splitOff(c,turn,items,l){ // l: the list these rows are in, if they are rows
 if(blocked(c))return;
 items.forEach(i=>i.asked=true);render(c);
 backend.split(c,{turn,items:items.map(i=>({title:i.title,detail:i.detail,ref:i.ref,...(l&&{list:l.id,row:l.items.indexOf(i)})}))},desk)?.catch(e=>{items.forEach(i=>i.asked=false);if(alive(c))render(c);toast(e.message)});
}
const sendPicks=(d,other)=>{const v=[...[...d.sel].sort((a,b)=>a-b).map(i=>d.options[i].label),...(other?[other]:[])];d.settle(v,`Bạn chọn: ${v.join(', ')}`)}; // several picks, and what you typed yourself
const RESUME='Tiếp tục việc đang làm dở, từ chỗ vừa dừng.'; // sent like something you typed: the session knows the rest
const branch=(c,turn,text='')=>{if(offline())return;c.forking={text};return backend.split(c,{turn,items:[]},desk)?.then(()=>true,e=>{c.forking=null;toast(e.message)})}; // → true when the branch is made
const ACT={
 send:(c,b)=>{sendBox(c,b.closest('.promptbox').querySelector('.prompt').value.trim())},
 clip:c=>pickFiles(c),
 unatt:(c,b)=>{c.atts=c.atts.filter((_,i)=>i!==+b.dataset.i);render(c)},
 fork:(c,b)=>branch(c,b.dataset.turn),
 start:(c,b)=>onPrompt(c,draftOf(c),true), // what you typed goes along; the backend puts the work itself in front
 lpick:(c,b)=>{const l=listOf(c,b),i=+b.closest('.wr').dataset.i;l.sel.has(i)?l.sel.delete(i):l.sel.add(i);render(c)},
 lsplit:(c,b)=>{const l=listOf(c,b),i=+b.closest('.wr').dataset.i;l.sel.delete(i);splitOff(c,b.closest('.wl').dataset.turn,[l.items[i]],l)},
 lall:(c,b)=>{const l=listOf(c,b),o=rowsOpen(l);o.every(n=>l.sel.has(n))?l.sel.clear():o.forEach(n=>l.sel.add(n));render(c)}, // every row that is not a card yet, or none
 lsplitsel:(c,b)=>{const l=listOf(c,b),is=[...l.sel].sort((x,y)=>x-y).map(i=>l.items[i]);l.sel.clear();splitOff(c,b.closest('.wl').dataset.turn,is,l)},
 lgo:(c,b)=>{const k=cards.get(listOf(c,b).items[+b.closest('.wr').dataset.i].card);if(k){closeModal();goTo(k)}},
 bottom:(c,b)=>stick(b.parentElement,true),
 close:c=>c.type==='doc'?closeCard(c):askClose(c), // user ✕ asks first (a pinned artifact runs nothing: it just goes); desk.close (backend) does not
 art:(c,b)=>openModal(c,b.dataset.a),
 row:(c,b)=>{const s=cards.get(c.src);if(!s)return;openModal(s,'changes');if(mArt){mArt.f=+b.dataset.i;openModal(s)}}, // a file row of a pinned Thành quả
 prog:c=>{const p=cards.get(c.pins?.progress);p?closeCard(p):pin(c,'progress');render(c)}, // the Tiến độ box on the card's head
 expand:c=>openModal(c),
 shot:(c,b)=>{const s=c.turns.flatMap(t=>t.shots??[]).find(s=>s.id===b.dataset.id);if(s?.thumb)seeImage({name:shotName(s),thumb:s.thumb,src:backend.shot?.(s.id)})},
 allow:c=>c.decide?.settle(true,`Bạn đã cho phép: ${c.decide.command}`),
 allowcard:c=>c.decide?.forCard&&c.decide.settle('card',c.decide.mcp?`Bạn đã cho phép trong card này: ${c.decide.command}`:`Bạn đã chọn: ${cardWide(c.decide)}`),
 allowall:c=>c.decide?.forCard&&c.decide.mcp&&c.decide.settle('server',`Bạn đã cho phép mọi công cụ của ${c.decide.mcp.server} trong card này`),
 deny:c=>c.decide?.settle(false,`Bạn đã từ chối: ${c.decide.command}`),
 pick:(c,b)=>{const d=c.decide,i=+b.dataset.i;if(!d)return;d.other=typedIn(b); // drawing the box again must not lose it
  if(!d.multi)return d.settle(d.options[i].label,`Bạn chọn: ${d.options[i].label}`);
  d.sel.has(i)?d.sel.delete(i):d.sel.add(i);render(c)},
 pickgo:(c,b)=>{if(c.decide?.sel.size)sendPicks(c.decide,typedIn(b))},
 approve:(c,b)=>{const m=b.dataset.mode;c.cfg.mode=m;c.decide?.settle({ok:true,mode:m},`Bạn đã duyệt kế hoạch · ${label('mode',m)}`)},
 planedit:c=>{if(!c.decide)return;c.decide.editing=true;render(c);c.el.querySelector('input.pnote')?.focus()},
 next:(c,b)=>{const a=c.next?.actions[+b.dataset.i];if(a)onPrompt(c,a.prompt??a.label)},
 stop:c=>{c.decide?.settle(c.decide.cancel);backend.stop?.(c,desk)},
 bring:c=>{backend.bring?.(c,false,desk).catch(e=>toast(e.message))}, unbring:c=>{backend.bring?.(c,true,desk).catch(e=>toast(e.message))}, // the result comes as `c.bring`
 retry:c=>{if(blocked(c))return;const atts=last(c)?.atts??[],go=()=>c.status==='error'?backend.retry?.(c,desk,cfgOf(c),atts):null; // the same turn again: desk.turn with its id starts it over
  forget(atts);(atts.length?fresh(atts,c.desk,backend.upload).then(go):go())?.catch(e=>toast(e.message))}, // Claude had read its files, so the daemon no longer has them
 resume:c=>{if(resumable(c))onPrompt(c,RESUME,false,[],true)}, // not `typed`: the text and files in the box stay there
 cfg:(c,b)=>cfgMenu(b,c.cfg,p=>pick(c,p),later(c)),
};
// Every button goes through here. A double-click must not answer the next decision, which opens right under the pointer:
// a repeated click does nothing, and a decision takes no answer until you had time to see it. Saying no, Stop and ✕ need no such wait.
// With the connection down an answer or a Stop would go nowhere: the box stays, the notice says why.
const SEE=500,ANSWER=['allow','allowcard','allowall','pick','pickgo','approve'];let answered=-SEE,moved=-SEE; // moved: when the rows of the list on a phone last changed places
function act(c,b,e){
 const a=b.dataset.act,d=c.decide;
 if(e.detail>1||ANSWER.includes(a)&&performance.now()-Math.max(answered,d?.opened??0)<SEE)return e.preventDefault(); // a checkbox must not flip either
 if(b.closest('#home')&&performance.now()-moved<SEE)return e.preventDefault(); // another row is under your finger now: not even a no
 if([...ANSWER,'deny','stop'].includes(a)&&offline())return;
 ACT[a]?.(c,b);
 if(d&&c.decide!==d)answered=performance.now();
}
document.addEventListener('keydown',e=>{if(e.repeat&&e.key==='Enter'&&e.target.closest?.('[data-act],.grp button,#customize'))e.preventDefault()},true); // Enter held down is one click
world.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;const c=cardOf(b);if(c)act(c,b,e)});
function promptKey(e,c){ // Enter sends, Shift+Enter is a new line; Enter that ends a Vietnamese syllable does neither. Typing with a finger there is no Shift+Enter: Enter is the new line, the button sends
 if(e.key!=='Enter'||e.isComposing||e.shiftKey||!c)return;const t=e.target,v=t.value?.trim();
 if(t.matches('.prompt')){if(fingers())return;e.preventDefault();sendBox(c,v)}else if(v)zoneKey(t,c,v);
}
world.addEventListener('keydown',e=>promptKey(e,cardOf(e.target)));
world.addEventListener('toggle',()=>relayout(),true); // a <details> opened: its card is taller now
function zoneKey(t,c,v){ // Enter in a decision's text box, on the card or in the expanded panel
 if(offline())return;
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
function select(ids){selected.clear();ids.forEach(i=>selected.add(i));for(const c of cards.values())c.el.classList.toggle('selected',selected.has(c.id));syncSel()}
// what is selected and can go into a frame: notes stay out
const picked=()=>[...selected].map(id=>cards.get(id)).filter(c=>c&&c.type!=='note');
function syncSel(){const n=picked().length;$('#selbar').hidden=!n;$('#selbar span').textContent=`${n} card đang chọn`}
function gatherPicked(){
 if(phone.on)return;
 const l=picked();if(!l.length)return toast('Chọn card trước: ⌘/Ctrl + bấm, hoặc Shift + kéo nền trống');
 const g=gather(cur,l);if(!g)return;
 select([]);drawGroups();
 showHead(g);rename(g); // you are about to type its name
}
$('#selbar button').onclick=gatherPicked;
board.addEventListener('pointerdown',e=>{
 if(e.button!==0)return;
 const cardEl=e.target.closest('.card'),head=e.target.closest('.gh,.pl');
 if(head){ // the head of a frame, or the pile of a folded one: all of its cards go along
  if(e.target.closest('input,button:not(.gn,.pl)'))return;
  const g=groupAt(cur,head.parentElement);select([]);
  drag={group:groupCards(g).map(k=>({c:k,ox:k.x,oy:k.y})),frame:g,name:!!e.target.closest('.gn'),sx:e.clientX,sy:e.clientY};capture(e);return}
 if(cardEl){const c=cardOf(cardEl);if(!c)return;
  if(e.target.closest('.rsz')){const th=c.el.querySelector('.thread');drag={size:c,sx:e.clientX,sy:e.clientY,w:c.el.offsetWidth,h:th?.offsetHeight};e.preventDefault();capture(e);return}
  if(e.target.closest('input,textarea,button,select,label,a,summary,[contenteditable],.thread,.planbox,.decide .cmd,.decide .diff'))return;
  if(e.metaKey||e.ctrlKey){selected.has(c.id)?selected.delete(c.id):selected.add(c.id);cardEl.classList.toggle('selected',selected.has(c.id));syncSel();return}
  if(!selected.has(c.id))select([]);
  const group=selected.size?[...selected].map(id=>cards.get(id)).filter(Boolean):[c];
  drag={group:group.map(k=>({c:k,ox:k.x,oy:k.y})),home:groupOf(c),sx:e.clientX,sy:e.clientY};group.forEach(k=>k.el.classList.add('dragging'));capture(e);return}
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
 else{
  drag.dx=dx/cam.k;drag.dy=dy/cam.k;drag.far||=Math.hypot(dx,dy)>3;if(drag.frame&&!drag.far)return; // a click that shakes a little is not a drag
  for(const g of drag.group){g.c.x=g.ox+drag.dx;g.c.y=g.oy+drag.dy;if(!drag.frame||!g.c.parent)g.c.moved=true;place(g.c)} // a whole frame: you placed its first cards, the rest keep their order by themselves
  if(drag.frame){drag.frame.el.classList.add('dragging');drawGroups()}
  else if(drag.far&&drag.group.some(g=>g.c.type!=='note')){const r=board.getBoundingClientRect();const p=toWorld(e.clientX-r.left,e.clientY-r.top),h=drag.home?.box; // hai khung chồng nhau: thả trong khung của chính nó là ở lại
   aim(drag.to=h&&dropFrame(p,[{id:1,...h}])?drag.home:groupAt(cur,p))}
  drawEdges();
 }
});
// cards let go over a frame, or outside all of them: the whole work of each one goes in or out, and what you did not drag follows by the same
// distance. On a pile: under what is in it, at its left side, for `settle` to keep apart like the rest
function dropCards({group,to,dx,dy}){
 const held=new Set(group.map(g=>g.c).filter(c=>alive(c)&&c.type!=='note'));
 const inside=to?.folded&&groupCards(to);
 for(const top of join(cur,[...held],to)){
  const mine=branchOf(top);top.moved=true;for(const c of mine)if(!held.has(c)){c.x+=dx;c.y+=dy;place(c)}
  if(inside){const a=around(inside);moveTo(top,a.x,a.y+a.h+GAP);top.moved=false;inside.push(...mine)}
 }
}
// the whole branch, so that the box around it starts at this point
function moveTo(top,x,y){const l=branchOf(top),a=around(l);for(const c of l){c.x+=x-a.x;c.y+=y-a.y;place(c)}}

/* a frame: folded into a small pile, opened again, its work in a grid by name (src/groups.js) */
function fold(g,on){
 setFold(g,on);
 if(!on)return giveRoom(g);
 redraw();showHead(g); // the button is at the far end of a wide frame: the pile may be off the screen
}
const unfoldFor=c=>{const g=groupOf(c);if(!phone.on&&g?.folded)fold(g,false)};
const redraw=()=>{drawGroups();drawEdges();relayout()};
function giveRoom(g){ // where other cards stand now, all of it moves down to a free place, and the camera goes along
 const l=groupTops(g);let far=0;if(!l.length)return redraw();
 // the pile of another folded frame is no card, but it is in the way all the same: it would lie on top of what comes out
 const piles=()=>{drawGroups();const a=g.box;for(const p of groupBoxes(l[0].desk))if(p.folded&&p.id!==g.id&&a.x<p.x+p.w&&p.x<a.x+a.w&&a.y<p.y+p.h&&p.y<a.y+a.h)return p.y+p.h+GAP-a.y;return 0};
 for(let dy,n=0;n<100;n++,far+=dy){
  if((dy=clearOf(...l))>0)l.forEach(c=>shift(c,LIFT));
  else if((dy=piles())>0)l.forEach(c=>shift(c,dy));
  else break;
 }
 redraw();if(far&&l[0].desk===cur)showHead(g);
}
function showHead(g){ // the name of a frame, or its pile, on screen
 const t=g.box.y*cam.k+cam.y,x=g.box.x*cam.k+cam.x,dy=t<60||t>board.clientHeight-240?60-t:0,dx=x<20||x>board.clientWidth-240?20-x:0;
 if(dx||dy){cam.x+=dx;cam.y+=dy;applyCam(true)}
}
function tidyUp(g){
 const l=groupTops(g),at=around(groupCards(g));
 for(const {id,x,y} of tidy(l.map(c=>({id:c.id,name:nameOf(c),...around(branchOf(c))})),GAP)){const c=cards.get(id);moveTo(c,at.x+x,at.y+y);c.moved=true} // placed: `settle` goes by the bottom of a whole branch in the same column, work outside the frame too, and would throw one column of the grid far down
 giveRoom(g);
}
onGroup((g,what)=>what==='tidy'?tidyUp(g):fold(g,what==='fold'));
/* the whole desk in a grid, by name or in the order things were made (docs/UI-SPEC.md §4). A piece of work is one block, its cards
   back next to the one they came from (`fan`), a frame is one block with what is in it left as it is, notes come last. What you had is kept for as long as the notice offers to undo */
const topsOf=on=>[...cards.values()].filter(c=>c.desk===on&&!cards.has(c.parent)&&(c.type==='work'||c.type==='note'));
function tidyDesk(by){
 const on=cur,blocks=new Map(),was=new Map([...cards.values()].filter(c=>c.desk===on).map(c=>[c.id,{x:c.x,y:c.y,moved:c.moved}])); // before `fan`
 for(const c of topsOf(on)){
  const g=c.type==='work'?groupOf(c):null;
  if(!g){fan(c);const l=c.type==='note'?[c]:branchOf(c);blocks.set(c.id,{id:c.id,name:nameOf(c),n:madeOf(c.id),last:c.type==='note',l,tops:[c],...around(l)})}
  else if(g.box&&!blocks.has(g.id))blocks.set(g.id,{id:g.id,name:g.name,n:Math.min(...groupTops(g).map(t=>madeOf(t.id))),l:groupCards(g),tops:groupTops(g),...g.box});
 }
 if(!blocks.size)return; // one block left while the menu was open: `fan` has moved its cards, so it still gets the notice and the way back
 const all=[...blocks.values()],view={...layer(on).cam};
 const x0=Math.min(...all.map(b=>b.x)),y0=Math.min(...all.map(b=>b.y));
 for(const {id,x,y} of tidy(all,GAP,by)){
  const b=blocks.get(id),dx=x0+x-b.x,dy=y0+y-b.y;
  for(const c of b.l){c.x+=dx;c.y+=dy;place(c)}
  if(b.tops.length===1&&!groupOf(b.tops[0]))b.tops[0].moved=false; // loose work stands a gap apart now: it keeps out of the way of the others again when one grows. A frame keeps what you dragged in it
 }
 redraw();fitView();
 toast('Đã sắp xếp lại bàn',{label:'Hoàn tác',run(){
  // by id: the cards may be new objects by now (the desk came back after a reconnect). A card that came after the tidying goes back with the card it hangs on.
  // ponytail: a note or a pinned document gets a new id when the desk comes back, so after a reconnect notes stay where the grid put them and documents next to their card; match them by their order if that ever bites
  const by=new Map(),back=c=>by.get(c.id)??(cards.has(c.parent)?back(cards.get(c.parent)):{dx:0,dy:0});
  for(const [id,o] of was){const c=cards.get(id);if(c)by.set(id,{dx:o.x-c.x,dy:o.y-c.y,moved:o.moved})}
  for(const c of [...cards.values()].filter(c=>c.desk===on)){const d=back(c);c.x+=d.dx;c.y+=d.dy;if(by.has(c.id))c.moved=d.moved;place(c)}
  Object.assign(layer(on).cam,view);redraw();if(on===cur)applyCam(true)}});
}
$('#tb-tidy').innerHTML=I.grid;$('#tb-tidy').onclick=e=>tidyMenu(e.currentTarget,settings.tidy,by=>{set({tidy:by});tidyDesk(by)});
const syncTidy=()=>{$('#tb-tidy').disabled=topsOf(cur).length<2}; // one thing on the desk: nothing to put in order
onRelayout(()=>{
 syncTidy();
 const l=[...selected].filter(id=>!cards.get(id)?.tucked);if(l.length<selected.size)select(l); // what went into a pile is not selected any more
 if(!drag?.far||drag.frame)drawGroups(); // frames stand still under a card you drag
});
board.addEventListener('pointerup',()=>{
 if(drag?.box&&drag.ex!=null){ // every card the box touches, in world coordinates
  const a=toWorld(Math.min(drag.sx,drag.ex),Math.min(drag.sy,drag.ey)),b=toWorld(Math.max(drag.sx,drag.ex),Math.max(drag.sy,drag.ey));
  select(here().filter(c=>onShow(c)&&c.x<b.x&&c.x+c.el.offsetWidth>a.x&&c.y<b.y&&c.y+c.el.offsetHeight>a.y).map(c=>c.id));
 }
 if(drag?.far&&!drag.frame)dropCards(drag);
 if(drag?.frame&&!drag.far){if(drag.frame.folded)fold(drag.frame,false);else if(drag.name)rename(drag.frame)}
 if(drag?.far)relayout();
 aim(null);marquee.style.display='none';board.classList.remove('panning');document.querySelectorAll('.card.dragging,.grp.dragging').forEach(h=>h.classList.remove('dragging'));drag=null});
// the corner of a card: width of the card, height of its chat; kept until the page reloads. No size: back to the usual one
function resize(c,w,h){
 const fit=(v,a,b)=>Math.round(Math.max(a,Math.min(b,v)));
 c.el.style.width=w?fit(w,320,720)+'px':'';
 if(h||!w){c.el.classList.toggle('sized',!!h);c.el.style.setProperty('--th',h?fit(h,160,900)+'px':'')}
 stick(c.inner);relayout();
}
world.addEventListener('dblclick',e=>{if(e.target.closest('.rsz'))resize(cardOf(e.target))});
const scrolls=el=>el&&(el.matches('.planbox')||el.scrollHeight>el.clientHeight);
function* inScroll(el){while(el=el.closest('.prompt,.thread,.planbox,.prog,.decide .cmd,.decide .diff')){yield el;el=el.parentElement}}
board.addEventListener('wheel',e=>{
 if(!e.ctrlKey&&!e.metaKey&&[...inScroll(e.target)].some(scrolls))return; // a chat, a long plan or command scrolls by itself
 e.preventDefault();const r=board.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top;
 if(e.ctrlKey||e.metaKey){const k2=Math.min(1.6,Math.max(.35,cam.k*Math.exp(-e.deltaY*.01)));const w=toWorld(mx,my);cam.k=k2;cam.x=mx-w.x*k2;cam.y=my-w.y*k2}
 else{cam.x-=e.deltaX;cam.y-=e.deltaY}
 applyCam();
},{passive:false});

/* composer */
const comp=$('#composer'),ctext=$('#ctext');
let cbox={atts:[]}; // its files, `apart` when it asks for a copy of the repo of its own ("Bản riêng", for one question, never remembered), and `cfg`, `own` when `/clear` opened it (`own`: the copy that card works in); a new one each time it opens, so an upload that ends late lands nowhere
// the folder, model… of the question you are writing: those of the card `/clear` came from, for this one question, or the desk's own, which a change here changes
const asked=()=>cbox.cfg??settings.claude;
const setAsked=p=>{if(cbox.cfg){Object.assign(cbox.cfg,p);syncComposer()}else set({claude:{...settings.claude,...p}})};
const inOwn=()=>cbox.own?.folder===asked().folder?cbox.own:null; // still in that copy: the folder was not changed
const syncComposer=()=>{
 const {model,mode,folder:f}=asked(),own=inOwn();$('#ccfg').textContent=`${label('model',model)} · ${label('mode',mode)}`;$('#ccfg').title=modeTitle('Model và chế độ cho câu hỏi này',mode);$('#ccfg').classList.toggle('risk',mode==='bypass');
 $('#cfold').innerHTML=I.folder+esc(folderName(own?own.from:f))+(own?I.branch+esc(branchName(own)):'');$('#cfold').title=own?copyTitle(own,f):f??(f===null?'Không thư mục':'Chọn thư mục làm việc cho câu hỏi này');$('#cfold').classList.toggle('need',f===undefined);
 const a1=$('#capart');a1.hidden=!f||!!own;a1.classList.toggle('own',!!cbox.apart);a1.setAttribute('aria-pressed',!!cbox.apart);
 const d=$('#cdot'),a=acct();d.textContent=a?initial(a):'';d.style.cssText=dotStyle(a);d.title=a?.name??''; // whose desk the question goes to
 paint(attsTpl(cbox.atts,true),$('#catt'));comp.classList.toggle('own',!!cbox.cfg);syncSend(comp); // `own`: on a phone the chips of the desk give way to those of this one question
};
function openComposer(){
 if(comp.classList.contains('on'))return ctext.focus(); // already open (the find box was over it): what you were writing stays
 comp.classList.add('on');ctext.value='';comp.classList.remove('typed');cbox={atts:[]};syncComposer();setTimeout(()=>ctext.focus(),50)}
onChange((_,p)=>p.claude&&syncComposer());
const ONLYNEW='Câu hỏi ở đây luôn là cuộc trò chuyện mới'; // `/clear` typed in the composer
// `/clear`: a new conversation set up like card `c`, which stays as it is (docs/UI-SPEC.md §4). Another card, not this one emptied: one card is one session
function askLike(c,text){
 closeModal();openComposer();
 const {model,mode,effort,folder}=c.cfg;cbox.cfg={...settings.claude,mode,effort,folder,...(CFG.model.some(o=>o[0]===model)&&{model})};cbox.own=c.apart&&{...c.apart,folder}; // a model this account no longer has: the desk's own
 if(text)ctext.value=[ctext.value.trim(),text].filter(Boolean).join('\n'); // it may be open already, with something in it
 syncComposer();syncTyped();
 if([...cards.values()].some(k=>(k===c||k.src===c.id)&&k.atts?.length))toast('File đính kèm vẫn ở card cũ'); // in its box, or in the one of a document pinned from it
}
// `/rewind`: pick a question; a new card goes on from just before it, with that question to change or send again
function rewindMenu(c,anchor){
 const l=rewinds(c);if(!l.length)return toast(c.origin&&c.trimmed?'Phần trước câu này không theo sang card nên không quay lại được':c.turns.length?'Đây là câu đầu của nhánh. Muốn làm lại thì rẽ nhánh từ card nguồn':'Card này chưa có câu nào để quay lại');
 pickMenu(anchor,'Quay lại trước câu',l.map(t=>({id:t.id,name:t.text.replace(/\s+/g,' ').slice(0,60)||'Bắt đầu',note:t.after?'':'cuộc trò chuyện mới'})),undefined,async id=>{
  const t=l.find(t=>t.id===id);if(!t.after)askLike(c,t.text);else{closeModal();if(!await branch(c,t.after,t.text))return}
  toast(`Card cũ và file trên đĩa giữ nguyên${t.files?'. File đính kèm của câu đó cần thêm lại':''}`);
 },anchor,document.activeElement?.matches('.prompt')?document.activeElement:null);
}
function closeComposer(){if(phone.on){ctext.value='';ctext.dispatchEvent(new Event('input'));cbox={atts:[]};return syncComposer()}comp.classList.remove('on')} // on a phone it is always there: just emptied
function pickFolder(then){
 const f=asked().folder,use=f=>{setAsked({folder:f});then?.()};
 folderMenu($('#cfold'),f,[...new Set([...(backend.folders?.(cur)??[]),...(f?[f]:[])])],use,()=>{
  if(!backend.browse)return toast('Chọn thư mục — có ở bản thật');
  pickDir(backend.browse,f).then(p=>{if(p)use(p);if(comp.classList.contains('on'))ctext.focus()});
 });
}
function submitComposer(){const v=ctext.value.trim(),{atts}=cbox;if(!v){if(atts.length)toast(NOTEXT);return ctext.focus()}if(COMPACT.test(v))return toast(SAY['compact-none']);const own=ownCommand(v,()=>true);if(own){if(own[0]==='clear'){ctext.value=own[1];syncTyped()}return runCommand('/'+own[0],null)}if(offline())return;
 if(asked().folder===undefined&&!uploading(atts))return pickFolder(submitComposer); // like Claude Code: a folder, or explicitly none, before the first question
 if(notYet(atts,hasFolder(null)))return;
 const on=cur,box=cbox,apart=!!box.apart&&!!asked().folder&&!inOwn(),cfg={...asked(),...(apart&&{apart}),files:v.match(/@[^\s@]+/gu)||[]}; // the desk on show when you press send
 closeComposer();if(phone.on){ctext.blur();home.expect()}Promise.resolve(fresh(atts,on,backend.upload)).then(()=>{
   const slow=apart&&setTimeout(()=>toast('Đang tạo bản riêng…'),500); // a big repo takes seconds, and there is no card yet to say so
   return Promise.resolve(backend.ask(v,desk,cfg,on,atts)).finally(()=>clearTimeout(slow))})
  .catch(e=>{if(e.code==='att-gone')forget(atts);const own=e.code==='desk-command'&&ownCommand(v);if(conn.connected!==false)toast(own?ONLYNEW:e.message);if(phone.on?!ctext.value.trim()&&!cbox.atts.length:!comp.classList.contains('on')){openComposer();ctext.value=own?own[1]:v;cbox={atts,apart,...(on===cur&&{cfg:box.cfg,own:box.own})};syncComposer();syncTyped()}})} // refused (a wrong folder…): say why, give the question back
ctext.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!fingers()){e.preventDefault();submitComposer()}});
$('#csend').onclick=submitComposer;$('#csend').innerHTML=I.send;
$('#ccfg').onclick=e=>cfgMenu(e.currentTarget,asked(),setAsked);
$('#cfold').onclick=()=>pickFolder();
$('#capart').innerHTML=I.branch+'<span>Bản riêng</span>';$('#capart').setAttribute('aria-label','Bản riêng');$('#capart').title='Claude làm trên một bản sao của repo (git worktree), không phải chờ việc khác';$('#capart').onclick=()=>{cbox.apart=!cbox.apart;syncComposer();ctext.focus()};
// a Claude Code session, from a terminal or the desktop app: a card split off from it lands on the desk, nothing runs by itself
$('#cterm').hidden=!backend.terminal;$('#cterm').innerHTML=I.term+'Tiếp một phiên Claude Code…';
$('#cterm').onclick=e=>{const b=e.currentTarget,on=cur;if(offline())return;
 termMenu(b,()=>backend.terminal.list(on),async id=>{if(offline())return;b.disabled=true;
  try{await backend.terminal.open(on,id,{...settings.claude,folder:null},desk);if(!ctext.value.trim()&&!cbox.atts.length)closeComposer()}catch(e){if(conn.connected!==false)toast(e.message)}finally{b.disabled=false}})};
$('#cclip').innerHTML=I.clip;$('#cclip').onclick=()=>pickFiles(null);
$('#cfile').onchange=e=>{const fs=[...e.target.files];e.target.value='';if(!clipTo||alive(clipTo))addFiles(clipTo,fs)};
$('#catt').onclick=e=>{const b=e.target.closest('[data-act=unatt]');if(b){cbox.atts=cbox.atts.filter((_,i)=>i!==+b.dataset.i);syncComposer()}};
// dropped files go to the box they land on; on the empty desk they open the composer. A card without a prompt box takes none
initDrop(t=>{
 const to=(el,c)=>({el,take:fs=>{if(!c&&!comp.classList.contains('on'))openComposer();addFiles(c,fs)}});
 if(t.closest('#composer'))return to(comp,null);
 if(t.closest('#modal'))return mcard&&modal.querySelector('.prompt')&&!noFiles(mcard)?to(modal.querySelector('.panel'),mcard):null;
 const c=t.closest('.card')&&cardOf(t);
 if(t.closest('.card'))return c?.el.querySelector('.prompt')&&!noFiles(c)?to(c.el,c):null;
 return t.closest('#board,#empty')?to(board,null):null;
});
attachInput(ctext,{commands,files:()=>filesIn(asked().folder),onCommand:n=>runCommand(n,null),onFiles:fs=>addFiles(null,fs)});
// ready-made questions (backend.samples): on the empty desk and in the composer until you type; a click sends one
const samples=backend.samples||[];
for(const el of [$('#csamp'),$('#esamp')])if(samples.length){el.innerHTML=`<span class="sl">Thử nhanh</span>`+samples.map((x,i)=>`<button data-s="${i}" title="${esc(x.text)}">${esc(x.label)}</button>`).join('');
 el.onclick=e=>{const b=e.target.closest('[data-s]');if(!b)return;if(!comp.classList.contains('on'))openComposer();ctext.value=samples[+b.dataset.s].text;syncTyped();submitComposer()}}
// ?mock only (the daemon has no samples): a button above the zoom label that lists the scenarios at any time
if(samples.length){const b=Object.assign(document.createElement('button'),{textContent:'Kịch bản',title:'Các kịch bản của bản giả lập',className:'tbtn ui demo'});Object.assign(b.style,{position:'fixed',left:'18px',bottom:'58px'});document.body.append(b);let m=null;
 const off=e=>{if(!m||m.contains(e.target)||e.target===b)return;m.remove();m=null;document.removeEventListener('pointerdown',off,true)};
 b.onclick=()=>{if(m)return off({});m=Object.assign(document.createElement('div'),{className:'menu ui',innerHTML:samples.map((x,i)=>`<button class="mi" data-s="${i}">${esc(x.label)}<small>${esc(x.text)}</small></button>`).join('')});
  document.body.append(m);const r=b.getBoundingClientRect();Object.assign(m.style,{position:'fixed',left:Math.min(r.left,innerWidth-m.offsetWidth-8)+'px',top:r.top-m.offsetHeight-8+'px'});
  m.onclick=e=>{$('#esamp').onclick(e);off({})};document.addEventListener('pointerdown',off,true)}}
const syncTyped=()=>comp.classList.toggle('typed',!!ctext.value.trim());
ctext.addEventListener('input',syncTyped);

// the `@` list of a work folder; a list that arrives later reaches the input you are typing in
const filesIn=folder=>typeof backend.files==='function'?backend.files(folder):backend.files||[];
backend.onFiles?.(()=>document.activeElement?.dispatchEvent(new Event('files')));

/* slash commands: the desk handles these itself; a backend command (a skill) is sent as a prompt */
function commands(){return [
 {name:'/model',hint:'Đổi model, chế độ, effort'},{name:'/plan',hint:'Bật Plan mode'},{name:'/compact',hint:'Nén ngữ cảnh'},
 {name:'/clear',hint:'Hỏi câu mới, cùng thư mục và model'},{name:'/rewind',hint:'Quay lại trước một câu đã hỏi'},...(backend.commands||[])]}
function runCommand(name,c,text){
 const anchor=c?(mcard===c&&modal.querySelector('[data-act=cfg]'))||c.el.querySelector('[data-act=cfg]'):$(phone.on&&!cbox.cfg?'#cfgbar':'#ccfg');
 if(name==='/model')return anchor&&cfgMenu(anchor,c?c.cfg:asked(),p=>c?pick(c,p):setAsked(p),c&&later(c));
 if(name==='/plan'){if(c){pick(c,{mode:'plan'});if(later(c))return toast('Plan mode từ câu kế tiếp')}else setAsked({mode:'plan'});return toast('Đã bật Plan mode')}
 if(name==='/compact')return c?onPrompt(c,name,false,[],true):toast(SAY['compact-none']); // `auto`: picked, not typed, so it does not come back to the box
 if(name==='/clear')return c?askLike(c,text):toast(ONLYNEW);
 if(name==='/rewind')return c?anchor&&rewindMenu(c,anchor):toast('Mở một card đang trò chuyện rồi gõ /rewind ở đó');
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
// what you closed on this desk, when the backend keeps it (backend.closed)
const shut=new Map();let shutMenu=()=>{};
function drawClosed(){
 const b=$('#tb-closed'),l=shut.get(cur)??[],inside=!!document.activeElement?.closest('.menu.shut');
 b.innerHTML=`${I.box}Đã đóng (${l.length})`;b.hidden=!l.length;shutMenu(l);if(b.hidden&&inside)$('#tb-note').focus(); // its button is gone
}
$('#tb-closed').onclick=e=>{const on=cur,no=e=>toast(e.message);shutMenu=closedMenu(e.currentTarget,shut.get(on)??[],{reopen:id=>reopen(on,id),forget:id=>{if(!offline())backend.closed.forget(on,id).catch(no)},texts:x=>wordsOf(on,x),note:()=>lacking(on)&&'Đang chỉ tìm được theo tên và thư mục.'});readShut(on)};
// the words of what is closed, by desk: Map(id → [text]), or null when the backend did not give them. Asked for when a place to search is open and a branch in the list has none yet.
// The same array every time: find() remembers what it made of it
const words=new Map(),wordsOf=(on,x)=>words.get(on)?.get(x.id)??[folderName(x.folder)],lacking=on=>words.get(on)===null;
function readShut(on){
 const list=()=>shut.get(on)??[],known=id=>words.get(on)?.get(id);
 if(list().every(x=>known(x.id)))return;
 backend.closed.texts(on).then(l=>new Map(l.flatMap(({id,texts})=>{const x=list().find(y=>y.id===id);return x?[[id,known(id)??[folderName(x.folder),...texts]]]:[]})),()=>null)
  .then(w=>{words.set(on,w);if(on===cur){shutMenu(list());finder.refresh();if(phone.on)home.draw()}});
}
backend.closed?.on((on,list,note)=>{heardClosed(on,list,shut.get(on)??[],note!=='closed-unread');shut.set(on,list);const w=words.get(on);if(w)for(const id of w.keys())if(!list.some(x=>x.id===id))w.delete(id); // reopened: closed again, it has more to say
 if(on===cur){drawClosed();if($('.menu.shut')||$('#find')?.hidden===false||$('.hq input:focus'))readShut(on)}
 if(viewing?.dlg.open&&viewing.on===on&&!list.some(x=>x.id===viewing.id)){viewing.dlg.close();toast('Việc này không còn trong Đã đóng: nơi khác vừa mở lại hoặc xóa nó.')}});
// zoom cluster (bottom left): − · the level, a click on it goes back to 100% · + · fit the desk on show. Zooms about the middle of the screen
function zoomTo(k){k=Math.min(1.6,Math.max(.35,k));const mx=board.clientWidth/2,my=board.clientHeight/2,w=toWorld(mx,my);cam.k=k;cam.x=mx-w.x*k;cam.y=my-w.y*k;applyCam(true)}
$('#zout').innerHTML=I.minus;$('#zout').onclick=()=>zoomTo(cam.k/1.2);$('#zin').innerHTML=I.plus;$('#zin').onclick=()=>zoomTo(cam.k*1.2);$('#zoomlbl').onclick=()=>zoomTo(1);
$('#tb-fit').innerHTML=I.fit;$('#tb-fit').onclick=fitView;
const syncMode=()=>{$('#theme').innerHTML=document.documentElement.dataset.mode==='dark'?I.sun:I.moon};
$('#theme').onclick=()=>set({mode:document.documentElement.dataset.mode==='dark'?'light':'dark'});
onChange(syncMode);syncMode();
let release=null; // what the daemon says about a new version (drawTip)
let far=false; // this page is on another device: it came in by the remote port
$('#customize').innerHTML=I.gear;$('#customize').onclick=()=>togglePanel();
initPanel({button:$('#customize'),quit:()=>backend.quit(),running:()=>[...cards.values()].filter(c=>c.type==='work'&&['working','wait'].includes(c.status)).length,remote:backend.remote,owns:backend.owns,app:backend.app,release:()=>far?null:release,answer,getting:()=>conn.agent,side:s=>{far=s==='remote';if(release)drawTip();files.reveal=!!backend.reveal&&!far;cards.forEach(render);drawNotice()}, // on another device: nothing that only means something at the machine
 live:()=>probe(connect),ext:()=>backend.extDir(),toast:t=>toast(t),account:()=>({acct:acct(),list:accts}),desks:backend.desks,
 cfg:p=>set({claude:{...settings.claude,...p}}), // a default for new cards, picked on the account page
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
 const away=n.action==='login'&&far;if(away)$('span',el).textContent+=' Đăng nhập trên máy đang chạy DeskPocket.'; // the sign-in page opens there
 const a=away?null:n.action==='login'||n.action==='agent'?{label:n.action==='login'?'Đăng nhập':'Xem cách cài',run:()=>togglePanel(true,'acct')}:n.action==='agent-get'?far?null:{label:'Thử lại',run:()=>backend.app.agent().catch(e=>toast(e.message))}:n.action==='saved'?{label:'Đã hiểu',run:()=>backend.desks.seen(cur)}:conn.action;
 b.hidden=!a;if(a){b.textContent=a.label;b.onclick=a.run}
}
const tellAuto=()=>backend.setAuto?.(settings.auto)?.catch(e=>toast(e.message)); // allowed without asking: the daemon only knows what this page tells it
tellAuto();onChange((_,p)=>p?.auto&&tellAuto());
onChange((_,p,remote)=>remote&&syncDesk()); // changed in another tab of this browser
backend.onAuto?.(a=>{if(a.cmd!==settings.auto.cmd||a.mcp!==settings.auto.mcp)set({auto:a})}); // what the daemon goes by, also since before this page came: those two switches are the ones that count
backend.onStatus?.(s=>{const was=conn.agent;conn=s;$('#conn').hidden=false;drawNotice();syncSend(document);if(s.agent!==was)drawAccount()});
const syncChars=()=>document.body.classList.toggle('no-chars',!settings.showChars);
onChange(syncChars);syncChars();
const hushWidgets=mountWidgets($('#dock'));

/* account tabs: one desk each. Work goes on while a desk is hidden; its tab then shows what needs you (drawAgenda) */
const tabs=$('#tabs');let tabHTML='';
for(const g of ['you','run']){const col=Object.values(STATES).find(s=>s.group===g)?.color||'line';tabs.style.setProperty('--'+g,`var(--${col})`);tabs.style.setProperty(`--${g}-t`,`var(--${col}-t)`)}
setInterval(()=>{if(accts){drawAgenda();drawNotice();drawAccount()}},60000); // a usage window ends by the clock, not by a message
function drawTabs(counts){
 const h=accts?tabsHtml(accts,cur,counts):'';$('#tabadd').hidden=!accts||accts.length>=MAX;
 if(h!==tabHTML){tabs.innerHTML=tabHTML=h;tabs.querySelector('.on')?.scrollIntoView({block:'nearest',inline:'nearest'})} // rebuilding under the pointer would swallow a click; with many tabs the open one stays in view
}
// everything outside the canvas that speaks about the desk on show
function syncDesk(){setModels(acct()?.models);drawEmpty();drawCtx();drawTop();drawAccount();syncComposer();drawNotice();drawAgenda();drawClosed();syncTidy()}
function showDesk(id){ // the composer stays as it is, with what you typed
 if(id===cur||!accts?.some(a=>a.id===id))return;
 delete cbox.cfg; // another account: its own model and folder
 closeModal();viewing?.dlg.close();closeMenu();finder.close();agOpen=null;select([]);drag=null;aim(null);board.classList.remove('panning'); // a pan in progress must not move the other desk
 showLayer(id);drawEdges(); // the running dots are on the edges of the desk on show only
 // model, mode, effort and folder are per desk: `settings.claude` is always the ones of the desk on show
 set({desks:{...settings.desks,[settings.desk]:settings.claude},desk:id,claude:{...DEFAULTS.claude,...settings.desks[id]}});
 applyCam();syncDesk();home.reset();
}
const takeDown=id=>pull(c=>c.desk===id);
function pull(which){ // these cards leave at once, no effects; the backend knows already
 for(const c of [...cards.values()])if(which(c)){c.confirm?.cancel();cards.delete(c.id);notify.drop(c.id);selected.delete(c.id);c.decide?.settle(c.decide.cancel);c.el.remove();edgeEls.get('e-'+c.id)?.remove();edgeEls.delete('e-'+c.id)}
 syncSel();if(mcard&&!alive(mcard))closeModal();
}
function dropDesk(id){takeDown(id);dropGroups(id);layers.get(id).el.remove();layers.delete(id)} // its account is gone
tabs.onclick=e=>{const b=e.target.closest('[data-desk]');if(b)b.dataset.desk===cur?togglePanel(undefined,'acct'):showDesk(b.dataset.desk)}; // the open tab: its account page, or away if that is open
// `+`: a tab for a Claude Code instance, one that is on the machine or a new one. Locked while the backend answers: a double click opens one
$('#tabadd').onclick=e=>{const b=e.currentTarget,wait=p=>{b.disabled=true;return p.catch(e=>toast(e.message)).finally(()=>{b.disabled=false})};
 wait(backend.desks.instances().then(list=>addMenu(b,addMenuHtml(list,acct()?.agent!==false,conn.agent),newInstance,
  inst=>wait(backend.desks.add(inst).then(id=>{showDesk(id);togglePanel(true,'acct')})),toast)))}; // a new tab opens on its account page, to sign in if it has to
/* tìm card (src/search.js): nút kính lúp, `/`, ⌘/Ctrl + F. Chỉ bàn đang xem. Mọi dòng gom ở đây, một chỗ */
function findRows(filter){
 const rows=[],on=cur;
 for(const c of here()){
  if(c.type==='doc')continue; // đứng cạnh một việc, không phải việc
  const note=c.type==='note',folder=note?undefined:homeOf(c),frame=groupOf(c)?.name;
  if(filter!=='all'&&(note||stateOf(c.status).group!==filter))continue;
  const card=note?null:{card:c,fid:groupOf(c)?.id??null,need:stateOf(c.status).group==='you',n:madeOf(c.id),sub:c.status==='done'&&c.fresh?'Mới xong':cardSub(c),
   get up(){const l=[];for(let p=cards.get(c.parent);p;p=cards.get(p.parent))l.push(p.id);return l}}; // what only the list on a phone asks for
  rows.push({id:c.id,note,...card,...(card&&{up:card.up}),name:note?c.text?.trim().split('\n')[0]||'Ghi chú':cardName(c),status:note?null:c.status,
   folder:folder===undefined?null:folderName(folder),frame,
   get texts(){return [...(note?[c.text]:textsOf(c)),folder&&folderName(folder),frame]},
   go:()=>{if(alive(c))goTo(c)}});
 }
 if(backend.closed&&(filter==='all'||filter==='closed'))for(const x of shut.get(on)??[])
  rows.push({id:'shut-'+x.id,at:x.at,name:x.name||'Việc mới',closed:true,folder:folderName(x.folder),texts:wordsOf(on,x),go:()=>lookAt(on,x)});
 return rows;
}
const finder=createSearch({button:$('#findbtn'),rows:findRows,closed:!!backend.closed,note:f=>['all','closed'].includes(f)&&shut.get(cur)?.length&&lacking(cur)?'Việc đã đóng đang chỉ tìm được theo tên và thư mục.':''});
function openFind(toggle){
 if($('dialog[open]'))return false; // hộp thoại đang đè lên bàn
 if(phone.on){closeModal();home.focus();return true}
 closeModal();if(!ctext.value.trim()&&!cbox.atts.length)closeComposer(); // a question you are writing stays, with its files: the next time the composer opens it starts empty
 closeMenu();agOpen=null;drawAgenda();toggle?finder.toggle():finder.open();if(!$('#find').hidden)readShut(cur);return true;
}
$('#findbtn').innerHTML=I.search;$('#findbtn').onclick=()=>openFind(true);
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='f'&&openFind())e.preventDefault()},true);
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='g'&&!mcard&&!$('dialog[open]')){e.preventDefault();if(!e.repeat)gatherPicked()}},true);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){if(mArt?.full&&mcard){mArt.full=false;return openModal(mcard)} // out of the full window first
  if(mArt&&mcard)return openModal(mcard,null); // then from the artifact back to its card
  if(!phone.on)closeComposer();closeModal();select([])}
 if(e.target.closest?.('input,textarea,[contenteditable]')||e.metaKey||e.ctrlKey||e.altKey)return;
 if(mArt?.id==='changes'&&mcard&&!e.target.closest?.('video,audio')&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();const n=mcard.changes.length;mArt.f=((mArt.f||0)+(e.key==='ArrowDown'?1:n-1))%n;return openModal(mcard)}
 if(e.key.toLowerCase()==='n'){e.preventDefault();openComposer()}
 if(e.key.toLowerCase()==='g'){e.preventDefault();nextNeedingYou()}
 if(e.key==='/'&&openFind())e.preventDefault();
});

/* "Việc của bạn" strip: counts cards by the `group` their state declares (src/life.js), jumps to them */
const agenda=$('#agenda'),TITLE=document.title;
let agOpen=null,agQ=0,agNext=-1,agHTML='';
function piles(){const p={you:[],run:[],done:[]};for(const c of here()){const g=pileOf(c);if(g)p[g].push(c)}return p} // the desk on show
const cardName=c=>(c.ref?c.ref+' · ':'')+nameOf(c);
const cardSub=c=>{const s=stateOf(c.status);return c.status==='error'?c.error||s.label:s.busy?(c.decide?'Đang chờ bạn…':c.busy||s.busy):s.label};
// a permission request is answered right in the list (same ACT as on the card); bigger decisions still go to the card
const agAsk=c=>c.decide?.kind==='choice'?`<div data-id="${c.id}">${decideBox(c)}</div>`:c.decide?.kind==='perm'?`<div class="ag-perm">${permBody(c.decide)}</div>${permBtns(c.decide,c.id)}`:'';
const agRow=c=>{const ask=agAsk(c);
 return `<div class="ag-it"><button data-go="${c.id}"><i style="--c:var(--${stateOf(c.status).color})"></i><span class="tt">${esc(cardName(c))}</span>${ask?'':`<span class="sub">${esc(cardSub(c))}</span>`}</button>${ask}</div>`};
// work that was cut off when the app closed or the connection went, and can go on; one card has its own button for that
const cutOff=()=>here().filter(c=>c.halted&&resumable(c)&&!backend.blocked?.(c));
const resumeAll=()=>cutOff().forEach((c,i)=>onPrompt(c,RESUME,false,[],true,i>0)); // the backend runs a few at a time; one sound for all
function drawAgenda(){drawTitle();cancelAnimationFrame(agQ);agQ=requestAnimationFrame(()=>{
 if(pressing())return drawAgenda(); // the strip and the tabs are built anew, and a button that is gone when you let it go was never clicked
 const p=piles(),counts={}; // the strip speaks about the desk on show; the tabs and the page title about every desk
 for(const c of cards.values()){const g=pileOf(c),n=counts[c.desk]??={you:0,run:0};if(g==='you')n.you++;else if(g==='run')n.run++}
 drawTabs(counts);if(phone.on)return home.draw(); // the list of the desk says all the rest
 agenda.classList.toggle('on',here().length>0);
 if(agOpen&&!p[agOpen].length)agOpen=null;
 const cut=cutOff().length,h=(!PILES.some(([g])=>p[g].length)?`<span class="ag-calm">${I.check}Bàn yên tĩnh</span>`
  :`<div class="ag-row">${PILES.map(([g,l])=>`<button class="ag${p[g].length?'':' zero'}${agOpen===g?' on':''}" data-g="${g}" style="--c:${pileColor(g)}"><i></i>${l}<b>${p[g].length}</b></button>`).join('')}</div>`
  +(agOpen?`<div class="ag-list">${p[agOpen].map(agRow).join('')}</div>`:''))
  +(cut>1?`<div class="ag-all"><span>${cut} việc đã dừng lúc tắt</span><button class="btn pri" data-all>Tiếp tục ${cut} việc</button></div>`:'');
 if(h!==agHTML){agenda.innerHTML=agHTML=h;watchPerm(agenda)} // rebuilding under the pointer would swallow a click
})}
// at once, not with the next frame: a hidden tab draws no frames, and that is when the title matters
function drawTitle(){let need=0,done=0;for(const c of cards.values()){if(pileOf(c)==='you')need++;else if(c.status==='done'&&c.fresh)done++}document.title=notify.tabTitle(TITLE,need,done)} // finished work counts, what you stopped does not
// with no page open the daemon tells you, by the settings this page told it last. The browser may say yes later than the switch, so also when that changes, and on the way out for a browser that does not tell
const tellNotify=()=>backend.setNotify?.(notify.wish(settings.notify));
tellNotify();onChange((_,p)=>'notify' in p&&tellNotify());document.addEventListener('visibilitychange',tellNotify);
globalThis.navigator?.permissions?.query({name:'notifications'}).then(s=>{s.onchange=tellNotify},()=>{});
const notifyNow=()=>{const {on,...kinds}=settings.notify;return{away:notify.away(),on:on&&notify.permission()==='granted',kinds}};
function tellAway(c,was){
 const k=notify.shouldNotify(was,c.status,notifyNow());
 const m=tipOn()&&notify.shouldNotify(was,c.status,{away:notify.away(),on:true,kinds:EVERY});if(m){missed=notify.addMissed(missed,m,back);back=false}
 // a dialog is open (picking a folder…): changing desk under it would send what you are writing to another desk
 if(k)notify.show(k,c.id,nameOf(c),()=>{if(!alive(c)||$('dialog[open]:not(#panel)'))return;togglePanel(false);closeModal();showDesk(c.desk);goTo(c);select([c.id])});
}
// back at the app: what still hangs there goes. A little later, because a click on a notification also brings the window back and must land first
for(const [t,ev] of [[window,'focus'],[document,'visibilitychange']])t.addEventListener(ev,()=>setTimeout(()=>{if(!notify.away()){back=true;notify.clear();drawTip()}},300));
for(const [t,ev] of [[window,'focus'],[window,'blur'],[document,'visibilitychange']])t.addEventListener(ev,notify.look);notify.look();
// notifications are off and something happened while you were away: once you are back, offer to switch them on. Until you answer, then never again
const EVERY={need:true,error:true,done:true};let missed=new Set(),back=true; // the kinds you would have been told about · you have been here since the last of them
const MISSED={need:'Có việc chờ bạn duyệt',error:'Có việc gặp lỗi',done:'Có việc đã xong'};
// a new version goes before that offer: one place, one question (src/release.js says what). On another device there is nothing to answer
async function answer(act){if(act==='box-hide')return set({boxTip:false});if(act==='box-guide')return void window.open(BOX_GUIDE,'_blank','noopener');const a=backend.app;try{await(act==='later'?a.later():act==='get'?a.get():a.go(act==='now'))}catch(e){toast(e.message)}}
backend.app?.onRelease(r=>{release=r;drawTip();drawApp()});
const tipOn=()=>notify.canTip({tip:settings.notifyTip,on:settings.notify.on,permission:notify.permission()});
function drawTip(){
 const n=far?null:offer(release),o=n??(!far&&settings.boxTip?boxOffer(backend.app?.info()):null),k=!o&&tipOn()&&notify.topNews(missed),el=$('#tip'),say=$('span',el),[no,yes]=el.querySelectorAll('button'),t=o?o.text:k?`${MISSED[k]} lúc bạn ở chỗ khác. Lần sau báo bạn ngay nhé?`:'';
 const [l,r,icon,name]=o?[o.no,o.yes,n?I.down:I.bell,n?'Bản DeskPocket mới':'Lớp bảo vệ của Claude']:[['','Không cần'],['','Bật thông báo'],I.bell,'Gợi ý bật thông báo'];
 for(const [b,x] of [[no,l],[yes,r]]){b.hidden=!x;if(x){b.textContent=x[1];b.dataset.act=x[0]}}
 if(el.dataset.of!==name){el.dataset.of=name;el.setAttribute('aria-label',name);$('i',el).innerHTML=icon}
 if(!t&&el.contains(document.activeElement))$('#customize').focus({preventScroll:true}); // where the switch is; else the keyboard would be sent back to the top
 el.hidden=!t;
 if(!t)say.textContent='';else if(say.textContent!==t)requestAnimationFrame(()=>{if(!el.hidden)say.textContent=t}); // text that comes once the box is there is read out; the same text is not read again
}
onChange((_,p)=>('notify' in p||'notifyTip' in p||'boxTip' in p)&&drawTip());
{const [no,yes]=$('#tip').querySelectorAll('button');
 const mine=b=>{if(b.dataset.act)answer(b.dataset.act);return !!b.dataset.act}; // the offer on show is the new version
 no.onclick=()=>{if(mine(no))return;set({notifyTip:false});toast('Muốn bật sau thì vào Cài đặt → Thông báo.')};
 yes.onclick=async()=>{if(mine(yes))return;const p=await setNotify(true,EVERY); // the browser asks now
  if(p==='granted')toast('Đã bật thông báo. Chọn loại muốn nhận trong Cài đặt.');
  else if(p==='denied')toast('Trình duyệt đang chặn thông báo.',{label:'Xem cách mở',run:()=>togglePanel(true,'notify')});
  else toast('Chưa bật thông báo. Muốn bật thì vào Cài đặt → Thông báo.')}}
function ping(c){c.el.classList.remove('ping');void c.el.offsetWidth;c.el.classList.add('ping');setTimeout(()=>c.el.classList.remove('ping'),1200)}
function goTo(c){ // every way to a card ends here: the search, G, the strip, a notification
 if(!alive(c))return;if(phone.on)return openModal(c);unfoldFor(c);agOpen=null;c.fresh=false;drawAgenda();ensureVisible(c);
 ping(c);
}
agenda.addEventListener('click',e=>{
 const g=e.target.closest('[data-g]'),go=e.target.closest('[data-go]'),a=e.target.closest('[data-act]');
 if(e.target.closest('[data-all]')){if(!offline())resumeAll()}
 else if(a){const c=cards.get(a.closest('[data-id]')?.dataset.id);if(c)act(c,a,e)}
 else if(g){agOpen=agOpen===g.dataset.g?null:g.dataset.g;drawAgenda()}
 else if(go)goTo(cards.get(go.dataset.go));
});
agenda.addEventListener('keydown',e=>promptKey(e,cards.get(e.target.closest('[data-id]')?.dataset.id)));
/* phone (src/phone.js): the list of the desk stands where the desk was; a card opens over it, whole screen. Nothing on the desk moves */
const home=createHome({rows:findRows,frames:()=>groupNames(cur),tail:agAsk,sprite:c=>mount(()=>({pack:pack(),char:charAt(c.charSlot)}),'idle','mini'),
 shifted:()=>{moved=performance.now()},
 resume:()=>({n:cutOff().length,go:()=>offline()||resumeAll()}),known:()=>layer(cur).known});
home.el.addEventListener('focusin',e=>{if(e.target.matches('.hq input'))readShut(cur)}); // searching looks inside what is closed too
home.el.addEventListener('click',e=>{const b=e.target.closest('[data-act]'),c=b&&cards.get(b.closest('[data-id]')?.dataset.id);if(c)act(c,b,e)});
home.el.addEventListener('keydown',e=>promptKey(e,cards.get(e.target.closest('[data-id]')?.dataset.id)));
// the phone's own Back: one entry in the history stands for "something is open", whatever it is. Back takes one step; the entry is put there again while something
// still is, and taken away when the last thing was closed in another way, or the next Back would do nothing. Nobody has to say what they open: it is seen here
let armed=history.state?.dp===1,leaving=false; // leaving: our own history.back() is on its way
const isUp=()=>phone.on&&!!(mcard||$('dialog[open],body>.menu'));
function syncBack(){
 if(leaving||isUp()===armed)return;
 if(armed){leaving=true;history.back()}else{armed=true;history.pushState({dp:1},'')}
}
function stepBack(){
 const m=$('body>.menu'),d=[...document.querySelectorAll('dialog[open]')].at(-1);
 if(m){closeMenu();if(m.isConnected)document.activeElement?.blur();return} // the `/` and `@` lists go with the focus
 if(d)return d.id==='panel'?togglePanel(false):d.close();
 if(!mcard)return;if(mcard.confirm)return mcard.confirm.cancel();mArt?openModal(mcard,null):closeModal();
}
addEventListener('popstate',()=>{const mine=armed&&!leaving;leaving=false;armed=history.state?.dp===1;if(mine&&!armed)stepBack();syncBack()});
{const eye=new MutationObserver(syncBack);eye.observe(document.body,{childList:true});eye.observe($('#modal'),{attributeFilter:['class']});eye.observe($('#panel'),{attributeFilter:['open']})}
const touch=matchMedia('(pointer:coarse)'),keyed=()=>!!document.activeElement?.matches('textarea,[contenteditable],input:not([type=checkbox],[type=radio],[type=range],[type=color],[type=file])');
function fingers(){return phone.on&&touch.matches} // you type on a keyboard drawn on the screen
// a phone lying on its side too, but not a tablet: its keyboard leaves as little height
const narrow=matchMedia('(max-width:639.98px),(max-width:999.98px) and (max-height:500px) and (pointer:coarse)');
function syncPhone(){
 if(narrow.matches===phone.on||touch.matches&&keyed())return; // the keyboard changes the height: wait until it is gone
 phone.on=narrow.matches;document.body.classList.toggle('phone',phone.on);
 closeMenu();finder.close();agOpen=null;select([]);drag=null;aim(null);ctext.enterKeyHint=fingers()?'enter':'send';
 if(phone.on){hushWidgets();drawEdges()} // they are out of sight, with the button that stops the music; so are the running dots
 phone.on?$('#cchips').append($('#cfgbar')):$('#conn').before($('#cfgbar')); // the chips for a new question stand with its box
 comp.classList.toggle('on',phone.on||!!ctext.value.trim()||!!cbox.atts.length);syncComposer();syncPanel();
 if(!phone.on){agHTML='';cards.forEach(c=>autoPin(c));applyCam()}
 drawNotice();drawAgenda();relayout();if(mcard)openModal(mcard);syncBack();
}
narrow.addEventListener('change',syncPhone);
document.addEventListener('focusout',()=>setTimeout(syncPhone,500)); // once the keyboard has gone down
// what the keyboard leaves of the screen: the layout of a phone stands in that part. iOS draws the keyboard over the page, and may push the page up; Android makes
// the page itself lower, so the keyboard is seen by the tallest this width has been (the width changes when the phone is turned)
const tall={};
function syncView(){const v=visualViewport;if(!v||v.scale>1.01)return;const s=document.documentElement.style;s.setProperty('--vt',v.offsetTop+'px');s.setProperty('--vh',v.height+'px');
 const w=innerWidth;tall[w]=Math.max(tall[w]??0,innerHeight,v.height);document.body.classList.toggle('kb',touch.matches&&keyed()&&tall[w]-v.height>120)}
if(window.visualViewport){visualViewport.addEventListener('resize',syncView);visualViewport.addEventListener('scroll',syncView);syncView()}
new ResizeObserver(()=>document.documentElement.style.setProperty('--ch',comp.offsetHeight+'px')).observe(comp); // the list ends where the box for a new question begins
{const bars=['#notice','#tip'].map(x=>$(x)),ro=new ResizeObserver(()=>{const h=Math.max(...bars.map(b=>b.offsetHeight));document.documentElement.style.setProperty('--nh',(h&&h+6)+'px')});bars.forEach(b=>ro.observe(b))} // and starts below a notice, which stays for as long as it is true, or below the offer to switch notifications on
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
// an artifact in the panel: versions, compare with the one before, pin to the desk
function diffView(a){ // file list on the left, the chosen file's diff, or the file itself, on the right; ↑ ↓ moves between files
 const fs=a.changes,i=Math.min(mArt.f||0,fs.length-1),f=fs[i],why=f.kind&&fileOf(mcard,f).why;
 if(f.kind==='pdf')checkPdf(f);
 const list=fs.map((x,j)=>`<button data-f="${j}"${j===i?' class="on"':''} title="${fPath(x)}">${fStat(x)}<span>${esc(x.path.split('/').pop())}</span>${fNums(x)}</button>`).join('');
 const head=`<div class="dvh">${fStat(f)}<code>${fPath(f)}</code>${why===''?`<span class="sp"></span>${f.kind==='audio'?'':FULL}${revealBtn(f.path)}`:''}</div>`;
 const body=f.kind?mediaHtml(mcard,f):f.lines?.length?`<div class="diff">${diffRows(f.lines)}</div>`:`<div class="sum">${noLines(f)?.[1]??(f.status==='renamed'?'Chỉ đổi tên, nội dung giữ nguyên.':'Không có dòng nào để hiện.')}</div>`;
 // parts of their own: a video goes on playing while the list beside it changes
 return html`${unsafeHTML(since(mcard))}<div class="dv"><div class="dvl">${unsafeHTML(list)}</div><div class="dvr" data-path=${f.path}>${unsafeHTML(head)}${unsafeHTML(body)}</div></div>`;
}
const FULL='<button class="btn" id="mfull">Toàn màn hình</button>';
function artView(a){
 const n=a.versions.length,vi=mArt.v??n-1,v=a.versions[vi],cmp=mArt.cmp&&vi>0,file=isFile(a),why=file&&fileOf(mcard,a).why;
 if(a.kind==='pdf')checkPdf(a);
 const bar=`<div class="vbar"><button class="ico" id="mback" title="Về card (Esc)">${I.back}</button>${a.path?`<code>${esc(a.path)}</code>`:''}<span class="sp"></span>
  ${n>1?`<div class="vers">${a.versions.map((_,i)=>`<button data-v="${i}"${i===vi?' class="on"':''}>v${i+1}</button>`).join('')}</div>`:''}
  ${a.kind==='md'&&vi>0?`<button class="btn${cmp?' on':''}" id="mcmp">So với v${vi}</button>`:''}
  ${a.kind==='html'||why===''&&a.kind!=='audio'?FULL:a.kind==='browser'?`<button class="btn" id="mfull">${mArt.full?'Thu lại':'Toàn màn hình'}</button>`:''}
  ${a.path&&a.kind!=='diff'&&a.kind!=='browser'?revealBtn(a.path):''}<button class="btn" id="mpin">${cards.get(mcard.pins?.[a.id])?'Tới bản ghim':'Ghim ra bàn'}</button></div>`;
 // the bar and what is under it are parts of their own: a new word on the bar does not load the file again
 return html`${unsafeHTML(bar)}${a.kind==='diff'?diffView(a):unsafeHTML(a.kind==='browser'?liveView(mcard):file?mediaHtml(mcard,a):a.kind==='html'?frame('frame',a,v):cmp?`<div class="diff cmp">${diffRows(lineDiff(a.versions[vi-1].content,v.content))}</div>`:`<div class="md">${md(v.content)}</div>`)}`;
}
// A file that will not show: ask for its first byte to know why. 404: it is not there any more; anything else: `other`.
// A picture or a video says so itself; a frame with a PDF does not, so that one is asked about when it is shown
function askFile(url,other){
 if(broken.has(url))return;broken.set(url,'');
 fetch(url,{headers:{Range:'bytes=0-0'}}).then(r=>r.status===404?'gone':other,()=>other).then(why=>{
  if(!why)return;broken.set(url,why);
  for(const c of cards.values())if(c.type==='doc')render(c);
  if(mcard)openModal(mcard);
 });
}
const checkPdf=f=>{const {url,why}=fileOf(mcard,f);if(!why)askFile(url,'')};
document.addEventListener('error',e=>{const url=e.target.dataset?.made;if(url)askFile(url,'bad')},true); // errors of <img>, <video> do not bubble
// art: an artifact id to show it, null for the card itself, undefined to stay as you were
function openModal(c,art){
 if(!alive(c))return closeModal();
 if(c.type==='doc'){const s=cards.get(c.src);return s?openModal(s,c.art):closeModal()}
 const on=mcard===c&&modal.classList.contains('on'),was=on?{pn:modal.querySelector('.pf input.pnote')?.value,top:modal.querySelector('.pb')?.scrollTop,view:viewKey()}:null;
 saveDraft();
 if(art!==undefined)mArt=art?{id:art,v:null,cmp:false}:null;else if(mcard!==c)mArt=null;
 const A=mArt&&artOf(c,mArt.id);if(!A)mArt=null;
 const same=was?.view===viewKey(),keyed=!!document.activeElement?.matches('.livekeys');
 mcard=c;c.fresh=false;drawAgenda();
 if(!same)broken.clear(); // another view: a file that would not show gets a new try
 const chain=[];for(let x=cards.get(c.parent);x;x=cards.get(x.parent))chain.unshift(x);
 const ks=kids(c),noting=A?.id==='plan'&&c.decide?.kind==='plan'; // the plan waits on you: the box below takes notes on it
 const head=`<div class="ph">${phone.on?`<button class="ico" id="mprev" aria-label="Quay lại">${I.back}</button>`:''}<div class="phm">${chain.length||A?`<div class="crumbs">${(A?[...chain,c]:chain).map(x=>`<button data-go="${x.id}">${esc(crumbName(x))}</button><span>›</span>`).join('')}</div>`:''}
   <div class="pht">${A?`${chip('id',AKIND[A.kind])}<div class="title">${esc(A.title)}</div>`:`${c.ref?chip('id',esc(c.ref)):''}<div class="title">${esc(nameOf(c))}</div>${phone.on?'':stChip(c.status)}`}</div>${phone.on&&!A?`<div class="phx">${stChip(c.status)}${folderChip(c)}</div>`:''}</div>
   <span class="sp"></span>${phone.on?A?'':`<span data-card="${c.id}"><button class="ico" data-act="close" title="Đóng card này" aria-label="Đóng card này">${I.box}</button></span>`:`${folderChip(c)}<button class="ico" id="mclose" aria-label="Đóng">${I.close}</button>`}</div>`;
 const kidChips=ks.length?`<div class="kids"><span class="kl">Card nối sau</span>${ks.map(k=>`<button data-go="${k.id}"><i style="--c:var(--${stateOf(k.status).color})"></i>${esc(crumbName(k))}</button>`).join('')}</div>`:'';
 // lit keeps what did not change (the selection, the text you typed, the "ask about this" button, the scroll)
 paint(html`<div class=${A?.kind==='browser'&&mArt.full?'panel wide max':['browser','image','pdf','video'].includes(A?.kind)?'panel wide':'panel'} style="--st:var(--${stateOf(c.status).color})">${unsafeHTML(head)}
  ${A?html`<div class="pb"><section class="mres view">${artView(A)}</section>${unsafeHTML(noting?forCard(c,`<div class="btns wrap">${planBtns}</div>`):'')}</div>`
   :html`<div class="pb chat" data-card=${c.id}>${unsafeHTML(c.meta||brief(c)?`<div class="pbrief">${c.meta?`<div class="from">${I.branch}<span>${esc(c.meta)}</span></div>`:''}${isTask(c)?titleOf(c):''}${brief(c)}</div>`:'')}${threadTpl(c,true)}</div>`}
  <div class="pf" data-card=${c.id}>${noting?unsafeHTML(`<div class="promptbox"><input class="pnote" placeholder="Góp ý để Claude sửa kế hoạch… (Enter)"></div>`)
   :html`${unsafeHTML(A?'':todos(last(c)))}${unsafeHTML(A?'':artChips(c))}${unsafeHTML(A?'':zones(c))}${unsafeHTML(A?'':bringBox(c))}${unsafeHTML(A?'':errBox(c))}${unsafeHTML(A?'':kidChips)}${foot(c)}`}</div></div>`,modal);
 syncSend(modal);watchPerm(modal);seatPanel();
 modal.classList.add('on');
 wire(modal,()=>mcard,n=>{const k=mcard;if(!phone.on&&n!=='/rewind')closeModal();runCommand(n,k)}); // `/rewind` opens its list right here. lit may keep the box while you move between cards
 const mi=modal.querySelector('.prompt'),v=c.el.querySelector('.prompt')?.value??'';if(mi&&mi.value!==v)mi.value=v; // the card's own draft
 const pn=modal.querySelector('.pf input.pnote');if(pn)pn.value=was?.pn??'';
 if(A)modal.querySelector('.pb').scrollTop=same?was.top:0; // lit keeps .pb: a new view starts at the top
 else stick(modal,!same); // ...and a chat at its end
 if(!same)hideQuote();
 if(A?.kind==='browser'){drawLive(c);if(!same||keyed)modal.querySelector('.livekeys').focus({preventScroll:true})}
 live.sync();
}
wireInput(modal,()=>mArt?.id==='browser'?mcard:null,(c,m)=>live.input(c,m));
const saveDraft=()=>{const v=modal.querySelector('.prompt')?.value,b=mcard?.el.querySelector('.prompt');if(b&&v!=null&&b.value!==v)b.value=v};
// the card on show changed (a decision, a new state, a new child): draw the panel again, once per frame
function refreshModal(c){
 if(!mcard||!modal.classList.contains('on'))return;
 if(c!==mcard&&c.parent!==mcard.id&&c.id!==mcard.parent)return;
 cancelAnimationFrame(mQ);mQ=requestAnimationFrame(()=>{if(!mcard)return;const keep=steady(modal,'.panel');openModal(mcard);keep()}); // it may close within the frame
}
modal.addEventListener('click',e=>{
 if(e.target===modal||e.target.closest('#mclose'))return closeModal();
 if(e.target.closest('#mprev'))return stepBack();
 if(e.target.closest('#mback'))return openModal(mcard,null);
 const fb=e.target.closest('[data-f]');if(fb&&mArt){mArt.f=+fb.dataset.f;return openModal(mcard)}
 const vb=e.target.closest('[data-v]');if(vb&&mArt){const i=+vb.dataset.v,n=artOf(mcard,mArt.id).versions.length;mArt.v=i===n-1?null:i;mArt.cmp=false;return openModal(mcard)} // the latest keeps following new versions
 if(e.target.closest('#mcmp')&&mArt){mArt.cmp=!mArt.cmp;return openModal(mcard)}
 if(e.target.closest('.zoom'))return e.target.closest('.picv').classList.toggle('actual');
 const rv=e.target.closest('[data-reveal]');if(rv)return backend.reveal(mcard,rv.dataset.reveal).catch(e=>toast(e.message));
 if(e.target.closest('#mfull')){if(mArt?.id!=='browser')return modal.querySelector('iframe.frame,.view .picv,.view video')?.requestFullscreen?.();mArt.full=!mArt.full;openModal(mcard);return modal.querySelector('.livekeys')?.focus({preventScroll:true})} // the browser: the panel takes the window, its head and its box are put away (CSS). Not the browser's own full screen: that one may be refused, and Esc is ours here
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
 qbar.style.left=Math.max(w,Math.min(innerWidth-w,r.left+r.width/2))+'px';qbar.style.top=(phone.on?modal.querySelector('.pf').getBoundingClientRect().top-52:r.top>100?r.top-36:r.bottom+6)+'px'; // on a phone the system puts its own menu by the words
}
document.addEventListener('mouseup',e=>{if(!qbar.contains(e.target))setTimeout(showQuote)});
let settled=0;
document.addEventListener('selectionchange',()=>{
 if(phone.on){clearTimeout(settled);settled=setTimeout(showQuote,350);return} // a finger selects without a mouseup; the wait also lets a tap on the bar through before the selection it clears
 if(quote&&getSelection().isCollapsed)hideQuote();
});
for(const ev of ['scroll','wheel'])document.addEventListener(ev,()=>quote&&hideQuote(),{capture:true,passive:true}); // the words moved away
qbar.addEventListener('mousedown',e=>e.preventDefault()); // keep the selection while clicking
qbar.addEventListener('click',e=>{
 if(!quote)return;const {c,input,t,turn,file}=quote,one=t.replace(/\s+/g,' ');
 if(e.target===qbar.firstElementChild){input.value=`> ${file?file+': ':''}"${one.length>200?one.slice(0,200)+'…':one}" · ${input.value}`;input.focus()}
 else if(t.length>2000)return toast('Đoạn này dài hơn 2.000 ký tự. Hãy chọn ngắn hơn');
 else splitOff(c,turn,[{title:one.length>80?one.slice(0,79)+'…':one,detail:one.length>80||t!==one?t:''}]);
 hideQuote();getSelection().removeAllRanges();
});
function closeModal(){saveDraft();hideQuote();modal.querySelectorAll('video,audio').forEach(m=>m.pause());modal.classList.remove('on');mcard=null;mArt=null;live.sync();clearTimeout(pGone);pGone=setTimeout(()=>mcard||seatPanel(),200)} // the character goes once the panel has faded out

applyCam();drawCtx();syncPhone();
backend.open?.(desk); // from here on the backend may put cards on the desk by itself: the saved ones
// the accounts, now and whenever one changes. Last: a backend may answer at once, and this touches everything above
backend.desks.on(list=>{
 const has=id=>list.some(a=>a.id===id),near=list[accts?.findIndex(a=>a.id===cur)-1]??list[0];accts=list;
 if(!has(cur))showDesk(near.id); // its tab was closed: the one to its left · the saved desk is not a tab any more: the first one
 for(const id of [...layers.keys()])if(id!==cur&&!has(id))dropDesk(id);
 syncDesk();
});
