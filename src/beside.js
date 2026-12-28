// The cards that stand beside a piece of work and show what came of it: documents, Thành quả (changed files), Tiến độ (Claude's steps).
// Here is what they say; putting them on the desk and taking them off (attach, pin, autoPin) is in src/app.js.
import { cards, nameOf } from './state.js';
import { settings } from './look.js';
import { I, esc, chip } from './ui.js';
import { md, reveal } from './md.js';
import { frameDoc, FILES } from './artifact.js';
import { listed, foldTodos } from './turns.js';
import { attsTpl } from './att-view.js';
import { html, nothing } from './vendor/lit-html/lit-html.js';
import { unsafeHTML } from './vendor/lit-html/directives/unsafe-html.js';

// what the agent made (desk.attach): one chip each, opens the viewer in the expanded card
export const AICON={md:I.doc,html:I.web,diff:I.doc,image:I.image,pdf:I.pdf,video:I.video,audio:I.audio,other:I.file},AKIND={md:'Tài liệu',html:'HTML',diff:'Thành quả',browser:'Trình duyệt',image:'Ảnh',pdf:'PDF',video:'Video',audio:'Âm thanh',other:'File'};
export const artChips=c=>c.artifacts?.length||c.changes?.length||c.live?`<div class="arts">${(c.artifacts||[]).map(a=>`<button class="art" data-act="art" data-a="${esc(a.id)}" title="${esc(a.path||a.title)}">${AICON[a.kind]}<span>${esc(a.title)}</span>${a.versions.length>1?`<small>v${a.versions.length}</small>`:''}</button>`).join('')}${c.changes?.length?`<button class="art" data-act="art" data-a="changes">${I.doc}<span>Thành quả</span><small>${c.changes.length} file</small></button>`:''}${c.live?`<button class="art" data-act="art" data-a="browser">${I.web}<span>Trình duyệt</span></button>`:''}</div>`:'';
// a card's artifact by id; 'changes' is the files a card changed, shown in the same viewer (no versions)
export const artOf=(c,id)=>id==='browser'?c?.live&&{id,kind:'browser',title:c.live.title||'Trang đang test',path:c.live.url,versions:[{content:''}]}:id==='progress'?worked(c)&&{id,kind:'progress',title:nameOf(c),versions:[{content:''}]}:id==='changes'?c?.changes?.length&&{id,kind:'diff',title:c.title||'Kết quả',path:`${c.changes.length} file`,changes:c.changes,versions:[{content:''}]}:c?.artifacts?.find(a=>a.id===id);
export const docArt=d=>artOf(cards.get(d.src),d.art);
// changed files: [{path, from?, status, lines, add?, del?}] (docs/UI-SPEC.md §2)
const FST={modified:['M','Sửa'],added:['A','Thêm'],deleted:['D','Xóa'],renamed:['R','Đổi tên']};
const fAdd=f=>f.add??f.lines?.filter(l=>l.k==='+').length??0,fDel=f=>f.del??f.lines?.filter(l=>l.k==='-').length??0;
export const fStat=f=>{const [k,t]=FST[f.status]||FST.modified;return `<span class="fst ${f.status||'modified'}" title="${t}">${k}</span>`};
export const fPath=f=>f.from?`${esc(f.from)} → ${esc(f.path)}`:esc(f.path);
const NOLINES={lon:['file lớn','File quá lớn để so từng dòng.'],nhiphan:['nhị phân','File nhị phân, không so từng dòng được.'],bash:['qua lệnh','Đổi qua lệnh, không có bản cũ để so.']};
export const noLines=f=>f.lines?.length?null:NOLINES[f.hidden||f.via]; // why a changed file has no diff to show
export const fNums=f=>f.kind?`<small>${f.kind==='other'?noLines(f)?.[0]??'file':AKIND[f.kind]} · ${sizeText(f.size)}</small>`:noLines(f)?`<small>${noLines(f)[0]}</small>`:f.status==='renamed'&&!f.lines?.length?'':`<span class="add">+${fAdd(f)}</span><span class="del">−${fDel(f)}</span>`; // a pure rename has no numbers to show
// An agent's HTML runs in src/frame.html (its own origin and CSP, never the desk's): the frame asks for its document once it is up.
export const frame=(cls,a,v)=>`<iframe class="${cls}" sandbox="allow-scripts" title="${esc(a.title)}" src="src/frame.html" data-doc="${esc(frameDoc(v.content))}"${cls==='thumbf'?' tabindex="-1"':''}></iframe>`;
addEventListener('message',e=>{if(e.data!=='dp-frame')return;const f=[...document.querySelectorAll('iframe[data-doc]')].find(f=>f.contentWindow===e.source);f?.contentWindow.postMessage(f.dataset.doc,'*')});


/* ===== a file the agent made: an artifact of one of FILES, or a row of `changes` with a `kind`. It is shown from the disk (docs/UI-SPEC.md §2) ===== */
export const isFile=a=>FILES.includes(a?.kind);
export const files={url:()=>null,reveal:false}; // what the backend can do, set by src/app.js: where to load a file from, and pointing at it in its folder
export const broken=new Map(); // address → why it shows nothing ('gone', 'bad'), '' while src/app.js is asking
export const sizeText=n=>n<1048576?`${Math.max(1,Math.round(n/1024))} KB`:`${(n/1048576).toFixed(1).replace('.',',')} MB`;
const fName=f=>f.title||f.path.split('/').pop();
const facts=f=>`${f.kind==='other'?`File ${/\.([a-z0-9]{1,8})$/i.exec(f.path)?.[1].toUpperCase()??''}`.trim():AKIND[f.kind]} · ${sizeText(f.size)}`;
const WHY={gone:'File không còn ở chỗ cũ.',bad:'Trình duyệt không hiện được file này.',other:'DeskPocket chưa xem được loại file này.',off:'Chưa xem được file này ở đây.'};
// → {url, why}: `why` is a key of WHY when the file cannot be shown, '' when it can
export function fileOf(card,f){
 const url=f.kind==='other'?null:files.url(card,f.path,f.at);
 const gone=card.changes?.some(x=>x.path===f.path&&x.status==='deleted'||x.from===f.path&&x.status==='renamed');
 return{url,why:gone?'gone':f.kind==='other'?'other':!url?'off':broken.get(url)||''};
}
export const revealBtn=path=>files.reveal?`<button class="btn" data-reveal="${esc(path)}">Hiện trong thư mục</button>`:'';
export function mediaHtml(card,f){
 const {url,why}=fileOf(card,f),name=esc(fName(f)),u=esc(url??'');
 if(why)return `<div class="fbox">${AICON[f.kind]}<b>${name}</b><small>${facts(f)}</small><p>${WHY[why]}</p>${why==='gone'?'':revealBtn(f.path)}</div>`;
 if(f.kind==='image')return `<div class="picv"><button class="zoom" title="Bấm để xem đúng cỡ, bấm lại để vừa khung"><img src="${u}" data-made="${u}" alt="${name}"></button></div>`;
 if(f.kind==='pdf')return `<iframe class="frame pdfv" title="${name}" src="${u}"></iframe>`; // no sandbox: the browser's PDF viewer would not run
 return `<${f.kind} class="${f.kind==='video'?'vidv':'audv'}" controls preload="metadata" src="${u}" data-made="${u}"></${f.kind}>`;
}
// its face on a pinned card: the picture, the first frame of a video, else a sign with its name
function fileThumb(card,a){
 const {url,why}=fileOf(card,a),u=esc(url??'');
 if(!why&&a.kind==='image')return `<div class="thumb mthumb"><img src="${u}" data-made="${u}" alt=""></div>`;
 if(!why&&a.kind==='video')return `<div class="thumb mthumb"><video src="${u}#t=0.1" data-made="${u}" muted playsinline preload="metadata" tabindex="-1"></video></div>`;
 return `<div class="fileth">${AICON[a.kind]}<span>${esc(fName(a))}</span><small>${why==='gone'||why==='bad'?WHY[why]:facts(a)}</small></div>`;
}

// what Thành quả counts from: the files as they were before the app was closed are not kept
export const since=c=>c?.recount?`<div class="sum">${c.recount==='old'?'Danh sách này có từ trước. Thay đổi mới sẽ tính từ lúc mở lại.':'Tính từ lúc mở lại DeskPocket.'}</div>`:'';
const SOME=8; // files listed on a Thành quả card; the rest are one click away
// Thành quả (và Tiến độ) không chép lại tên việc: card nguồn ở ngay bên cạnh, tên nằm ở title của đầu card
export function docHtml(c){ // a pinned artifact: always its latest version
 const a=docArt(c),v=a?.versions.at(-1),s=cards.get(c.src),said=c.art==='changes'&&s?.changed?.body; // what Claude said in the turn that last changed the files
 return c.art==='changes'?`<div class="head" title="${esc(s?nameOf(s):'Việc đã đóng')}">${chip('id',AKIND.diff)}${a?`<span class="time">${a.changes.length} file</span>`:''}<span class="sp"></span>${a?`<button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button>`:''}<button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  ${said?`<div class="planbox md docbox said">${md(said)}</div>`:''}
  ${since(s)}${a?`<div class="flist">${a.changes.slice(0,SOME).map((f,i)=>{const tag=f.kind?'button':'div';return `<${tag}${f.kind?` class="frow" data-act="row" data-i="${i}"`:''}>${fStat(f)}<code title="${fPath(f)}">${fPath(f)}</code><span class="sp"></span>${fNums(f)}</${tag}>`}).join('')}${a.changes.length>SOME?`<button class="art" data-act="expand">và ${a.changes.length-SOME} file nữa</button>`:''}</div>`:'<div class="sum">Không còn thay đổi nào: các file đã về như trước khi card này sửa.</div>'}`
  :a?`<div class="head">${chip('id',AKIND[a.kind])}${a.versions.length>1?`<span class="time">v${a.versions.length}</span>`:''}<span class="sp"></span><button class="ico" data-act="expand" title="Mở rộng">${I.expand}</button><button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  <div class="title">${AICON[a.kind]}${esc(a.title)}</div>${a.path&&a.path!==a.title?`<div class="fold">${esc(a.path)}</div>`:''}
  ${isFile(a)?fileThumb(s,a):a.kind==='md'?`<div class="planbox md docbox">${md(v.content)}</div>`:`<div class="thumb">${frame('thumbf',a,v)}</div>`}`:'';
}
/* ===== Trình duyệt: the tab the agent is testing (src/live.js) ===== */
// The picture is put in by drawLive, not by the template: at 60 a second it must not draw a card again
export const drawLive=c=>{if(c.live?.data)for(const i of document.querySelectorAll(`img[data-live="${CSS.escape(c.id)}"]`)){i.src='data:image/jpeg;base64,'+c.live.data;if(c.live.w&&c.live.h)i.style.setProperty('--ar',c.live.w/c.live.h)}};
const liveImg=c=>`<img data-live="${esc(c.id)}" alt="Trang mà agent đang test" draggable="false">`;
const liveNote=c=>c.live.off?'Bạn đã dừng chiếu ở lượt này.':c.live.on?'':'Đã ngừng chiếu. Đây là hình cuối.';
export function liveHtml(c){ // the pinned card; it is only for looking, the expanded one takes your mouse and keys
 const s=cards.get(c.src),l=s?.live;
 return l?`<div class="head" title="${esc(nameOf(s))}">${chip('id',AKIND.browser)}<span class="time">${l.on?'Đang chiếu':'Đã ngừng'}</span><span class="sp"></span><button class="ico" data-act="expand" title="Mở rộng để xem rõ và thao tác">${I.expand}</button><button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>
  <div class="live${l.on?'':' off'}">${liveImg(s)}</div>${l.title||l.url?`<div class="sum one" title="${esc(l.url||'')}">${esc(l.title||l.url)}</div>`:''}`:'';
}
export const liveView=c=>`<div class="live livebox${c.live.on?'':' off'}">${liveImg(c)}<textarea class="livekeys" aria-label="Gõ vào trang đang test" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea></div>
 <div class="sum">${liveNote(c)||'Bấm vào hình để thao tác như trên trình duyệt. Esc để thoát.'}</div>`;

/* ===== Tiến độ: Claude's list of steps, over, at work or to do (docs/UI-SPEC.md §2) ===== */
export const worked=c=>!!listed(c)?.todos.length;
// Does its Tiến độ card show the list right now? Before the first one comes out by itself (autoPin, a frame later) it counts as there already, so the list does not flash on the card
export const progOut=c=>c.pins&&'progress' in c.pins?cards.has(c.pins.progress):settings.autoPin;
const todoRow=(x,live)=>`<div class="td${x.done?' ok':x.now&&live?' now':''}"><span class="s">${x.done?I.check:''}</span><span>${reveal(x.t)}</span></div>`;
// live: the turn is running; once it is over nothing is being worked on, so a step left midway is just not done
export const todoRows=(l,live)=>l.map(x=>todoRow(x,live)).join('');
// A lit template: the scroll and the folded steps you opened stay as they are while the list moves on
export function progTpl(c){
 const s=cards.get(c.src),t=listed(s),l=t?.todos??[],{fold,rows}=foldTodos(l),live=t?.state==='running';
 return html`${unsafeHTML(`<div class="head" title="${esc(s?nameOf(s):'Việc đã đóng')}">${chip('id','Tiến độ')}<span class="time">${l.filter(x=>x.done).length}/${l.length} việc</span><span class="sp"></span><button class="ico" data-act="close" title="Bỏ ghim">${I.close}</button></div>`)}
  <div class="todos prog">${fold.length?html`<details><summary>${fold.length} việc đã xong</summary><div class="todos">${unsafeHTML(todoRows(fold))}</div></details>`:nothing}${l.length?unsafeHTML(todoRows(rows,live)):html`<div class="sum">Danh sách việc đang trống.</div>`}</div>`;
}

// A pinned document takes what you type: it goes to the card that made it, saying which document you mean (onPrompt).
// Thành quả, Tiến độ and Trình duyệt have no box: typing there would add nothing to typing on the card itself.
export const docAsk=c=>c.type==='doc'&&!['changes','progress','browser'].includes(c.art);
export const docFoot=c=>{const what=isFile(docArt(c))?'file':'tài liệu';return html`${attsTpl(c.atts,true)}<div class="promptbox"><textarea class="prompt" rows="1" aria-label=${`Nhắn cho Claude về ${what} này`} placeholder=${`Hỏi hoặc nhờ sửa ${what} này…`}></textarea>${cards.get(c.src)?.locked?nothing:html`<button class="ico clip" data-act="clip" title="Đính kèm ảnh, PDF hoặc file chữ (kéo thả, dán cũng được)" aria-label="Đính kèm file">${unsafeHTML(I.clip)}</button>`}<button class="send" data-act="send" aria-label="Gửi">${unsafeHTML(I.send)}</button></div>`};
