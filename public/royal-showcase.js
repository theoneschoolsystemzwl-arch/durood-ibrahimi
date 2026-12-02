/* Royal achievement showcase: read-only milestones from existing member records.
 * No wallet balances, inventory or purchases are simulated. */
(function(){
"use strict";
const T=(en,ur)=>tr(en,ur);
const steps=[100,1000,10000,100000,1000000,10000000];
const names=[["Pearl","موتی"],["Bronze","کانسی"],["Silver","چاندی"],["Gold","سونا"],["Diamond","ہیرا"],["Legacy","خصوصی اعزاز"]];
const colors=["#dae8ed","#cd906a","#c1d2df","#e8c76c","#a9dfff","#e5b2ff"];
let dialog=null, selectedUid=null, viewerUid=null, tab="showcase";
function allowed(uid){
 const me=currentUser();
 if(!me?.uid)return null;
 const p=visibleMembers().find(x=>x.uid===uid&&!x.disabled&&!x.deleted);
 return p&&(p.uid===me.uid||me.isOwner||p.gender&&p.gender===me.gender)?p:null;
}
function total(p){const n=Number(p.added);return Number.isSafeInteger(n)&&n>=0?n:null;}
function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function button(label,fn,cls){const b=node("button",label,cls||"royal-button");b.type="button";b.addEventListener("click",fn);return b;}
function badgeIndex(n){return n===null?-1:steps.filter(x=>n>=x).length-1;}
function render(){
 const p=allowed(selectedUid);if(!p||currentUser()?.uid!==viewerUid){close();return;}
 const n=total(p),level=badgeIndex(n);
 dialog.replaceChildren();
 const header=node("header",undefined,"royal-header");
 header.append(node("h2",T("Achievement Profile","اچیومنٹ پروفائل")),button("×",close,"royal-close"));dialog.append(header);
 const hero=node("div",undefined,"royal-hero");
 const portrait=node("div",undefined,"royal-portrait");
 if(level>=0){portrait.style.borderColor=colors[level];portrait.style.boxShadow="0 0 14px "+colors[level]+"55";}
 const photo=liveMemberPhotos.get(p.uid)||p.photo;
 if(typeof photo==="string"&&/^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/i.test(photo)){const img=node("img");img.src=photo;img.alt="";portrait.append(img);}
 else portrait.append(node("span",memberName(p).trim().slice(0,2)));
 hero.append(portrait,node("strong",memberName(p)),node("span",memberIdentityText(p.id),"royal-muted"));
 if(level>=0)hero.append(node("span","✦ "+T(...names[level]),"royal-grade"));
 dialog.append(hero);
 const nav=node("div",undefined,"royal-nav"); nav.style.flexWrap="wrap";
 for(const [key,en,ur] of [["showcase","Showcase","نمائش"],["records","Achievements","کامیابیاں"],["collection","Collection","کلیکشن"],...(p.uid===currentUser()?.uid?[["wallet","Wallet","والٹ"]]:[])]){
 const b=button(T(en,ur),()=>{tab=key;render();});b.setAttribute("aria-pressed",String(tab===key));nav.append(b);}
 dialog.append(nav);
 const body=node("section",undefined,"royal-body");dialog.append(body);
 if(tab==="wallet"){void showWallet(body,p.uid);return;}
 if(tab==="collection"){
 body.append(node("h3",T("Purchased & unlocked items","خریدے اور حاصل کیے گئے آئٹمز")),node("p",T("The secure item inventory and shop are not connected yet. No purchased items can be displayed.","محفوظ آئٹم کلیکشن اور شاپ ابھی منسلک نہیں ہیں۔ خریدے گئے آئٹمز ابھی نہیں دکھائے جا سکتے۔"),"royal-muted"));
 }else if(n===null){body.append(node("p",T("Member total is not available.","ممبر کا مجموعی شمار دستیاب نہیں۔")));}
 else{
 body.append(node("p",T("Recorded lifetime Durood","ریکارڈ شدہ مجموعی درود"),"royal-muted"),node("strong",n.toLocaleString("en-US"),"royal-number"));
 const grid=node("div",undefined,"royal-grid");
 for(let i=0;i<steps.length;i++){if(tab==="showcase"&&n<steps[i])continue;const tile=node("div",undefined,"royal-tile");
 tile.append(node("span",n>=steps[i]?"✦":"🔒","royal-icon"),node("strong",T(...names[i])),node("small",steps[i].toLocaleString("en-US")),node("small",n>=steps[i]?T("Unlocked milestone","مکمل سنگ میل"):T("Not yet reached","ابھی نامکمل")));if(n>=steps[i])tile.style.borderColor=colors[i];grid.append(tile);}
 if(!grid.children.length)body.append(node("p",T("First milestone: 100 recorded Durood.","پہلا سنگ میل: 100 ریکارڈ شدہ درود۔")));
 body.append(grid);
 body.append(node("small",T("App milestones only; not a measure of spiritual reward. Claim eligible milestone rewards in your own wallet.","یہ صرف ایپ کے سنگ میل ہیں، روحانی اجر کی پیمائش نہیں۔ اہل سنگ میل کا انعام اپنے والٹ میں وصول کریں۔"),"royal-muted"));
 }
}
async function showWallet(body,uid){
 const active=()=>body.isConnected&&currentUser()?.uid===uid&&selectedUid===uid&&tab==="wallet";
 const status=node("p",T("Loading secure wallet…","محفوظ والٹ کھل رہا ہے…"),"royal-muted");body.append(status);
 try{
 const api=await import("./royal-wallet.js?v=2");if(!active())return;
 let [data,recorded]=await Promise.all([api.readWallet(uid),api.readRecordedTotal(uid)]);if(!active())return;
 function draw(){
 if(!active())return;body.replaceChildren();
 body.append(node("h3",T("Royal Wallet","شاہی والٹ")));
 const grid=node("div",undefined,"royal-grid");grid.style.gridTemplateColumns="repeat(3,minmax(0,1fr))";
 for(const c of api.CURRENCIES){const tile=node("div",undefined,"royal-tile");const icon=node("span",c.symbol,"royal-icon");icon.style.color=c.color;const value=node("strong",data?data[c.code].toLocaleString("en-US"):"—");value.style.color=c.color;tile.append(icon,value,node("small",c.name));grid.append(tile);}body.append(grid);
 body.append(node("p","100,000 WD = 1 GS"),node("p","100,000 GS = 1 RR"),node("p","10,000,000,000 WD = 1 RR"));
 if(!data){const b=button(T("Activate wallet","والٹ فعال کریں"),async()=>{b.disabled=true;try{data=await api.initializeWallet(uid);draw();}catch(e){b.disabled=false;msg.textContent=T("Wallet unavailable. Try again online.","والٹ دستیاب نہیں۔ آن لائن دوبارہ کوشش کریں۔");}});const msg=node("p","","royal-muted");body.append(b,msg);return;}
 const rewards=node("section",undefined,"royal-body");rewards.append(node("h3",T("Lifetime milestone rewards","مجموعی درود کے انعامات")),node("small",T("Recorded Durood: ","ریکارڈ شدہ درود: ")+recorded.toLocaleString("en-US"),"royal-muted"));
 const list=node("div",undefined,"royal-grid");
 for(const [i,m] of api.MILESTONES.entries()){
 const tile=node("div",undefined,"royal-tile");tile.append(node("strong",m.target.toLocaleString("en-US")),node("small","💎 +"+m.reward.toLocaleString("en-US")));
 if(i<data.claimed)tile.append(node("small",T("Claimed ✓","وصول شدہ ✓")));
 else if(i===data.claimed&&recorded>=m.target){const msg=node("small","","royal-muted");const b=button(T("Claim reward","انعام وصول کریں"),async()=>{b.disabled=true;try{data=await api.claimNext(uid);draw();}catch(e){msg.textContent=T("Claim failed. Reopen wallet.","انعام وصول نہیں ہوا۔ والٹ دوبارہ کھولیں۔");b.disabled=false;}});tile.append(b,msg);}
 else tile.append(node("small",T("Locked","بند")));
 list.append(tile);
 }
 rewards.append(list);body.append(rewards);
 for(const [from,to] of [["wd","gs"],["gs","rr"]]){
 const line=node("div",undefined,"royal-tile");line.append(node("strong",from.toUpperCase()+" → "+to.toUpperCase()));
 const input=node("input");input.type="number";input.min="1";input.step="1";input.value="1";input.max=String(Math.floor(data[from]/api.RATE));input.style.cssText="max-width:100%;width:100%;color:#fff;background:#09271c;border:1px solid #bda15c;border-radius:6px;padding:6px";input.setAttribute("aria-label",T("Quantity to receive","حاصل ہونے والی تعداد"));
 const msg=node("p","","royal-muted");const b=button(T("Exchange","تبادلہ کریں"),async()=>{const n=Number(input.value);if(!Number.isSafeInteger(n)||n<1||n>Math.floor(data[from]/api.RATE))return; b.disabled=true;try{data=await api.exchange(uid,from,n);draw();}catch(e){msg.textContent=T("Exchange failed. Reload wallet and try again.","تبادلہ ناکام۔ والٹ دوبارہ کھول کر کوشش کریں۔");b.disabled=false;}});
 function preview(){const n=Number(input.value);const ok=Number.isSafeInteger(n)&&n>0&&n<=Math.floor(data[from]/api.RATE);b.disabled=!ok;msg.textContent=Number.isSafeInteger(n)&&n>0&&n<=90000000000?((n*api.RATE).toLocaleString("en-US")+" "+from.toUpperCase()):"—";}
 input.addEventListener("input",preview);line.append(input,msg,b);body.append(line);preview();
 }
 body.append(node("small",T("Private balance. Rewards use saved counts; shop purchases are not enabled yet.","نجی بیلنس۔ انعامات محفوظ شمار پر مبنی ہیں؛ شاپ کی خریداری ابھی فعال نہیں ہے۔"),"royal-muted"));
 }
 draw();
 }catch(e){if(active())status.textContent=T("Wallet unavailable. Connect to the internet and try again.","والٹ دستیاب نہیں۔ انٹرنیٹ سے منسلک ہو کر دوبارہ کوشش کریں۔");}
}
function close(){if(dialog){dialog.close();dialog.remove();dialog=null;}selectedUid=null;viewerUid=null;}
function open(uid){
 if(!allowed(uid))return;
 close();selectedUid=uid;viewerUid=currentUser().uid;tab="showcase";
 dialog=node("dialog",undefined,"royal-showcase");dialog.setAttribute("aria-label",T("Achievement Profile","اچیومنٹ پروفائل"));
 dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
 document.body.append(dialog);render();if(dialog)dialog.showModal();
}
function decorate(){
 const me=currentUser();if(dialog&&(!me||me.uid!==viewerUid||!allowed(selectedUid)))close();
 for(const a of document.querySelectorAll("#app [data-avatar-uid]")){
 const p=allowed(a.dataset.avatarUid);if(!p)continue;
 a.classList.add("royal-avatar");a.removeAttribute("aria-hidden");a.setAttribute("title",T("View achievement profile","اچیومنٹ پروفائل دیکھیں"));a.setAttribute("aria-label",T("View achievement profile","اچیومنٹ پروفائل دیکھیں")+" — "+memberName(p));
 // Do not introduce a nested interactive element into existing member buttons.
 if(!a.closest("button,a,[role=button]")){a.tabIndex=0;a.setAttribute("role","button");}
 const i=badgeIndex(total(p));if(i>=0){a.style.outline="2px solid "+colors[i];a.style.outlineOffset="2px";}
 }
 const foot=document.querySelector("#app .profile-card-foot");
 if(me&&foot&&!foot.querySelector("[data-royal-entry]")){
 const b=button("🏆 "+T("Achievements","کامیابیاں"),()=>open(me.uid));b.dataset.royalEntry="1";foot.append(b);}
}
const css=node("style",`
.royal-avatar{cursor:pointer}
.royal-showcase{box-sizing:border-box;width:min(94vw,480px);max-height:85dvh;margin:auto;padding:16px;border:1px solid #bda15c;border-radius:18px;background:#09271c;color:#fff3d0;overflow:auto;box-shadow:0 12px 60px #0009}
.royal-showcase::backdrop{background:#000a}
.royal-header,.royal-nav{display:flex;align-items:center;gap:7px;justify-content:space-between}
.royal-header h2{font-size:18px;margin:0}
.royal-button,.royal-close{border:1px solid #bda15c;border-radius:8px;background:#173e2d;color:#fff3d0;padding:7px 9px;font:inherit;cursor:pointer}
.royal-button[aria-pressed=true]{background:#d7b75e;color:#13251c}
.royal-close{font-size:24px;padding:0 12px}
.royal-hero{display:grid;justify-items:center;gap:8px;padding:16px 0}
.royal-portrait{display:grid;place-items:center;width:96px;height:96px;overflow:hidden;border:5px double #bda15c;border-radius:50%;background:#244c3b;font-size:28px}
.royal-portrait img{width:100%;height:100%;object-fit:cover}
.royal-grade,.royal-icon{color:#f5d781}
.royal-muted{color:#c0d2c8;font-size:12px}
.royal-body{padding:12px 0;display:grid;gap:8px}
.royal-number{font-size:24px;color:#f5d781;direction:ltr}
.royal-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.royal-tile{display:grid;justify-items:center;gap:4px;text-align:center;border:1px solid #53695c;border-radius:10px;padding:10px;background:#14382a}
.royal-icon{font-size:22px}
.royal-tile small{color:#c0d2c8}
.profile-card-foot [data-royal-entry]{font-size:11px;padding:4px 7px}
`);
document.head.append(css);
function handle(e){const a=e.target.closest?.("#app [data-avatar-uid]");if(!a||!allowed(a.dataset.avatarUid))return;if(e.type==="keydown"&&(e.key!=="Enter"&&e.key!==" "||a.tabIndex!==0))return;e.preventDefault();e.stopImmediatePropagation();open(a.dataset.avatarUid);}
document.addEventListener("click",handle,true);document.addEventListener("keydown",handle,true);
let queued=false;const observer=new MutationObserver(()=>{if(!queued){queued=true;queueMicrotask(()=>{queued=false;decorate();});}});
observer.observe(document.querySelector("#app"),{childList:true,subtree:true});decorate();
})();
