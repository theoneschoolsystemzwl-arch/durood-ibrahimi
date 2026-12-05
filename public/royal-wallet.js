import {auth,db} from "./firebase-client.js";
import {doc,collection,query,limit,getDocsFromServer,getDocFromServer,runTransaction,serverTimestamp,setDoc,writeBatch,increment,where,startAfter,onSnapshot} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {SHOP} from "./royal-catalog.js?v=3";
import {configuredMissions,historicalCertificates,dateKey,missingManualGroupCount,effectiveGroupHistory,LEGACY_MANUAL_CUTOFF,prayerRewards,prayerCertificates,prayerCount,isPrayerRow} from "./royal-history.js?v=3";
export const WD_PER_GS=250000, GS_PER_RR=2;
const exchangeRef=()=>doc(db,"royalSettings","exchangeRates");
const checkedExchangeRate=n=>{if(!Number.isSafeInteger(n)||n<1||n>1000000000)throw Error("Invalid exchange rate");return n;};
const exchangeRatesFrom=s=>s.exists()?{wdPerYd:checkedExchangeRate(s.data().wdPerYd),ydPerRr:checkedExchangeRate(s.data().ydPerRr)}:{wdPerYd:WD_PER_GS,ydPerRr:GS_PER_RR};
export const exchangeRate=(from,rates)=>checkedExchangeRate(from==='wd'?rates.wdPerYd:rates.ydPerRr);
export async function readExchangeRates(){return exchangeRatesFrom(await getDocFromServer(exchangeRef()));}
export async function saveExchangeRates(uid,wdPerYd,ydPerRr){ref(uid);const rates={wdPerYd:checkedExchangeRate(wdPerYd),ydPerRr:checkedExchangeRate(ydPerRr)};await setDoc(exchangeRef(),rates);const result=await readExchangeRates();if(result.wdPerYd!==wdPerYd||result.ydPerRr!==ydPerRr)throw Error("Exchange rates not confirmed");return result;}
export const MILESTONES=Object.freeze([100,1000,10000,100000,1000000,10000000].map(target=>Object.freeze({target})));
export const RS_TICKS_PER_RUPEE=10;
export const CURRENCIES=Object.freeze([{code:"wd",name:"Tasbeeh",symbol:"📿",color:"#ffdf72"},{code:"gs",name:"Kaaba Sharif",symbol:"🕋",color:"#f0c43e"},{code:"rr",name:"Roza-e-Rasool ﷺ",symbol:"🕌",color:"#87e9ad"}]);
function ref(uid){if(!uid||auth.currentUser?.uid!==uid)throw Error("Sign in again");return doc(db,"royalWallets",uid);}
function verified(d){if(!d||!["wd","gs","rr"].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0&&d[k]<=9000000000000000))throw Error("Invalid wallet");const claimed=d.claimed??0;if(!Number.isInteger(claimed)||claimed<0||claimed>MILESTONES.length)throw Error("Invalid claim index");const spent=d.rsSpent??0;if(!Number.isSafeInteger(spent)||spent<0||spent>9000000000000000)throw Error("Invalid RS spending");const bonus=d.rsBonusCents??0;if(!Number.isSafeInteger(bonus)||bonus<0||bonus>9000000000000000)throw Error('Invalid generation earnings');const milli=d.rsBonusMilli??0;if(!Number.isSafeInteger(milli)||milli<0||milli>9000000000000000)throw Error('Invalid generation earnings');return {...d,claimed};}
export async function readWallet(uid){const r=ref(uid),s=await getDocFromServer(r);return s.exists()?verified(s.data()):null;}
export function watchWallet(uid,callback,onError){const r=ref(uid);return onSnapshot(r,{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)callback(s.exists()?verified(s.data()):null);},onError);}
export const defaultGemPrice=unit=>unit==="rr"?1000000:0;
export const defaultItemPrice=item=>item.price*({WD:1,GS:250000,RR:500000}[item.unit]);
export const discountedPrice=(listPrice,discount)=>Math.max(1,Math.floor(listPrice*(100-discount)/100));
export const SHOP_CURRENCIES=["rs","wd","gs","rr"];
export const listingCurrency=(key,prices={})=>prices[String(key)]?.currency??(String(key).startsWith("gem-")?"rs":"wd");
function listingPrice(entry,fallback){if(typeof entry==="number")return entry;return entry?.active===false?0:entry?.price??fallback;}
export const itemPrice=(item,prices={})=>listingPrice(prices[String(item.id)],defaultItemPrice(item));
export const gemPrice=(unit,prices={})=>listingPrice(prices["gem-"+unit],defaultGemPrice(unit));
// The owner-set effective price is the system's RS conversion rate, even when
// the shop listing is withdrawn or uses another purchase currency.
export function redemptionRate(unit,prices={}){const rate=prices["gem-"+unit]?.price??defaultGemPrice(unit);return Number.isSafeInteger(rate)&&rate>0&&rate<=1000000000?rate:0;}
export async function redeemCollectible(uid,unit,quantity,expectedRate){
 const r=ref(uid);if(!["wd","gs","rr"].includes(unit)||!Number.isSafeInteger(quantity)||quantity<1||quantity>1000000000)throw Error("Invalid quantity");
 const priceRef=doc(db,"royalPrices","gem-"+unit),profileRef=doc(db,"royalProfiles",uid),listingRef=marketRef(marketId(uid,"gem-"+unit));
 return runTransaction(db,async tx=>{
  const [w,p,profile,listed]=await Promise.all([tx.get(r),tx.get(priceRef),tx.get(profileRef),tx.get(listingRef)]);
  if(!w.exists())throw Error("Wallet unavailable");
  const d=verified(w.data()),rate=redemptionRate(unit,p.exists()?{["gem-"+unit]:p.data()}:{}),decor=profile.exists()?profile.data():{};
  if(!rate||rate!==expectedRate)throw Error("Rate changed");
  const reserved=unit==="wd"?0:Number(decor.sacredLeft===unit)+Number(decor.sacredRight===unit);
  const remaining=d[unit]-quantity;if(remaining<reserved)throw Error("Insufficient available balance");
  const milli=BigInt(rate)*BigInt(quantity)*1000n+BigInt(d.rsBonusMilli??0);
  if(milli>9000000000000000n)throw Error("Wallet limit exceeded");
  const patch={[unit]:remaining,rsBonusMilli:Number(milli),redeemUnit:unit,redeemQuantity:quantity,redeemRate:rate,redeemAt:serverTimestamp()};
  tx.update(r,patch);
  if(listed.exists()&&listed.data().active&&marketQuantity(listed.data())>remaining-reserved){
   const old=listed.data();tx.set(listingRef,{seller:uid,item:"gem-"+unit,gender:old.gender,price:old.price,currency:old.currency,active:false,quantity:marketQuantity(old),updatedAt:serverTimestamp()});
  }
  return verified({...d,...patch});
 });
}

function listingKey(key){return /^(?:[1-9][0-9]?|100|gem-(?:wd|gs|rr))$/.test(key);}
function normalizeListings(snap){return Object.fromEntries(snap.docs.filter(x=>listingKey(x.id)&&Number.isSafeInteger(x.data().price)&&x.data().price>0&&x.data().price<=1000000000).map(x=>{const d=x.data();return [x.id,{price:d.price,listPrice:d.listPrice??d.price,discount:d.discount??0,active:d.active!==false,currency:d.currency??(x.id.startsWith("gem-")?"rs":"wd"),publishedAt:d.publishedAt?.toMillis?.()??0}];}));}
const shopQuery=()=>query(collection(db,"royalPrices"),limit(110));
export async function readShopListings(){return normalizeListings(await getDocsFromServer(shopQuery()));}
export function watchShopListings(callback,onError){return onSnapshot(shopQuery(),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)callback(normalizeListings(s));},onError);}
export async function readPrices(){return Object.fromEntries(Object.entries(await readShopListings()).map(([id,d])=>[id,d.active?d.price:0]));}
export async function savePrice(uid,key,price){ref(uid);if(!listingKey(key)||!Number.isSafeInteger(price)||price<1||price>1000000000)throw Error("Invalid price");await setDoc(doc(db,"royalPrices",key),{price});}
export async function saveShopListing(uid,key,listPrice,discount,active,currency=key.startsWith("gem-")?"rs":"wd",promote=false){
 ref(uid);if(!listingKey(key)||!Number.isSafeInteger(listPrice)||listPrice<1||listPrice>1000000000||!Number.isInteger(discount)||discount<0||discount>99||typeof active!=="boolean"||!SHOP_CURRENCIES.includes(currency))throw Error("Invalid shop listing");
 const r=doc(db,"royalPrices",key);
 await runTransaction(db,async tx=>{const snap=await tx.get(r),old=snap.exists()?snap.data():{},d={listPrice,discount,active,currency,price:discountedPrice(listPrice,discount)};
 if(active&&(promote||old.active===false||!snap.exists()))d.publishedAt=serverTimestamp();else if(old.publishedAt)d.publishedAt=old.publishedAt;
 tx.set(r,d);});
 const snap=await getDocFromServer(r),d=snap.data();return {listPrice:d.listPrice,discount:d.discount,active:d.active,currency:d.currency,price:d.price,publishedAt:d.publishedAt?.toMillis?.()??0};
}
// Quick owner rate editor shares the shop listing and keeps its sale/discount settings.
export async function saveGemRate(uid,unit,listPrice,currency="rs"){
 ref(uid);
 if(!["wd","gs","rr"].includes(unit)||!Number.isSafeInteger(listPrice)||listPrice<1||listPrice>1000000000||!SHOP_CURRENCIES.includes(currency))throw Error("Invalid gem rate");
 const r=doc(db,"royalPrices","gem-"+unit);
 await runTransaction(db,async tx=>{
  const snap=await tx.get(r),old=snap.exists()?snap.data():null;
  const active=old?old.active!==false:defaultGemPrice(unit)>0,discount=old?.discount??0;
  const data={listPrice,discount,active,currency,price:discountedPrice(listPrice,discount)};
  if(old?.publishedAt)data.publishedAt=old.publishedAt;else if(active)data.publishedAt=serverTimestamp();
  tx.set(r,data);
 });
 const snap=await getDocFromServer(r),d=snap.data();
 if(!snap.exists()||d.listPrice!==listPrice||d.currency!==currency)throw Error("Gem rate not confirmed");
 return {listPrice:d.listPrice,discount:d.discount,active:d.active,currency:d.currency,price:d.price,publishedAt:d.publishedAt?.toMillis?.()??0};
}
export const defaultGroupRate=()=>({count:1000,rupees:100});
function checkedGroupRate(count,rupees){if(!Number.isSafeInteger(count)||count<1||count>1000000000||!Number.isSafeInteger(rupees)||rupees<0||rupees>1000000)throw Error("Invalid group earning rate");return {count,rupees};}
function groupRateRef(id){if(!/^G[1-9][0-9]{0,5}$/.test(id))throw Error("Invalid group ID");return doc(db,"royalGroupRates",id);}
export async function readGroupRate(id="G1"){const s=await getDocFromServer(groupRateRef(id));return s.exists()?checkedGroupRate(s.data().count,s.data().rupees):defaultGroupRate();}
export async function readGroupRateStatus(id="G1"){
 const s=await getDocFromServer(groupRateRef(id));
 const config=id==="G1"?await getDocFromServer(doc(db,"wazaifSettings","group")):null;
 const rate=s.exists()?checkedGroupRate(s.data().count,s.data().rupees):defaultGroupRate();
 // Only G1 is currently wired to the atomic group earnings transaction.
 return {...rate,saved:s.exists(),active:id==="G1"&&config?.exists()&&config.data().active===true&&rate.rupees>0,supported:id==="G1"};
}
export async function readGroupRateSettings(){
 if(!auth.currentUser)throw Error("Sign in");
 const groups=await getDocsFromServer(query(collection(db,"wazaifSettings"),limit(100)));
 const entries=new Map([["G1",{id:"G1",title:""}]]);
 for(const g of groups.docs){const d=g.data(),id=g.id==="group"?"G1":g.id;if(d.kind==="group"&&/^G[1-9][0-9]{0,5}$/.test(id))entries.set(id,{id,title:d.title||""});}
 return Promise.all([...entries.values()].sort((a,b)=>Number(a.id.slice(1))-Number(b.id.slice(1))).map(async g=>({...g,...await readGroupRateStatus(g.id)})));
}
export async function saveGroupRate(uid,id,count,rupees){ref(uid);await setDoc(groupRateRef(id),checkedGroupRate(count,rupees));const result=await readGroupRateStatus(id);if(!result.saved||result.count!==count||result.rupees!==rupees)throw Error("Group rate not confirmed");return result;}
export function groupEarnedMilli(data){const n=data?.rsEarnedMilli??(data?.total??0)*100;if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid group earning");return n;}
export async function readRecordedEarnings(uid){if(!auth.currentUser||!uid)throw Error("Sign in");const s=await getDocFromServer(doc(db,"wazaifGroupStats","main","members",uid));return groupEarnedMilli(s.exists()?s.data():null);}
function charge(d,currency,price,stats){
 if(!SHOP_CURRENCIES.includes(currency)||!Number.isSafeInteger(price)||price<1)throw Error("Invalid price");
 if(currency==="rs"){const spent=(d.rsSpent??0)+price*10;if(!Number.isSafeInteger(spent)||groupEarnedMilli(stats)+(d.rsBonusCents??0)*10+(d.rsBonusMilli??0)<spent*100)throw Error("Insufficient RS");return {...d,rsSpent:spent};}
 if(d[currency]<price)throw Error("Insufficient balance");return {...d,[currency]:d[currency]-price};
}
export async function buyGem(uid,unit,expectedPrice,expectedCurrency="rs",quantity=1){
 if(!["wd","gs","rr"].includes(unit))throw Error("Unknown gem");
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>1000000000||(quantity!==1&&(unit!=="wd"||expectedCurrency!=="rs")))throw Error("Invalid quantity");
 const r=ref(uid),count=doc(db,"wazaifGroupStats","main","members",uid),pr=doc(db,"royalPrices","gem-"+unit);
 await initializeWallet(uid);
 return runTransaction(db,async tx=>{const [s,c,p]=await Promise.all([tx.get(r),tx.get(count),tx.get(pr)]);const d=verified(s.data()),entry=p.exists()?p.data():null,price=listingPrice(entry,defaultGemPrice(unit)),currency=entry?.currency??"rs";
 if(price!==expectedPrice||currency!==expectedCurrency)throw Error("Price changed");
 const cost=price*quantity;
 if(currency==="rs"&&!Number.isSafeInteger(cost*1000))throw Error("Invalid total");
 const next=charge(d,currency,cost,c.exists()?c.data():null);next[unit]+=quantity;const result=verified({...next,gemItem:unit,gemAt:serverTimestamp()});tx.set(r,result);return result;});
}
export async function initializeWallet(uid){const r=ref(uid);return runTransaction(db,async tx=>{const s=await tx.get(r);if(s.exists())return verified(s.data());const d={wd:0,gs:0,rr:0,claimed:0};tx.set(r,d);return d;});}
export async function exchange(uid,from,amount,expectedRate){if(!["wd","gs"].includes(from)||!Number.isSafeInteger(amount)||amount<=0||amount>90000000000)throw Error("Invalid amount");const to=from==="wd"?"gs":"rr",r=ref(uid);
return runTransaction(db,async tx=>{const [s,config]=await Promise.all([tx.get(r),tx.get(exchangeRef())]);if(!s.exists())throw Error("Initialize wallet first");const rate=exchangeRate(from,exchangeRatesFrom(config));if(rate!==expectedRate)throw Error("Exchange rate changed");const cost=amount*rate;if(!Number.isSafeInteger(cost))throw Error("Invalid exchange cost");const d=verified(s.data());if(d[from]<cost)throw Error("Insufficient balance");const next=verified({...d,[from]:d[from]-cost,[to]:d[to]+amount});tx.set(r,next);return next;});}

const groupSummaryRef=uid=>doc(db,"wazaifGroupStats","main","members",uid);
const manualCreditRef=uid=>doc(db,"royalManualGroupCredits",uid);
const manualDayRef=(uid,day)=>doc(manualCreditRef(uid),"days",day);
const groupTotal=(s,c)=>{const n=(s.exists()?s.data().total:0)+(c.exists()?c.data().total:0);if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid group total");return n;};
export async function readRecordedTotal(uid){if(!auth.currentUser||!uid)throw Error("Sign in");return groupTotal(...await Promise.all([getDocFromServer(groupSummaryRef(uid)),getDocFromServer(manualCreditRef(uid))]));}
const achievementRef=()=>doc(db,"royalSettings","achievementRewards");
const defaultRewards=()=>Array(102).fill(0);
function memberRewardRate(s){
 const n=s.exists()?s.data().memberRate??1000:1000;
 if(!Number.isSafeInteger(n)||n<0||n>1000000000)throw Error("Invalid direct member reward");
 return n;
}
function verifiedRewards(s){
 if(!s.exists()){const values=defaultRewards();values[100]=memberRewardRate(s);return values;}
 const values=s.data().rewards;
 if(!Array.isArray(values)||values.length!==102||!values.every(v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000000))throw Error("Invalid achievement rewards");
 const result=[...values];result[100]=memberRewardRate(s);return result;
}
export async function readAchievementRewards(){return verifiedRewards(await getDocFromServer(achievementRef()));}
// Layout ids are stable; built-in mission ids remain bound to their original claim rules.
function checkedAchievementLayout(layout){
 if(!Array.isArray(layout)||layout.length>32)throw Error("Invalid categories");
 const cats=new Set(),ids=new Set();let count=0;
 return layout.map(c=>{
  if(typeof c.id!=="string"||!c.id||c.id.length>80||cats.has(c.id)||typeof c.name!=="string"||!c.name.trim()||c.name.length>60||typeof c.nameUr!=="string"||!c.nameUr.trim()||c.nameUr.length>60||!Array.isArray(c.rows))throw Error("Invalid category");
  cats.add(c.id);
  return {id:c.id,name:c.name.trim(),nameUr:c.nameUr.trim(),rows:c.rows.map(m=>{
   const builtin=Number.isInteger(m.id)&&m.id>=1&&m.id<=102,custom=typeof m.id==="string"&&/^row-[a-z0-9-]{1,75}$/.test(m.id);
   if((!builtin&&!custom)||ids.has(m.id)||++count>300||typeof m.title!=="string"||!m.title.trim()||m.title.length>200||!Number.isSafeInteger(m.target)||m.target<1||m.target>1000000000000||!Number.isSafeInteger(m.reward)||m.reward<0||m.reward>1000000000)throw Error("Invalid achievement row");
   if(builtin&&m.id>=51&&m.id<=56&&(c.id!=="Lifetime"||m.target!==MILESTONES[m.id-51].target))throw Error("Verified milestone identity is fixed");
   ids.add(m.id);return {id:m.id,title:m.title.trim(),target:m.target,reward:m.reward};
  })};
 });
}
function achievementEditorFrom(s){
 const rewards=verifiedRewards(s),data=s.exists()?s.data():{};
 const revision=data.revision??0;
 if(!Number.isSafeInteger(revision)||revision<0)throw Error("Invalid achievement revision");
 const layout=data.layout===undefined?null:checkedAchievementLayout(data.layout).map(c=>({...c,rows:c.rows.map(m=>({...m,reward:typeof m.id==="number"?rewards[m.id-1]:m.reward}))}));
 return {rewards,layout:layout?.map(c=>({...c,rows:c.rows.filter(m=>m.id!==102&&(c.id!=="Members"||m.id===101)&&!isPrayerRow(m.id))}))??null,revision,prayerRewards:prayerRewards(data)};
}
export async function readAchievementEditor(){return achievementEditorFrom(await getDocFromServer(achievementRef()));}
export async function saveAchievementEditor(uid,layout,expectedRevision){
 ref(uid);const prayerRows=layout.flatMap(c=>c.rows).filter(m=>isPrayerRow(m.id)).sort((a,b)=>a.target-b.target);
 const rates=prayerRows.length?prayerRewards({prayerRewards:prayerRows.map(m=>m.reward)}):null;
 const checked=checkedAchievementLayout(layout.map(c=>({...c,rows:c.rows.filter(m=>m.id!==102&&(c.id!=="Members"||m.id===101)&&!isPrayerRow(m.id))}))),r=achievementRef(),rewards=defaultRewards();
 for(const c of checked)for(const m of c.rows)if(typeof m.id==="number")rewards[m.id-1]=m.reward;
 await runTransaction(db,async tx=>{const old=achievementEditorFrom(await tx.get(r));if(old.revision!==expectedRevision)throw Error("Settings changed elsewhere. Reopen settings.");tx.set(r,{rewards,layout:checked,revision:old.revision+1,memberRate:rewards[100],prayerRewards:rates??old.prayerRewards});});
 const saved=await readAchievementEditor();
 if(saved.revision!==expectedRevision+1||JSON.stringify(saved.layout)!==JSON.stringify(checked)||JSON.stringify(saved.rewards)!==JSON.stringify(rewards)||(rates&&JSON.stringify(saved.prayerRewards)!==JSON.stringify(rates)))throw Error("Achievement layout not confirmed");
 return saved;
}
export async function saveAchievementRewards(uid,updates){
 ref(uid);const entries=Object.entries(updates);
 if(!entries.length||entries.some(([id,n])=>!Number.isInteger(Number(id))||Number(id)<1||Number(id)>102||!Number.isSafeInteger(n)||n<0||n>1000000000))throw Error("Invalid achievement reward");
 const r=achievementRef();
 await runTransaction(db,async tx=>{const old=achievementEditorFrom(await tx.get(r)),values=old.rewards;for(const [id,n] of entries){if(old.layout&&!old.layout.some(c=>c.rows.some(m=>m.id===Number(id))))throw Error("Deleted achievement");values[Number(id)-1]=n;}tx.set(r,old.layout?{rewards:values,layout:old.layout,revision:old.revision+1,memberRate:values[100],prayerRewards:old.prayerRewards}:{rewards:values,memberRate:values[100],prayerRewards:old.prayerRewards});});
 const values=await readAchievementRewards();if(entries.some(([id,n])=>values[Number(id)-1]!==n))throw Error("Achievement rewards not confirmed");return values;
}
// A direct referral is a registered member with an immutable inviterUid.
const memberRewardRef=(uid,source)=>doc(db,"royalMemberRewards",uid,"members",source);
async function allRewardDocs(path,clauses=[]){
 const docs=[];let cursor=null;
 do{const page=await getDocsFromServer(query(path,...clauses,...(cursor?[startAfter(cursor)]:[]),limit(200)));docs.push(...page.docs);cursor=page.docs.length===200?page.docs.at(-1):null;}while(cursor);
 return docs;
}
export async function readMemberRewardProgress(uid){
 ref(uid);
 const [profile,settings]=await Promise.all([getDocFromServer(doc(db,"members",uid)),getDocFromServer(achievementRef())]);
 if(!profile.exists())throw Error("Member not found");
 const me=profile.data(),rate=memberRewardRate(settings);
 const [members,receipts]=await Promise.all([
  allRewardDocs(collection(db,"members"),[where("inviterUid","==",uid),...(me.role==="owner"?[]:[where("gender","==",me.gender??"male")])]),
  allRewardDocs(collection(db,"royalMemberRewards",uid,"members"))
 ]);
 const claimed=new Map(receipts.map(r=>[r.id,r.data().amount]));
 const sources=members.filter(m=>m.id!==uid&&m.data().role==="member"&&m.data().inviterUid===uid).map(m=>m.id);
 const pending=sources.filter(source=>!claimed.has(source));
 return {rate,total:sources.length,claimed:sources.length-pending.length,pending,earned:sources.reduce((n,id)=>n+(claimed.get(id)??0),0)};
}
export async function claimInvitedMember(uid,source){
 const wallet=ref(uid);
 if(typeof source!=="string"||!source||source===uid||source.includes("/"))throw Error("Invalid direct member");
 await initializeWallet(uid);
 return runTransaction(db,async tx=>{
  const receipt=memberRewardRef(uid,source);
  const [w,s,m,proof]=await Promise.all([tx.get(wallet),tx.get(achievementRef()),tx.get(doc(db,"members",source)),tx.get(receipt)]);
  if(proof.exists())return false;
  if(!m.exists()||m.data().role!=="member"||m.data().inviterUid!==uid)throw Error("Not a direct registered member");
  const rate=memberRewardRate(s);if(!rate)throw Error("Member reward disabled");
  const d=verified(w.data());
  tx.set(wallet,verified({...d,wd:d.wd+rate,memberRewardSource:source,memberRewardAt:serverTimestamp()}));
  tx.set(receipt,{amount:rate,at:serverTimestamp()});
  return true;
 });
}
const historyRef=(uid,id)=>doc(db,"royalAchievementEntitlements",uid,"items",id);
const historyClaimRef=(uid,id)=>doc(db,"royalAchievementClaims",uid,"items",id);
const historyKey=id=>typeof id==="string"&&/^mission:([1-9][0-9]{0,2}|row-[a-z0-9-]{1,75}):(all|[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?)$/.test(id);
function checkedHistory(id,d){
 if(!historyKey(id)||!d||!Number.isSafeInteger(d.amount)||d.amount<=0||d.amount>1000000000||!Number.isSafeInteger(d.count)||!Number.isSafeInteger(d.target)||d.target<1||d.count<d.target)throw Error("Invalid achievement evidence");
 return {id,...d};
}
// Scan the existing dated source records as the authenticated owner, never
// using estimates, personal Wazaif, or an unverified wallet adjustment.
const legacyGroupSettingsRef=()=>doc(db,"wazaifSettings","group");
function legacyWindow(cfg,day){
 const created=cfg?.createdAt?.toDate?.();
 return cfg?.countAsDurood===true&&typeof cfg.startDate==="string"&&day>=cfg.startDate&&day<=LEGACY_MANUAL_CUTOFF&&(!created||day>dateKey(created));
}
async function restoreManualCredit(uid,gender,day){
 return runTransaction(db,async tx=>{
  const readerRef=doc(db,"genderStats",gender,"days",day,"readers",uid),groupDay=doc(groupSummaryRef(uid),"days",day);
  const credit=manualDayRef(uid,day),sum=manualCreditRef(uid);
  const [cfg,reader,group,dated,prior,aggregate]=await Promise.all([tx.get(legacyGroupSettingsRef()),tx.get(readerRef),tx.get(groupSummaryRef(uid)),tx.get(groupDay),tx.get(credit),tx.get(sum)]);
  if(prior.exists()||!cfg.exists()||!legacyWindow(cfg.data(),day)||!reader.exists())return 0;
  const d=group.data(),count=dated.exists()?dated.data().count:d?.day===day?d.today:0;
  const gap=missingManualGroupCount(reader.data(),count);
  if(gap===null)return null;if(!gap)return 0;
  const total=(aggregate.data()?.total??0)+gap;if(!Number.isSafeInteger(total))throw Error("Invalid credit total");
  tx.set(credit,{count:gap,at:serverTimestamp()});
  tx.set(sum,{total,lastDay:day,lastAmount:gap,at:serverTimestamp()});
  return gap;
 });
}
async function groupEvidence(uid){
 const [summary,days,credit,creditDays]=await Promise.all([getDocFromServer(groupSummaryRef(uid)),allRewardDocs(collection(groupSummaryRef(uid),"days")),getDocFromServer(manualCreditRef(uid)),allRewardDocs(collection(manualCreditRef(uid),"days"))]);
 return effectiveGroupHistory(summary.data(),days.map(x=>({id:x.id,...x.data()})),creditDays.map(x=>({id:x.id,...x.data()})),credit.data()?.total??0);
}
export async function syncHistoricalAchievementsAsOwner(uid){
 ref(uid);
 const profile=await getDocFromServer(doc(db,"members",uid));if(!profile.exists()||profile.data().role!=="owner")throw Error("Owner required");
 const settings=await getDocFromServer(achievementRef()),missions=configuredMissions(settings.exists()?settings.data():null);
 const members=await allRewardDocs(collection(db,"members")),today=dateKey(new Date());
 const result={checked:0,created:0,issues:0,groupRead:0,eligible:0,members:[],restored:0,ambiguous:0};
 const cfg=(await getDocFromServer(legacyGroupSettingsRef())).data(),candidates=new Map();
 if(cfg?.countAsDurood===true){
  for(const gender of ["male","female"]){
   const dates=await allRewardDocs(collection(db,"genderStats",gender,"days"));
   for(const day of dates.filter(x=>legacyWindow(cfg,x.id))){
    const readers=await allRewardDocs(collection(day.ref,"readers"));
    for(const r of readers)if(r.data().manualTotal>0){const arr=candidates.get(r.id)??[];arr.push({gender,day:day.id});candidates.set(r.id,arr);}
   }
  }
 }

 for(const m of members){
  const p=m.data();if(!["owner","member"].includes(p.role))continue;
  try{
   // Credits already recorded are ignored; unresolved differences are not guessed.
   for(const x of candidates.get(m.id)??[]){if(x.gender!==(p.gender??"male"))continue;const n=await restoreManualCredit(m.id,x.gender,x.day);if(n===null)result.ambiguous++;else result.restored+=n;}
   const [evidence,existing,durood]=await Promise.all([groupEvidence(m.id),allRewardDocs(collection(db,"royalAchievementEntitlements",m.id,"items")),getDocFromServer(doc(db,"memberCounts",m.id))]);
   const group=evidence.summary;
   result.checked++;result.groupRead+=group.total;
   const joined=p.createdAt?.toDate?.();const certs=historicalCertificates({...evidence,joined:joined?dateKey(joined):null,today,missions});
   result.eligible+=certs.length;const known=new Set(existing.map(x=>x.id));
   // Each write uses the existing owner role; small batches respect the rules access limit.
   const additions=certs.filter(x=>!known.has(x.id));
   result.members.push({name:p.name??p.username??p.serial??"Member",serial:p.serial??"",durood:durood.exists()?durood.data().total??0:0,group:group?.total??0,eligible:certs.length+MILESTONES.filter((x,i)=>x.target<=(group?.total??0)&&(settings.exists()?settings.data().rewards?.[50+i]??0:0)>0).length});
   for(let i=0;i<additions.length;i+=4){const batch=writeBatch(db);const items=additions.slice(i,i+4);for(const {id,...d} of items)batch.set(historyRef(m.id,id),d);await batch.commit();result.created+=items.length;}
  }catch(e){result.issues++;}
 }
 return result;
}
// Every member can match their own saved history. No owner session is needed.
const ownManualRepairs=new Map();
async function restoreOwnManualCredits(uid,profile){
 const cfg=(await getDocFromServer(legacyGroupSettingsRef())).data();
 if(cfg?.countAsDurood!==true)return;
 const gender=profile.gender??"male";
 const dates=await allRewardDocs(collection(db,"genderStats",gender,"days"));
 const existing=await allRewardDocs(collection(manualCreditRef(uid),"days"));
 const known=new Set(existing.map(x=>x.id));
 for(const day of dates.filter(x=>legacyWindow(cfg,x.id)&&!known.has(x.id))){
  const reader=await getDocFromServer(doc(day.ref,"readers",uid));
  if(reader.data()?.manualTotal>0)await restoreManualCredit(uid,gender,day.id);
 }
}
function periodKey(category,day){
 if(category==="Monthly")return day.slice(0,7);
 if(category==="Annual")return day.slice(0,4);
 const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);
}
async function confirmAchievementPeriod(uid,category,period,rows,target){
 const root=doc(db,"royalAchievementPeriods",uid,"periods",category+":"+period);
 const existing=await getDocFromServer(root);
 if((existing.data()?.total??0)>=target)return;
 for(const row of rows.filter(r=>r.count>0&&periodKey(category,r.id)===period)){
  await runTransaction(db,async tx=>{
   const part=doc(root,"days",row.id),group=groupSummaryRef(uid);
   const [sum,prior,g,d,c]=await Promise.all([tx.get(root),tx.get(part),tx.get(group),tx.get(doc(group,"days",row.id)),tx.get(manualDayRef(uid,row.id))]);
   const count=(d.exists()?d.data().count:g.data()?.day===row.id?g.data().today:0)+(c.data()?.count??0);
   const previous=prior.data()?.count??0;if(count<=previous)return;
   tx.set(part,{count,at:serverTimestamp()});
   tx.set(root,{category,period,total:(sum.data()?.total??0)+count-previous,lastDay:row.id,at:serverTimestamp()});
  });
 }
}
function missionLocation(settings,id){
 const builtinIndex=/^[0-9]+$/.test(id)?Number(id):0;
 if(!settings.layout)return {builtinIndex,categoryIndex:0,rowIndex:0};
 for(const [categoryIndex,c] of settings.layout.entries()){
  const rowIndex=c.rows.findIndex(m=>String(m.id)===id);if(rowIndex>=0)return {categoryIndex,rowIndex,builtinIndex};
 }
 throw Error("Mission removed");
}
async function ensureOwnAchievements(uid,evidence,existing,profile,settings){
 const joined=profile.createdAt?.toDate?.();
 const certs=historicalCertificates({...evidence,joined:joined?dateKey(joined):null,today:dateKey(new Date()),missions:configuredMissions(settings)});
 const known=new Map(existing.map(x=>[x.id,x.data()]));
 const due=certs.filter(x=>!known.has(x.id));
 const periods=new Map();
 for(const x of due)if(["Weekly","Monthly","Annual"].includes(x.category)){
  const k=x.category+":"+x.period;const old=periods.get(k);if(!old||old.count<x.count)periods.set(k,x);
 }
 const failedPeriods=new Set();
 for(const x of periods.values())try{await confirmAchievementPeriod(uid,x.category,x.period,evidence.rows,x.count);}catch(e){failedPeriods.add(x.category+":"+x.period);console.warn("Period evidence retry needed",e);}
 for(const {id,...d} of due){
  if(failedPeriods.has(d.category+":"+d.period))continue;
  try{const cert=await runTransaction(db,async tx=>{
   const r=historyRef(uid,id),prior=await tx.get(r);if(prior.exists())return prior.data();
   const v={...d,...missionLocation(settings,d.rowId)};tx.set(r,v);return v;
  });
  known.set(id,cert);}catch(e){console.warn("Achievement verification retry needed",e);}
 }
 return [...known].map(([id,data])=>({id,data}));
}
export async function readHistoricalAchievements(uid){
 ref(uid);
 const [profileSnap,settingsSnap]=await Promise.all([getDocFromServer(doc(db,"members",uid)),getDocFromServer(achievementRef())]);
 const profile=profileSnap.data(),settings=settingsSnap.data();
 if(!ownManualRepairs.has(uid))ownManualRepairs.set(uid,restoreOwnManualCredits(uid,profile).catch(e=>{ownManualRepairs.delete(uid);console.warn("Manual history retry needed",e);}));
 await ownManualRepairs.get(uid);
 const [items,receipts,evidence]=await Promise.all([allRewardDocs(collection(db,"royalAchievementEntitlements",uid,"items")),allRewardDocs(collection(db,"royalAchievementClaims",uid,"items")),groupEvidence(uid)]);
 const verifiedItems=settings?await ensureOwnAchievements(uid,evidence,items,profile,settings):items.map(x=>({id:x.id,data:x.data()}));
 const prayerDays=await allRewardDocs(collection(db,"memberPrivate",uid,"prayers")).then(rows=>rows.map(x=>({id:x.id,...x.data()}))).catch(e=>{console.warn("Prayer history retry needed",e);return null;});
 const today=dateKey(new Date()),prayerToday=prayerDays===null?null:prayerCount(prayerDays.find(x=>x.id===today)?.statuses);
 const known=new Set(verifiedItems.map(x=>x.id));
 if(prayerDays)for(const {id,...d} of prayerCertificates(prayerDays,settings,today)){
  if(known.has(id))continue;
  try{const data=await runTransaction(db,async tx=>{const r=historyRef(uid,id),prior=await tx.get(r);if(prior.exists())return prior.data();tx.set(r,d);return d;});verifiedItems.push({id,data});known.add(id);}catch(e){console.warn("Prayer verification retry needed",e);}
 }
 const total=evidence.summary.total,dated=new Map(evidence.rows.map(x=>[x.id,x.count]));
 const periods={Daily:{},Weekly:{},Monthly:{},Annual:{}};
 for(const [day,count] of dated){if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isSafeInteger(count)||count<0)continue;const date=new Date(day+"T00:00:00Z");if(!Number.isFinite(date.getTime()))continue;date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);for(const [kind,key] of [["Daily",day],["Weekly",date.toISOString().slice(0,10)],["Monthly",day.slice(0,7)],["Annual",day.slice(0,4)]])periods[kind][key]=(periods[kind][key]??0)+count;}
 if([...dated.values()].filter(Number.isSafeInteger).reduce((a,b)=>a+b,0)>total)for(const k of Object.keys(periods))periods[k]={};
 const claimed=new Set(receipts.map(x=>x.id));
 const history=verifiedItems.map(x=>({...checkedHistory(x.id,x.data),collected:claimed.has(x.id)}));
 return {total,periods,prayerToday,history,pending:history.filter(x=>!x.collected)};
}
export async function claimHistoricalAchievement(uid,id){
 const wallet=ref(uid);if(!historyKey(id))throw Error("Invalid achievement");
 await initializeWallet(uid);
 return runTransaction(db,async tx=>{
  const receipt=historyClaimRef(uid,id);
  const [w,e,c]=await Promise.all([tx.get(wallet),tx.get(historyRef(uid,id)),tx.get(receipt)]);
  if(c.exists())return false;
  if(!e.exists())throw Error("Achievement proof missing");
  const d=verified(w.data()),{amount}=checkedHistory(id,e.data());
  tx.set(wallet,verified({...d,wd:d.wd+amount,memberRewardSource:id,memberRewardAt:serverTimestamp()}));
  tx.set(receipt,{amount,at:serverTimestamp()});return true;
 });
}
export function nextConfiguredMilestone(rewards,claimed){
 for(let i=claimed;i<MILESTONES.length;i++)if(rewards[50+i]>0)return i;
 return -1;
}
export const legacyRewardReversible=d=>!!d&&d.claimed===1&&d.wd>=100&&!d.firstRewardReversed&&!d.achievementConfigured;
export async function reverseLegacyFirstReward(uid){
 const r=ref(uid);
 return runTransaction(db,async tx=>{const snap=await tx.get(r),d=verified(snap.data());if(!legacyRewardReversible(d))throw Error("No eligible original 100 TS reward");const next=verified({...d,wd:d.wd-100,claimed:0,firstRewardReversed:true});tx.set(r,next);return next;});
}
export async function claimNext(uid){const r=ref(uid),count=doc(db,"wazaifGroupStats","main","members",uid);
await initializeWallet(uid);
return runTransaction(db,async tx=>{const [s,c,config,credit]=await Promise.all([tx.get(r),tx.get(count),tx.get(achievementRef()),tx.get(manualCreditRef(uid))]);if(!s.exists())throw Error("Initialize wallet first");const d=verified(s.data()),rewards=verifiedRewards(config),i=nextConfiguredMilestone(rewards,d.claimed),m=MILESTONES[i],reward=rewards[50+i];if(!m||!reward||groupTotal(c,credit)<m.target)throw Error("Milestone not reached or reward not configured");const next=verified({...d,wd:d.wd+reward,claimed:i+1,achievementConfigured:true});tx.set(r,next);return next;});}


function itemFor(id){const item=SHOP.find(x=>String(x.id)===String(id));if(!item)throw Error("Unknown item");return item;}
export function refund(item){
 const u=Number.isSafeInteger(item.paidWd)&&item.paidWd>0?"wd":Number.isSafeInteger(item.paidPrice)&&item.paidPrice>0&&SHOP_CURRENCIES.includes(item.paidUnit)?item.paidUnit:item.unit.toLowerCase();
 const n=u==="wd"&&item.paidWd>0?item.paidWd:item.paidPrice>0?item.paidPrice:item.price;
 const v={wd:0,gs:0,rr:0};v[u]=n;return v;
}

// The selling gallery receives only catalog decorations, without identity or photo fields.
export async function readShopAvatars(cursor=null){if(!auth.currentUser)throw Error("Sign in");const clauses=[where("equipped",">",""),...(cursor?[startAfter(cursor)]:[]),limit(100)];const snap=await getDocsFromServer(query(collection(db,"royalProfiles"),...clauses));return {items:snap.docs.filter(s=>s.id!==auth.currentUser.uid).map(s=>SHOP.find(x=>String(x.id)===s.data().equipped)).filter(Boolean),cursor:snap.docs.at(-1)||null,more:snap.size===100};}
export async function readCollection(uid){if(!auth.currentUser)throw Error("Sign in");const snap=await getDocsFromServer(query(collection(db,"royalInventory",uid,"items"),limit(100)));return snap.docs.filter(s=>s.data().owned===true).map(s=>{const item=SHOP.find(x=>String(x.id)===s.id);return item?{...item,...(s.data().paidWd?{paidWd:s.data().paidWd}:{}),...(s.data().paidPrice?{paidPrice:s.data().paidPrice,paidUnit:s.data().paidUnit}:{})}:null;}).filter(Boolean);}
export async function readEquipped(uid){if(!auth.currentUser)throw Error("Sign in");const s=await getDocFromServer(doc(db,"royalProfiles",uid));return s.exists()?SHOP.find(x=>String(x.id)===s.data().equipped)||null:null;}
// The old gs/rr ledger keys represent the new Kaaba/Roza collectibles.
export async function readProfileDecorations(uid){
 if(!auth.currentUser)throw Error("Sign in");
 const snap=await getDocFromServer(doc(db,"royalProfiles",uid)),data=snap.exists()?snap.data():{};
 const valid=u=>["gs","rr"].includes(u)?u:"";
 return {item:SHOP.find(x=>String(x.id)===data.equipped)||null,left:valid(data.sacredLeft),right:valid(data.sacredRight)};
}
export async function equipSacred(uid,side,unit){
 ref(uid);if(!["left","right"].includes(side)||!["","gs","rr"].includes(unit))throw Error("Invalid decoration");
 const profile=doc(db,"royalProfiles",uid),key=side==="left"?"sacredLeft":"sacredRight";
 await runTransaction(db,async tx=>{
  const snap=await tx.get(profile),data=snap.exists()?snap.data():{equipped:""};
  tx.set(profile,{...data,[key]:unit});
 });
}
export async function equip(uid,id){
 ref(uid);const key=id===""?"":String(itemFor(id).id),profile=doc(db,"royalProfiles",uid);
 if(!key){await setDoc(profile,{equipped:""},{merge:true});return;}
 await runTransaction(db,async tx=>{const listing=marketRef(marketId(uid,key)),s=await tx.get(listing);tx.set(profile,{equipped:key},{merge:true});if(s.exists()&&s.data().active)tx.update(listing,{active:false,updatedAt:serverTimestamp()});});
}
export async function tradeItem(uid,id,action,expectedPrice,expectedCurrency="wd"){const item=itemFor(id),key=String(item.id),r=ref(uid),i=doc(db,"royalInventory",uid,"items",key),p=doc(db,"royalProfiles",uid),pr=doc(db,"royalPrices",key),count=doc(db,"wazaifGroupStats","main","members",uid);
if(!["buy","sell"].includes(action))throw Error("Invalid action");
return runTransaction(db,async tx=>{const listing=marketRef(marketId(uid,key));const [s,owned,profile,priceDoc,c,listed]=await Promise.all([tx.get(r),tx.get(i),tx.get(p),tx.get(pr),tx.get(count),action==="sell"?tx.get(listing):Promise.resolve(null)]);if(!s.exists())throw Error("Activate wallet");const d=verified(s.data()),has=owned.exists()&&owned.data().owned===true;let next,paid;
if(action==="buy"){const entry=priceDoc.exists()?priceDoc.data():null,price=listingPrice(entry,defaultItemPrice(item)),currency=entry?.currency??"wd";if(price!==expectedPrice||currency!==expectedCurrency||has)throw Error("Price changed or already owned");next=verified(charge(d,currency,price,c.exists()?c.data():null));paid=currency==="wd"?{paidWd:price}:{paidUnit:currency,paidPrice:price};}
else{if(!has)throw Error("Not owned");if(profile.exists()&&profile.data().equipped===key)throw Error("Unequip item before selling");const old=owned.data();paid={...(old.paidWd?{paidWd:old.paidWd}:{}),...(old.paidPrice?{paidUnit:old.paidUnit,paidPrice:old.paidPrice}:{})};const v=refund({...item,...paid});next=verified({...d,wd:d.wd+v.wd,gs:d.gs+v.gs,rr:d.rr+v.rr,...(v.rs?{rsSpent:Math.max(0,(d.rsSpent??0)-v.rs*10),rsBonusMilli:(d.rsBonusMilli??0)+Math.max(0,v.rs*10-(d.rsSpent??0))*100}:{})});}
tx.set(r,{...next,shopItem:key,shopAction:action,shopAt:serverTimestamp()});tx.set(i,{owned:action==="buy",at:serverTimestamp(),...paid});if(action==="sell"&&listed?.exists()&&listed.data().active)tx.update(listing,{active:false,updatedAt:serverTimestamp()});return next;});}

// Member-owned listing and a no-fee atomic exchange. Item ownership carries
// its original official cost basis; peer pricing cannot mint extra buyback value.
const marketRef=id=>doc(db,"royalMarketListings",id);
const marketId=(uid,item)=>uid+"~"+item;
const marketGem=item=>item.startsWith("gem-")?item.slice(4):"";
function marketBasis(d){return {...(d.paidWd?{paidWd:d.paidWd}:{}),...(d.paidPrice?{paidPrice:d.paidPrice,paidUnit:d.paidUnit}:{})};}
const marketQuantity=d=>d.quantity??(d.active?1:0);
function marketRows(rows){return rows.map(x=>({id:x.id,...x.data(),quantity:marketQuantity(x.data())})).filter(x=>listingKey(x.item)&&SHOP_CURRENCIES.includes(x.currency)&&Number.isSafeInteger(x.price)&&x.price>0&&x.price<=1000000000&&Number.isSafeInteger(x.quantity)&&x.quantity>=0&&x.quantity<=1000000000&&(!x.active||x.quantity>0));}
function availableMarket(rows,uid){return marketRows(rows).filter(x=>x.seller!==uid&&x.active).sort((a,b)=>(b.updatedAt?.toMillis?.()??0)-(a.updatedAt?.toMillis?.()??0));}
export async function readOwnMemberListings(uid){
 ref(uid);return marketRows(await allRewardDocs(collection(db,"royalMarketListings"),[where("seller","==",uid)]));
}
export async function readMemberMarket(uid){
 ref(uid);const path=collection(db,"royalMarketListings");
 const [own,available]=await Promise.all([allRewardDocs(path,[where("seller","==",uid)]),allRewardDocs(path,[where("active","==",true)])]);
 return {own:marketRows(own),available:availableMarket(available,uid)};
}
// Watch every bounded query page. Rebuild subsequent pages if a boundary changes;
// never publish partial results or cache-only snapshots.
function watchRewardPages(path,clauses,callback,onError){
 let stopped=false;const pages=[],stops=[],tokens=[];
 function clearAfter(index){while(stops.length>index+1){stops.pop()?.();tokens.pop();}pages.length=Math.min(pages.length,index+1);}
 function subscribe(i,after){
  const token={};tokens[i]=token;
  stops[i]=onSnapshot(query(path,...clauses,...(after?[startAfter(after)]:[]),limit(200)),{includeMetadataChanges:true},snap=>{
   if(stopped||tokens[i]!==token||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
   const previous=pages[i]?.at(-1)?.id;pages[i]=snap.docs;
   if(snap.docs.length===200){
    if(stops[i+1]&&previous===snap.docs.at(-1).id){if(pages.length===stops.length&&pages.at(-1)?.length<200)callback(pages.flat());return;}
    clearAfter(i);subscribe(i+1,snap.docs.at(-1));
   }else{clearAfter(i);callback(pages.flat());}
  },onError);
 }
 subscribe(0,null);return ()=>{stopped=true;stops.forEach(stop=>stop?.());};
}
export function watchMemberMarket(uid,callback,onError){ref(uid);return watchRewardPages(collection(db,"royalMarketListings"),[where("active","==",true)],rows=>callback(availableMarket(rows,uid)),onError);}
export function watchMemberSales(uid,callback,onError){ref(uid);return watchRewardPages(collection(db,"royalMarketSales"),[where("seller","==",uid)],rows=>callback(rows.map(x=>({id:x.id,...x.data()})).filter(x=>x.seller===uid&&listingKey(x.item)&&Number.isSafeInteger(x.price)&&SHOP_CURRENCIES.includes(x.currency))),onError);}
export async function saveMemberListing(uid,item,price,currency,active,quantity=1){
 ref(uid);item=String(item);
 if(!listingKey(item)||!SHOP_CURRENCIES.includes(currency)||!Number.isSafeInteger(price)||price<1||price>1000000000||typeof active!=="boolean"||!Number.isSafeInteger(quantity)||quantity<0||quantity>1000000000||(active&&quantity<1)||(!marketGem(item)&&quantity>1))throw Error("Invalid listing");
 const me=await getDocFromServer(doc(db,"members",uid));if(!me.exists())throw Error("Member unavailable");
 if(active)await initializeWallet(uid);
 const r=marketRef(marketId(uid,item));await setDoc(r,{seller:uid,item,gender:me.data().gender??"male",price,currency,active,quantity,updatedAt:serverTimestamp()});
 const s=await getDocFromServer(r);if(!s.exists()||s.data().price!==price||s.data().currency!==currency||s.data().active!==active||s.data().quantity!==quantity)throw Error("Listing not confirmed");
 return {id:s.id,...s.data()};
}
export async function buyMemberListing(uid,listing){
 const buyer=ref(uid),{id,seller,item,price,currency}=listing;
 if(!seller||seller===uid||id!==marketId(seller,item)||!listingKey(item)||!SHOP_CURRENCIES.includes(currency)||!Number.isSafeInteger(price)||price<1||price>1000000000)throw Error("Invalid sale");
 await initializeWallet(uid);
 const gem=marketGem(item),sellerItem=doc(db,"royalInventory",seller,"items",item),buyerItem=doc(db,"royalInventory",uid,"items",item);
 const receipt=doc(collection(db,"royalMarketSales")),marker="market:"+receipt.id;
 // Rules can reject stale decrements before Firestore returns an ABORTED
 // transaction error. Retry only if a different sale actually changed stock.
 for(let attempt=0;attempt<5;attempt++){
 let observedQuantity;
 try{return await runTransaction(db,async tx=>{
  const [listed,owned]=await Promise.all([tx.get(marketRef(id)),gem?Promise.resolve(null):tx.get(sellerItem)]);
  if(!listed.exists()||!listed.data().active||listed.data().price!==price||listed.data().currency!==currency)throw Error("Listing changed");
  const quantity=marketQuantity(listed.data());observedQuantity=quantity;if(!Number.isSafeInteger(quantity)||quantity<1||quantity>1000000000)throw Error("Sold out");
  if(!gem&&(!owned.exists()||!owned.data().owned))throw Error("Item no longer available");
  const meta={giftId:marker,giftAt:serverTimestamp()},buyerDelta={...meta},sellerDelta={...meta};
  for(const unit of ["wd","gs","rr"]){const d=(gem===unit?1:0)-(currency===unit?price:0);if(d){buyerDelta[unit]=increment(d);sellerDelta[unit]=increment(-d);}}
  if(currency==="rs"){buyerDelta.rsSpent=increment(price*10);sellerDelta.rsBonusMilli=increment(price*1000);}
  tx.update(buyer,buyerDelta);tx.update(doc(db,"royalWallets",seller),sellerDelta);
  if(!gem){const basis=marketBasis(owned.data());tx.set(sellerItem,{owned:false,at:serverTimestamp(),...basis});tx.set(buyerItem,{owned:true,at:serverTimestamp(),...basis});}
  tx.set(receipt,{seller,buyer:uid,item,listing:id,price,currency,at:serverTimestamp()});
  tx.update(marketRef(id),{quantity:quantity-1,active:quantity>1,saleId:receipt.id,updatedAt:serverTimestamp()});
  return receipt.id;
 });}catch(error){
  if(error.code!=="permission-denied"||attempt===4||observedQuantity===undefined)throw error;
  const fresh=await getDocFromServer(marketRef(id));
  if(!fresh.exists()||!fresh.data().active||fresh.data().price!==price||fresh.data().currency!==currency||marketQuantity(fresh.data())>=observedQuantity)throw error;
 }
 }
}

// The gift directory is independent of the currently displayed gender tab.
export async function giftRecipients(uid){
 ref(uid);
 const me=await getDocFromServer(doc(db,"members",uid));
 if(!me.exists())throw Error("Member unavailable");
 const own=me.data(),isOwner=own.role==="owner",gender=own.gender==="female"?"female":"male",rows=[];
 let last=null;
 for(;;){
  const constraints=[...(isOwner?[]:[where("gender","==",gender)]),limit(200)];
  if(last)constraints.push(startAfter(last));
  const page=await getDocsFromServer(query(collection(db,"members"),...constraints));
  rows.push(...page.docs.map(d=>({...d.data(),uid:d.id})));
  if(page.size<200)break;last=page.docs.at(-1);
 }
 // The globally readable membership metadata supplies only the owner's ID;
 // no opposite-gender member profile or private wallet is exposed.
 if(!isOwner){
  const membership=await getDocFromServer(doc(db,"system","membership"));
  const ownerUid=membership.data()?.ownerUid;
  if(ownerUid&&!rows.some(x=>x.uid===ownerUid))rows.push({uid:ownerUid,role:"owner",gender:"male",sideNumber:1,memberNumber:1});
 }
 const result=[];
 for(const side of ["male","female"]){
  const members=rows.filter(x=>(x.gender==="female"?"female":"male")===side).sort((a,b)=>(Number(a.memberNumber)||0)-(Number(b.memberNumber)||0));
  members.forEach((x,i)=>{
   if(x.uid===uid||x.disabled===true||x.deleted===true||(!isOwner&&x.role!=="owner"&&side!==gender))return;
   const serial=x.role==="owner"?"M1":(side==="female"?"F":"M")+(x.sideNumber??i+1);
   result.push({uid:x.uid,label:serial+(x.role==="owner"?" A1":""),owner:x.role==="owner"});
  });
 }
 return result;
}
export async function giftSettings(){const s=await getDocFromServer(doc(db,"royalSettings","gifts"));return {ownerEnabled:true,memberEnabled:true,...(s.exists()?s.data():{}),crossGender:false};}
export async function saveGiftSettings(uid,s){ref(uid);await setDoc(doc(db,"royalSettings","gifts"),{ownerEnabled:!!s.ownerEnabled,memberEnabled:!!s.memberEnabled,crossGender:false});}
export async function sendGift(uid,to,unit,amount,mode="transfer"){
 const source=ref(uid);if(typeof to!=="string"||!to||to===uid||!["wd","gs","rr"].includes(unit)||!Number.isSafeInteger(amount)||amount<1||amount>1000000000||!["transfer","grant"].includes(mode))throw Error("Invalid gift");
 const receipt=doc(collection(db,"royalGifts")),receiver=doc(db,"royalWallets",to),batch=writeBatch(db);
 batch.set(receipt,{from:uid,to,unit,amount,mode,at:serverTimestamp()});
 const patch={giftId:receipt.id,giftAt:serverTimestamp()};
 if(mode==="transfer")batch.update(source,{...patch,[unit]:increment(-amount)});
 // Merge the three increments to safely initialize an absent recipient wallet
 // or atomically credit an existing one without reading its private balance.
 batch.set(receiver,{...patch,...Object.fromEntries(["wd","gs","rr"].map(k=>[k,increment(k===unit?amount:0)]))},{merge:true});
 await batch.commit();return receipt.id;
}
export async function giftHistory(uid){ref(uid);const coll=collection(db,"royalGifts");const results=await Promise.all(["from","to"].map(k=>getDocsFromServer(query(coll,where(k,"==",uid),limit(100)))));return results.flatMap(s=>s.docs.map(d=>({id:d.id,...d.data()}))).sort((a,b)=>(b.at?.seconds||0)-(a.at?.seconds||0));}

// Wallet credit ledger: Firestore verifies every ancestry edge and the
// actual saved group total. No local counter or personal Wazifa is credited.
const rateRef=()=>doc(db,"royalSettings","generation");
function checkedRate(first){if(!Number.isInteger(first)||first<10||first>100)throw Error("First generation must be 10–100%");return first;}
const firstFrom=s=>s.exists()?checkedRate(s.data().firstPercent):50;
export const generationRate=(depth,first=50)=>Math.max(10,checkedRate(first)-10*(depth-1));
export async function readGenerationRate(){return firstFrom(await getDocFromServer(rateRef()));}
export async function readGenerationRateStatus(){const s=await getDocFromServer(rateRef());return {firstPercent:firstFrom(s),saved:s.exists()};}
export async function saveGenerationRate(uid,first){ref(uid);await setDoc(rateRef(),{firstPercent:checkedRate(first)});const result=await readGenerationRateStatus();if(!result.saved||result.firstPercent!==first)throw Error("Generation rate not confirmed");return result;}
const creditRef=(uid,source)=>doc(db,"royalGenerationCredits",uid,"members",source);
export function watchGenerationEarnings(uid,onError=()=>{},onReady=()=>{}){
 ref(uid);
 let stopped=false,timer=null,refreshing=false,queue=Promise.resolve(),walletReady=null;
 const sources=new Map();
 const alive=()=>!stopped&&auth.currentUser?.uid===uid;
 const report=e=>{if(alive())onError(e);};
 async function certify(source,depth){
  const c=creditRef(uid,source);
  return runTransaction(db,async tx=>{
   if(!alive())throw Error("Session changed");
   const snap=await tx.get(c);
   if(snap.exists()){
    const old=snap.data();
    if(old.version===2){if(old.depth!==depth)throw Error("Generation mismatch");return old.count;}
    // Upgrade the old capped depth without replaying any earned recitations.
    tx.set(c,{depth,count:old.count,version:2,at:serverTimestamp()});return old.count;
   }
   tx.set(c,{depth,count:0,version:2,at:serverTimestamp()});return 0;
  });
 }
 async function credit(source,entry){
  if(!alive()||sources.get(source)!==entry||!entry.stop||entry.latest<=entry.count)return;
  if(!walletReady)walletReady=initializeWallet(uid).catch(e=>{walletReady=null;throw e;});
  await walletReady;
  const r=ref(uid),c=creditRef(uid,source),stats=doc(db,"wazaifGroupStats","main","members",source);
  entry.count=await runTransaction(db,async tx=>{
   if(!alive())throw Error("Session changed");
   const [wallet,ledger,record,setting]=await Promise.all([tx.get(r),tx.get(c),tx.get(stats),tx.get(rateRef())]);
   const old=ledger.data(),n=record.exists()?record.data().total:0;
   if(!old||!Number.isSafeInteger(n)||n<0)throw Error("Invalid generation record");
   if(n<=old.count)return old.count;
   if(old.version!==2)throw Error('Generation proof needs upgrade');
   const baseMilli=groupEarnedMilli(record.exists()?record.data():null),priorBase=old.baseMilli??old.count*100;
   const delta=baseMilli-priorBase,rate=generationRate(old.depth,firstFrom(setting)),carry=old.remainder??0;
   if(!Number.isSafeInteger(delta)||delta<0)throw Error("Invalid generation earning base");
   const fraction=(delta%100)*rate+carry;
   const bonus=(verified(wallet.data()).rsBonusMilli??0)+Math.floor(delta/100)*rate+Math.floor(fraction/100);
   if(!Number.isSafeInteger(bonus)||bonus>9000000000000000)throw Error("Generation balance limit");
   tx.update(c,{count:n,baseMilli,remainder:fraction%100,at:serverTimestamp()});
   tx.update(r,{rsBonusMilli:bonus,rsCreditSource:source,rsCreditAt:serverTimestamp()});
   return n;
  });
 }
 function enqueue(source,entry){
  if(!alive()||sources.get(source)!==entry||!entry.stop||entry.queued||entry.latest<=entry.count)return;
  entry.queued=true;
  queue=queue.then(()=>credit(source,entry)).then(()=>{entry.queued=false;if(entry.latest>entry.count)enqueue(source,entry);},err=>{entry.queued=false;report(err);});
 }
 async function scan(){
  if(!alive()||refreshing)return;
  refreshing=true;
  try{
   const me=(await getDocFromServer(doc(db,"members",uid))).data();
   if(!me||!alive())return;
   const children=new Map();let last=null;
   do{
    const clauses=[...(me.role==="owner"?[]:[where("gender","==",me.gender||"male")]),...(last?[startAfter(last)]:[]),limit(200)];
    const page=await getDocsFromServer(query(collection(db,"members"),...clauses));
    for(const s of page.docs){const d=s.data();if(!d.inviterUid||s.id===uid)continue;const a=children.get(d.inviterUid)||[];a.push({uid:s.id,active:me.role==="owner"||(!d.disabled&&!d.deleted)});children.set(d.inviterUid,a);}
    last=page.size===200?page.docs.at(-1):null;
   }while(last&&alive());
   const pending=(children.get(uid)||[]).map(d=>({...d,depth:1})),seen=new Set([uid]);
   for(let i=0;i<pending.length&&alive();i++){
    const d=pending[i];if(seen.has(d.uid))continue;seen.add(d.uid);
    let entry=sources.get(d.uid);
    if(!entry){const count=await certify(d.uid,d.depth);if(!alive())return;entry={count,latest:count,stop:null,queued:false};sources.set(d.uid,entry);}
    if(d.active&&!entry.stop){
     entry.stop=onSnapshot(doc(db,"wazaifGroupStats","main","members",d.uid),{includeMetadataChanges:true},s=>{
      if(!alive()||s.metadata.fromCache||s.metadata.hasPendingWrites)return;
      const n=s.exists()?s.data().total:0;if(Number.isSafeInteger(n)&&n>=0){entry.latest=n;enqueue(d.uid,entry);}
     },e=>{entry.stop=null;report(e);});
    }else if(!d.active&&entry.stop){entry.stop();entry.stop=null;}
    if(d.active)enqueue(d.uid,entry);
    for(const child of children.get(d.uid)||[])pending.push({...child,depth:Math.min(10,d.depth+1)});
   }
   for(const [source,entry] of sources)if(!seen.has(source)){entry.stop?.();sources.delete(source);}
   if(alive())onReady();
  }catch(e){report(e);}finally{refreshing=false;if(alive())timer=setTimeout(scan,60000);}
 }
 void scan();
 return ()=>{stopped=true;clearTimeout(timer);for(const e of sources.values())e.stop?.();sources.clear();};
}
