// What you are about to press holds still. A card that is being written grows line by line, and all that is under its chat, or under the
// card itself, moves down with it: a button went away between the moment you aimed at it and the moment you let the mouse go, and the
// browser gave the click to whatever stood there then. While the pointer is on a button or a text box (a few seconds at most), or presses
// one, a chat that is drawn keeps its height and the new words scroll inside it, as they do in a chat that is full (docs/UI-SPEC.md §3, rule 7).
import { stick } from './card-view.js';
import { relayout } from './layout.js';

const SEL='button,textarea,input,summary',AIM=3000,CLICK=100; // CLICK: a click comes a moment after the finger is up
let hot=null,used=null,down=false,until=0,timer=0,at=''; // used: the button you just pressed; a hand that shakes on it holds nothing, what it started must show
const pinned=new Map(); // the box that keeps its height → its chat
const spot=e=>e.target.closest?.('.card,#modal')?e.target.closest(SEL):null;
const hold=ms=>{until=performance.now()+ms;clearTimeout(timer);timer=setTimeout(letGo,ms)};
function letGo(){
 if(down)return;until=0;clearTimeout(timer);if(!pinned.size)return;
 for(const [box,th] of pinned){box.style.height=th.style.scrollbarWidth='';stick(th.parentElement)}
 pinned.clear();relayout();
}
const lift=()=>{if(down){down=false;hold(CLICK)}};
const listen=(t,f)=>document.addEventListener(t,f,{capture:true,passive:true});
listen('pointermove',e=>{
 const p=e.clientX+' '+e.clientY;if(down||p===at)return;at=p; // the desk moved under a pointer that rests: that is not aiming
 const b=spot(e);if(b!==used)used=null;
 if(b&&!used){hot=b;hold(AIM)}else if(until)letGo();
});
listen('pointerdown',e=>{const b=e.button===0&&e.target.closest?.(SEL);if(b){hot=b;down=true}});
listen('pointerup',lift);listen('pointercancel',lift);addEventListener('blur',lift);
listen('click',e=>{down=false;used=spot(e);letGo()}); // before anyone acts on it: what it does shows at once

export const pressing=()=>down;
// Around a drawing of a card or of the panel → call the result when it is drawn. box: what must not grow
const NONE=()=>{};
export function steady(root,box='.thread'){
 const th=(down||performance.now()<until)&&root.querySelector('.thread');if(!th)return NONE;
 const b=root.querySelector(box);
 if(!pinned.has(b)&&th.scrollHeight<=th.clientHeight){b.style.height=getComputedStyle(b).height;th.style.scrollbarWidth='none';pinned.set(b,th)} // one that scrolls is full already
 if(!th.free||!th.contains(hot))return NONE; // at the end of a chat everything stands still by itself (stick)
 const top=()=>hot.getBoundingClientRect().top,y=top(),k=th.getBoundingClientRect().height/th.offsetHeight; // k: the zoom of the desk
 return ()=>{if(hot.isConnected)th.scrollTop+=(top()-y)/k};
}
