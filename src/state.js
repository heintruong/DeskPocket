// What is on the desks: every card, and one layer per desk (account tab) with its camera and context ring. Saving a desk starts here.
// `cur` and `cam` are read anywhere as they are now; only showLayer() points them at another desk.
import { settings } from './look.js';
import { $, NS } from './ui.js';

export const MOCK=new URLSearchParams(location.search).has('mock');
export const world=$('#world');
export const phone={on:false}; // the narrow layout (src/phone.js) covers the desk: cards are still drawn and measured, but nobody sees them there

/* ===== desks: one per account (tab). Each is a layer of #world with its own cards, edges, camera and context ring ===== */
export const layers=new Map();
export let cur=settings.desk; // the desk on show
export function layer(id){
 let l=layers.get(id);if(l)return l;
 const el=document.createElement('div'),svg=document.createElementNS(NS,'svg');el.className='desk'+(id===cur?'':' off');svg.setAttribute('class','edges');
 el.append(svg);world.append(el);layers.set(id,l={el,svg,cam:{x:0,y:0,k:1},ctx:MOCK&&id==='claude'?42:0,used:false,known:MOCK}); // known: we heard what is on this desk, so an empty one may say so · the mock's first desk starts with a demo value
 return l;
}
export let cam=layer(cur).cam; // the camera of the desk on show: changing desk points this at the other desk's
export function showLayer(id){layer(cur).el.classList.add('off');cur=id;cam=layer(id).cam;layer(id).el.classList.remove('off')}

/* ===== cards: id → card. Its fields: docs/UI-SPEC.md §2; x, y, moved, el and what is on screen are the desk's own ===== */
export const cards=new Map();
export const onShow=c=>!phone.on&&c.desk===cur&&!c.tucked; // you can see it: the desk is on screen, it is the one on show, and the card's frame is not folded (`tucked`: the id of that frame, src/groups.js)
export const here=()=>[...cards.values()].filter(c=>c.desk===cur);
export const kids=c=>[...cards.values()].filter(k=>k.parent===c.id);
export const branchOf=c=>[c,...kids(c).flatMap(branchOf)];
export const alive=c=>cards.has(c.id);
export const nameOf=c=>c.title||(c.meta?'Nhánh mới':'Việc mới');
export const cardOf=el=>cards.get(el.closest('.card')?.dataset.id);
