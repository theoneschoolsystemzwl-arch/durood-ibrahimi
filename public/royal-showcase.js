/* Royal achievement showcase: read-only milestones from existing member records.
 * No wallet balances, inventory or purchases are simulated. */
(function(){
"use strict";
const T=(en,ur)=>tr(en,ur);
const fmt=n=>n.toLocaleString("en-US");
const steps=[100,1000,10000,100000,1000000,10000000];
const names=[["Pearl","موتی"],["Bronze","کانسی"],["Silver","چاندی"],["Gold","سونا"],["Diamond","ہیرا"],["Legacy","خصوصی اعزاز"]];
const colors=["#dae8ed","#cd906a","#c1d2df","#e8c76c","#a9dfff","#e5b2ff"];
const GEM_TYPES=Object.freeze([
 {gem:"wd",id:"gem-wd",name:"Tasbeeh",ur:"تسبیح",short:"TS",color:"#ffdf72",category:"Gems"},
 {gem:"gs",id:"gem-gs",name:"Kaaba Sharif",ur:"خانہ کعبہ شریف",short:"KB",color:"#f0c43e",category:"Gems"},
 {gem:"rr",id:"gem-rr",name:"Roza-e-Rasool ﷺ",ur:"روضۂ رسول ﷺ",short:"RZ",color:"#87e9ad",category:"Gems"}
]);
const unitLabel=unit=>({wd:"TS",gs:"KB",rr:"RZ"})[String(unit).toLowerCase()]??String(unit).toUpperCase();
const gemName=g=>T(g.name,g.ur);
const missionCategories=[["Hourly","گھنٹہ وار"],["Daily","روزانہ"],["Weekly","ہفتہ وار"],["Monthly","ماہانہ"],["Annual","سالانہ"],["Lifetime","مجموعی"],["Group","گروپ"],["Members","ممبرز"]];
const memberMissions=[{id:101,category:"Members",title:"ہر براہ راست شامل ممبر",target:1}];
function defaultAchievementLayout(cat,rewards=[]){
 return missionCategories.map(([id,nameUr])=>({id,name:id,nameUr,rows:[...cat.MISSIONS,...memberMissions].filter(m=>m.category===id).map(m=>({id:m.id,title:m.title,target:m.target,reward:rewards[m.id-1]??0}))}));
}
// Fixed Daily prayer milestones appear in both the member list and owner settings.
const prayerId=id=>/^row-prayer-[1-5]$/.test(String(id));
function withPrayerRows(categories,rates=[100,200,300,400,500],memberRate=1000){
 const result=categories.map(c=>({...c,rows:c.rows.filter(m=>m.id!==102&&(c.id!=="Members"||m.id===101)&&!prayerId(m.id))}));
 let daily=result.find(c=>c.id==="Daily");if(!daily){daily={id:"Daily",name:"Daily",nameUr:"روزانہ",rows:[]};result.unshift(daily);}
 let members=result.find(c=>c.id==="Members");if(!members){members={id:"Members",name:"Members",nameUr:"ممبرز",rows:[]};result.push(members);}
 if(!members.rows.some(m=>m.id===101))members.rows.push({...memberMissions[0],reward:memberRate});
 daily.rows.unshift(...rates.map((reward,i)=>({id:"row-prayer-"+(i+1),title:T((i+1)+" daily prayer"+(i?"s":""), (i+1)+" نماز روزانہ"),target:i+1,reward})));
 return result;
}
const newEditorId=prefix=>prefix+"-"+(globalThis.crypto?.randomUUID?.()??(Date.now().toString(36)+"-"+Math.random().toString(36).slice(2)));
function missionTabs(host,initial,onSelect,categories){
 const tabs=node("nav",undefined,"royal-mission-tabs");tabs.setAttribute("aria-label",T("Achievement categories","اچیومنٹ کی اقسام"));
 for(const c of categories??missionCategories.map(([id,nameUr])=>({id,name:id,nameUr}))){const b=button(T(c.name,c.nameUr),()=>{for(const el of tabs.children)el.setAttribute("aria-pressed",String(el===b));onSelect(c.id);});b.dataset.royalMissionCategory=c.id;b.setAttribute("aria-pressed",String(c.id===initial));tabs.append(b);}
 host.append(tabs);return tabs;
}

let dialog=null, selectedUid=null, viewerUid=null, tab="showcase",shopLiveStop=null,memberMarketStop=null,marketSalesStop=null,walletRateStop=null;
const root=()=>document.getElementById("app");
const isDashboard=()=>dialog?.classList.contains("royal-dashboard");
function mountDashboard(){const shell=root()?.querySelector(".shell");if(!shell||!dialog)return false;root().classList.add("royal-mode");if(dialog.parentElement!==shell)shell.append(dialog);return true;}
function allowed(uid){
 const me=currentUser();
 if(!me?.uid)return null;
 const p=uid===me.uid&&!me.disabled&&!me.deleted?me:visibleMembers().find(x=>x.uid===uid&&!x.disabled&&!x.deleted);
 return p&&(p.uid===me.uid||me.isOwner||p.gender&&p.gender===me.gender)?p:null;
}
const groupTotals=new Map();let groupViewer=null;
let rsViewer=null,liveWallet=null,rsEarned=null,rsSpent=null,rsStop=null,rsGenerationStop=null,rsBonus=null,rsRetry=null,rsGeneration=0,rsGenerationHealth="checking";
const formatRs=milli=>milli===null?"—":(Math.floor(Math.max(0,milli)/1000).toLocaleString("en-US")+(Math.max(0,milli)%1000?"."+String(Math.max(0,milli)%1000).padStart(3,"0").replace(/0+$/,""):""));
const rsBalance=()=>rsEarned===null||rsSpent===null||rsBonus===null?null:Math.max(0,rsEarned+rsBonus-rsSpent*100);
function refreshRs(){const value=formatRs(rsBalance());for(const el of document.querySelectorAll("[data-royal-rs]"))if(el.textContent!==value)el.textContent=value;for(const b of document.querySelectorAll("[data-royal-gem-cost]"))if(!b.closest("[data-royal-busy]"))b.disabled=b.dataset.royalGemReady!=="1"||rsBalance()===null||rsBalance()<Number(b.dataset.royalGemCost)*1000;}
function connectRs(uid,generation){
 const still=()=>rsViewer===uid&&rsGeneration===generation;
 if(!still())return;
 const retry=()=>{if(!still()||rsRetry!==null)return;rsRetry=setTimeout(()=>{rsRetry=null;if(!still())return;rsStop?.();rsStop=null;connectRs(uid,generation);},2500);};
 void import("./royal-wallet.js?v=32").then(async api=>{
  if(!still())return;
  rsStop=api.watchWallet(uid,w=>{if(!still())return;liveWallet=w;for(const b of document.querySelectorAll("[data-royal-market-cost]"))if(!b.closest("[data-royal-busy]"))b.disabled=b.dataset.royalMarketReady!=="1"||!w||w[b.dataset.royalMarketUnit]<Number(b.dataset.royalMarketCost);for(const el of document.querySelectorAll("[data-royal-balance]"))if(w)el.textContent=w[el.dataset.royalBalance].toLocaleString("en-US");rsSpent=w?.rsSpent??0;rsBonus=(w?.rsBonusCents??0)*10+(w?.rsBonusMilli??0);refreshRs();},retry);
  if(!marketSalesStop&&api.watchMemberSales)marketSalesStop=api.watchMemberSales(uid,sales=>{if(still())notifySales(uid,sales);},()=>{marketSalesStop?.();marketSalesStop=null;retry();});
  if(!rsGenerationStop)rsGenerationStop=api.watchGenerationEarnings(uid,e=>{if(still()){rsGenerationHealth="error";refreshRateLights();}console.warn('Generation earnings sync',e.code||e);},()=>{if(still()){rsGenerationHealth="active";refreshRateLights();}});
  const n=await api.readRecordedEarnings(uid);
  if(still()&&rsEarned===null&&Number.isSafeInteger(n)&&n>=0){rsEarned=n;refreshRs();}
 }).catch(retry);
}
let ownerHistorySync=null;
function syncOwnerHistory(uid,force=false){
 if(!uid||currentUser()?.uid!==uid||!currentUser()?.isOwner)return Promise.resolve(null);
 if(ownerHistorySync?.uid===uid){
  if(ownerHistorySync.pending)return force?ownerHistorySync.pending.then(()=>syncOwnerHistory(uid,true)):ownerHistorySync.pending;
  if(!force&&Date.now()-ownerHistorySync.at<300000)return Promise.resolve(ownerHistorySync.result);
 }
 const state={uid,at:Date.now(),result:null,pending:null};ownerHistorySync=state;
 state.pending=import("./royal-wallet.js?v=32").then(api=>api.syncHistoricalAchievementsAsOwner(uid)).then(result=>state.result=result).catch(()=>state.result={error:true}).finally(()=>{state.pending=null;state.at=Date.now();});
 return state.pending;
}
function marketToast(message){
 const toast=node("div",message,"royal-sale-toast");toast.setAttribute("role","status");toast.setAttribute("aria-live","polite");document.body.append(toast);setTimeout(()=>toast.remove(),8000);
}
let saleSeenUid=null,saleSeen=new Set(),saleInitial=true;
function notifySales(uid,sales){
 if(currentUser()?.uid!==uid)return;
 const key="royal-sale-notices:"+uid;
 if(saleSeenUid!==uid){saleSeenUid=uid;saleSeen=new Set();saleInitial=true;try{const prior=localStorage.getItem(key);saleSeen=new Set(JSON.parse(prior||"[]"));if(prior!==null)saleInitial=false;}catch{}}
 const now=Date.now(),fresh=sales.filter(x=>!saleSeen.has(x.id)&&(!saleInitial||(x.at?.toMillis?.()??0)>now-86400000));
 for(const x of sales)saleSeen.add(x.id);
 try{localStorage.setItem(key,JSON.stringify([...saleSeen].slice(-1000)));}catch{}
 saleInitial=false;
 if(fresh.length){const total=fresh.length===1?fresh[0].price.toLocaleString("en-US")+" "+unitLabel(fresh[0].currency):String(fresh.length);marketToast(T("✓ Your item sold! ","✓ آپ کا آئٹم فروخت ہو گیا! ")+total);if(tab==="selling"&&dialog&&!dialog.querySelector("[data-royal-busy]"))render();}
}
function ensureRsViewer(){
 const uid=currentUser()?.uid||null;if(rsViewer===uid){refreshRs();return;}
 if(rsRetry!==null){clearTimeout(rsRetry);rsRetry=null;}
 document.querySelectorAll(".royal-sale-toast").forEach(e=>e.remove());rsStop?.();rsStop=null;marketSalesStop?.();marketSalesStop=null;liveWallet=null;rsGenerationStop?.();rsGenerationStop=null;rsGenerationHealth="checking";rsViewer=uid;rsEarned=null;rsSpent=null;rsBonus=null;const generation=++rsGeneration;refreshRs();if(uid){connectRs(uid,generation);if(currentUser()?.isOwner)void syncOwnerHistory(uid);}
}
let achievementRefresh=null,achievementCount=null;
window.duroodRoyalSavedGroup=(uid,n,earned=n*100)=>{ensureRsViewer();if(rsViewer===uid&&Number.isSafeInteger(earned)&&earned>=0){rsEarned=earned;refreshRs();if(achievementCount!==n){achievementCount=n;clearTimeout(achievementRefresh);achievementRefresh=setTimeout(()=>{if(currentUser()?.uid===uid&&tab==="records"&&dialog&&!dialog.querySelector("[data-royal-claim-busy]"))render();},350);}}};
function validCount(n){return Number.isSafeInteger(n)&&n>=0?n:null;}
function total(p){
 if(p.uid===currentUser()?.uid&&memberGroupSummary!==null)return validCount(memberGroupSummary.total??0);
 return groupViewer===currentUser()?.uid?groupTotals.get(p.uid)??null:null;
}
async function refreshGroupTotal(uid){
 const viewer=currentUser()?.uid;if(!viewer||!allowed(uid))return;
 if(groupViewer!==viewer){groupTotals.clear();groupViewer=viewer;}
 try{const api=await import("./royal-wallet.js?v=32"),n=await api.readRecordedTotal(uid);if(currentUser()?.uid!==viewer||groupViewer!==viewer)return;groupTotals.set(uid,n);if(dialog&&selectedUid===uid&&viewerUid===viewer&&["showcase","records"].includes(tab))render();decorate();}catch{}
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
// Server-verified configuration and sync indicator; never infer success from edited fields.
function earningLight(kind){
 const status=node("span",undefined,"royal-earning-light");status.dataset.royalEarningLight=kind;status.setAttribute("role","status");status.setAttribute("aria-live","polite");return status;
}
function refreshRateLights(){
 for(const status of document.querySelectorAll("[data-royal-earning-light]")){
  const state=navigator.onLine===false?"offline":status.dataset.royalEarningLight==="generation"&&status.dataset.state==="active"?rsGenerationHealth:status.dataset.state;
  status.dataset.displayState=state||"checking";
  const text=({active:T("Active","فعال"),inactive:T("Inactive","غیر فعال"),unsupported:T("Not connected","منسلک نہیں"),dirty:T("Unsaved","غیر محفوظ"),checking:T("Checking","جانچ جاری"),error:T("Sync error","سنک میں خرابی"),offline:T("Offline","آف لائن")})[state]||T("Checking","جانچ جاری");
  status.replaceChildren(node("span",undefined,"royal-earning-led"),node("span",text));
  if(status.dataset.saved==="true"&&state!=="offline")status.append(node("span","✓","royal-earning-tick"));
  status.title=T("Green means confirmed active; ✓ means the displayed rate is saved on the server.","سبز لائٹ فعال حالت کی تصدیق، ✓ سرور پر محفوظ ریٹ کی تصدیق۔");
 }
}
function setEarningLight(status,state,saved){status.dataset.state=state;status.dataset.saved=String(saved);refreshRateLights();}
window.addEventListener("offline",refreshRateLights);
window.addEventListener("online",refreshRateLights);
let artSequence=0;
function artwork(item){
 const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 100 100");svg.setAttribute("class","royal-art"+(item.gem?" royal-gem-art":""));svg.setAttribute("aria-hidden","true");
 const add=(tag,attrs)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));svg.append(e);return e;};
 const n=item.name.toLowerCase(),id=Number(item.id)||1,palette=["#f1f7ff","#5bdb9d","#242c3a","#5896fa","#d39c6d","#fff0d0","#29cc8a","#f7ca55","#b7f4ff","#f3476a"];
 const col=item.gem&&item.color?item.color:n.includes("ruby")||n.includes("red")?"#ef4268":n.includes("sapphire")||n.includes("blue")?"#4e8cfa":n.includes("diamond")||n.includes("white")?"#c9f3ff":n.includes("gold")||n.includes("yellow")?"#f6ce52":palette[(id-1)%10];
 if(item.gem!=="wd")add("circle",{cx:50,cy:50,r:47,fill:"#103c32",stroke:"#b9a060","stroke-width":1.5});
 if(item.gem){
  const tasbeeh=item.gem==="wd",kaaba=item.gem==="gs",uid="sacred"+(++artSequence);
  svg.classList.add("royal-sacred-art");svg.dataset.sacredArt=item.gem;
  const defs=add("defs",{}),grad=(key,colors)=>{const g=document.createElementNS(ns,"linearGradient");g.setAttribute("id",uid+key);g.setAttribute("x2","100%");g.setAttribute("y2","100%");for(const [i,c] of colors.entries()){const st=document.createElementNS(ns,"stop");st.setAttribute("offset",String(i/(colors.length-1)));st.setAttribute("stop-color",c);g.append(st);}defs.append(g);return "url(#"+uid+key+")";};
  const gold=grad("gold",["#fff4a9","#d8a842","#986022","#ffde80"]),sky=grad("sky",["#07172b","#0b473c","#132733"]),stone=grad("stone",["#fff8dd","#e4c68e","#927447"]),green=grad("green",["#8fffb7","#268c59","#064630"]),black=grad("black",["#485059","#171920","#05060b"]);
  if(!tasbeeh)add("circle",{cx:50,cy:50,r:47,fill:sky,stroke:gold,"stroke-width":2});
  const bead=document.createElementNS(ns,"radialGradient");bead.setAttribute("id",uid+"bead");bead.setAttribute("cx","30%");bead.setAttribute("cy","22%");for(const [offset,color] of [["0%","#fffde5"],["20%","#fff69b"],["48%","#ffdf19"],["78%","#ffc400"],["100%","#eaa500"]]){const st=document.createElementNS(ns,"stop");st.setAttribute("offset",offset);st.setAttribute("stop-color",color);bead.append(st);}defs.append(bead);const beadFill="url(#"+uid+"bead)";
  // Glowing fireworks in the border and sky, kept separate from the sacred artwork.
  const layer=(attrs)=>add("g",attrs),child=(group,tag,attrs)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));group.append(e);return e;};
  function burst(x,y,r,delay,c){
   const g=layer({class:"royal-sacred-firework"});g.style.animationDelay=delay+"s";
   for(let i=0;i<12;i++){const angle=i*Math.PI/6,dx=Math.cos(angle),dy=Math.sin(angle),end=i%2?r:r*.78;
    child(g,"path",{d:`M${x+dx*2} ${y+dy*2}L${x+dx*end} ${y+dy*end}`,stroke:c,"stroke-width":i%2?1.3:1,"stroke-linecap":"round"});
    child(g,"circle",{cx:x+dx*(end+1.3),cy:y+dy*(end+1.3),r:i%2?.85:.55,fill:"#fff8cc"});
   }
   child(g,"circle",{cx:x,cy:y,r:2.1,fill:"#fff",stroke:c,"stroke-width":.7});
  }
  if(!tasbeeh){burst(17,18,11,0,"#ffe071");burst(49,12,9,.38,"#fff9cf");burst(82,18,11,.76,"#ffd572");
  add("ellipse",{cx:50,cy:82,rx:41,ry:12,fill:"#000","fill-opacity":.55});}
  if(!tasbeeh)add("path",{d:"M9 80L50 64L91 80L50 95Z",fill:stone,stroke:gold,"stroke-width":.8});
  if(tasbeeh){
   // 33 bright yellow beads without an enclosing ring, shadows or outlines.
   for(let i=0;i<33;i++){const a=2*Math.PI*i/33,x=50+34*Math.cos(a),y=43+35*Math.sin(a);
    add("circle",{cx:x,cy:y,r:3.9,fill:beadFill});
    add("ellipse",{cx:x-1.1,cy:y-1.3,rx:1.1,ry:.7,fill:"#fffde4","fill-opacity":.9});
   }
   add("path",{d:"M50 79V84M46 85Q50 79 54 85L52 89H48Z",fill:gold,stroke:"#ffdc76","stroke-width":.7});
   for(let i=0;i<9;i++)add("path",{d:`M50 87Q${47+i*.75} 92 ${43+i*1.75} 96`,stroke:i%2?"#ffe69c":"#d99a29","stroke-width":1.2,"stroke-linecap":"round",fill:"none"});
  }else if(kaaba){
   add("path",{d:"M22 37L58 22L81 34L45 49Z",fill:"#4b4c4b",stroke:"#9a8149","stroke-width":.7});
   add("path",{d:"M22 37L45 49V84L22 71Z",fill:"#080a10",stroke:"#82724d","stroke-width":.8});
   add("path",{d:"M45 49L81 34V70L45 84Z",fill:black,stroke:"#82724d","stroke-width":.8});
   add("path",{d:"M22 43L45 55L81 40V47L45 62L22 50Z",fill:gold});
   for(let i=0;i<5;i++){add("path",{d:`M${48+i*6} ${56-i*2.5}l3 -1.2v2l-3 1.2Z`,fill:"#593b13"});}
   add("path",{d:"M61 60L73 55V72L61 77Z",fill:gold,stroke:"#fff0aa","stroke-width":.9});
   add("path",{d:"M64 62L70 59V70L64 73Z",fill:"#8f6019",stroke:"#ffe38a","stroke-width":.6});
   for(let i=0;i<5;i++){const x=48+i*7;add("path",{d:`M${x} ${63-i*3}V${81-i*3}`,stroke:"#54565c","stroke-opacity":.35,"stroke-width":.6});}
  }else{
   add("path",{d:"M12 62L75 54L91 66V80L27 89L12 77Z",fill:stone,stroke:"#a58753"});
   add("path",{d:"M27 70L91 61V80L27 89Z",fill:"#d0aa6b",stroke:"#987544","stroke-width":.8});
   for(let i=0;i<7;i++){const x=31+i*8,y=74-i*1.1;add("path",{d:`M${x} ${y+9}v-7q2.5 -6 5 0v7Z`,fill:"#6b5538",stroke:"#fff1c4","stroke-width":.6});}
   for(const [x,y,h] of [[17,31,41],[84,25,48]]){add("path",{d:`M${x-3} ${y+5}h6v${h}h-6Z`,fill:stone,stroke:"#d7b979","stroke-width":.6});add("path",{d:`M${x-5} ${y+5}L${x} ${y-6}L${x+5} ${y+5}Z`,fill:gold});add("path",{d:`M${x-5} ${y+17}h10v3h-10Z`,fill:gold});}
   add("ellipse",{cx:50,cy:66,rx:24,ry:7,fill:"#0f6846",stroke:gold,"stroke-width":1});
   add("path",{d:"M27 65C27 50 34 39 50 30C66 39 73 50 73 65Q50 76 27 65Z",fill:green,stroke:"#e3dc99","stroke-width":1.2});
   for(const x of [35,43,57,65])add("path",{d:`M50 31Q${x} 49 ${x} 68`,fill:"none",stroke:"#b0ffc0","stroke-opacity":.5,"stroke-width":.6});
   add("path",{d:"M50 30V23M50 23a4 4 0 1 1 4-4a3 3 0 1 0-4 4Z",fill:gold,stroke:"#ffe9a1","stroke-width":.8});
  }
  // Bright foreground sparks for the two other sacred collectibles.
  if(!tasbeeh){burst(11,57,7,1.05,"#ffcd65");burst(89,55,7,1.45,"#fff1a2");
  for(const [i,[x,y,r]] of [[9,35,3.5],[29,7,3],[70,8,3.8],[92,35,3.4],[6,73,2.5],[93,72,2.7],[17,83,3],[84,86,3],[32,21,2.8],[66,22,3],[25,92,2.2],[75,94,2.3]].entries()){
   const star=add("path",{d:`M${x} ${y-r}Q${x+0.8} ${y-.8} ${x+r} ${y}Q${x+.8} ${y+.8} ${x} ${y+r}Q${x-.8} ${y+.8} ${x-r} ${y}Q${x-.8} ${y-.8} ${x} ${y-r}Z`,fill:"#fffde4",stroke:"#ffe38b","stroke-width":.4,class:"royal-sacred-spark"});star.style.animationDelay=(i*.17)+"s";
  }}
 }else if(item.gem||item.category==="Badge"&&n.includes("diamond")){
 add("path",{d:"M21 23 L38 13 H62 L79 23 L89 43 L50 87 L11 43Z",fill:col,stroke:"#f8ffff","stroke-width":1.5});
 add("path",{d:"M21 23L38 13L33 43L11 43M79 23L62 13L67 43L89 43M33 43L50 87L67 43L50 13Z",fill:"#ffffff","fill-opacity":.25,stroke:"#fff","stroke-opacity":.7,"stroke-width":1.2});add("path",{d:"M11 43H89M21 23L50 13L79 23M33 43L50 13L67 43M11 43L50 87L89 43",fill:"none",stroke:"#fff","stroke-opacity":.55});add("path",{d:"M16 15V31M8 23H24M84 65V79M77 72H91",stroke:"#ffedb0","stroke-width":2,"stroke-linecap":"round"});
 }else if(item.category==="Heritage"||n.includes("kaaba")||n.includes("makkah")||n.includes("madina")||n.includes("minaret")){
 const kaaba=n.includes("kaaba")||n.includes("makkah")||n.includes("haram"),madina=n.includes("madina")||n.includes("nabawi")||!kaaba;
 add("path",{d:"M5 79 Q50 58 95 79V92H5Z",fill:"#ceb47a"});if(madina){add("path",{d:kaaba?"M52 70V51H88V70Z":"M16 76V56H85V76Z",fill:"#f4e8cf",stroke:"#a98b53"});add("path",{d:kaaba?"M57 51 Q53 35 70 26 Q87 35 83 51Z":"M29 56 Q23 34 50 18 Q77 34 71 56Z",fill:"#1eae70",stroke:"#b3e6aa"});for(const x of (kaaba?[91]:[14,86])){add("rect",{x:x-3,y:35,width:6,height:43,fill:"#f6e8cc"});add("path",{d:`M${x-4} 35L${x} 23L${x+4} 35Z`,fill:"#d7c07a"});}}
 if(kaaba){const x=madina?7:19,y=madina?43:29,w=madina?43:61;add("path",{d:`M${x} ${y+8}L${x+w*.72} ${y}L${x+w} ${y+13}V${y+44}L${x+w*.72} ${y+36}L${x} ${y+44}Z`,fill:"#11171c",stroke:"#7d7667"});add("path",{d:`M${x} ${y+18}L${x+w*.72} ${y+10}L${x+w} ${y+23}`,fill:"none",stroke:"#d6b34f","stroke-width":7});add("rect",{x:x+w*.42,y:y+24,width:w*.17,height:15,fill:"#a98a42",stroke:"#ffe199"});}
 }else if(item.category==="Tasbeeh"||n.includes("tasbeeh")){
 for(let i=0;i<24;i++){const a=i*Math.PI*2/24,x=50+31*Math.cos(a),y=43+29*Math.sin(a);add("circle",{cx:x,cy:y,r:4.5,fill:col,stroke:"#f7efcc","stroke-opacity":.65});add("circle",{cx:x-1.3,cy:y-1.4,r:1.2,fill:"#fff","fill-opacity":.85});}add("path",{d:"M50 72V86 M43 87L50 78L57 87L53 94H47Z",fill:col,stroke:"#eecb6c","stroke-width":2});
 }else if(item.category==="Crescent"){add("path",{d:"M62 15A38 38 0 1 0 84 69A31 31 0 0 1 62 15Z",fill:col,stroke:"#fff4df"});add("path",{d:"M76 24L80 35L92 35L82 42L87 53L76 46L65 53L70 42L60 35L72 35Z",fill:"#f9d47f"});
 }else if(item.category==="Border"){add("rect",{x:17,y:17,width:66,height:66,rx:18,fill:"none",stroke:col,"stroke-width":9});for(const [x,y] of [[19,19],[81,19],[19,81],[81,81]])add("circle",{cx:x,cy:y,r:6,fill:"#fce0a5"});}
 else if(item.category==="Calligraphy"){add("path",{d:"M23 74Q12 48 50 15Q88 48 77 74Z",fill:"#183f31",stroke:col,"stroke-width":3});const txt=add("text",{x:50,y:59,fill:"#f9e3a3","font-size":17,"text-anchor":"middle","font-family":"serif"});txt.textContent=n.includes("muhammad")?"محمد ﷺ":n.includes("allah")?"الله":n.includes("bismillah")?"بسم الله":"ذکر";}
 else{for(let i=0;i<8;i++){const a=i*Math.PI/4;add("ellipse",{cx:50+16*Math.cos(a),cy:50+16*Math.sin(a),rx:12,ry:23,transform:`rotate(${i*45} ${50+16*Math.cos(a)} ${50+16*Math.sin(a)})`,fill:col,"fill-opacity":.38,stroke:"#f5d990","stroke-width":.8});}add("circle",{cx:50,cy:50,r:11,fill:col,stroke:"#fff0c1","stroke-width":2});const txt=add("text",{x:50,y:54,fill:"#fff","font-size":10,"text-anchor":"middle"});txt.textContent=item.icon||"✦";}
 return svg;
}
function badgeIndex(n){return n===null?-1:steps.filter(x=>n>=x).length-1;}
function render(){
 shopLiveStop?.();shopLiveStop=null;memberMarketStop?.();memberMarketStop=null;walletRateStop?.();walletRateStop=null;
 const p=allowed(selectedUid);if(!p||currentUser()?.uid!==viewerUid){close();return;}
 const n=total(p),level=badgeIndex(n);
 dialog.replaceChildren();
 const own=isDashboard();
 if(own){
 const header=node("header",undefined,"royal-header royal-dashboard-title");
 header.append(node("h2",T("Achievement Dashboard","اچیومنٹ ڈیش بورڈ")),button(T("← Back","← واپس"),close,"royal-close"));dialog.append(header);
 const wallet=node("div",undefined,"royal-wallet-strip");dialog.append(wallet);void walletStrip(wallet,p.uid);
 }else{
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
 }
 const nav=node("nav",undefined,own?"royal-nav royal-dock":"royal-nav");nav.setAttribute("aria-label",T("Achievement pages","اچیومنٹ کے صفحات"));
 const pages=own?[["records","🏆","Achievements","اچیومنٹ"],["shop","🛍️","Shop","شاپ"],["wallet","👛","Wallet","والٹ"],["gifts","🎁","Send Gift","تحفہ"],["collection","📿","Collection","کلیکشن"],["selling","🏷️","Selling","فروخت"],["dressing","👑","Dressing","ڈریسنگ"],["ranking","🏅","Ranking","رینکنگ"],["history","📜","History","ہسٹری"],...(p.isOwner?[["settings","⚙️","Settings","سیٹنگ"]]:[])]:[["showcase","✦","Showcase","نمائش"],["records","🏆","Achievements","کامیابیاں"],["collection","📿","Collection","کلیکشن"]];
 for(const [key,icon,en,ur] of pages){
 const b=button("",()=>{tab=key;render();if(own)dialog?.scrollIntoView?.({block:"start"});});b.append(node("span",icon,"royal-dock-icon"),node("span",T(en,ur),"royal-dock-label"));b.dataset.royalTab=key;b.setAttribute("aria-pressed",String(tab===key||tab==="shop-manager"&&key==="settings"));nav.append(b);}
 const body=node("section",undefined,"royal-body");dialog.append(body,nav);
 if(tab==="settings"&&p.isOwner){void showOwnerSettings(body,p);return;}
 if(tab==="shop-manager"&&p.isOwner){void showShopManager(body,p);return;}
 if(tab==="wallet"){void showWallet(body,p.uid);return;}
 if(tab==="gifts"){void showGifts(body,p);return;}
 if(tab==="records"&&p.uid===currentUser()?.uid){void showMissions(body,p).catch(()=>{if(body.isConnected){body.replaceChildren(node("p",T("Achievements unavailable. Connect to the internet and reopen.","اچیومنٹس دستیاب نہیں۔ انٹرنیٹ سے منسلک ہو کر دوبارہ کھولیں۔")));}});return;}
 if(["shop","selling","dressing","ranking","history"].includes(tab)){void showHub(body,p).catch(()=>{if(body.isConnected)body.replaceChildren(node("p",T("Page unavailable. Try online.","صفحہ دستیاب نہیں۔ دوبارہ آن لائن کوشش کریں۔")));});return;}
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
async function walletStrip(host,uid){
 const label=button(T("My Wallet","میرا والٹ"),()=>{tab="wallet";render();},"royal-wallet-title");host.append(label);
 const rs=node("div",undefined,"royal-wallet-unit royal-rs-unit");const amount=node("strong",formatRs(rsBalance()));amount.dataset.royalRs="";rs.append(node("span","RS"),amount);host.append(rs);
 const units=GEM_TYPES,values={},rates={};
 for(const g of units){const code=g.gem,part=node("div",undefined,"royal-wallet-unit "+code);part.title=gemName(g);const rate=node("small","—","royal-wallet-rate");rate.dataset.royalWalletRate=code;rate.title=T("Owner-set wallet conversion rate in RS","اونر کا مقررہ والٹ تبدیلی ریٹ RS");rates[code]=rate;part.append(artwork(g),node("span",gemName(g),"royal-wallet-fullname"),rate,values[code]=node("strong","—"));values[code].dataset.royalBalance=code;host.append(part);}
 try{const api=await import("./royal-wallet.js?v=32");const [w,prices]=await Promise.all([api.readWallet(uid).catch(()=>null),api.readShopListings().catch(()=>null)]);if(!host.isConnected||currentUser()?.uid!==uid)return;
 for(const {gem:code} of units)values[code].textContent=w?w[code].toLocaleString("en-US"):"—";
 function drawRates(listings){if(!host.isConnected||currentUser()?.uid!==uid)return;for(const {gem:code,id} of units){const price=api.redemptionRate(code,listings);rates[code].textContent=price>0?fmt(price)+" RS":T("Not set","مقرر نہیں");}}
 if(prices)drawRates(prices);if(api.watchShopListings)walletRateStop=api.watchShopListings(drawRates,()=>{});
 }catch{}
}
async function showMissions(body,p){
 const cat=await import("./royal-catalog.js?v=3");if(!body.isConnected)return;
 const api=await import("./royal-wallet.js?v=32").catch(()=>null);
 const auditStatus=p.isOwner?node("small",T("Matching all members’ previous records…","تمام ممبرز کے پرانے ریکارڈ ملائے جا رہے ہیں…"),"royal-muted"):null;
 if(auditStatus)body.append(auditStatus);
 const audit=p.isOwner?await syncOwnerHistory(p.uid):null;if(!body.isConnected)return;
 if(auditStatus){
  auditStatus.textContent=audit&&!audit.error?T("Members checked: ","جانچ شدہ ممبرز: ")+audit.checked+" · "+T("Verified group recitations: ","تصدیق شدہ گروپ ورد: ")+audit.groupRead.toLocaleString("en-US")+" · "+T("New eligible rewards: ","نئے قابل وصول انعامات: ")+audit.created+" · "+T("Restored manual readings: ","بحال شدہ دستی ورد: ")+fmt(audit.restored??0)+(audit.ambiguous?" · "+T("Unmatched days: ","غیر تصدیق شدہ دن: ")+audit.ambiguous:"")+(audit.issues?" · "+T("Needs retry: ","دوبارہ جانچ: ")+audit.issues:""):T("Historical matching not confirmed. Retry online.","پرانے ریکارڈ کی تصدیق نہیں ہوئی۔ آن لائن دوبارہ کوشش کریں۔");
  const retry=button(T("Match all members now","تمام ممبرز ابھی چیک کریں"),async()=>{retry.disabled=true;auditStatus.textContent=T("Checking…","جانچ جاری…");await syncOwnerHistory(p.uid,true);if(body.isConnected)render();});retry.dataset.royalHistorySync="";body.append(retry);
  if(audit?.members?.length){const details=node("details",undefined,"royal-price-panel");details.append(node("summary",T("View all member reading records","تمام ممبرز کا ریکارڈ دیکھیں")));
   for(const member of audit.members){const r=node("div",undefined,"royal-mission");r.append(node("strong",member.name+" "+member.serial),node("small",T("Durood total: ","کل درود شریف: ")+member.durood.toLocaleString("en-US")+" · "+T("Group Wazaif: ","گروپ وظائف: ")+member.group.toLocaleString("en-US")+" · "+T("Matched targets: ","ملنے والے اہداف: ")+member.eligible));details.append(r);}body.append(details);}

 }
 const [wallet,config,memberProgress,historical]=api?await Promise.all([api.readWallet(p.uid).catch(()=>null),api.readAchievementEditor().catch(()=>null),api.readMemberRewardProgress(p.uid).catch(()=>null),api.readHistoricalAchievements(p.uid).catch(()=>null)]):[null,null,null,null];if(!body.isConnected)return;const rewards=config?.rewards??[],categories=withPrayerRows(config?.layout??defaultAchievementLayout(cat,rewards),config?.prayerRewards,rewards[100]??1000);
 body.append(node("h3",T("Achievement Missions","اچیومنٹ مشنز")),node("small",T("Group Wazaif, daily prayers and direct registered members","گروپ وظائف، روزانہ نماز اور براہ راست رجسٹرڈ ممبرز"),"royal-muted"));
 function row(title,n,target,reward,action,enabled,done=false){
 const card=node("article",undefined,"royal-mission royal-compact-mission"),info=node("div",undefined,"royal-mission-info");
 const percent=n===null?null:Math.min(100,Math.max(0,Math.floor(n/target*100)));
 const progress=node("progress");progress.max=100;progress.value=percent??0;progress.setAttribute("aria-label",percent===null?"—":percent+"%");
 card.dataset.royalProgress=String(percent??0);if(percent===100)card.classList.add("royal-mission-complete");if(done)card.classList.add("royal-mission-collected");
 const caption=node("div",undefined,"royal-mission-caption");caption.append(node("span",title),node("small",n===null?"— / "+target.toLocaleString("en-US"):Math.min(n,target).toLocaleString("en-US")+" / "+target.toLocaleString("en-US")));
 const progressLine=node("div",undefined,"royal-progress-line");progressLine.append(progress,node("strong",percent===null?"—":percent+"%"));info.append(caption,progressLine);const prize=node("small",reward===null?"—":"📿 "+reward.toLocaleString("en-US"),"royal-mission-prize");const retry=percent===100&&!enabled&&!done&&reward>0;const b=button(done?T("✓ Collected","✓ وصول شدہ"):percent===100&&!enabled?(reward>0?T("Retry online","آن لائن دوبارہ کوشش کریں"):T("Reward not configured","انعام مقرر نہیں")):percent===100?T("✓ Collect","✓ کلیکٹ"):T("Collect","کلیکٹ"),async()=>{if(b.disabled)return;if(retry){b.disabled=true;render();return;}if(!enabled)return;b.disabled=true;try{await action?.();}finally{if(b.isConnected)b.disabled=false;}});b.disabled=!enabled&&!retry;card.append(info,prize,b);return card;
 }
 const founder=node("section",undefined,"royal-mission royal-member-achievement");founder.dataset.royalMemberAchievement="";
 founder.append(node("h4",T("Founder · Member achievements","فاؤنڈر · ممبر اچیومنٹ")));
 const memberMessage=node("small","","royal-muted");let collectMemberAction=null;
 if(memberProgress){
  const {rate,total,claimed,pending,earned}=memberProgress;
  founder.append(node("strong",T("Each registered member: ","ہر رجسٹرڈ ممبر: ")+"📿 "+fmt(rate)),
   node("span",T("Total: ","کل شامل: ")+fmt(total)+"  ·  "+T("Collected: ","کلیکٹ شدہ: ")+fmt(claimed)),
   node("span",T("Available: ","باقی قابل وصول: ")+fmt(pending.length)+"  ·  📿 "+fmt(pending.length*rate)),
   node("small",T("Collected tasbeehs: ","وصول شدہ تسبیح: ")+fmt(earned)));
  let refreshOnly=false;const collect=button(T("Collect all","تمام کلیکٹ کریں"),async()=>{
   if(refreshOnly){render();return;}if(collect.disabled)return;collect.disabled=true;body.dataset.royalClaimBusy="1";let done=0;
   try{for(const source of pending){if(await api.claimInvitedMember(p.uid,source))done++;memberMessage.textContent=T("Collected ","کلیکٹ شدہ ")+done+" / "+pending.length;}}
   catch{memberMessage.textContent=T("Some claims could not be confirmed. Reopen to retry safely.","کچھ انعامات کی تصدیق نہیں ہوئی۔ دوبارہ کھول کر وصول کریں۔");collect.textContent=T("Refresh progress","پیش رفت تازہ کریں");collect.disabled=false;refreshOnly=true;delete body.dataset.royalClaimBusy;return;}
   if(body.isConnected)render();
  });collectMemberAction=()=>collect.click();collect.dataset.royalMemberCollect="";collect.disabled=!rate||!pending.length;founder.append(collect,memberMessage);
 }else founder.append(node("small",T("Member progress unavailable. Reopen online.","ممبرز کا ریکارڈ دستیاب نہیں۔ انٹرنیٹ سے دوبارہ کھولیں۔"),"royal-muted"));
 if(!memberProgress||memberProgress.pending.length>0)body.append(founder);
 const index=wallet?.claimed??0,nextIndex=api?.nextConfiguredMilestone(rewards,index)??-1;
 const n=historical?.total??total(p);
 const legacy=api?api.MILESTONES.map((m,i)=>({i,target:m.target,reward:rewards[50+i]??0})).filter(m=>m.i>=index&&m.reward>0&&n!==null&&n>=m.target):[];
 const pending=historical?.pending??[];
 const historyBox=node("section",undefined,"royal-mission royal-history-achievements");historyBox.dataset.royalHistoricalAchievement="";
 historyBox.append(node("h4",T("Achievements from your joining date","رجسٹریشن سے اب تک کے اچیومنٹس")),
  node("strong",T("Verified total group recitations: ","تصدیق شدہ مجموعی گروپ ورد: ")+(n===null?"—":fmt(n))));
 const historicalMessage=node("small","","royal-muted");
 if(historical){
  historyBox.append(node("span",T("Available achievements: ","قابل وصول اچیومنٹس: ")+fmt(legacy.length+pending.length)+"  ·  📿 "+fmt(legacy.reduce((a,m)=>a+m.reward,0)+pending.reduce((a,m)=>a+m.amount,0))),
   node("small",T("Past period rewards are matched from saved records. Hourly rewards need an archived hourly record.","پرانے دنوں کے انعام محفوظ ریکارڈ سے ملائے جاتے ہیں۔ گھنٹہ وار انعام کے لیے محفوظ گھنٹہ وار ریکارڈ ضروری ہے۔")));
 }else historyBox.append(node("small",T("Historical records unavailable. Reopen online.","تاریخی ریکارڈ دستیاب نہیں، آن لائن دوبارہ کھولیں۔")));
 let busy=false;
 async function collectHistory(items,legacyCount=0){
  if(busy)return;busy=true;body.dataset.royalClaimBusy="1";let done=0;
  for(const el of body.querySelectorAll("[data-royal-history-collect],.royal-compact-mission button"))el.disabled=true;
  try{for(let i=0;i<legacyCount;i++){await api.claimNext(p.uid);historicalMessage.textContent=T("Collected ","وصول شدہ ")+(++done);}
   for(const item of items){if(await api.claimHistoricalAchievement(p.uid,item.id)){historicalMessage.textContent=T("Collected ","وصول شدہ ")+(++done);}}
   if(body.isConnected)render();
  }catch{historicalMessage.textContent=T("Some claims could not be confirmed. Reopen to retry safely.","کچھ انعامات کی تصدیق نہیں ہوئی۔ دوبارہ کھول کر محفوظ طریقے سے وصول کریں۔");const refresh=button(T("Refresh","تازہ کریں"),()=>render());historyBox.append(refresh);}
  finally{busy=false;delete body.dataset.royalClaimBusy;}
 }
 const all=button(T("Collect all earned achievements","تمام حاصل شدہ اچیومنٹس کلیکٹ کریں"),()=>collectHistory(pending,legacy.length));all.dataset.royalHistoryCollect="";all.disabled=!(pending.length+legacy.length);historyBox.append(all,historicalMessage);if(!historical||legacy.length+pending.length>0)body.append(historyBox);
 let selected="All";missionTabs(body,selected,key=>{selected=key;draw();},[{id:"All",name:"All",nameUr:"تمام"},...categories]);
 const list=node("div",undefined,"royal-missions");body.append(list);
 function currentPeriod(category){const day=globalDateKey();if(category==="Daily")return day;if(category==="Monthly")return day.slice(0,7);if(category==="Annual")return day.slice(0,4);if(category==="Weekly"){const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);}return "all";}
 function draw(){list.replaceChildren();const rows=[];
 for(const c of categories.filter(c=>selected==="All"||c.id===selected))for(const m of c.rows){
 const prayer=prayerId(m.id),kind=c.id,period=currentPeriod(kind);
 let value=prayer?historical?.prayerToday??null:kind==="Members"?memberProgress?.total??null:["Lifetime","Group"].includes(kind)?n:(historical?.periods?.[kind]?historical.periods[kind][period]??0:periodGroupCount(kind));
 if(!Number.isSafeInteger(value)||value<0)value=null;
 const old=m.id>=51&&m.id<=56,matched=historical?.history.filter(x=>x.rowId===String(m.id))??[],ready=matched.filter(x=>!x.collected);
 const memberRepeat=m.id===101,memberPending=memberRepeat&&memberProgress?.rate>0&&memberProgress.pending.length>0;
 const done=memberRepeat?!!memberProgress&&memberProgress.claimed>0&&!memberPending:old?m.id<51+index:matched.some(x=>x.collected&&x.period===period)&&!ready.length;
 if((prayer?ready.some(x=>x.period===period):ready.length)||done||memberPending)value=Math.max(value??0,m.target);
 const eligible=old&&m.id>=51+index&&nextIndex>=0&&m.reward>0&&value!==null&&value>=m.target;
 const enabled=eligible||ready.length>0||!!memberPending;
 const percent=value===null?0:Math.min(100,Math.max(0,Math.floor(value/m.target*100)));
 const label=(selected==="All"?T(c.name,c.nameUr)+" · ":"")+m.title+(prayer?" · "+T("Daily total: ","روزانہ کل: ")+fmt(m.reward):"")+(ready.length?" · "+T("Available: ","باقی: ")+fmt(ready.length):"");
 const action=memberRepeat?collectMemberAction:()=>collectHistory(ready,eligible?legacy.filter(x=>x.i<=m.id-51).length:0);
 const card=row(label,value,m.target,memberRepeat&&memberProgress?memberProgress.pending.length*memberProgress.rate:ready.length?ready.reduce((a,x)=>a+x.amount,0):prayer?m.reward-(categories.find(c=>c.id==="Daily").rows.find(r=>r.id==="row-prayer-"+(m.target-1))?.reward??0):m.reward,action,enabled,done);
 card.dataset.royalMissionId=String(m.id);card.dataset.royalMissionKind=kind;
 rows.push({card,percent,enabled,done});
 }
 rows.sort((a,b)=>Number(a.done)-Number(b.done)||Number(b.enabled)-Number(a.enabled)||b.percent-a.percent);
 for(const x of rows)list.append(x.card);
 }draw();
 body.append(node("small",T("Owner-configured rewards are matched to verified saved group recitations and direct members; unconfigured or unverifiable rewards are not paid.","اونر کے مقررہ انعامات محفوظ گروپ ورد اور براہ راست ممبرز سے ملائے جاتے ہیں۔ غیر مقررہ یا غیر تصدیق شدہ انعام ادا نہیں ہوتے۔"),"royal-muted"));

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
function paintSacred(el,decor){
 if(!el.isConnected)return;
 for(const icon of el.querySelectorAll(":scope > .royal-sacred-display"))icon.remove();
 for(const side of ["left","right"]){const gem=GEM_TYPES.find(x=>x.gem===decor?.[side]&&x.gem!=="wd");if(!gem)continue;
  const icon=node("span",undefined,"royal-sacred-display royal-sacred-"+side);icon.title=gemName(gem);icon.dataset.royalSacredSlot=side;icon.append(artwork(gem));el.append(icon);
 }
}
async function paintEquipped(uid,el){const me=currentUser()?.uid;if(!me)return;if(cacheViewer!==me){equipCache.clear();cacheViewer=me;}try{let c=equipCache.get(uid);if(!c||Date.now()-c.at>120000){if(equipCache.size>=100&&!equipCache.has(uid))return;const api=await import("./royal-wallet.js?v=32");if(cacheViewer!==me)return;c={at:Date.now(),promise:api.readProfileDecorations(uid)};equipCache.set(uid,c);}const decor=await c.promise;if(cacheViewer===me&&currentUser()?.uid===me){paintItem(el,decor.item);paintSacred(el,decor);}}catch{}}
async function showItems(body,p,mode){
 const status=node("p",T("Loading…","لوڈ ہو رہا ہے…"),"royal-muted");body.append(status);
 const self=p.uid===currentUser()?.uid;
 if(mode!=="collection"&&!self)return;
 try{
 const api=await import("./royal-wallet.js?v=32"),cat=await import("./royal-catalog.js?v=3");
 let [items,wallet,decor,prices]=await Promise.all([mode==="shop"?api.readCollection(p.uid).catch(()=>null):api.readCollection(p.uid),self?api.readWallet(p.uid).catch(()=>null):Promise.resolve(null),api.readProfileDecorations(p.uid).catch(()=>({item:null,left:"",right:""})),mode==="shop"?api.readShopListings().catch(()=>null):Promise.resolve(null)]);if(!body.isConnected)return;
 const equipped=decor.item;
 body.replaceChildren();body.append(node("h3",({shop:T("Official Shop","آفیشل شاپ"),selling:T("Selling Shop","فروخت"),dressing:T("Profile Dressing Room","پروفائل سیٹنگ"),collection:T("My Collection","کلیکشن")})[mode]));
 const owned=new Set((items||[]).map(x=>x.id));const list=node("div",undefined,mode==="shop"?"royal-grid royal-shop-grid":"royal-grid");let selected="";
 if(mode==="shop"){if(p.isOwner)body.append(button(T("Manage shop & publishing","میری شاپ — ریٹ اور فروخت"),()=>{tab="shop-manager";render();}));const sel=node("select");sel.className="royal-button";for(const k of ["All","Gems",...new Set(cat.SHOP.map(x=>x.category))]){const o=node("option",k==="All"?T("All listed items","تمام شائع شدہ آئٹمز"):k);o.value=k;sel.append(o);}selected=sel.value;sel.addEventListener("change",()=>{selected=sel.value;draw();});body.append(sel);if(!wallet)body.append(button(T("Activate wallet first","پہلے والٹ فعال کریں"),()=>{tab="wallet";render();}));}
 if(mode==="collection"&&self){
  body.append(node("h3",T("My Gem Inventory","میرے جیمز")),gemInventory(wallet));
 }
 if(mode==="selling"){
 body.append(node("small",T("No tax or fee. Sell directly to a member at your own price, or return an item to the app for 100% of its original official price.","کوئی ٹیکس یا کٹوتی نہیں۔ اپنی مقررہ قیمت پر ممبر کو فروخت کریں یا ایپ سے اصل آفیشل قیمت کا 100٪ واپس لیں۔"),"royal-muted"));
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
 if(mode==="dressing"){const preview=node("div",undefined,"royal-portrait");const photo=liveMemberPhotos.get(p.uid)||p.photo;if(typeof photo==="string"&&/^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/i.test(photo)){const img=node("img");img.src=photo;img.alt="";preview.append(img);}else preview.append(node("span",memberName(p).slice(0,2)));body.append(preview);paintItem(preview,equipped);paintSacred(preview,decor);body.append(button(T("Remove decoration","سجاوٹ ہٹائیں"),async()=>{await act(()=>api.equip(p.uid,""));}));
 const panel=node("section",undefined,"royal-price-panel royal-sacred-dressing");panel.append(node("h4",T("Sacred profile decorations","مقدس پروفائل کی سجاوٹ")),node("small",T("Use your owned collectibles on either side. Remove a decoration before selling the last displayed unit.","اپنے موجودہ تحائف دائیں یا بائیں سجائیں۔ آخری سجا ہوا تحفہ فروخت کرنے سے پہلے اسے ہٹائیں۔"),"royal-muted"));
 for(const side of ["left","right"]){const line=node("div",undefined,"royal-sacred-picker");line.append(node("strong",side==="left"?T("Left","بائیں"):T("Right","دائیں")));
 for(const g of GEM_TYPES.filter(g=>g.gem!=="wd")){const other=side==="left"?"right":"left";const b=button("",()=>act(()=>api.equipSacred(p.uid,side,g.gem)));b.append(artwork(g),node("small",gemName(g)));b.dataset.sacredEquip=side+"-"+g.gem;b.disabled=decor[side]===g.gem||(wallet?.[g.gem]??0)<1+Number(decor[other]===g.gem);b.setAttribute("aria-pressed",String(decor[side]===g.gem));line.append(b);}
 const clear=button(T("Remove","ہٹائیں"),()=>act(()=>api.equipSacred(p.uid,side,"")));clear.dataset.sacredClear=side;clear.disabled=!decor[side];line.append(clear);panel.append(line);}
 body.append(panel);}
 const msg=node("p","","royal-muted");body.append(msg);
 if(mode==="shop"||mode==="selling"){const market=node("section",undefined,"royal-price-panel royal-member-market");body.append(market);void showMemberMarketplace(market,p,api,cat,mode,items??[],wallet,equipped,act,decor);}
 if(mode==="selling")body.append(node("h4",T("Official buyback · 100%","ایپ کو فروخت · 100٪")));
 body.append(list);
 async function act(fn){if(!body.isConnected||currentUser()?.uid!==p.uid||body.dataset.royalBusy)return;const buttons=[...body.querySelectorAll("button")];body.dataset.royalBusy="1";buttons.forEach(b=>b.disabled=true);try{await fn();equipCache.delete(p.uid);for(const a of document.querySelectorAll("#app [data-avatar-uid]"))if(a.dataset.avatarUid===p.uid)delete a.dataset.royalRequested;if(body.isConnected){render();decorate();}}catch(e){if(body.isConnected){msg.textContent=T("Action failed. Check balance, active listings, ownership and connection.","کارروائی ناکام۔ بیلنس، موجودہ فروخت، ملکیت اور انٹرنیٹ چیک کریں۔");delete body.dataset.royalBusy;buttons.forEach(b=>b.disabled=false);draw();}}}
 let tasbeehQuantity="1";
 function draw(){list.replaceChildren();const gems=GEM_TYPES;
 const priority=[21,29,22,9,7,10,3,1,2,4,5,6,8],ordered=[...cat.SHOP].sort((a,b)=>(priority.includes(a.id)?priority.indexOf(a.id):100+a.id)-(priority.includes(b.id)?priority.indexOf(b.id):100+b.id));
 const rows=mode==="shop"?(selected==="Gems"?gems:selected==="All"?[...ordered.slice(0,2),...gems,...ordered.slice(2)]:ordered.filter(x=>x.category===selected)).filter(x=>{const listing=prices?.[String(x.id)];return listing?.active!==false&&(x.gem?api.gemPrice(x.gem,prices||{}):api.itemPrice(x,prices||{}))>0;}).sort((a,b)=>(prices?.[String(b.id)]?.publishedAt||0)-(prices?.[String(a.id)]?.publishedAt||0)):items;
 for(const x of rows){const tile=node("div",undefined,"royal-tile");const price=x.gem?api.gemPrice(x.gem,prices||{}):mode==="shop"?api.itemPrice(x,prices||{}):x.paidWd??x.paidPrice??x.price;const currency=mode==="shop"?api.listingCurrency(String(x.id),prices||{}):x.paidWd?"wd":x.paidUnit??x.unit.toLowerCase(),unit=unitLabel(currency);
 tile.append(artwork(x),node("strong",x.gem?gemName(x):x.name));
 if(mode==="shop"&&prices?.[String(x.id)]?.discount>0){const d=prices[String(x.id)],original=node("small",d.listPrice.toLocaleString("en-US")+" "+unit,"royal-original-price");tile.append(original,node("span","-"+d.discount+"%","royal-discount"));}
 tile.append(node("small",price>0?price.toLocaleString("en-US")+" "+unit:T("Price not set","قیمت مقرر نہیں")));
 if(mode==="shop"){
 if(x.gem==="wd"&&currency==="rs"){
  const label=node("label",T("Quantity","تعداد")),input=node("input");
  input.type="number";input.inputMode="numeric";input.min="1";input.step="1";input.max="1000000000";input.value=tasbeehQuantity;input.style.width="100%";input.style.boxSizing="border-box";
  label.append(input);
  const buy=button("",()=>{const quantity=input.valueAsNumber;if(input.validity.valid&&Number.isSafeInteger(quantity)&&quantity>0)void act(()=>api.buyGem(p.uid,x.gem,price,currency,quantity));});
  function updateQuantity(){
   tasbeehQuantity=input.value;
   const quantity=input.valueAsNumber,total=price*quantity;
   const valid=input.validity.valid&&Number.isSafeInteger(quantity)&&quantity>0&&Number.isSafeInteger(total*1000);
   buy.textContent=valid?T("Buy","خریدیں")+" · "+fmt(total)+" "+unit:T("Enter quantity","تعداد لکھیں");
   buy.dataset.royalGemCost=String(valid?total:0);buy.dataset.royalGemReady=valid&&prices&&wallet?"1":"0";
   buy.disabled=buy.dataset.royalGemReady!=="1"||rsBalance()===null||rsBalance()<total*1000;
  }
  input.addEventListener("input",updateQuantity);updateQuantity();tile.append(label,buy);list.append(tile);continue;
 }
 const ready=!!prices&&price>0&&!!wallet&&(x.gem||!!items&&!owned.has(x.id)),b=button(!x.gem&&owned.has(x.id)?T("Owned","ملکیت میں"):T("Buy","خریدیں"),()=>{void act(()=>x.gem?api.buyGem(p.uid,x.gem,price,currency):api.tradeItem(p.uid,x.id,"buy",price,currency));});
 if(currency==="rs"){b.dataset.royalGemCost=String(price);b.dataset.royalGemReady=ready?"1":"0";b.disabled=!ready||rsBalance()===null||rsBalance()<price*1000;}
 else b.disabled=!ready||wallet[currency]<price;
 tile.append(b);if(x.gem){list.append(tile);continue;}}
 if(mode==="selling"){const v=api.refund(x);const label=Object.entries(v).filter(([,n])=>n>0).map(([u,n])=>n.toLocaleString("en-US")+" "+unitLabel(u)).join(" + ");const b=button(T("Sell to app: ","ایپ کو فروخت: ")+label,()=>act(()=>api.tradeItem(p.uid,x.id,"sell")));b.disabled=equipped?.id===x.id;tile.append(b);if(b.disabled)tile.append(node("small",T("Remove from profile first","پہلے پروفائل سے ہٹائیں")));}
 if(mode==="dressing"){const b=button(equipped?.id===x.id?T("Equipped","لگا ہوا"):T("Equip","لگائیں"),()=>act(()=>api.equip(p.uid,x.id)));b.disabled=equipped?.id===x.id;tile.append(b);}
 if(mode==="collection"&&equipped?.id===x.id)tile.append(node("small",T("Displayed on profile","پروفائل پر موجود")));list.append(tile);}
 if(!rows.length)list.append(node("p",mode==="shop"?T("No items currently on sale.","اس وقت کوئی آئٹم فروخت کے لیے نہیں۔"):T("No owned items yet.","ابھی کوئی آئٹم موجود نہیں۔")));
 }draw();
 if(mode==="shop"&&prices&&body.isConnected&&typeof api.watchShopListings==="function")shopLiveStop=api.watchShopListings(next=>{if(!body.isConnected||tab!=="shop")return;prices=next;if(!body.dataset.royalBusy)draw();},()=>{});
 }catch(e){if(body.isConnected)status.textContent=T("Collection unavailable. Connect online and try again.","کلیکشن دستیاب نہیں۔ انٹرنیٹ سے منسلک ہو کر دوبارہ کوشش کریں۔");}
}
async function showMemberMarketplace(panel,p,api,cat,mode,items,wallet,equipped,act,decor){
 const own=mode==="selling";
 panel.dataset.royalMemberMarket=mode;
 panel.append(node("h3",own?T("My Selling Shop","میری سیلنگ شاپ"):T("Member Market","ممبر مارکیٹ")),node("small",T("0% tax · Seller receives the full agreed price","0٪ ٹیکس · پوری مقررہ قیمت فروخت کنندہ کو ملے گی"),"royal-muted"));
 const status=node("small",T("Loading…","لوڈ ہو رہا ہے…"),"royal-muted");panel.append(status);
 try{
 const market=await api.readMemberMarket(p.uid);if(!panel.isConnected)return;status.textContent="";
 const itemMap=new Map([...GEM_TYPES,...cat.SHOP].map(x=>[String(x.id),x]));
 const grid=node("div",undefined,"royal-market-grid"+(own?" royal-market-sell-list":""));panel.append(grid);
 if(!own){
 function drawMarket(available){if(!panel.isConnected||panel.closest("[data-royal-busy]"))return;grid.replaceChildren();
  for(const listing of available){
   const x=itemMap.get(listing.item);if(!x)continue;
   const tile=node("article",undefined,"royal-tile royal-market-tile");tile.dataset.royalMarketBuy=listing.id;
   const seller=visibleMembers().find(m=>m.uid===listing.seller);
   tile.append(artwork(x),node("strong",x.gem?gemName(x):x.name),node("small",seller?memberName(seller):T("Member shop","ممبر شاپ"),"royal-muted"),node("small",T("Per item: ","فی آئٹم: ")+fmt(listing.price)+" "+unitLabel(listing.currency)),node("small",T("Quantity left: ","باقی تعداد: ")+fmt(listing.quantity??1),"royal-market-stock"));
   const b=button(T("Buy 1 · no tax","1 خریدیں · بغیر ٹیکس"),()=>{void act(()=>api.buyMemberListing(p.uid,listing));});
   const balance=liveWallet??wallet;const ready=!(!x.gem&&items.some(i=>String(i.id)===listing.item));b.disabled=!ready||!balance||(listing.currency==="rs"?rsBalance()===null||rsBalance()<listing.price*1000:balance[listing.currency]<listing.price);
   if(listing.currency==="rs"){b.dataset.royalGemCost=String(listing.price);b.dataset.royalGemReady=ready&&!!balance?"1":"0";}else{b.dataset.royalMarketCost=String(listing.price);b.dataset.royalMarketUnit=listing.currency;b.dataset.royalMarketReady=ready?"1":"0";}
   tile.append(b);grid.append(tile);
  }
  if(!grid.children.length)grid.append(node("p",T("No member listings yet.","ابھی کسی ممبر کی چیز فروخت کے لیے نہیں۔")));
 }
 drawMarket(market.available);if(api.watchMemberMarket&&panel.isConnected)memberMarketStop=api.watchMemberMarket(p.uid,drawMarket,()=>{if(panel.isConnected)status.textContent=T("Live market disconnected. Reopen online.","لائیو مارکیٹ منقطع۔ دوبارہ کھولیں۔");});
 return;
 }
 const listings=new Map(market.own.map(x=>[x.item,x]));
 const owned=new Map(items.map(x=>[String(x.id),x]));
 const keys=[...new Set([...GEM_TYPES.map(x=>x.id),...owned.keys(),...listings.keys()])];
 for(const key of keys){
  const x=owned.get(key)||itemMap.get(key);if(!x)continue;
  const saved=listings.get(key),reserved=x.gem?Number(decor?.left===x.gem)+Number(decor?.right===x.gem):0;
  const count=x.gem?Math.max(0,(wallet?.[x.gem]??0)-reserved):owned.has(key)?1:0;
  const canSell=x.gem?count>0:owned.has(key)&&equipped?.id!==x.id;
  const tile=node("article",undefined,"royal-tile royal-market-tile royal-market-sell-row");tile.dataset.royalMemberListing=key;
  const identity=node("div",undefined,"royal-market-identity");identity.append(artwork(x),node("strong",x.gem?gemName(x):x.name),node("small",T("Available: ","دستیاب: ")+fmt(count)+(reserved?T(" · On profile: "," · پروفائل پر: ")+reserved:"")));tile.append(identity);
  const qty=node("input");qty.type="number";qty.inputMode="numeric";qty.min="1";qty.max=String(Math.max(1,Math.min(1000000000,count)));qty.step="1";qty.value=String(count?Math.min(count,saved?.quantity>0?saved.quantity:1):0);qty.dataset.royalMarketQuantity="";qty.setAttribute("aria-label",T("Quantity to sell","فروخت کی تعداد"));qty.readOnly=!x.gem;
  const quantityBox=node("label",undefined,"royal-market-field"),qtyRow=node("div",undefined,"royal-market-quantity-row");quantityBox.append(node("small",T("Quantity","تعداد")),qtyRow);qtyRow.append(qty);
  if(x.gem){const all=button(T("All","تمام"),()=>{qty.value=String(Math.min(count,1000000000));update();});all.disabled=count<1;all.dataset.royalMarketAll="";qtyRow.append(all);}
  tile.append(quantityBox);
  let currency=saved?.currency??(x.gem?"rs":x.paidWd?"wd":x.paidUnit??x.unit?.toLowerCase()??"wd");
  const price=node("input");price.type="number";price.inputMode="numeric";price.min="1";price.max="1000000000";price.step="1";price.value=saved?.price??(x.paidWd??x.paidPrice??x.price??1);price.dataset.royalMarketPrice="";price.setAttribute("aria-label",T("Rate per item","فی آئٹم ریٹ"));const priceBox=node("label",undefined,"royal-market-field");priceBox.append(node("small",T("Rate per item","فی آئٹم ریٹ")),price);
  const units=node("select");units.dataset.royalMarketCurrencySelect="";units.setAttribute("aria-label",T("Currency","کرنسی"));
  for(const unit of api.SHOP_CURRENCIES??["rs","wd","gs","rr"]){const o=node("option",unitLabel(unit));o.value=unit;units.append(o);}units.value=currency;units.addEventListener("change",()=>{currency=units.value;update();});priceBox.append(units);
  const msg=node("small",saved?.active?T("● Live · remaining: ","● فروخت جاری · باقی: ")+fmt(saved.quantity??1):T("Not listed","فروخت پر نہیں"),saved?.active?"royal-live":"royal-muted");const totalPrice=node("small","","royal-market-stock");
  const publish=button(saved?.active?T("Update listing","فروخت اپڈیٹ"):T("Sell","فروخت پر لگائیں"),()=>act(()=>api.saveMemberListing(p.uid,key,Number(price.value),currency,true,Number(qty.value))));
  publish.dataset.royalMemberPublish="";
  const withdraw=button(T("Not sell","فروخت بند"),()=>act(()=>api.saveMemberListing(p.uid,key,saved.price,saved.currency,false,saved.quantity??1)));withdraw.dataset.royalMemberWithdraw="";
  function update(){const quantity=Number(qty.value),rate=Number(price.value),validQty=Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=Math.min(count,1000000000),validRate=Number.isSafeInteger(rate)&&rate>=1&&rate<=1000000000;publish.disabled=!canSell||!validQty||!validRate;totalPrice.textContent=validQty&&validRate?T("Total: ","کل: ")+(BigInt(quantity)*BigInt(rate)).toLocaleString("en-US")+" "+unitLabel(currency):"—";}
  price.addEventListener("input",update);qty.addEventListener("input",update);withdraw.disabled=!saved?.active;
  const actions=node("div",undefined,"royal-market-sell-actions");actions.append(publish,withdraw);
  const footer=node("div",undefined,"royal-market-sell-footer");footer.append(totalPrice,msg);if(!canSell)footer.append(node("small",T("No available stock","دستیاب اسٹاک نہیں"),"royal-muted"));
  tile.append(priceBox,actions,footer);grid.append(tile);update();
 }
 }catch{if(panel.isConnected)status.textContent=T("Member shop unavailable. Reopen online.","ممبر شاپ دستیاب نہیں۔ آن لائن دوبارہ کھولیں۔");}
}
async function showGifts(body,p){
 const status=node("p",T("Loading Gift Centre…","گفٹ سینٹر کھل رہا ہے…"),"royal-muted");body.append(status);
 try{
 const api=await import("./royal-wallet.js?v=32");
 const [wallet,settings,history,members]=await Promise.all([api.readWallet(p.uid),api.giftSettings(),api.giftHistory(p.uid),api.giftRecipients(p.uid)]);if(!body.isConnected)return;
 body.replaceChildren();body.append(node("h3","🎁 "+T("Royal Gift Centre","رائل گفٹ سینٹر")));
 const idFor=uid=>{const x=members.find(m=>m.uid===uid),known=users.find(m=>m.uid===uid);return x?(known&&memberIdentityText(known.id)!=="—"?memberIdentityText(known.id):x.label):T("Member","ممبر");};
 const select=(opts)=>{const a=node("select");a.className="royal-button";for(const [k,v] of opts){const o=node("option",v);o.value=k;a.append(o);}return a;};
 const receiver=select([["",""],...members.map(x=>[x.uid,idFor(x.uid)])]),mode=select([["transfer",T("From my wallet","میرے والٹ سے")],...(p.isOwner?[["grant",T("Owner special gift","اونر خصوصی گفٹ")]]:[])]),currency=select(api.CURRENCIES.map(c=>[c.code,c.symbol+" "+c.name]));
 receiver.value="";receiver.options[0].disabled=true;receiver.setAttribute("aria-label",T("Select recipient ID","ممبر آئی ڈی منتخب کریں"));
 const qty=node("input");qty.type="number";qty.min="1";qty.max="1000000000";qty.step="1";qty.value="1";qty.className="royal-button";
 const detail=node("p","","royal-muted"),msg=node("p","","royal-muted");
 let sending=false;
 const send=button(T("Send gift","گفٹ بھیجیں"),async()=>{if(sending||!receiver.value||send.disabled)return;if(!window.confirm(T("Confirm gift to ","گفٹ کی تصدیق: ")+idFor(receiver.value)+" — "+qty.value+" "+unitLabel(currency.value)))return;sending=true;send.disabled=true;try{await api.sendGift(p.uid,receiver.value,currency.value,Number(qty.value),mode.value);if(body.isConnected)render();}catch(e){console.warn("Gift send",e.code||e.message);msg.textContent=T("Gift failed: ","گفٹ ناکام: ")+(e.code||e.message||"Error");}finally{sending=false;preview();}});
 function preview(){const n=Number(qty.value),u=currency.value,grant=mode.value==="grant",enabled=grant?settings.ownerEnabled:settings.memberEnabled;detail.textContent=T("Virtual gift: ","ورچوئل تحفہ: ")+(Number.isSafeInteger(n)&&n>0?n:0).toLocaleString("en-US")+" "+unitLabel(u)+" · "+T("Your balance: ","آپ کا بیلنس: ")+(wallet?.[u]??0).toLocaleString("en-US");send.disabled=sending||!receiver.value||!enabled||!Number.isSafeInteger(n)||n<1||n>1000000000||(!grant&&(!wallet||wallet[u]<n));}
 for(const x of [receiver,mode,currency,qty]){x.addEventListener("input",preview);x.addEventListener("change",preview);}
 body.append(node("small",T("Select a recipient ID","ممبر آئی ڈی منتخب کریں"),"royal-muted"),receiver,mode,currency,qty,detail,send,msg);preview();
 body.append(node("h3",T("Gift History","تحائف کی ہسٹری")));for(const g of history){const x=node("div",undefined,"royal-mission");x.append(node("strong",(g.to===p.uid?T("Received","موصول"):T("Sent","بھیجا"))+" · "+g.amount.toLocaleString("en-US")+" "+unitLabel(g.unit)),node("small",idFor(g.to===p.uid?g.from:g.to)+" · "+(g.mode==="grant"?T("Owner gift","اونر گفٹ"):T("Wallet transfer","والٹ ٹرانسفر"))));body.append(x);}
 }catch(e){if(body.isConnected)status.textContent=T("Gift Centre unavailable. Try online.","گفٹ سینٹر دستیاب نہیں۔ آن لائن دوبارہ کوشش کریں۔");}
}
async function showOwnerSettings(body,p){
 if(!p.isOwner||currentUser()?.uid!==p.uid)return;
 body.append(node("h3",T("Owner Settings","اونر سیٹنگ")),node("small",T("Manage generation earnings, shop prices and gifts.","جنریشن ارننگ، شاپ ریٹ اور گفٹ سیٹنگز"),"royal-muted"));
 const msg=node("p","","royal-muted");body.append(msg);
 try{const api=await import("./royal-wallet.js?v=32"),[settings,firstRate]=await Promise.all([api.giftSettings(),api.readGenerationRateStatus()]);if(!body.isConnected)return;
 const generationPanel=node("section",undefined,"royal-price-panel royal-generation-compact"),rate=node("input"),preview=node("div",undefined,"royal-generation-row"),rateMessage=node("small","","royal-muted");
 generationPanel.dataset.royalGenerationSettings="";
 generationPanel.title=T("Each next generation decreases by 10 percentage points, minimum 10%. Own group recitations stay at 100%; previously credited earnings stay unchanged.","ہر اگلی جنریشن کا فیصد 10 پوائنٹ کم، کم از کم 10%۔ اپنی گروپ تسبیح 100% اور پہلے جمع شدہ ارننگ برقرار رہے گی۔");
 rate.type="number";rate.min="10";rate.max="100";rate.step="1";rate.inputMode="numeric";rate.value=String(firstRate.firstPercent);rate.dataset.royalFirstRate="";rate.setAttribute("aria-label",T("First generation percentage","پہلی جنریشن کا فیصد"));
 preview.dir="ltr";
 const firstTile=node("div",undefined,"royal-generation-cell royal-generation-first");firstTile.dataset.royalRate="1";firstTile.append(node("small","G1 %"),rate);preview.append(firstTile);
 const values=[];
 for(let depth=2;depth<=10;depth++){const tile=node("div",undefined,"royal-generation-cell"),value=node("strong","—");tile.dataset.royalRate=String(depth);tile.title=T("Generation ","جنریشن ")+depth+(depth===10?"+":"");tile.append(node("small","G"+depth+(depth===10?"+":"")),value);preview.append(tile);values.push(value);}
 let frozen=false,saving=false,confirmed=firstRate;
 const generationLight=earningLight("generation");
 const saveRate=button("Freeze",async()=>{
  if(saving)return;
  if(frozen){frozen=false;rate.readOnly=false;saveRate.textContent="Freeze";drawRates();rate.focus();return;}
  const n=Number(rate.value);if(!Number.isInteger(n)||n<10||n>100)return;
  saving=true;saveRate.disabled=true;rate.readOnly=true;setEarningLight(generationLight,"checking",false);
  try{confirmed=await api.saveGenerationRate(p.uid,n);frozen=true;saveRate.textContent="Unfreeze";rateMessage.textContent=T("Saved and verified","محفوظ اور تصدیق شدہ");setEarningLight(generationLight,"active",true);}catch{rate.readOnly=false;rateMessage.textContent=T("Not confirmed. Try online.","تصدیق نہیں ہوئی۔ دوبارہ کوشش کریں۔");setEarningLight(generationLight,"error",false);}
  finally{saving=false;saveRate.disabled=false;}
 });saveRate.dataset.royalSaveRate="";
 function drawRates(){const n=Number(rate.value),valid=Number.isInteger(n)&&n>=10&&n<=100;saveRate.disabled=saving||(!frozen&&!valid);rateMessage.textContent=valid?"":T("Enter 10–100%.","10 سے 100% درج کریں۔");values.forEach((el,i)=>{el.textContent=valid?api.generationRate(i+2,n)+"%":"—";});setEarningLight(generationLight,valid&&n===confirmed.firstPercent?"active":"dirty",valid&&n===confirmed.firstPercent&&confirmed.saved);}
 rate.addEventListener("input",drawRates);
 const generationHeading=node("div",undefined,"royal-earning-heading");generationHeading.append(node("h3",T("Generation Earning Settings","جنریشن ارننگ سیٹنگز")),generationLight);generationPanel.append(generationHeading,preview,saveRate,rateMessage);body.append(generationPanel);drawRates();
 const groupPanel=node("section",undefined,"royal-price-panel royal-group-rate-panel");
 groupPanel.append(node("h3",T("Group Wazaif Earning Rates","گروپ وظائف ارننگ ریٹ")));
 const groupList=node("div",undefined,"royal-group-rate-list");groupPanel.append(groupList);body.append(groupPanel);
 const loadGroupRates=async()=>{
  try{
   const groups=await api.readGroupRateSettings();if(!groupPanel.isConnected)return;
   groupList.replaceChildren();
   for(const g of groups){
    const row=node("div",undefined,"royal-group-rate-row"),name=node("div",undefined,"royal-group-rate-name"),count=node("input"),rupees=node("input"),message=node("small","","royal-muted");
    row.dataset.royalGroupRate=g.id;const light=earningLight("group");name.append(node("strong",g.id),node("small",g.title||T("Group Wazifa","گروپ وظیفہ")),light);
    const field=(label,el,val,min,max,key)=>{const box=node("label",undefined,"royal-group-rate-field");el.type="number";el.inputMode="numeric";el.min=String(min);el.max=String(max);el.step="1";el.value=String(val);el.dataset[key]="";el.setAttribute("aria-label",g.id+" "+label);box.append(node("small",label),el);return box;};
    const countBox=field(T("Count","تعداد"),count,g.count,1,1000000000,"royalGroupCount"),rupeeBox=field("RS",rupees,g.rupees,0,1000000,"royalGroupRupees");
    let frozen=false,saving=false,confirmed=g;
    const updateLight=()=>{const matches=valid()&&Number(count.value)===confirmed.count&&Number(rupees.value)===confirmed.rupees;setEarningLight(light,!matches?"dirty":confirmed.active?"active":confirmed.supported?"inactive":"unsupported",matches&&confirmed.saved);};
    const save=button("Freeze",async()=>{
     if(saving)return;
     if(frozen){frozen=false;count.readOnly=rupees.readOnly=false;save.textContent="Freeze";message.textContent="";count.focus();return;}
     if(!valid())return;
     saving=true;save.disabled=true;count.readOnly=rupees.readOnly=true;setEarningLight(light,"checking",false);
     try{confirmed=await api.saveGroupRate(p.uid,g.id,Number(count.value),Number(rupees.value));frozen=true;save.textContent="Unfreeze";message.textContent=T("Saved and verified","محفوظ اور تصدیق شدہ");updateLight();}
     catch(e){count.readOnly=rupees.readOnly=false;message.textContent=T("Not confirmed. Try online.","تصدیق نہیں ہوئی۔ دوبارہ کوشش کریں۔");setEarningLight(light,"error",false);}
     finally{saving=false;save.disabled=false;}
    });save.dataset.royalGroupSave="";
    function valid(){return count.value!==""&&rupees.value!==""&&Number.isSafeInteger(Number(count.value))&&Number(count.value)>=1&&Number(count.value)<=1000000000&&Number.isSafeInteger(Number(rupees.value))&&Number(rupees.value)>=0&&Number(rupees.value)<=1000000;}
    for(const el of [count,rupees])el.addEventListener("input",()=>{save.disabled=!valid()||saving;message.textContent=valid()?"":T("Enter a valid count and RS.","صحیح تعداد اور روپے درج کریں۔");updateLight();});
    row.append(name,countBox,rupeeBox,save,message);groupList.append(row);updateLight();
   }
  }catch(e){if(groupPanel.isConnected)groupList.textContent=T("Rates unavailable. Reopen settings online.","ریٹ دستیاب نہیں۔ آن لائن سیٹنگ دوبارہ کھولیں۔");}
 };
 void loadGroupRates();
 const gemPanel=node("section",undefined,"royal-price-panel royal-gem-rate-panel");body.append(gemPanel);void showGemRates(gemPanel,p,api);
 const achievementPanel=node("section",undefined,"royal-price-panel royal-achievement-settings");body.append(achievementPanel);void showAchievementSettings(achievementPanel,p,api);
 const pricePanel=node("section",undefined,"royal-price-panel");
 const shopManager=button(T("🛍️ My Shop — manage prices & sales","🛍️ میری شاپ — قیمت و فروخت سیٹنگ"),()=>{tab="shop-manager";render();dialog?.scrollIntoView?.({block:"start"});});shopManager.dataset.royalShopManager="";
 pricePanel.append(shopManager);body.append(pricePanel);
 if(p.isOwner){const panel=node("div",undefined,"royal-mission");panel.append(node("strong",T("Owner Gift Settings","اونر گفٹ سیٹنگ")));const boxes={};for(const [k,label] of [["ownerEnabled",T("Owner grants","اونر خصوصی تحائف")],["memberEnabled",T("Member transfers","ممبر تحائف")]]){const l=node("label"),i=node("input");i.type="checkbox";i.checked=settings[k];boxes[k]=i;l.append(i,document.createTextNode(" "+label));panel.append(l);}panel.append(button(T("Save settings","سیٹنگ محفوظ کریں"),async()=>{try{await api.saveGiftSettings(p.uid,Object.fromEntries(Object.entries(boxes).map(([k,x])=>[k,x.checked])));if(body.isConnected)render();}catch(e){msg.textContent=T("Settings failed","سیٹنگ محفوظ نہیں ہوئی");}}));body.append(panel);}
 }catch{if(body.isConnected)msg.textContent=T("Settings unavailable. Connect online.","سیٹنگز دستیاب نہیں۔ انٹرنیٹ سے منسلک ہوں۔");}
}
async function showAchievementSettings(panel,p,api){
 panel.dataset.royalAchievementSettings="";
 panel.append(node("h3",T("Achievement Tasbeeh Settings","اچیومنٹ تسبیح سیٹنگ")),node("small",T("Edit titles and rewards; add categories or copy/add/delete rows. Save all changes.","عنوان اور انعام ایڈٹ کریں، نئی کیٹیگری بنائیں، یا قطار کاپی، شامل اور حذف کریں۔ آخر میں محفوظ کریں۔"),"royal-muted"));
 const status=node("small",T("Loading…","لوڈ ہو رہا ہے…"),"royal-muted");panel.append(status);
 try{
 const [cat,config,wallet]=await Promise.all([import("./royal-catalog.js?v=3"),api.readAchievementEditor(),api.readWallet(p.uid)]);
 if(!panel.isConnected)return;
 let categories=withPrayerRows(config.layout??defaultAchievementLayout(cat,config.rewards),config.prayerRewards,config.rewards[100]??1000),revision=config.revision,selected=categories.find(c=>c.id==="Daily")?.id??categories[0]?.id,saving=false,dirty=false;
 status.textContent="";
 const tabsHost=node("div"),list=node("div",undefined,"royal-achievement-rate-list");
 const addCat=button(T("+ New Category","+ نئی کیٹیگری"),()=>{if(saving||categories.length>=32)return;const c={id:newEditorId("cat"),name:"New Category",nameUr:"نئی کیٹیگری",rows:[]};categories.push(c);selected=c.id;markDirty();draw();list.querySelector("[data-royal-category-name]")?.focus();});addCat.dataset.royalAchievementAddCategory="";
 const save=button(T("Save changes","تبدیلیاں محفوظ کریں"),async()=>{
  if(saving||!valid())return;saving=true;update();status.textContent=T("Saving…","محفوظ ہو رہا ہے…");
  try{const saved=await api.saveAchievementEditor(p.uid,categories,revision);categories=withPrayerRows(saved.layout,saved.prayerRewards??categories.find(c=>c.id==="Daily").rows.filter(m=>prayerId(m.id)).map(m=>m.reward),saved.rewards[100]??1000);revision=saved.revision;dirty=false;status.textContent=T("✓ Saved and verified","✓ محفوظ اور تصدیق شدہ");status.className="royal-live";void syncOwnerHistory(p.uid,true);}
  catch(e){status.textContent=T("Not confirmed. If changed elsewhere, reopen settings.","تصدیق نہیں ہوئی۔ اگر دوسری جگہ تبدیلی ہوئی ہے تو سیٹنگ دوبارہ کھولیں۔");status.className="royal-muted";}
  finally{saving=false;draw();}
 });save.dataset.royalAchievementSave="";
 panel.append(tabsHost,addCat,list,save,node("small",T("Daily prayer rewards are cumulative (100, 200, 300, 400, 500 by default); only the difference is paid at each level, resetting daily. Direct member reward (row 101) is per registered member. Saved daily, weekly, monthly, annual, lifetime and group records are matched to configured rewards; unsupported categories remain previews.","روزانہ نماز کا انعام مجموعی ہے (100، 200، 300، 400، 500)؛ ہر درجے پر صرف فرق ملتا ہے، ہر روز دوبارہ۔ قطار 101 کا انعام ہر براہ راست ممبر کا ہے۔ روزانہ، ہفتہ وار، ماہانہ، سالانہ اور مجموعی محفوظ ریکارڈ سے انعام ملتے ہیں؛ غیر تصدیق شدہ کیٹیگری پیش نظارہ ہیں۔"),"royal-muted"));
 const totalRows=()=>categories.reduce((n,c)=>n+c.rows.length,0);
 function valid(){const rates=categories.find(c=>c.id==="Daily")?.rows.filter(m=>prayerId(m.id)).map(m=>m.reward)??[];return rates.length===5&&rates.every((n,i)=>i===0||n>=rates[i-1])&&categories.length>0&&categories.every(c=>c.name.trim()&&c.nameUr.trim()&&c.rows.every(m=>m.title.trim()&&Number.isSafeInteger(m.target)&&m.target>=1&&m.target<=1000000000000&&Number.isSafeInteger(m.reward)&&m.reward>=0&&m.reward<=1000000000));}
 function markDirty(){dirty=true;status.textContent="";status.className="royal-muted";}
 function update(){save.disabled=saving||!valid();save.textContent=!dirty&&revision>0?T("✓ Saved","✓ محفوظ"):T("Save changes","تبدیلیاں محفوظ کریں");addCat.disabled=saving||categories.length>=32;for(const b of tabsHost.querySelectorAll("button"))b.disabled=saving;for(const el of list.querySelectorAll("input,textarea,button"))el.disabled=saving||el.dataset.fixed==="true"||(el.hasAttribute("data-royal-achievement-add-row")&&totalRows()>=300);}
 function addRow(c,index){if(saving||totalRows()>=300)return;if(c.id==="Members")return;const prior=c.rows[index];c.rows.splice(index+1,0,{id:newEditorId("row"),title:prior?.title??T("New achievement","نیا اچیومنٹ"),target:prior?.target??100,reward:prior?.reward??0});markDirty();draw();}
 function draw(){
  tabsHost.replaceChildren();missionTabs(tabsHost,selected,key=>{selected=key;draw();},categories);
  list.replaceChildren();const c=categories.find(x=>x.id===selected);if(!c){update();return;}
  const name=node("input");name.type="text";name.maxLength=60;name.value=T(c.name,c.nameUr);name.dataset.royalCategoryName="";name.setAttribute("aria-label",T("Category name","کیٹیگری کا نام"));
  const rename=node("label",undefined,"royal-achievement-category-name");rename.append(node("small",T("Category name","کیٹیگری کا نام")),name);list.append(rename);
  name.addEventListener("input",()=>{c.name=c.nameUr=name.value;const tabButton=[...tabsHost.querySelectorAll("[data-royal-mission-category]")].find(b=>b.dataset.royalMissionCategory===c.id);if(tabButton)tabButton.textContent=name.value;markDirty();update();});
  const headers=node("div",undefined,"royal-achievement-edit-head");headers.append(node("small",T("Achievement title","اچیومنٹ کا عنوان")),node("small",T("Target","ہدف")),node("small","📿 TS"),node("small",T("Actions","آپشن")));list.append(headers);
  for(const [index,m] of c.rows.entries()){
   const row=node("div",undefined,"royal-achievement-edit-row");row.dataset.royalAchievementRow=String(m.id);
   const title=node("textarea");title.rows=2;title.maxLength=200;title.value=m.title;title.dataset.royalAchievementTitle=String(m.id);title.setAttribute("aria-label",T("Achievement title","اچیومنٹ کا عنوان"));title.addEventListener("input",()=>{m.title=title.value;markDirty();update();});
   const target=node("input");target.type="number";target.min="1";target.max="1000000000000";target.step="1";target.inputMode="numeric";target.value=String(m.target);target.dataset.royalAchievementTarget=String(m.id);target.setAttribute("aria-label",T("Target count","ہدف کی تعداد"));if(prayerId(m.id)){target.dataset.fixed="true";title.dataset.fixed="true";}else if(m.id===101){target.dataset.fixed="true";target.title=T("Each direct member","ہر براہ راست ممبر");}else if(typeof m.id==="number"&&m.id>=51&&m.id<=56){target.dataset.fixed="true";target.title=T("Verified lifetime target is fixed","تصدیق شدہ Lifetime ہدف مقرر ہے");}target.addEventListener("input",()=>{m.target=target.value===""?NaN:Number(target.value);markDirty();update();});
   const reward=node("input");reward.type="number";reward.min="0";reward.max="1000000000";reward.step="1";reward.inputMode="numeric";reward.value=String(m.reward);reward.dataset.royalAchievementReward=String(m.id);reward.setAttribute("aria-label",m.title+" TS");reward.addEventListener("input",()=>{m.reward=reward.value===""?NaN:Number(reward.value);markDirty();update();});
   const actions=node("div",undefined,"royal-achievement-actions"),copy=button("+",()=>addRow(c,index)),remove=button("×",()=>{if(saving)return;c.rows.splice(index,1);markDirty();draw();});copy.dataset.royalAchievementAddRow="";copy.setAttribute("aria-label",T("Copy this row below","یہ قطار نیچے کاپی کریں"));remove.dataset.royalAchievementDeleteRow="";remove.setAttribute("aria-label",T("Delete row","قطار حذف کریں"));if(prayerId(m.id)||m.id===101){copy.dataset.fixed="true";remove.dataset.fixed="true";}actions.append(copy,remove);row.append(title,target,reward,actions);list.append(row);
  }
  const add=button(T("+ Add Row (copy previous)","+ نئی قطار — پچھلی کاپی"),()=>addRow(c,c.rows.length-1));add.dataset.royalAchievementAddRow="";list.append(add);update();
 }draw();
 if(api.legacyRewardReversible(wallet)){
  const revert=button(T("Return mistaken 100 TS","غلط 100 تسبیح واپس کریں"),async()=>{
   if(!window.confirm(T("Return the original 100 TS from your first legacy milestone? Other balances remain unchanged.","پہلے پرانے انعام کے 100 تسبیح واپس کریں؟ باقی بیلنس تبدیل نہیں ہوگا۔")))return;
   revert.disabled=true;try{await api.reverseLegacyFirstReward(p.uid);if(panel.isConnected)render();}catch{status.textContent=T("Return not confirmed. Balance unchanged or already corrected.","واپسی کی تصدیق نہیں ہوئی۔ بیلنس تبدیل نہیں ہوا یا پہلے ہی درست ہے۔");revert.disabled=false;}
  });revert.dataset.royalReverseLegacyReward="";panel.append(revert);
 }
 }catch{status.textContent=T("Achievement settings unavailable. Reopen online.","اچیومنٹ سیٹنگ دستیاب نہیں۔ آن لائن دوبارہ کھولیں۔");}
}
async function showGemRates(panel,p,api,selling=false){
 panel.dataset.royalGemRates="";
 panel.append(node("h3",selling?T("Sell Tasbeeh & Sacred Collectibles","تسبیح اور مقدس تحائف فروخت کریں"):T("Tasbeeh & Sacred Collectible Rates","تسبیح اور مقدس تحائف کے ریٹ")),node("small",T("The saved effective price is the wallet RS rate; the currency selector is for the shop only.","محفوظ مؤثر ریٹ والٹ میں RS ہوگا؛ کرنسی کا انتخاب صرف شاپ کے لیے ہے"),"royal-muted"));
 const list=node("div",undefined,"royal-gem-rate-list");panel.append(list);
 list.textContent=T("Loading rates…","ریٹ لوڈ ہو رہے ہیں…");
 try{
  const listings=await api.readShopListings();if(!panel.isConnected)return;list.replaceChildren();
  for(const gem of GEM_TYPES){const {gem:unit,name:en,ur}=gem;
   let d=listings["gem-"+unit]??{listPrice:api.defaultGemPrice(unit),discount:0,active:api.defaultGemPrice(unit)>0,currency:"rs",price:api.defaultGemPrice(unit)},saved=!!listings["gem-"+unit],saving=false;
   const row=node("div",undefined,"royal-gem-rate-row"),name=node("div",undefined,"royal-gem-rate-name"),price=node("input"),currency=node("select"),status=node("small","","royal-muted"),msg=node("small","","royal-muted");
   row.dataset.royalGemRate=unit;name.className="royal-gem-rate-name "+unit;name.append(artwork(gem),node("strong",gemName(gem)));
   price.type="number";price.min="1";price.max="1000000000";price.step="1";price.inputMode="numeric";price.value=d.listPrice?String(d.listPrice):"";price.placeholder=T("Set rate","ریٹ مقرر کریں");price.dataset.royalGemPrice="";price.setAttribute("aria-label",en+" "+T("price rate","ریٹ"));
   for(const code of ["rs","wd","gs","rr"]){const option=node("option",unitLabel(code));option.value=code;currency.append(option);}currency.value=d.currency;currency.dataset.royalGemCurrency="";currency.setAttribute("aria-label",en+" "+T("currency","کرنسی"));
   const valid=()=>price.value!==""&&Number.isSafeInteger(Number(price.value))&&Number(price.value)>=1&&Number(price.value)<=1000000000;
   const save=button(T("Save","محفوظ"),async()=>{
    if(saving||!valid())return;saving=true;update();msg.textContent=T("Saving…","محفوظ ہو رہا ہے…");
    try{d=await api.saveGemRate(p.uid,unit,Number(price.value),currency.value);saved=true;msg.textContent="";}
    catch{saved=false;msg.textContent=T("Not confirmed. Try online.","تصدیق نہیں ہوئی۔ دوبارہ آن لائن کوشش کریں۔");}
    finally{saving=false;update();}
   });save.dataset.royalGemRateSave="";
   const sell=button(T("Sell","فروخت"),()=>publish(true)),withdraw=button(T("Not Sell","فروخت بند"),()=>publish(false));sell.dataset.royalGemPublish="";withdraw.dataset.royalGemWithdraw="";
   async function publish(active){
    if(saving||!valid())return;saving=true;update();msg.textContent=T("Saving…","محفوظ ہو رہا ہے…");
    try{const next=await api.saveShopListing(p.uid,gem.id,Number(price.value),d.discount,active,currency.value,active);if(next.listPrice!==Number(price.value)||next.currency!==currency.value||next.active!==active)throw Error("Sale status not confirmed");d=next;saved=true;msg.textContent="";}
    catch{saved=false;msg.textContent=T("Not confirmed. Try online.","تصدیق نہیں ہوئی۔ دوبارہ آن لائن کوشش کریں۔");}
    finally{saving=false;update();}
   }

   function update(){
    save.disabled=sell.disabled=withdraw.disabled=saving||!valid();price.disabled=currency.disabled=saving;
    const matches=valid()&&Number(price.value)===d.listPrice&&currency.value===d.currency;
    status.textContent=(saved&&matches?"✓ "+T("Saved","محفوظ")+" · ":"")+(d.active?T("● On sale","● فروخت جاری"):T("○ Not on sale","○ فروخت بند"))+(d.discount&&valid()?" · "+T("Sale price: ","فروخت قیمت: ")+api.discountedPrice(Number(price.value),d.discount).toLocaleString("en-US")+" "+unitLabel(currency.value):"");
    status.className=saved&&matches?"royal-live":"royal-muted";
   }
   for(const el of [price,currency])el.addEventListener("input",()=>{msg.textContent="";update();});
   row.append(name,price,currency,save);if(selling){const actions=node("div",undefined,"royal-gem-publish-actions");actions.append(sell,withdraw);row.append(actions);}row.append(status,msg);list.append(row);update();
  }
 }catch{if(panel.isConnected)list.textContent=T("Rates unavailable. Reopen online.","ریٹ دستیاب نہیں۔ آن لائن دوبارہ کھولیں۔");}
}
async function showShopManager(body,p){
 if(!p.isOwner||p.uid!==currentUser()?.uid)return;
 body.append(node("h3",T("My Shop — Owner Manager","میری شاپ — اونر مینیجر")),button(T("← Owner settings","← اونر سیٹنگ"),()=>{tab="settings";render();}));
 const status=node("p",T("Loading all shop icons…","تمام شاپ آئیکن لوڈ ہو رہے ہیں…"),"royal-muted");body.append(status);
 try{
  const api=await import("./royal-wallet.js?v=32"),cat=await import("./royal-catalog.js?v=3"),listings=await api.readShopListings();if(!body.isConnected)return;
  const gems=GEM_TYPES;
  const products=[...gems,...cat.SHOP],base=x=>x.gem?api.defaultGemPrice(x.gem):api.defaultItemPrice(x),listing=x=>listings[String(x.id)]??{listPrice:base(x),price:base(x),discount:0,active:base(x)>0,currency:x.gem?"rs":"wd",publishedAt:0};
  status.remove();
  const search=node("input");search.type="search";search.placeholder=T("Search shop icons","شاپ آئیکن تلاش کریں");search.setAttribute("aria-label",search.placeholder);
  const filter=node("select");filter.setAttribute("aria-label",T("Shop category","شاپ کیٹیگری"));for(const k of ["All","Gems",...new Set(cat.SHOP.map(x=>x.category))]){const o=node("option",k==="All"?T("All icons","تمام آئیکن"):k);o.value=k;filter.append(o);}
  const tools=node("div",undefined,"royal-manager-tools");tools.append(search,filter);body.append(tools);
  const overlay=node("div",undefined,"royal-manager-overlay"),editor=node("section",undefined,"royal-price-panel royal-manager-editor"),grid=node("div",undefined,"royal-grid royal-shop-grid royal-manager-grid");overlay.hidden=true;overlay.append(editor);editor.setAttribute("role","dialog");editor.setAttribute("aria-modal","true");body.append(grid,overlay);
  let current=null,saving=false;
  function dismiss(){if(saving)return;current=null;overlay.hidden=true;draw();}
  overlay.addEventListener("click",e=>{if(e.target===overlay)dismiss();});overlay.addEventListener("keydown",e=>{if(e.key==="Escape"){e.stopPropagation();dismiss();}});
  function draw(){grid.replaceChildren();const term=search.value.trim().toLowerCase();
   for(const x of [...products].sort((a,b)=>(listing(b).active?listing(b).publishedAt||0:0)-(listing(a).active?listing(a).publishedAt||0:0))){if(filter.value!=="All"&&x.category!==filter.value||term&&!((x.name+" "+x.id+" "+x.category).toLowerCase().includes(term)))continue;const d=listing(x),tile=button("",()=>selectItem(x),"royal-tile royal-manager-tile");tile.dataset.royalManageItem=String(x.id);tile.setAttribute("aria-pressed",String(current?.id===x.id));tile.append(artwork(x),node("strong",x.gem?gemName(x):x.name),node("small",d.price>0?d.price.toLocaleString("en-US")+" "+unitLabel(d.currency):T("Set price","قیمت مقرر کریں")),node("small",d.active&&d.price>0?T("● Live","● لائیو"):T("○ Draft","○ غیر شائع"),d.active&&d.price>0?"royal-live":"royal-draft"));if(d.discount)tile.append(node("span","-"+d.discount+"%","royal-discount"));grid.append(tile);}
  }
  function selectItem(x){if(saving)return;current=x;overlay.hidden=false;editor.replaceChildren();const d=listing(x),head=node("div",undefined,"royal-manager-heading");let currency=d.currency;
   const closeBtn=button("×",dismiss);closeBtn.setAttribute("aria-label",T("Close","بند کریں"));head.append(artwork(x),node("strong",x.gem?gemName(x):x.name),closeBtn);editor.append(head);
   const controls=node("div",undefined,"royal-manager-currencies"),currencyButtons=[];
   const fields=node("div",undefined,"royal-manager-fields"),price=node("input"),discount=node("input"),preview=node("strong",""),message=node("small","","royal-muted");
   const priceLabel=node("small","");
   for(const [code,label] of [["rs","RS"],["wd","📿 TS"],["gs","🕋 KB"],["rr","🕌 RZ"]]){const b=button(label,()=>{if(saving)return;currency=code;update();});b.dataset.royalListingCurrency=code;b.setAttribute("aria-label",({rs:"RS virtual rupees",wd:"Golden Tasbeeh",gs:"Kaaba Sharif",rr:"Roza-e-Rasool ﷺ"})[code]);controls.append(b);currencyButtons.push(b);}
   editor.append(controls);
   function field(label,el,value,min,max,key){const l=node("label");el.type="number";el.inputMode="numeric";el.min=String(min);el.max=String(max);el.step="1";el.value=String(value||0);el.dataset[key]="";el.setAttribute("aria-label",label.textContent);l.append(label,el);return l;}
   fields.append(field(priceLabel,price,d.listPrice,1,1000000000,"royalListingPrice"),field(node("small",T("Discount %","ڈسکاؤنٹ %")),discount,d.discount,0,99,"royalListingDiscount"));editor.append(fields,preview);
   const actions=node("div",undefined,"royal-manager-actions royal-manager-three");
   const saveBtn=button(T("Save","محفوظ"),()=>save(d.active,false));saveBtn.dataset.royalListingSave="";
   const publish=button(T("Sell","Sell"),()=>save(true,true));publish.dataset.royalListingPublish="";
   const withdraw=button(T("Not Sell","Not Sell"),()=>save(false,false));withdraw.dataset.royalListingWithdraw="";
   actions.append(saveBtn,publish,withdraw);editor.append(actions,node("small",d.active&&d.price>0?T("● On sale","● فروخت جاری"):T("○ Not on sale","○ فروخت بند"),d.active&&d.price>0?"royal-live":"royal-draft"),message);
   function valid(){return price.value!==""&&discount.value!==""&&Number.isSafeInteger(Number(price.value))&&Number(price.value)>=1&&Number(price.value)<=1000000000&&Number.isInteger(Number(discount.value))&&Number(discount.value)>=0&&Number(discount.value)<=99;}
   function update(){const unit=unitLabel(currency);priceLabel.textContent=T("Rate","ریٹ")+" ("+unit+")";price.setAttribute("aria-label",priceLabel.textContent);currencyButtons.forEach(b=>{b.setAttribute("aria-pressed",String(b.dataset.royalListingCurrency===currency));b.disabled=saving;});saveBtn.disabled=publish.disabled=saving||!valid();withdraw.disabled=saving||(!valid()&&!d.active);closeBtn.disabled=saving;preview.textContent=valid()?T("Sale price: ","فروخت قیمت: ")+api.discountedPrice(Number(price.value),Number(discount.value)).toLocaleString("en-US")+" "+unit:"—";}
   async function save(active,promote){if(saving||active&&!valid()||!valid()&&!d.active)return;saving=true;price.disabled=discount.disabled=true;update();message.textContent=T("Saving…","محفوظ ہو رہا ہے…");
    try{const ok=valid(),saved=await api.saveShopListing(p.uid,String(x.id),ok?Number(price.value):d.listPrice,ok?Number(discount.value):d.discount,active,ok?currency:d.currency,promote);listings[String(x.id)]=saved;if(!body.isConnected)return;saving=false;selectItem(x);editor.append(node("small",promote?T("On sale · rate saved","فروخت جاری، ریٹ محفوظ"):active?T("Rate saved","ریٹ محفوظ"):T("Not on sale · rate saved","فروخت بند، ریٹ محفوظ"),"royal-live"));}
    catch(e){message.textContent=T("Not saved. Try online.","محفوظ نہیں ہوا۔ آن لائن دوبارہ کوشش کریں۔");}
    finally{saving=false;price.disabled=discount.disabled=false;update();}
   }
   price.addEventListener("input",update);discount.addEventListener("input",update);update();draw();closeBtn.focus();
  }
  search.addEventListener("input",draw);filter.addEventListener("change",draw);draw();
 }catch(e){if(body.isConnected)status.textContent=T("Shop unavailable. Try again online.","شاپ دستیاب نہیں۔ آن لائن دوبارہ کوشش کریں۔");}
}
function gemInventory(wallet){
 const grid=node("div",undefined,"royal-grid royal-gem-inventory");
 for(const g of GEM_TYPES){const tile=node("div",undefined,"royal-tile");tile.dataset.royalInventoryGem=g.gem;const value=node("strong",wallet?wallet[g.gem].toLocaleString("en-US"):"—");value.style.color=g.color;tile.append(artwork(g),value,node("small",gemName(g)));grid.append(tile);}
 return grid;
}
async function showWallet(body,uid){
 const active=()=>body.isConnected&&currentUser()?.uid===uid&&selectedUid===uid&&tab==="wallet";
 const status=node("p",T("Loading secure wallet…","محفوظ والٹ کھل رہا ہے…"),"royal-muted");body.append(status);
 try{
 const api=await import("./royal-wallet.js?v=32");if(!active())return;
 let [data,decor,prices]=await Promise.all([api.readWallet(uid),api.readProfileDecorations(uid),api.readShopListings()]);if(!active())return;
 let notice="",busy=false;
 function draw(){
 if(!active())return;body.replaceChildren();
 for(const value of dialog.querySelectorAll("[data-royal-balance]"))value.textContent=data?fmt(data[value.dataset.royalBalance]):"—";
 if(!data){const b=button(T("Activate wallet","والٹ فعال کریں"),async()=>{b.disabled=true;try{data=await api.initializeWallet(uid);draw();}catch{b.disabled=false;msg.textContent=T("Wallet unavailable. Try again online.","والٹ دستیاب نہیں۔ آن لائن دوبارہ کوشش کریں۔");}});const msg=node("p","","royal-muted");body.append(b,msg);return;}
 const panel=node("section",undefined,"royal-wallet-compact royal-redemption");body.append(panel);
 panel.append(node("h3",T("Convert to wallet RS","والٹ میں روپے بنائیں")),node("small",T("Convert directly to system RS at the owner's fixed rate. No buyer or market listing is needed.","اونر کے مقررہ ریٹ پر براہ راست سسٹم سے روپے حاصل کریں۔ کسی خریدار یا مارکیٹ کی ضرورت نہیں۔"),"royal-muted"));
 if(notice)panel.append(node("p",notice,"royal-redemption-success"));
 const heads=node("div",undefined,"royal-wallet-sale-row royal-wallet-sale-head");heads.append(node("small",T("Item / stock","تحفہ / تعداد")),node("small",T("Quantity","تعداد")),node("small",T("RS rate / total","ریٹ / کل RS")),node("small",T("Convert","تبدیل")));panel.append(heads);
 for(const gem of GEM_TYPES){
  const available=Math.max(0,data[gem.gem]-Number(decor.left===gem.gem)-Number(decor.right===gem.gem)),rate=api.redemptionRate(gem.gem,prices);
  const row=node("div",undefined,"royal-wallet-sale-row");row.dataset.royalWalletSale=gem.gem;
  const name=node("div",undefined,"royal-wallet-sale-name");name.append(artwork(gem),node("strong",gemName(gem)),node("small",fmt(available)));
  const qty=node("input");qty.type="number";qty.inputMode="numeric";qty.step="1";qty.min="1";qty.max=String(Math.min(1000000000,available));qty.value=available?"1":"0";qty.dataset.royalWalletSaleQuantity="";qty.setAttribute("aria-label",T("Convert quantity","تبدیلی کی تعداد"));
  const quantity=node("div",undefined,"royal-redeem-quantity");const all=button(T("All","تمام"),()=>{qty.value=String(Math.min(available,1000000000));update();});all.disabled=!available;all.dataset.royalWalletRedeemAll="";quantity.append(qty,all);
  const quote=node("div",undefined,"royal-redeem-quote"),rateText=node("small",rate?fmt(rate)+" RS":T("Rate not set","ریٹ مقرر نہیں")),total=node("strong","—");rateText.dataset.royalWalletSalePrice="";quote.append(rateText,total);
  const msg=node("small","","royal-muted");
  const convert=button(T("Convert","تبدیل کریں"),async()=>{
   if(busy||convert.disabled||!active())return;const n=Number(qty.value);busy=true;for(const b of panel.querySelectorAll("button"))b.disabled=true;
   try{data=await api.redeemCollectible(uid,gem.gem,n,rate);rsBonus=(data.rsBonusCents??0)*10+(data.rsBonusMilli??0);refreshRs();busy=false;notice=T("✓ Added to your wallet: ","✓ آپ کے والٹ میں شامل: ")+(BigInt(n)*BigInt(rate)).toLocaleString("en-US")+" RS";draw();}
   catch(error){busy=false;if(active()){msg.textContent=error.message==="Rate changed"?T("Owner rate changed. Reopen wallet for the new rate.","اونر کا ریٹ تبدیل ہوا ہے، نیا ریٹ دیکھنے کے لیے والٹ دوبارہ کھولیں۔"):error.message==="Insufficient available balance"?T("Insufficient available stock. Check wallet and profile.","دستیاب تعداد کم ہے۔ والٹ اور پروفائل چیک کریں۔"):T("Conversion not confirmed. Reopen wallet to check the latest balance.","تبدیلی کی تصدیق نہیں ہوئی۔ تازہ بیلنس کے لیے والٹ دوبارہ کھولیں۔");for(const b of panel.querySelectorAll("button"))b.disabled=false;for(const q of panel.querySelectorAll("[data-royal-wallet-sale-quantity]"))q.dispatchEvent(new Event("input"));}}
  });convert.dataset.royalWalletRedeem="";
  function update(){const n=Number(qty.value),valid=!!rate&&Number.isSafeInteger(n)&&n>0&&n<=Math.min(available,1000000000)&&BigInt(n)*BigInt(rate)*1000n+BigInt(data.rsBonusMilli??0)<=9000000000000000n;convert.disabled=busy||!valid;all.disabled=busy||!available;total.textContent=valid?(BigInt(n)*BigInt(rate)).toLocaleString("en-US")+" RS":"—";}
  qty.addEventListener("input",update);row.append(name,quantity,quote,convert);panel.append(row,msg);update();
 }
 body.append(node("small",T("RS are app-only virtual balances. Member-to-member sales are in the Selling tab.","RS صرف ایپ کے ورچوئل روپے ہیں۔ ممبر کو فروخت، فروخت والے ٹیب میں کریں۔"),"royal-muted"));
 }
 draw();
 if(api.watchShopListings)shopLiveStop=api.watchShopListings(next=>{if(active()){const changed=GEM_TYPES.some(g=>api.redemptionRate(g.gem,prices)!==api.redemptionRate(g.gem,next));prices=next;if(changed&&!busy)draw();}},()=>{});
 }catch{if(active())status.textContent=T("Wallet unavailable. Connect to the internet and try again.","والٹ دستیاب نہیں۔ انٹرنیٹ سے منسلک ہو کر دوبارہ کوشش کریں۔");}
}
function close(){shopLiveStop?.();shopLiveStop=null;memberMarketStop?.();memberMarketStop=null;walletRateStop?.();walletRateStop=null;if(dialog){if(!isDashboard())dialog.close();dialog.remove();dialog=null;}root()?.classList.remove("royal-mode");selectedUid=null;viewerUid=null;}
function open(uid){
 if(!allowed(uid))return;
 close();selectedUid=uid;viewerUid=currentUser().uid;tab=uid===currentUser()?.uid?"records":"showcase";
 const own=uid===viewerUid;
 dialog=node(own?"section":"dialog",undefined,own?"royal-dashboard":"royal-showcase");dialog.setAttribute("aria-label",T("Achievement Profile","اچیومنٹ پروفائل"));
 if(own){if(!mountDashboard()){close();return;}render();window.scrollTo(0,0);}else{dialog.addEventListener("cancel",e=>{e.preventDefault();close();});document.body.append(dialog);render();if(dialog)dialog.showModal();}
 void refreshGroupTotal(uid);
}
function decorate(){
 const me=currentUser();ensureRsViewer();if(dialog&&(!me||me.uid!==viewerUid||!allowed(selectedUid)||(isDashboard()&&ownerViewingWomen())))close();
 if(isDashboard()&&!dialog.isConnected)mountDashboard();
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
#app.royal-mode .shell > #main-content,#app.royal-mode .shell > .bottom-nav{display:none!important}
.royal-dashboard{box-sizing:border-box;width:min(100%,960px);margin:auto;padding:8px 10px max(116px,calc(112px + env(safe-area-inset-bottom)));min-width:0;color:#fff3d0;background:#09271c;border:1px solid #bda15c;border-radius:12px}
.royal-dashboard-title{padding:4px 2px 9px}.royal-dashboard-title .royal-close{font-size:12px;padding:5px 9px}.royal-dashboard-title h2{font-size:16px}
.royal-wallet-strip{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:3px;align-items:stretch;padding:5px;background:linear-gradient(135deg,#0c402e,#09291f);border:1px solid #c7a95f;border-radius:10px;direction:ltr}
.royal-wallet-title{grid-column:span 3;background:transparent;color:#f6de9d;font-weight:850;border:0;font-size:11px;padding:4px;cursor:pointer}.royal-wallet-unit{grid-column:span 2;display:grid;justify-items:center;gap:2px;min-width:0;padding:3px 1px;border-left:1px solid #bda15c50;font-size:10px}.royal-wallet-unit strong{font-size:clamp(10px,3vw,16px);overflow-wrap:anywhere}.royal-wallet-unit.wd{color:#ffdf72}.royal-wallet-unit.gs{color:#ffdb73}.royal-wallet-unit.rr{color:#87e9ad}
.royal-dock{position:fixed;inset:auto 0 0;margin:auto;width:min(100%,960px);display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px;background:#082b22;border:1px solid #bb9e59;padding:4px 5px max(4px,env(safe-area-inset-bottom));z-index:80;box-sizing:border-box;border-radius:12px 12px 0 0}
.royal-dock .royal-button{display:grid;justify-items:center;align-content:center;gap:1px;min-width:0;min-height:43px;padding:3px 1px;border-radius:7px;line-height:1.1;font-size:10px;background:linear-gradient(155deg,#1d5740,#0b2e22)}.royal-dock .royal-button[aria-pressed=true]{background:linear-gradient(135deg,#ffe29a,#b38b36);color:#183227}.royal-dock-icon{font-size:18px;line-height:1.1}.royal-dock-label{max-width:100%;overflow-wrap:anywhere;text-align:center}
.royal-shop-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}.royal-shop-grid .royal-tile{padding:5px 2px;min-width:0;gap:3px;border-color:#a48a4c;background:linear-gradient(145deg,#21543b,#0c3024)}.royal-shop-grid .royal-icon{font-size:clamp(22px,7vw,42px)}.royal-shop-grid strong{font-size:10px;overflow-wrap:anywhere;line-height:1.2}.royal-shop-grid small{font-size:10px;color:#f5d781}.royal-shop-grid button{font-size:10px;padding:4px 2px;width:100%;overflow-wrap:anywhere}
.royal-compact-mission{grid-template-columns:minmax(0,1fr) auto auto;gap:5px;align-items:center;padding:6px 7px}.royal-mission-info{min-width:0;display:grid;gap:3px}.royal-mission-caption{display:flex;justify-content:space-between;align-items:baseline;gap:3px;font-size:11px}.royal-mission-caption small{font-size:10px;white-space:nowrap;direction:ltr}.royal-compact-mission progress{height:6px}.royal-mission-prize{white-space:nowrap;color:#d4efff;font-size:10px;direction:ltr}.royal-compact-mission button{font-size:10px;padding:5px 5px;white-space:nowrap}.royal-dashboard .royal-body h3,.royal-dashboard .royal-body h4{margin:3px 0;font-size:14px}.royal-dashboard .royal-body{padding-top:9px}

.royal-rs-unit{grid-column:span 3;display:flex;align-items:center;justify-content:center;gap:6px;color:#a6ffd1}.royal-art{display:block;width:min(100%,76px);height:auto;aspect-ratio:1;filter:drop-shadow(0 2px 4px #0006)}.royal-shop-grid .royal-art{width:100%;max-width:84px}.royal-price-panel{display:grid;gap:7px;padding:10px;border:1px solid #bda15c;border-radius:10px;background:#14382a}.royal-rs-label{display:flex;width:fit-content;max-width:100%;align-items:center;gap:5px;margin:5px 0;padding:4px 9px;border:1px solid #c9a95e;border-radius:10px;background:#123f32;color:#ffe4a0;font-size:clamp(12px,3.4vw,15px);font-weight:800;line-height:1.35;font-variant-numeric:tabular-nums;flex-wrap:wrap}.royal-rs-label bdi{color:#b7ffd6;font-size:1.13em}

.royal-price-panel.royal-generation-compact{min-width:0;gap:4px;padding:5px 4px}
.royal-generation-row{display:grid;grid-template-columns:minmax(32px,1.35fr) repeat(9,minmax(0,1fr));gap:2px;min-width:0;direction:ltr}
.royal-generation-cell{box-sizing:border-box;display:grid;justify-items:center;align-content:center;gap:2px;min-width:0;text-align:center;border:1px solid var(--ui-line,#53695c);border-radius:4px;padding:3px 0;font:700 clamp(8px,2.55vw,12px)/1.2 system-ui,sans-serif;white-space:nowrap}
.royal-generation-cell small{font:600 clamp(8px,2.35vw,11px)/1.2 system-ui,sans-serif;color:inherit}
.royal-generation-cell strong{font:inherit}
:root[data-theme] .royal-generation-cell input[data-royal-first-rate]{box-sizing:border-box;width:100%;min-width:0;max-width:100%;min-height:0;height:22px;border-radius:3px;padding:0 1px;margin:0;text-align:center;font:700 clamp(10px,3vw,13px)/1 system-ui,sans-serif;appearance:textfield}
.royal-generation-cell input::-webkit-inner-spin-button,.royal-generation-cell input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.royal-generation-compact [data-royal-save-rate]{justify-self:center;min-width:78px;min-height:26px;padding:3px 12px;font:700 12px/1.25 system-ui,sans-serif;border-radius:5px}
.royal-generation-compact [data-royal-save-rate]:disabled{opacity:.55}
.royal-generation-compact > .royal-muted:empty{display:none}
.royal-group-rate-panel{min-width:0;gap:4px;padding:5px 4px}
.royal-earning-heading{display:flex;align-items:center;justify-content:space-between;gap:4px;min-width:0}
.royal-earning-heading h3{margin:0}
.royal-earning-light{display:inline-flex;align-items:center;gap:3px;flex-wrap:wrap;font:700 10px/1.25 system-ui,sans-serif;color:#eacb83}
.royal-earning-led{width:8px;height:8px;flex:none;border-radius:50%;background:#c7a65d}
.royal-earning-light[data-display-state="active"]{color:#90f7ac}
.royal-earning-light[data-display-state="active"] .royal-earning-led{background:#42fa78;box-shadow:0 0 7px #42fa78}
.royal-earning-light[data-display-state="error"],.royal-earning-light[data-display-state="offline"]{color:#ff9b9b}
.royal-earning-light[data-display-state="error"] .royal-earning-led,.royal-earning-light[data-display-state="offline"] .royal-earning-led{background:#ff7777}
.royal-earning-tick{color:#90f7ac;font-size:13px}
.royal-mission-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:3px;direction:ltr}
.royal-mission-tabs button{min-width:0;font-size:11px;white-space:normal;padding:5px 2px}
.royal-mission-tabs button[aria-pressed="true"]{background:#f1cd74;color:#173227}
.royal-achievement-rate-list{display:grid;gap:3px;min-width:0}
.royal-achievement-category-name{display:grid;gap:3px;font-size:11px}
.royal-achievement-edit-head,.royal-achievement-edit-row{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(42px,.65fr) minmax(42px,.65fr) 52px;gap:3px;align-items:center;min-width:0}
.royal-achievement-edit-head{text-align:center;font-size:10px}
.royal-achievement-edit-row{padding:3px 0;border-bottom:1px solid var(--ui-line,#53695c)}
:root[data-theme] .royal-achievement-edit-row textarea,:root[data-theme] .royal-achievement-edit-row input,:root[data-theme] .royal-achievement-category-name input{width:100%;height:32px;min-height:0;min-width:0;box-sizing:border-box;padding:3px;font-size:11px}
.royal-achievement-edit-row textarea{height:42px!important;resize:vertical;line-height:1.4}.royal-achievement-edit-row input[type="number"]{direction:ltr;text-align:center}
.royal-achievement-actions{display:grid;grid-template-columns:1fr 1fr;gap:2px}
.royal-achievement-actions button{min-width:0;min-height:28px;padding:2px;font:700 17px/1 system-ui}
.royal-achievement-actions [data-royal-achievement-delete-row]{color:#ffb2b2}

.royal-achievement-rate-row{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(55px,80px);gap:5px;align-items:center;font-size:12px;border:1px solid var(--ui-line,#53695c);padding:4px;border-radius:5px}
:root[data-theme] .royal-achievement-rate-row input{width:100%;height:29px;min-height:0;min-width:0;padding:2px;text-align:center;direction:ltr;font:700 12px/1.2 system-ui,sans-serif}
.royal-gem-rate-list{display:grid;gap:4px}
.royal-gem-rate-row{display:grid;grid-template-columns:minmax(65px,1.2fr) minmax(65px,1fr) minmax(43px,.55fr) auto;gap:4px;align-items:center;border:1px solid var(--ui-line,#53695c);border-radius:6px;padding:4px;min-width:0}
.royal-gem-rate-name{display:flex;align-items:center;gap:4px;font:700 11px/1.3 system-ui,sans-serif;min-width:0}
.royal-wallet-unit .royal-gem-art{width:clamp(72px,24vw,116px);height:auto;max-width:100%;aspect-ratio:1}
.royal-gem-inventory{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
.royal-gem-inventory .royal-gem-art{width:100%;max-width:146px}
.royal-shop-grid .royal-gem-art{width:100%;max-width:120px}.royal-shop-grid:has(.royal-gem-art) .royal-gem-art{margin:0}
.royal-gem-rate-name .royal-gem-art{width:36px;max-width:45%;flex:none}
.royal-progress-line{display:flex;align-items:center;gap:5px;direction:ltr}
.royal-progress-line progress{flex:1;min-width:0;appearance:none;-webkit-appearance:none;border:0;border-radius:99px;background:#102b46;accent-color:#239bff!important;--mission-fill:#239bff;--mission-glow:none}
:root[data-theme] body .royal-progress-line progress{accent-color:var(--mission-fill)!important}
.royal-progress-line progress::-webkit-progress-bar{background:#102b46;border-radius:99px}
.royal-progress-line progress::-webkit-progress-value{background:var(--mission-fill);border-radius:99px;box-shadow:var(--mission-glow)}
.royal-progress-line progress::-moz-progress-bar{background:var(--mission-fill);border-radius:99px;box-shadow:var(--mission-glow)}
.royal-progress-line strong{min-width:36px;font:700 11px system-ui;text-align:right;color:#72c9ff}
.royal-mission-complete{border-color:#49cf81!important}
.royal-mission-complete .royal-progress-line progress{--mission-fill:#39ff69;--mission-glow:0 0 4px #75ff92,0 0 10px #19ff4f;accent-color:#39ff69!important;box-shadow:0 0 7px #24ff68}
.royal-mission-complete .royal-progress-line strong{color:#79ff98;text-shadow:0 0 6px #29fb65}
.royal-mission-complete button:not(:disabled),.royal-mission-collected button{background:#087b36!important;color:#baffc8!important;-webkit-text-fill-color:#baffc8!important;border-color:#54ff81!important;box-shadow:0 0 7px #24ff68,inset 0 0 5px #24ff6844}
.royal-mission-collected{background:#090c0e!important;border-color:#3a4146!important;color:#a3a9ae}
.royal-mission-collected .royal-progress-line progress{--mission-fill:#080a0b;--mission-glow:none;accent-color:#080a0b!important;background:#353a40;box-shadow:none;border:1px solid #555d63}
.royal-mission-collected .royal-progress-line progress::-webkit-progress-bar{background:#353a40}
.royal-mission-collected .royal-progress-line strong{color:#a3a9ae;text-shadow:none}
.royal-mission-collected button{opacity:1!important;background:#080a0b!important;color:#a3a9ae!important;-webkit-text-fill-color:#a3a9ae!important;border-color:#555d63!important;box-shadow:none}
.royal-sacred-display{position:absolute;top:50%;width:55%;height:auto;aspect-ratio:1;transform:translateY(-50%);pointer-events:none;z-index:2;filter:drop-shadow(0 0 3px #f1d57a)}
.royal-sacred-left{left:-39%}.royal-sacred-right{right:-39%}
.royal-sacred-display .royal-art{width:100%!important;height:100%!important;margin:0!important;max-width:none!important}
.royal-avatar:has(>.royal-sacred-display){position:relative;overflow:visible!important}
.royal-avatar>.royal-sacred-display{width:44%;top:75%}.royal-avatar>.royal-sacred-left{left:-3%}.royal-avatar>.royal-sacred-right{right:-3%}
.royal-sacred-dressing{display:grid;gap:7px}.royal-sacred-picker{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:4px;align-items:center}.royal-sacred-picker button{display:grid;justify-items:center;min-width:0;padding:4px;font-size:10px}.royal-sacred-picker .royal-art{width:82px;height:82px;max-width:100%}.royal-sacred-picker button[aria-pressed=true]{border:1px solid #50f68a;box-shadow:0 0 6px #39ff69}
.royal-sacred-art{filter:drop-shadow(0 0 3px #ffd2618a) drop-shadow(0 0 6px #ffb62d65)}
.royal-sacred-art[data-sacred-art="wd"]{filter:none}
.royal-sacred-spark{animation:royalSacredTwinkle 1.8s ease-in-out infinite;filter:drop-shadow(0 0 1.3px #fff) drop-shadow(0 0 3px #ffe78d);transform-box:fill-box;transform-origin:center}
.royal-sacred-firework{animation:royalSacredFirework 2.2s ease-out infinite;transform-box:fill-box;transform-origin:center;filter:drop-shadow(0 0 1px #fff6bf) drop-shadow(0 0 2.5px #ffc64e)}
@keyframes royalSacredTwinkle{0%,100%{opacity:.65;transform:scale(.85)}48%{opacity:1;transform:scale(1.25)}}
@keyframes royalSacredFirework{0%{opacity:.65;transform:scale(.55)}35%{opacity:1;transform:scale(1.05)}75%{opacity:.85;transform:scale(1.14)}100%{opacity:.65;transform:scale(.65)}}
@media(prefers-reduced-motion:reduce){.royal-sacred-spark,.royal-sacred-firework{animation:none}}
.royal-sale-toast{position:fixed;z-index:2147483647;top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);width:max-content;max-width:90vw;padding:12px 16px;background:#087b36;color:white;font-weight:700;border:1px solid #6bf4a0;border-radius:10px;box-shadow:0 4px 16px #0006;text-align:center;pointer-events:none}
.royal-wallet-compact{display:grid;gap:3px;padding:5px;border:1px solid #bda15c80;border-radius:8px;background:#103b2b55;min-width:0}
.royal-wallet-exchange-row,.royal-wallet-sale-row{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.7fr) minmax(0,1fr) auto;align-items:center;gap:4px;padding:3px 0;border-top:1px solid #bda15c40;min-width:0}
.royal-wallet-exchange-row strong,.royal-wallet-cost{font:700 clamp(9px,2.8vw,12px)/1.2 system-ui,sans-serif;direction:ltr;overflow-wrap:anywhere;text-align:center}
.royal-wallet-compact input{width:100%;min-width:0;box-sizing:border-box;color:inherit;background:#09271c;border:1px solid #bda15c;border-radius:5px;padding:5px 2px;text-align:center;font:700 12px system-ui,sans-serif;direction:ltr}
.royal-wallet-compact button{font-size:11px;padding:5px 6px;white-space:nowrap;min-width:0}
.royal-wallet-sale-row{grid-template-columns:minmax(0,1.2fr) minmax(0,.7fr) minmax(0,1fr) minmax(0,1fr)}
.royal-wallet-sale-head{font-size:10px;text-align:center;border:0}
.royal-wallet-sale-name{display:flex;align-items:center;gap:2px;min-width:0;flex-wrap:wrap;font:700 10px system-ui,sans-serif;direction:ltr}
.royal-wallet-sale-name .royal-art{width:38px;height:38px;flex:none}.royal-wallet-sale-name small{overflow-wrap:anywhere;min-width:0}
.royal-wallet-sale-actions{display:flex;flex-wrap:wrap;gap:2px;justify-content:center}
.royal-wallet-compact>small:empty{display:none}.royal-wallet-compact>small{font-size:10px}
.royal-wallet-rate{font:700 clamp(8px,2.45vw,11px)/1.15 system-ui,sans-serif;direction:ltr;white-space:nowrap;color:#ffe3a0}.royal-market-field{display:grid;gap:2px;text-align:start}.royal-market-field>small{font-weight:700}.royal-market-quantity-row{display:flex;gap:3px;align-items:center}.royal-market-quantity-row input{flex:1;min-width:0;width:0!important}.royal-market-quantity-row button{flex:none;min-width:0;padding:4px 6px}.royal-market-stock{color:#a7f3bd;font-weight:700;font-variant-numeric:tabular-nums}
.royal-wallet-fullname{font-size:clamp(10px,3vw,13px);font-weight:750;line-height:1.35;text-align:center;white-space:normal;overflow-wrap:anywhere}
.royal-redeem-quantity,.royal-redeem-quote{display:grid;gap:3px;min-width:0;text-align:center}.royal-redeem-quote strong{color:#a7f3bd;font-size:11px;overflow-wrap:anywhere}.royal-redeem-quote small{font-size:11px;color:#ffe3a0}.royal-redemption-success{padding:6px;color:#9dffbe;background:#0b5030;border:1px solid #55b978;border-radius:6px;font-weight:700}.royal-redemption .royal-wallet-sale-row{grid-template-columns:minmax(82px,1.3fr) minmax(40px,.6fr) minmax(60px,1fr) auto}.royal-redemption .royal-wallet-sale-name{flex-wrap:wrap}.royal-redemption .royal-wallet-sale-name strong{font-size:11px}
.royal-market-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
.royal-market-tile{min-width:0;display:grid;gap:4px;align-content:start;text-align:center}
.royal-market-tile .royal-art{width:88px;height:88px;justify-self:center}
.royal-market-grid.royal-market-sell-list{grid-template-columns:minmax(0,1fr)}
.royal-market-tile.royal-market-sell-row{grid-template-columns:minmax(74px,1.3fr) minmax(42px,.7fr) minmax(61px,1fr) minmax(58px,.85fr);align-items:center;gap:5px;padding:7px;justify-items:stretch;text-align:center}
.royal-market-identity{display:grid;justify-items:center;gap:2px;min-width:0;line-height:1.2}.royal-market-identity .royal-art{width:56px;height:56px;max-width:100%}.royal-market-identity strong{font-size:11px;overflow-wrap:anywhere}.royal-market-identity small{font-size:10px}
.royal-market-sell-row .royal-market-quantity-row{display:grid;gap:3px}.royal-market-sell-row .royal-market-quantity-row input{width:100%!important;min-width:0}.royal-market-sell-row .royal-market-field>small{font-size:10px}.royal-market-sell-row .royal-market-field select{width:100%;min-width:0;padding:2px;font-size:11px;color:inherit;background:#103b2b;border:1px solid #bda15c;border-radius:5px}.royal-market-sell-actions{display:grid;gap:4px}.royal-market-sell-actions button{font-size:10px;padding:5px 2px;min-width:0;white-space:normal}.royal-market-sell-footer{grid-column:1/-1;display:flex;flex-wrap:wrap;justify-content:space-between;gap:3px;font-size:10px}
.royal-market-tile input{width:100%;min-width:0;font:700 13px system-ui;text-align:center}
.royal-market-currencies{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2px}
.royal-market-currencies button{padding:3px;font-size:10px;min-width:0}
.royal-market-currencies button[aria-pressed="true"]{background:#e7c76c;color:#173e2d}
.royal-gem-selling-panel .royal-gem-rate-list{grid-template-columns:repeat(3,minmax(0,1fr))}
.royal-gem-selling-panel .royal-gem-rate-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-content:start}
.royal-gem-selling-panel .royal-gem-rate-name{grid-column:1/-1;display:grid;justify-items:center;text-align:center}
.royal-gem-selling-panel .royal-gem-rate-name .royal-gem-art{width:100%;max-width:100px}
.royal-gem-selling-panel [data-royal-gem-rate-save]{grid-column:1/-1}
.royal-gem-publish-actions{grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px}

.royal-gem-rate-name.wd{color:#ffdf72}.royal-gem-rate-name.gs{color:#f0c43e}.royal-gem-rate-name.rr{color:#87e9ad}
:root[data-theme] .royal-gem-rate-row input,:root[data-theme] .royal-gem-rate-row select{box-sizing:border-box;width:100%;min-width:0;height:30px;min-height:0;margin:0;padding:0 3px;direction:ltr;text-align:center;font:700 12px/1.2 system-ui,sans-serif}
.royal-gem-rate-row button{min-width:0;padding:4px 6px;min-height:28px;font-size:10px}
.royal-gem-rate-row small{grid-column:1/-1;font-size:10px}.royal-gem-rate-row small:empty{display:none}
.royal-group-rate-list{display:grid;gap:4px;min-width:0}
.royal-group-rate-row{display:grid;grid-template-columns:minmax(45px,1.2fr) minmax(50px,1fr) minmax(48px,.8fr) minmax(57px,auto);align-items:center;gap:3px;padding:3px;border:1px solid var(--ui-line,#53695c);border-radius:6px;min-width:0}
.royal-group-rate-name{display:grid;min-width:0;gap:1px;font:700 12px/1.3 system-ui,sans-serif}
.royal-group-rate-name small{font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.royal-group-rate-field{display:grid;min-width:0;gap:2px;text-align:center;line-height:1.2;font:600 11px/1.2 system-ui,sans-serif}
:root[data-theme] .royal-group-rate-field input{box-sizing:border-box;width:100%;min-width:0;min-height:0;height:28px;padding:0 2px;margin:0;font:700 12px/1 system-ui,sans-serif;text-align:center;direction:ltr;appearance:textfield;border-radius:4px}
.royal-group-rate-field input::-webkit-inner-spin-button,.royal-group-rate-field input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.royal-group-rate-row [data-royal-group-save]{min-width:0;min-height:28px;padding:3px;font:700 10px/1.2 system-ui,sans-serif;border-radius:4px}
.royal-group-rate-row [data-royal-group-save]:disabled{opacity:.55}
.royal-group-rate-row > .royal-muted{grid-column:1/-1}
.royal-group-rate-row > .royal-muted:empty{display:none}
.royal-discount{display:inline-block;color:#ffd76a;background:#792627;border-radius:5px;font:800 10px/1.3 system-ui,sans-serif;padding:2px 5px}
.royal-original-price{text-decoration:line-through;opacity:.8}
.royal-live{color:#83dc9f!important}.royal-draft{color:#ffc36c!important}
.royal-manager-tools,.royal-manager-fields,.royal-manager-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;min-width:0}
.royal-manager-overlay[hidden]{display:none!important}.royal-manager-overlay{position:fixed;inset:0;z-index:1001;background:#0009;display:grid;place-items:center;padding:12px;box-sizing:border-box}
.royal-manager-editor{width:min(100%,360px);max-height:calc(100dvh - 24px);overflow:auto;box-sizing:border-box;padding:9px;gap:6px;box-shadow:0 12px 45px #0009}
.royal-manager-currencies{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:3px;direction:ltr}
.royal-manager-currencies button{min-width:0;padding:5px 2px;font:700 12px/1.2 system-ui,sans-serif}
.royal-manager-three{grid-template-columns:repeat(3,minmax(0,1fr))}
.royal-manager-three button{min-width:0;padding:6px 3px;font-size:12px}
.royal-manager-editor .royal-manager-fields input{height:35px;min-height:0;padding:3px 5px}

.royal-manager-heading{display:grid;grid-template-columns:44px 1fr auto;align-items:center;gap:8px}.royal-manager-heading .royal-art{width:44px}.royal-manager-heading button{padding:4px 10px}
.royal-manager-fields label{display:grid;gap:3px;min-width:0}.royal-manager-fields input,.royal-manager-tools input,.royal-manager-tools select{width:100%;min-width:0;box-sizing:border-box;direction:ltr;font:700 14px/1.2 system-ui,sans-serif}
.royal-manager-tools input,.royal-manager-tools select{min-height:34px;padding:3px 6px}
.royal-manager-grid .royal-manager-tile{cursor:pointer;width:100%;overflow:hidden;color:inherit;position:relative;font:inherit}
.royal-manager-grid .royal-manager-tile[aria-pressed=true]{outline:2px solid #ffd374;outline-offset:-2px}
.royal-manager-grid .royal-manager-tile .royal-discount{position:absolute;top:2px;inset-inline-start:2px}


`);
document.head.append(css);
function handle(e){if(isDashboard()&&e.type==="click"&&e.target.closest?.(".app-head [data-action],.app-head [data-durood-refresh]"))close();const entry=e.target.closest?.("#app [data-royal-entry]");if(entry&&e.type==="click"){const me=currentUser();if(!me?.uid||!allowed(me.uid))return;e.preventDefault();e.stopImmediatePropagation();open(me.uid);return;}const a=e.target.closest?.("#app [data-avatar-uid]");if(!a||!allowed(a.dataset.avatarUid))return;if(e.type==="keydown"&&(e.key!=="Enter"&&e.key!==" "||a.tabIndex!==0))return;e.preventDefault();e.stopImmediatePropagation();open(a.dataset.avatarUid);}
document.addEventListener("click",handle,true);document.addEventListener("keydown",handle,true);
let queued=false;const observer=new MutationObserver(()=>{if(!queued){queued=true;queueMicrotask(()=>{queued=false;decorate();});}});
observer.observe(document.querySelector("#app"),{childList:true,subtree:true});decorate();
})();
