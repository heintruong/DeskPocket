// What you are about to press holds still. A card that is being written grows line by line, and all that is under its chat, or under the
// card itself, moves down with it: a button went away between the moment you aimed at it and the moment you let the mouse go, and the
// browser gave the click to whatever stood there then. While the pointer is on a button or a text box, on its way from one to the next, or
// presses one, the chats that can move it keep their height and the new words scroll inside, as they do in a chat that is full
// (docs/UI-SPEC.md §3, rule 7). It never lasts: a pointer that only rests gives way after REST, one that left the buttons after AWAY, and no
// card is held longer than MAX, however you go from button to button (only a press may add a MAX of its own).
import { stick } from './card-view.js';
import { apart, relayout } from './layout.js';
import { branchOf, cardOf, cards } from './state.js';

const SEL='button,textarea,input,summary',REST=3000,MAX=6000,AWAY=600,CLICK=100,GLIDE=300; // CLICK: a click comes a moment after the finger is up
let on=null,hot=null,from=0,down=false,timer=0,roll=0,at='',over=new Set(); // on: what the pointer is on, null for none; hot: the last one it was on; from: since when we hold, 0 = we do not
const pinned=new Map(); // the box that keeps its height → { th: its chat, h: that height, t: since when, v: px per ms on the way back }
const boxOf=e=>e?.closest?.('.card,#modal')??null; // the card this is in, or the expanded panel
const spot=e=>boxOf(e.target)&&e.target.closest(SEL);

// the drawings that can move this button: its own card and, as `settle` pushes (src/layout.js), every branch above it in its column or in that of a card it hangs from
function movers(b){
 const out=new Set([boxOf(b)]);
 const add=c=>{
  out.add(c.el);
  for(let x=c;x;x=cards.get(x.parent))if(!x.moved)for(const a of cards.values())
   if(a!==x&&(a.parent??null)===(x.parent??null)&&a.desk===x.desk&&a.tucked===x.tucked&&a.y<=x.y&&!apart(a,x))for(const k of branchOf(a))if(!out.has(k.el))add(k);
 };
 const c=cardOf(b);if(c)add(c);
 return out;
}
const hold=ms=>{clearTimeout(timer);timer=setTimeout(letGo,Math.min(ms,from+MAX-performance.now()),true)};
// a button is reached: hold for it. Another card is another hold, but what is held already (or still on its way back) keeps its own time; what cannot move the new one goes back
function aim(b){
 const box=boxOf(b),now=performance.now();if(!from||box!==boxOf(hot))from=now;
 hot=b;over=movers(b);cancelAnimationFrame(roll);roll=0;
 for(const [b,{th,t}] of pinned)if(over.has(boxOf(b)))from=Math.min(from,t);else{drop(b,th);relayout()}
}

function drop(box,th){
 box.style.height=th.style.scrollbarWidth='';pinned.delete(box);if(!th.isConnected)return;
 if(th.scrollHeight<=th.clientHeight)th.free=false; // you scrolled up in the short box, and now all of it shows: no `scroll` says so
 stick(th.parentElement);
}
// slow: nobody asked for it now, and somebody may be looking at the button: it goes down in one move the eye can follow, not in one jump
function letGo(slow){
 from=0;down=false;clearTimeout(timer);cancelAnimationFrame(roll);roll=0;if(!pinned.size)return;
 if(!slow||matchMedia('(prefers-reduced-motion: reduce)').matches){for(const [box,{th}] of pinned)drop(box,th);return relayout()}
 for(const p of pinned.values())p.v=Math.max(.3,(p.th.scrollHeight-p.th.clientHeight)/GLIDE);
 let t=performance.now();
 roll=requestAnimationFrame(function step(now){
  const ms=Math.max(0,now-t);t=now;
  for(const [box,p] of pinned){
   box.style.height=(p.h+=ms*p.v)+'px';
   if(p.th.scrollHeight<=p.th.clientHeight||box.offsetHeight<p.h-1)drop(box,p.th);else stick(p.th.parentElement); // all of it shows, or it is as tall as it may be
  }
  relayout();roll=pinned.size?requestAnimationFrame(step):0;
 });
}
const lift=()=>{if(down){down=false;hold(CLICK)}};
const listen=(t,f)=>document.addEventListener(t,f,{capture:true,passive:true});
listen('pointermove',e=>{
 if(down)return e.buttons?undefined:lift(); // the button of the mouse came up where we could not see it
 const p=e.clientX+' '+e.clientY,b=spot(e);if(p===at){if(b!==on)on=null;return} // the desk moved under a pointer that rests: that is not aiming
 at=p;if(b===on)return; // a hand that shakes on a button adds no time, and holds nothing again once you pressed it: what it started must show
 on=b;if(b){aim(b);hold(REST)}else if(from)hold(AWAY); // on the way to the next button, maybe
});
listen('pointerdown',e=>{const b=e.button===0&&e.target.closest?.(SEL);if(b){on=spot(e);aim(b);from=performance.now();down=true;hold(MAX)}
 else if(e.target.closest?.('.rsz'))letGo()}); // you take the corner of the card: its size is measured now (src/app.js)
listen('pointerup',lift);listen('pointercancel',lift);listen('visibilitychange',lift);addEventListener('blur',lift);
listen('click',e=>{letGo();if(spot(e)!==on)on=null}); // before anyone acts on it: what it does shows at once
listen('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing)letGo()}); // so does what you send from the keyboard

export const pressing=()=>down;
// Around a drawing of a card or of the panel → call the result when it is drawn. box: what must not grow
const NONE=()=>{};
export function steady(root,box='.thread'){
 if(!from&&!pinned.size)return NONE;
 const th=root.querySelector('.thread');if(!th)return NONE;
 const b=root.querySelector(box);
 if(from&&over.has(boxOf(root))&&!pinned.has(b)&&!b.closest('.card.sized')&&th.scrollHeight<=th.clientHeight){const h=parseFloat(getComputedStyle(b).height);b.style.height=h+'px';th.style.scrollbarWidth='none';pinned.set(b,{th,h,t:performance.now()})} // one that scrolls is full already, one of a size you chose never grows
 const p=pinned.get(b),stay=from&&th.free&&th.contains(hot); // at the end of a chat everything stands still by itself (stick)
 const top=()=>hot.getBoundingClientRect().top,y=stay&&top(),k=stay&&th.getBoundingClientRect().height/th.offsetHeight; // k: the zoom of the desk
 return ()=>{
  if(p&&pinned.has(b)&&!b.style.height)b.style.height=p.h+'px'; // the panel writes its whole style when the state of its card changes
  if(stay&&hot.isConnected)th.scrollTop+=(top()-y)/k;
 };
}
