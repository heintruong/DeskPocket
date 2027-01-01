// Where cards stand and the lines between them: nothing overlaps, a card you dragged stays, edges follow (docs/UI-SPEC.md §3, rule 1 and §4).
import { cards, kids, layer, onShow, phone } from './state.js';
import { stateOf } from './life.js';
import { NS } from './ui.js';
import { names } from './find.js';

export function place(c){c.el.style.left=c.x+'px';c.el.style.top=c.y+'px'}
export function subBottom(c){return Math.max(c.y+c.el.offsetHeight,...kids(c).map(subBottom))}
export function shift(c,dy){c.y+=dy;place(c);kids(c).forEach(k=>shift(k,dy))}
export const GAP=76; // vertical space between sibling cards: leaves room for the character sitting on the lower card
// where a card made from `p` stands, until somebody drags it: next to its parent, under the children before it
export const nextTo=(p,ks=kids(p))=>({x:p.x+p.el.offsetWidth+110,y:ks.length?Math.max(...ks.map(subBottom))+GAP:p.y});
// every card under `p` goes back to that place, dragged or not, in the order they came
export function fan(p){kids(p).forEach((k,i,ks)=>{Object.assign(k,nextTo(p,ks.slice(0,i)),{moved:false});place(k);fan(k)})}
// Push cards (with their subtrees) down so nothing overlaps. Only cards that stand in the same column push each other, and a card you
// dragged (c.moved) stays where you put it: you tidy the desk once, and work going on does not undo it.
export const apart=(a,b)=>a.x>=b.x+b.el.offsetWidth||b.x>=a.x+a.el.offsetWidth;
export function settle(){
 const tops=[...cards.values()].filter(c=>c.type==='work'&&!c.parent).sort((a,b)=>a.y-b.y); // first cards too, when they share a column: a chat grows where it stands
 tops.forEach((b,i)=>tops.slice(0,i).forEach(a=>{
  if(b.moved||a.desk!==b.desk||a.tucked!==b.tucked||apart(a,b))return; // each folded frame is a layer of its own (src/groups.js): its cards keep apart from each other only, so moving one pile moves no other
  const need=subBottom(a)+GAP-b.y;if(need>0)shift(b,need)}));
 for(const p of cards.values()){const ks=kids(p).sort((a,b)=>a.y-b.y);
  ks.forEach((b,i)=>{if(!b.moved)ks.slice(0,i).forEach(a=>{if(apart(a,b))return;const need=subBottom(a)+GAP-b.y;if(need>0)shift(b,need)})})}
}

// Branches that came back together (one from "Đã đóng", all of a frame you open): when other cards now stand where they were, all of them
// move down to a free place, dragged or not → by how much
export function clearOf(...roots){
 const mine=[...roots];for(const c of mine)mine.push(...kids(c));
 const rest=[...cards.values()].filter(b=>b.desk===roots[0].desk&&b.tucked===roots[0].tucked&&b.type!=='note'&&!mine.includes(b));
 const hit=()=>{for(const a of mine)for(const b of rest)if(!apart(a,b)&&a.y<b.y+b.el.offsetHeight&&b.y<a.y+a.el.offsetHeight)return b.y+b.el.offsetHeight+GAP-a.y;return 0};
 let all=0;for(let dy;(dy=hit())>0;all+=dy)roots.forEach(r=>shift(r,dy)); // only ever down, so it ends
 return all;
}

/* ===== khung (src/groups.js) ===== */
// the box around these cards: `pad` on every side, and `head` more above (the characters and the name of the frame). No card: null
export function boxOf(rects,pad,head){
 if(!rects.length)return null;
 const x=Math.min(...rects.map(r=>r.x)),y=Math.min(...rects.map(r=>r.y)),r=Math.max(...rects.map(r=>r.x+r.w)),b=Math.max(...rects.map(r=>r.y+r.h));
 return{x:x-pad,y:y-pad-head,w:r-x+2*pad,h:b-y+head+2*pad};
}
// the id of the frame that takes a card dropped at this point, null for none; frames [{id,x,y,w,h}] in the order they are drawn: the last one is on top
export const dropFrame=(p,frames)=>frames.findLast(f=>p.x>=f.x&&p.x<=f.x+f.w&&p.y>=f.y&&p.y<=f.y+f.h)?.id??null;

// blocks [{id,name,n,last,w,h}] in a grid → [{id,x,y}] from the top left corner. by 'made': in the order they were made (`n`, none goes after
// the others); anything else: by name (Vietnamese order, "Việc 2" before "Việc 10"). `last` (a note) stands after all the rest, as it came
const byMade=(a,b)=>((a.n??Infinity)-(b.n??Infinity))||0;
export function tidy(blocks,gap,by){
 const key=by==='made'?byMade:(a,b)=>names.compare(a.name,b.name);
 const l=[...blocks].sort((a,b)=>(!!a.last-!!b.last)||(a.last?0:key(a,b))),n=Math.ceil(Math.sqrt(l.length)),out=[];
 const wide=l.slice(0,n).map((_,i)=>Math.max(...l.filter((_,j)=>j%n===i).map(b=>b.w))); // every column as wide as its widest block, every row as tall as its tallest
 for(let i=0,y=0;i<l.length;i+=n){
  const row=l.slice(i,i+n);let x=0;
  row.forEach((b,j)=>{out.push({id:b.id,x,y});x+=wide[j]+gap});
  y+=Math.max(...row.map(b=>b.h))+gap;
 }
 return out;
}

// where a card stands in the order they were made, from its id: the daemon counts up (`d12`, `<tab>-d7`; the mock: `c5`) and a card that comes
// back from "Đã đóng" keeps its number. An id that is not a card's: Infinity
export const madeOf=id=>{const m=/(?:^|-)[a-z](\d+)$/.exec(id??'');return m?+m[1]:Infinity};

// settle cards, redraw frames and edges once per frame, however many cards rendered (R9). One that waits is never put off: with a call in every frame it would never run. A phone moves no card: the desk is not on its screen
let layQ=0,frames=()=>{};
export const onRelayout=f=>{frames=f}; // who draws the frames (src/app.js)
export const relayout=()=>{layQ||=requestAnimationFrame(()=>{layQ=0;if(!phone.on)settle();frames();if(!phone.on)drawEdges()})};

/* ===== edges ===== */
export const edgeEls=new Map();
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
export function orth(x1,y1,x2,y2,top,bot){
 if(x2-x1>=60){ // the usual case: the child sits to the right
  if(Math.abs(y2-y1)<1)return `M${x1} ${y1}H${x2}`;
  const mx=x1+Math.max(30,(x2-x1)/2);return rounded([[x1,y1],[mx,y1],[mx,y2],[x2,y2]]);
 }
 // the child was dragged left of (or right up to) its parent: leave to the right, pass above or below the child, come in from its left
 const ym=y2>=y1?top-24:bot+24,ax=x1+24,bx=x2-24;
 return rounded([[x1,y1],[ax,y1],[ax,ym],[bx,ym],[bx,y2],[x2,y2]]);
}
export function drawEdges(){
 // measure every card first, then write: a size read after a write makes the browser lay out the whole desk again, once per edge
 const lines=[],seen=new Set();
 for(const c of cards.values()){const p=cards.get(c.parent);if(p)lines.push([c,p,p.el.offsetWidth,c.el.offsetHeight])}
 for(const [c,p,pw,ch] of lines){
  const id='e-'+c.id;seen.add(id);
  let g=edgeEls.get(id);
  if(!g){g=document.createElementNS(NS,'g');
   g.innerHTML=`<path id="${id}" class="edge"/><circle class="port" r="4"/><circle class="port" r="4"/><circle class="flow" r="3.5"/>`;
   layer(c.desk).svg.appendChild(g);edgeEls.set(id,g);
   if(!c.still){g.dataset.fresh=1;g.querySelector('path').setAttribute('pathLength','1');setTimeout(()=>{delete g.dataset.fresh;g.querySelector('path').removeAttribute('pathLength');g.classList.remove('fresh')},560)}}
  // from here on only what changed is written: a card that takes in text draws the edges once per frame, and nearly always none of them moved
  const x1=p.x+pw,y1=p.y+36,x2=c.x,y2=c.y+36,line=orth(x1,y1,x2,y2,c.y,c.y+ch);
  if(g.line!==line){
   g.line=line;g.querySelector('path').setAttribute('d',line);
   const [a,b]=g.querySelectorAll('.port');a.setAttribute('cx',x1);a.setAttribute('cy',y1);b.setAttribute('cx',x2);b.setAttribute('cy',y2);
  }
  const cls=['eg'];if(c.type==='doc')cls.push('doc'); // dashed: a thing to look at, not work
  if(g.dataset.fresh)cls.push('fresh');
  const {flow}=stateOf(c.status);if(flow)cls.push('active');
  // the dot runs only while the card is at work and on show: an animation runs on when nobody can see it (a folded frame, another desk), and the page would never
  // rest. No `begin`: every dot keeps to the clock of the <svg>, so it is where it would have been, whenever it is put in
  const run=flow===true&&onShow(c),rest=flow==='still'?`${x2} ${y2}`:'';
  if(run!==!!g.dataset.run){g.dataset.run=run?'1':'';g.querySelector('.flow').innerHTML=run?`<animateMotion dur="1.5s" repeatCount="indefinite"><mpath href="#${id}"/></animateMotion>`:''}
  if(rest!==(g.rest??'')){const f=g.querySelector('.flow');g.rest=rest;f.setAttribute('cx',rest?x2:0);f.setAttribute('cy',rest?y2:0)} // at rest on the port of the card; running, the path alone says where it is
  if(g.classList.contains('fading'))cls.push('fading');
  if(c.tucked)cls.push('tucked');
  const look=cls.join(' ');if(g.getAttribute('class')!==look)g.setAttribute('class',look); // as it stands on the page: others change it too (`hilite` in src/app.js)
 }
 const keep=g=>g.classList.contains('fading')||g.classList.contains('burning'); // a closing branch removes its own edges
 for(const [id,g] of edgeEls)if(!seen.has(id)&&!keep(g)){g.remove();edgeEls.delete(id)}
}
