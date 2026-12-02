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
 const p=uid===me.uid&&!me.disabled&&!me.deleted?me:visibleMembers().find(x=>x.uid===uid&&!x.disabled&&!x.deleted);
 return p&&(p.uid===me.uid||me.isOwner||p.gender&&p.gender===me.gender)?p:null;
}
const groupTotals=new Map();let groupViewer=null;
function validCount(n){return Number.isSafeInteger(n)&&n>=0?n:null;}
function total(p){
 if(p.uid===currentUser()?.uid&&memberGroupSummary!==null)return validCount(memberGroupSummary.total??0);
 return groupViewer===currentUser()?.uid?groupTotals.get(p.uid)??null:null;
}
async function refreshGroupTotal(uid){
 const viewer=currentUser()?.uid;if(!viewer||!allowed(uid))return;
 if(groupViewer!==viewer){groupTotals.clear();groupViewer=viewer;}
 try{const api=await import("./royal-wallet.js?v=5"),n=await api.readRecordedTotal(uid);if(currentUser()?.uid!==viewer||groupViewer!==viewer)return;groupTotals.set(uid,n);if(dialog&&selectedUid===uid&&viewerUid===viewer&&["showcase","records"].includes(tab))render();decorate();}catch{}
}
function periodGroupCount(category){
 const today=globalDateKey();
 if(memberGroupDays===null)return null;
 if(category==="Daily"){const n=memberGroupDays[today];return validCount(n??(memberGroupSummary?.day===today?memberGroupSummary.today:0));}
 const date=new Date(today+"T00:00:00Z");if(!Number.isFinite(date.getTime()))return null;
 if(category==="Weekly")date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
 else if(category==="Monthly")date.setUTCDate(1);
 else if(category==="Annual")date.setUTCMonth(0,1);
 else return null;
 const start=date.toISOString().slice(0,10),days={...memberGroupDays};if(memberGroupSummary?.day&&!Object.hasOwn(days,memberGroupSummary.day))days[memberGroupSummary.day]=memberGroupSummary.today;
 return validCount(Object.entries(days).filter(([k])=>k>=start&&k<=today).reduce((sum,[,n])=>sum+(validCount(n)??0),0));
}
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
 dialog.append(hero);void paintEquipped(p.uid,portrait);
 const nav=node("div",undefined,"royal-nav"); nav.style.flexWrap="wrap";
 for(const [key,en,ur] of [["showcase","Showcase","نمائش"],["records","Achievements","کامیابیاں"],["collection","Collection","کلیکشن"],...(p.uid===currentUser()?.uid?[["wallet","Wallet","والٹ"],["gifts","Gifts","تحائف"],["shop","Shop","شاپ"],["selling","Selling","فروخت"],["dressing","Profile Settings","پروفائل سیٹنگ"],["ranking","Ranking","رینکنگ"],["history","History","ہسٹری"]]:[])]){
 const b=button(T(en,ur),()=>{tab=key;render();});b.setAttribute("aria-pressed",String(tab===key));nav.append(b);}
 dialog.append(nav);
 const body=node("section",undefined,"royal-body");dialog.append(body);
 if(tab==="wallet"){void showWallet(body,p.uid);return;}
 if(tab==="gifts"){void showGifts(body,p);return;}
 if(tab==="records"&&p.uid===currentUser()?.uid){void showMissions(body,p).catch(()=>{if(body.isConnected){body.replaceChildren(node("p",T("Achievements unavailable. Connect to the internet and reopen.","اچیومنٹس دستیاب نہیں۔ انٹرنیٹ سے منسلک ہو کر دوبارہ کھولیں۔")));}});return;}
 if(["shop","selling","dressing","ranking","history"].includes(tab)){void showHub(body,p);return;}
 if(tab==="collection"){
 void showItems(body,p,"collection");
 }else if(n===null){body.append(node("p",T("Group contribution is not available.","گروپ وظائف کا شمار دستیاب نہیں۔")));}
 else{
 body.append(node("p",T("Recorded group Wazaif contribution","ریکارڈ شدہ گروپ وظائف کا ورد"),"royal-muted"),node("strong",n.toLocaleString("en-US"),"royal-number"));
 const grid=node("div",undefined,"royal-grid");
 for(let i=0;i<steps.length;i++){if(tab==="showcase"&&n<steps[i])continue;const tile=node("div",undefined,"royal-tile");
 tile.append(node("span",n>=steps[i]?"✦":"🔒","royal-icon"),node("strong",T(...names[i])),node("small",steps[i].toLocaleString("en-US")),node("small",n>=steps[i]?T("Unlocked milestone","مکمل سنگ میل"):T("Not yet reached","ابھی نامکمل")));if(n>=steps[i])tile.style.borderColor=colors[i];grid.append(tile);}
 if(!grid.children.length)body.append(node("p",T("First milestone: 100 group Wazaif recitations.","پہلا سنگ میل: گروپ وظائف کے 100 ورد۔")));
 body.append(grid);
 body.append(node("small",T("App milestones only; not a measure of spiritual reward. Claim eligible milestone rewards in your own wallet.","یہ صرف ایپ کے سنگ میل ہیں، روحانی اجر کی پیمائش نہیں۔ اہل سنگ میل کا انعام اپنے والٹ میں وصول کریں۔"),"royal-muted"));
 }
}
async function showMissions(body,p){
 const cat=await import("./royal-catalog.js?v=3");if(!body.isConnected)return;
 body.append(node("h3",T("Achievement Missions","اچیومنٹ مشنز")),node("small",T("100 group-only missions · same rules for men and women","100 گروپ وظائف کے مشنز · مرد و خواتین کے یکساں قواعد"),"royal-muted"));
 const sel=node("select");sel.className="royal-button";const all=[...new Set(cat.MISSIONS.map(m=>m.category))];for(const k of all){const opt=node("option",k);opt.value=k;sel.append(opt);}sel.value="Daily";body.append(sel);
 const list=node("div",undefined,"royal-missions");body.append(list);
 function draw(){list.replaceChildren();for(const m of cat.MISSIONS.filter(x=>x.category===sel.value)){
 const card=node("article",undefined,"royal-mission");const h=node("div",undefined,"royal-mission-head");h.append(node("strong","#"+String(m.id).padStart(3,"0")+"  "+m.title),node("strong","💎 "+m.reward.toLocaleString("en-US")));card.append(h);
 let n=["Lifetime","Group"].includes(m.category)?total(p):periodGroupCount(m.category);
 if(!Number.isSafeInteger(n)||n<0)n=null;
 const progress=node("progress");progress.max=m.target;progress.value=n===null?0:Math.min(n,m.target);card.append(progress,node("small",n===null?T("Tracking not connected","ریکارڈ ابھی منسلک نہیں"):(Math.min(n,m.target).toLocaleString("en-US")+" / "+m.target.toLocaleString("en-US")),"royal-muted"));
 const b=button(n!==null&&n>=m.target?T("Completed · View wallet","مکمل · والٹ دیکھیں"):T("Locked","بند"),()=>{tab="wallet";render();});b.disabled=!(m.category==="Lifetime"&&m.id<=56&&n!==null&&n>=m.target);card.append(b);list.append(card);
 }}sel.addEventListener("change",draw);draw();
 body.append(node("small",T("Only six lifetime rewards have claim rules. Other rewards are proposed, not yet payable.","صرف چھ مجموعی انعامات کے کلیم قواعد بنے ہیں۔ دیگر انعامات مجوزہ ہیں، ابھی قابل وصول نہیں۔"),"royal-muted"));
}
async function showHub(body,p){
 const cat=await import("./royal-catalog.js?v=3");if(!body.isConnected)return;
 if(["shop","selling","dressing"].includes(tab)){await showItems(body,p,tab);return;}
 if(tab==="ranking"){body.append(node("h3",T("Ranking","رینکنگ")),node("p",T("Hourly, daily, weekly, monthly and annual ranking rewards require verified period snapshots.","گھنٹہ وار، روزانہ، ہفتہ وار، ماہانہ اور سالانہ رینکنگ انعامات کے لیے تصدیق شدہ مدت کا ریکارڈ ضروری ہے۔")));return;}
 body.append(node("h3",T("Reward History","انعامات کی ہسٹری")),node("p",T("Full transaction history is not connected yet.","مکمل لین دین کی ہسٹری ابھی منسلک نہیں ہے۔")));
}
const equipCache=new Map();let cacheViewer=null;
function paintItem(el,item){if(!el.isConnected)return;el.querySelector(".royal-equipped-icon")?.remove();if(!item){if(el.dataset.royalEquipped){delete el.dataset.royalEquipped;el.style.removeProperty("box-shadow");}return;}
 el.dataset.royalEquipped=String(item.id);el.style.boxShadow="0 0 0 3px "+({WD:"#bdeaff",GS:"#eac338",RR:"#e3385b"}[item.unit])+",0 0 12px #e7c76c";const mark=node("span",item.icon,"royal-equipped-icon");mark.title=item.name;el.append(mark);}
async function paintEquipped(uid,el){const me=currentUser()?.uid;if(!me)return;if(cacheViewer!==me){equipCache.clear();cacheViewer=me;}try{let c=equipCache.get(uid);if(!c||Date.now()-c.at>120000){if(equipCache.size>=100&&!equipCache.has(uid))return;const api=await import("./royal-wallet.js?v=5");if(cacheViewer!==me)return;c={at:Date.now(),promise:api.readEquipped(uid)};equipCache.set(uid,c);}const item=await c.promise;if(cacheViewer===me&&currentUser()?.uid===me)paintItem(el,item);}catch{}}
async function showItems(body,p,mode){
 const status=node("p",T("Loading…","لوڈ ہو رہا ہے…"),"royal-muted");body.append(status);
 const self=p.uid===currentUser()?.uid;
 if(mode!=="collection"&&!self)return;
 try{
 const api=await import("./royal-wallet.js?v=5"),cat=await import("./royal-catalog.js?v=3");
 const [items,wallet,equipped]=await Promise.all([api.readCollection(p.uid),mode==="shop"?api.readWallet(p.uid):Promise.resolve(null),api.readEquipped(p.uid)]);if(!body.isConnected)return;
 body.replaceChildren();body.append(node("h3",({shop:T("Official Shop","آفیشل شاپ"),selling:T("Selling Shop","فروخت"),dressing:T("Profile Dressing Room","پروفائل سیٹنگ"),collection:T("My Collection","کلیکشن")})[mode]));
 const owned=new Set(items.map(x=>x.id));const list=node("div",undefined,"royal-grid");let selected="";
 if(mode==="shop"){const sel=node("select");sel.className="royal-button";for(const k of [...new Set(cat.SHOP.map(x=>x.category))]){const o=node("option",k);o.value=k;sel.append(o);}selected=sel.value;sel.addEventListener("change",()=>{selected=sel.value;draw();});body.append(sel);if(!wallet)body.append(button(T("Activate wallet first","پہلے والٹ فعال کریں"),()=>{tab="wallet";render();}));}
 if(mode==="selling"){
 body.append(node("small",T("Official buyback: 50% of original price. Member-to-member sales are not enabled yet.","آفیشل شاپ کو اصل قیمت کا 50% واپس ملے گا۔ ممبر مارکیٹ کی خرید و فروخت ابھی فعال نہیں۔"),"royal-muted"));
 const gallery=node("section",undefined,"royal-body"),avatars=node("div",undefined,"royal-grid"),info=node("small",T("Only anonymous decorated avatars · no personal images, names or profiles","صرف گمنام سجے ہوئے اوتار · اصل تصاویر، نام یا ذاتی پروفائل نہیں"),"royal-muted");
 gallery.append(node("h3",T("Community avatars","کمیونٹی کے اوتار")),info,avatars);body.append(gallery);
 let cursor=null;const more=button(T("Load avatars","اوتار دیکھیں"),async()=>{
  more.disabled=true;try{const page=await api.readShopAvatars(cursor);if(!body.isConnected||currentUser()?.uid!==p.uid)return;cursor=page.cursor;
  for(const item of page.items){const tile=node("div",undefined,"royal-tile"),portrait=node("div",undefined,"royal-portrait");portrait.append(node("span","👤"));tile.append(portrait);avatars.append(tile);paintItem(portrait,item);portrait.querySelector(".royal-equipped-icon")?.removeAttribute("title");}
  if(!avatars.children.length&&!page.more)avatars.append(node("small",T("No equipped avatars yet","ابھی سجے ہوئے اوتار موجود نہیں")));
  if(page.more){more.textContent=T("More avatars","مزید اوتار");more.disabled=false;}else more.remove();
  }catch{more.disabled=false;info.textContent=T("Avatars unavailable. Try again.","اوتار دستیاب نہیں۔ دوبارہ کوشش کریں۔");}
 });gallery.append(more);void more.click();
 }
 if(mode==="dressing"){const preview=node("div",undefined,"royal-portrait");const photo=liveMemberPhotos.get(p.uid)||p.photo;if(typeof photo==="string"&&/^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/i.test(photo)){const img=node("img");img.src=photo;img.alt="";preview.append(img);}else preview.append(node("span",memberName(p).slice(0,2)));body.append(preview);paintItem(preview,equipped);body.append(button(T("Remove decoration","سجاوٹ ہٹائیں"),async()=>{await act(()=>api.equip(p.uid,""));}));}
 const msg=node("p","","royal-muted");body.append(msg,list);
 async function act(fn){if(!body.isConnected||currentUser()?.uid!==p.uid)return;const buttons=[...body.querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);try{await fn();equipCache.delete(p.uid);for(const a of document.querySelectorAll("#app [data-avatar-uid]"))if(a.dataset.avatarUid===p.uid)delete a.dataset.royalRequested;if(body.isConnected){render();decorate();}}catch(e){if(body.isConnected){msg.textContent=T("Action failed. Check balance, ownership and internet connection.","کارروائی ناکام۔ بیلنس، ملکیت اور انٹرنیٹ چیک کریں۔");buttons.forEach(b=>b.disabled=false);draw();}}}
 function draw(){list.replaceChildren();const rows=mode==="shop"?cat.SHOP.filter(x=>x.category===selected):items;
 for(const x of rows){const tile=node("div",undefined,"royal-tile");tile.append(node("span",x.icon,"royal-icon"),node("strong",x.name),node("small",x.price.toLocaleString("en-US")+" "+x.unit));
 if(mode==="shop"){const b=button(owned.has(x.id)?T("Owned","ملکیت میں"):T("Buy","خریدیں"),()=>act(()=>api.tradeItem(p.uid,x.id,"buy")));b.disabled=owned.has(x.id)||!wallet||wallet[x.unit.toLowerCase()]<x.price;tile.append(b);}
 if(mode==="selling"){const v=api.refund(x);const label=Object.entries(v).filter(([,n])=>n>0).map(([u,n])=>n.toLocaleString("en-US")+" "+u.toUpperCase()).join(" + ");const b=button(T("Sell to app: ","ایپ کو فروخت: ")+label,()=>act(()=>api.tradeItem(p.uid,x.id,"sell")));b.disabled=equipped?.id===x.id;tile.append(b);if(b.disabled)tile.append(node("small",T("Remove from profile first","پہلے پروفائل سے ہٹائیں")));}
 if(mode==="dressing"){const b=button(equipped?.id===x.id?T("Equipped","لگا ہوا"):T("Equip","لگائیں"),()=>act(()=>api.equip(p.uid,x.id)));b.disabled=equipped?.id===x.id;tile.append(b);}
 if(mode==="collection"&&equipped?.id===x.id)tile.append(node("small",T("Displayed on profile","پروفائل پر موجود")));list.append(tile);}
 if(!rows.length)list.append(node("p",T("No owned items yet.","ابھی کوئی آئٹم موجود نہیں۔")));
 }draw();
 }catch(e){if(body.isConnected)status.textContent=T("Collection unavailable. Connect online and try again.","کلیکشن دستیاب نہیں۔ انٹرنیٹ سے منسلک ہو کر دوبارہ کوشش کریں۔");}
}
async function showGifts(body,p){
 const status=node("p",T("Loading Gift Centre…","گفٹ سینٹر کھل رہا ہے…"),"royal-muted");body.append(status);
 try{
 const api=await import("./royal-wallet.js?v=5");
 const [wallet,settings,history]=await Promise.all([api.readWallet(p.uid),api.giftSettings(),api.giftHistory(p.uid)]);if(!body.isConnected)return;
 body.replaceChildren();body.append(node("h3","🎁 "+T("Royal Gift Centre","رائل گفٹ سینٹر")));
 const members=visibleMembers().filter(x=>x.uid&&x.uid!==p.uid&&!x.disabled&&!x.deleted&&(p.isOwner||settings.crossGender||x.gender===p.gender));
 const idFor=uid=>{const x=members.find(m=>m.uid===uid);return x?memberIdentityText(x.id):T("Member","ممبر");};
 const select=(opts)=>{const a=node("select");a.className="royal-button";for(const [k,v] of opts){const o=node("option",v);o.value=k;a.append(o);}return a;};
 const receiver=select(members.map(x=>[x.uid,idFor(x.uid)])),mode=select([["transfer",T("From my wallet","میرے والٹ سے")],...(p.isOwner?[["grant",T("Owner special gift","اونر خصوصی گفٹ")]]:[])]),currency=select(api.CURRENCIES.map(c=>[c.code,c.symbol+" "+c.name]));
 const qty=node("input");qty.type="number";qty.min="1";qty.max="1000000000";qty.step="1";qty.value="1";qty.className="royal-button";
 const detail=node("p","","royal-muted"),msg=node("p","","royal-muted");
 const send=button(T("Send gift","گفٹ بھیجیں"),async()=>{if(!window.confirm(T("Confirm gift to ","گفٹ کی تصدیق: ")+idFor(receiver.value)+" — "+qty.value+" "+currency.value.toUpperCase()))return;send.disabled=true;try{await api.sendGift(p.uid,receiver.value,currency.value,Number(qty.value),mode.value);if(body.isConnected)render();}catch(e){msg.textContent=T("Gift failed. Both wallets must be active; check balance and permissions.","گفٹ ناکام۔ دونوں والٹ فعال ہوں، بیلنس اور اجازت چیک کریں۔");preview();}});
 function preview(){const n=Number(qty.value),u=currency.value,grant=mode.value==="grant",enabled=grant?settings.ownerEnabled:settings.memberEnabled;detail.textContent=T("Reference PKR value: ","مجوزہ پاکستانی مالیت: ")+(Number.isSafeInteger(n)&&n>0?n*({wd:1,gs:250000,rr:500000}[u]):0).toLocaleString("en-US")+" · "+T("Your balance: ","آپ کا بیلنس: ")+(wallet?.[u]??0).toLocaleString("en-US");send.disabled=!receiver.value||!enabled||!Number.isSafeInteger(n)||n<1||n>1000000000||(!grant&&(!wallet||wallet[u]<n));}
 for(const x of [receiver,mode,currency,qty])x.addEventListener("input",preview);
 body.append(node("small",T("Recipient ID only · activated wallets required","صرف ممبر آئی ڈی · فعال والٹ ضروری"),"royal-muted"),receiver,mode,currency,qty,detail,send,msg);preview();
 if(p.isOwner){const panel=node("div",undefined,"royal-mission");panel.append(node("strong",T("Owner Gift Settings","اونر گفٹ سیٹنگ")));const boxes={};for(const [k,label] of [["ownerEnabled",T("Owner grants","اونر خصوصی تحائف")],["memberEnabled",T("Member transfers","ممبر تحائف")],["crossGender",T("Cross-gender gifts","مرد و خواتین میں تحائف")]]){const l=node("label"),i=node("input");i.type="checkbox";i.checked=settings[k];boxes[k]=i;l.append(i,document.createTextNode(" "+label));panel.append(l);}panel.append(button(T("Save settings","سیٹنگ محفوظ کریں"),async()=>{try{await api.saveGiftSettings(p.uid,Object.fromEntries(Object.entries(boxes).map(([k,x])=>[k,x.checked])));if(body.isConnected)render();}catch(e){msg.textContent=T("Settings failed","سیٹنگ محفوظ نہیں ہوئی");}}));body.append(panel);}
 body.append(node("h3",T("Gift History","تحائف کی ہسٹری")));for(const g of history){const x=node("div",undefined,"royal-mission");x.append(node("strong",(g.to===p.uid?T("Received","موصول"):T("Sent","بھیجا"))+" · "+g.amount.toLocaleString("en-US")+" "+g.unit.toUpperCase()),node("small",idFor(g.to===p.uid?g.from:g.to)+" · "+(g.mode==="grant"?T("Owner gift","اونر گفٹ"):T("Wallet transfer","والٹ ٹرانسفر"))));body.append(x);}
 }catch(e){if(body.isConnected)status.textContent=T("Gift Centre unavailable. Try online.","گفٹ سینٹر دستیاب نہیں۔ آن لائن دوبارہ کوشش کریں۔");}
}
async function showWallet(body,uid){
 const active=()=>body.isConnected&&currentUser()?.uid===uid&&selectedUid===uid&&tab==="wallet";
 const status=node("p",T("Loading secure wallet…","محفوظ والٹ کھل رہا ہے…"),"royal-muted");body.append(status);
 try{
 const api=await import("./royal-wallet.js?v=5");if(!active())return;
 let [data,recorded]=await Promise.all([api.readWallet(uid),api.readRecordedTotal(uid)]);if(!active())return;
 function draw(){
 if(!active())return;body.replaceChildren();
 body.append(node("h3",T("Royal Wallet","شاہی والٹ")));
 const grid=node("div",undefined,"royal-grid");grid.style.gridTemplateColumns="repeat(3,minmax(0,1fr))";
 for(const c of api.CURRENCIES){const tile=node("div",undefined,"royal-tile");const icon=node("span",c.symbol,"royal-icon");icon.style.color=c.color;const value=node("strong",data?data[c.code].toLocaleString("en-US"):"—");value.style.color=c.color;tile.append(icon,value,node("small",c.name));grid.append(tile);}body.append(grid);
 body.append(node("p","250,000 WD = 1 GS"),node("p","2 GS = 1 RR"),node("p","500,000 WD = 1 RR"));
 if(!data){const b=button(T("Activate wallet","والٹ فعال کریں"),async()=>{b.disabled=true;try{data=await api.initializeWallet(uid);draw();}catch(e){b.disabled=false;msg.textContent=T("Wallet unavailable. Try again online.","والٹ دستیاب نہیں۔ آن لائن دوبارہ کوشش کریں۔");}});const msg=node("p","","royal-muted");body.append(b,msg);return;}
 const rewards=node("section",undefined,"royal-body");rewards.append(node("h3",T("Group Wazaif milestone rewards","گروپ وظائف کے انعامات")),node("small",T("Recorded group recitations: ","ریکارڈ شدہ گروپ ورد: ")+recorded.toLocaleString("en-US"),"royal-muted"));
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
 const input=node("input");input.type="number";input.min="1";input.step="1";input.value="1";input.max=String(Math.floor(data[from]/api.exchangeRate(from)));input.style.cssText="max-width:100%;width:100%;color:#fff;background:#09271c;border:1px solid #bda15c;border-radius:6px;padding:6px";input.setAttribute("aria-label",T("Quantity to receive","حاصل ہونے والی تعداد"));
 const msg=node("p","","royal-muted");const b=button(T("Exchange","تبادلہ کریں"),async()=>{const n=Number(input.value);if(!Number.isSafeInteger(n)||n<1||n>Math.floor(data[from]/api.exchangeRate(from)))return; b.disabled=true;try{data=await api.exchange(uid,from,n);draw();}catch(e){msg.textContent=T("Exchange failed. Reload wallet and try again.","تبادلہ ناکام۔ والٹ دوبارہ کھول کر کوشش کریں۔");b.disabled=false;}});
 function preview(){const n=Number(input.value);const ok=Number.isSafeInteger(n)&&n>0&&n<=Math.floor(data[from]/api.exchangeRate(from));b.disabled=!ok;msg.textContent=Number.isSafeInteger(n)&&n>0&&n<=90000000000?((n*api.exchangeRate(from)).toLocaleString("en-US")+" "+from.toUpperCase()):"—";}
 input.addEventListener("input",preview);line.append(input,msg,b);body.append(line);preview();
 }
 body.append(node("small",T("Private balance. Only saved group Wazaif count toward achievements; personal Wazaif are excluded.","نجی بیلنس۔ صرف محفوظ گروپ وظائف اچیومنٹس میں شمار ہوں گے؛ ذاتی وظائف شامل نہیں۔"),"royal-muted"));
 }
 draw();
 }catch(e){if(active())status.textContent=T("Wallet unavailable. Connect to the internet and try again.","والٹ دستیاب نہیں۔ انٹرنیٹ سے منسلک ہو کر دوبارہ کوشش کریں۔");}
}
function close(){if(dialog){dialog.close();dialog.remove();dialog=null;}selectedUid=null;viewerUid=null;}
function open(uid){
 if(!allowed(uid))return;
 close();selectedUid=uid;viewerUid=currentUser().uid;tab=uid===currentUser()?.uid?"records":"showcase";
 dialog=node("dialog",undefined,"royal-showcase");dialog.setAttribute("aria-label",T("Achievement Profile","اچیومنٹ پروفائل"));
 dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
 document.body.append(dialog);render();if(dialog)dialog.showModal();void refreshGroupTotal(uid);
}
function decorate(){
 const me=currentUser();if(dialog&&(!me||me.uid!==viewerUid||!allowed(selectedUid)))close();
 for(const a of document.querySelectorAll("#app [data-avatar-uid]")){
 const p=allowed(a.dataset.avatarUid);if(!p)continue;
 a.classList.add("royal-avatar");a.removeAttribute("aria-hidden");a.setAttribute("title",T("View achievement profile","اچیومنٹ پروفائل دیکھیں"));a.setAttribute("aria-label",T("View achievement profile","اچیومنٹ پروفائل دیکھیں")+" — "+memberName(p));
 // Do not introduce a nested interactive element into existing member buttons.
 if(!a.closest("button,a,[role=button]")){a.tabIndex=0;a.setAttribute("role","button");}
 const i=badgeIndex(total(p));if(i>=0){a.style.outline="2px solid "+colors[i];a.style.outlineOffset="2px";}else{a.style.removeProperty("outline");a.style.removeProperty("outline-offset");} if(!a.dataset.royalRequested){a.dataset.royalRequested="1";void paintEquipped(p.uid,a);}
 }
 
}
const css=node("style",`
.royal-avatar{cursor:pointer;position:relative}.royal-portrait{position:relative;overflow:visible!important}.royal-portrait img{border-radius:50%}.royal-equipped-icon{position:absolute;right:-5px;bottom:-5px;font-size:18px;line-height:1;background:#173e2d;color:#f7d781;border:1px solid #bda15c;border-radius:50%;padding:3px;pointer-events:none}
.royal-missions{display:grid;gap:9px}.royal-mission{display:grid;gap:8px;border:1px solid #957a43;border-radius:10px;padding:12px;background:linear-gradient(130deg,#1a4531,#102b24)}
.royal-mission-head{display:flex;justify-content:space-between;gap:8px}.royal-mission-head strong:last-child{color:#bdeaff;white-space:nowrap}.royal-mission progress{width:100%;height:10px;accent-color:#e6be58}.royal-mission button:disabled,.royal-tile button:disabled{opacity:.55;cursor:default}
.royal-showcase{box-sizing:border-box;width:min(98vw,760px);max-height:94dvh;margin:auto;padding:16px;border:1px solid #bda15c;border-radius:18px;background:#09271c;color:#fff3d0;overflow:auto;box-shadow:0 12px 60px #0009}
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
#main-content .royal-profile-entry{display:block;width:100%;margin:0 0 12px;min-height:38px;font-size:13px;font-weight:800;padding:5px 10px;background:#173e2d;color:#fff3d0;border:1px solid #d7b75e;border-radius:9px;box-sizing:border-box;cursor:pointer}
`);
document.head.append(css);
function handle(e){const entry=e.target.closest?.("#app [data-royal-entry]");if(entry&&e.type==="click"){const me=currentUser();if(!me?.uid||!allowed(me.uid))return;e.preventDefault();e.stopImmediatePropagation();open(me.uid);return;}const a=e.target.closest?.("#app [data-avatar-uid]");if(!a||!allowed(a.dataset.avatarUid))return;if(e.type==="keydown"&&(e.key!=="Enter"&&e.key!==" "||a.tabIndex!==0))return;e.preventDefault();e.stopImmediatePropagation();open(a.dataset.avatarUid);}
document.addEventListener("click",handle,true);document.addEventListener("keydown",handle,true);
let queued=false;const observer=new MutationObserver(()=>{if(!queued){queued=true;queueMicrotask(()=>{queued=false;decorate();});}});
observer.observe(document.querySelector("#app"),{childList:true,subtree:true});decorate();
})();
