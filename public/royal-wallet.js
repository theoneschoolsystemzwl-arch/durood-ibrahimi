import {auth,db} from "./firebase-client.js";
import {doc,collection,query,limit,getDocsFromServer,getDocFromServer,runTransaction,serverTimestamp,setDoc,writeBatch,increment,where,startAfter,onSnapshot} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {SHOP} from "./royal-catalog.js?v=3";
export const WD_PER_GS=250000, GS_PER_RR=2;
export const exchangeRate=from=>from==='wd'?WD_PER_GS:GS_PER_RR;
export const MILESTONES=Object.freeze([100,1000,10000,100000,1000000,10000000].map((target,i)=>Object.freeze({target,reward:[100,500,1000,5000,25000,100000][i]})));
export const RS_TICKS_PER_RUPEE=10;
export const CURRENCIES=Object.freeze([{code:"wd",name:"White Diamond",symbol:"💎",color:"#cceaff"},{code:"gs",name:"Golden Sapphire",symbol:"◆",color:"#f0c43e"},{code:"rr",name:"Royal Ruby",symbol:"♦",color:"#f47b9a"}]);
function ref(uid){if(!uid||auth.currentUser?.uid!==uid)throw Error("Sign in again");return doc(db,"royalWallets",uid);}
function verified(d){if(!d||!["wd","gs","rr"].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0&&d[k]<=9000000000000000))throw Error("Invalid wallet");const claimed=d.claimed??0;if(!Number.isInteger(claimed)||claimed<0||claimed>MILESTONES.length)throw Error("Invalid claim index");const spent=d.rsSpent??0;if(!Number.isSafeInteger(spent)||spent<0||spent>9000000000000000)throw Error("Invalid RS spending");return {...d,claimed};}
export async function readWallet(uid){const r=ref(uid),s=await getDocFromServer(r);return s.exists()?verified(s.data()):null;}
export function watchWallet(uid,callback,onError){const r=ref(uid);return onSnapshot(r,{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)callback(s.exists()?verified(s.data()):null);},onError);}
export const defaultGemPrice=unit=>unit==="rr"?1000000:0;
export const defaultItemPrice=item=>item.price*({WD:1,GS:250000,RR:500000}[item.unit]);
export const itemPrice=(item,prices={})=>prices[String(item.id)]??defaultItemPrice(item);
export const gemPrice=(unit,prices={})=>prices["gem-"+unit]??defaultGemPrice(unit);
export async function readPrices(){const snap=await getDocsFromServer(query(collection(db,"royalPrices"),limit(110)));return Object.fromEntries(snap.docs.map(x=>[x.id,x.data().price]).filter(([,n])=>Number.isSafeInteger(n)&&n>0&&n<=1000000000));}
export async function savePrice(uid,key,price){ref(uid);if(!/^(?:[1-9][0-9]?|100|gem-(?:wd|gs|rr))$/.test(key)||!Number.isSafeInteger(price)||price<1||price>1000000000)throw Error("Invalid price");await setDoc(doc(db,"royalPrices",key),{price});}
export async function buyGem(uid,unit,expectedPrice){
 if(!["wd","gs","rr"].includes(unit))throw Error("Unknown gem");
 const r=ref(uid),count=doc(db,"wazaifGroupStats","main","members",uid),pr=doc(db,"royalPrices","gem-"+unit);
 await initializeWallet(uid);
 return runTransaction(db,async tx=>{const [s,c,p]=await Promise.all([tx.get(r),tx.get(count),tx.get(pr)]);const d=verified(s.data()),price=p.exists()?p.data().price:defaultGemPrice(unit),spent=(d.rsSpent??0)+price*10;
 if(price!==expectedPrice||!Number.isSafeInteger(price)||price<1||!Number.isSafeInteger(spent)||!c.exists()||!Number.isSafeInteger(c.data().total)||c.data().total<spent)throw Error("Price not set or insufficient RS");
 const next=verified({...d,[unit]:d[unit]+1,rsSpent:spent});tx.set(r,next);return next;});
}
export async function initializeWallet(uid){const r=ref(uid);return runTransaction(db,async tx=>{const s=await tx.get(r);if(s.exists())return verified(s.data());const d={wd:0,gs:0,rr:0,claimed:0};tx.set(r,d);return d;});}
export async function exchange(uid,from,amount){if(!["wd","gs"].includes(from)||!Number.isSafeInteger(amount)||amount<=0||amount>90000000000)throw Error("Invalid amount");const to=from==="wd"?"gs":"rr",cost=amount*exchangeRate(from),r=ref(uid);
return runTransaction(db,async tx=>{const s=await tx.get(r);if(!s.exists())throw Error("Initialize wallet first");const d=verified(s.data());if(d[from]<cost)throw Error("Insufficient balance");const next=verified({...d,[from]:d[from]-cost,[to]:d[to]+amount});tx.set(r,next);return next;});}

export async function readRecordedTotal(uid){if(!auth.currentUser||!uid)throw Error("Sign in");const s=await getDocFromServer(doc(db,"wazaifGroupStats","main","members",uid));const n=s.exists()?s.data().total:0;if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid group total");return n;}
export async function claimNext(uid){const r=ref(uid),count=doc(db,"wazaifGroupStats","main","members",uid);
return runTransaction(db,async tx=>{const [s,c]=await Promise.all([tx.get(r),tx.get(count)]);if(!s.exists())throw Error("Initialize wallet first");const d=verified(s.data()),m=MILESTONES[d.claimed];if(!m||!c.exists()||!Number.isSafeInteger(c.data().total)||c.data().total<m.target)throw Error("Milestone not reached");const next=verified({...d,wd:d.wd+m.reward,claimed:d.claimed+1});tx.set(r,next);return next;});}

function itemFor(id){const item=SHOP.find(x=>String(x.id)===String(id));if(!item)throw Error("Unknown item");return item;}
export function refund(item){if(Number.isSafeInteger(item.paidWd)&&item.paidWd>0)return {wd:Math.floor(item.paidWd/2),gs:0,rr:0};const u=item.unit.toLowerCase(),out={wd:0,gs:0,rr:0};out[u]=Math.floor(item.price/2);if(item.price%2){if(u==="rr")out.gs=1;else if(u==="gs")out.wd=125000;else throw Error("Invalid price");}return out;}
// The selling gallery receives only catalog decorations, without identity or photo fields.
export async function readShopAvatars(cursor=null){if(!auth.currentUser)throw Error("Sign in");const clauses=[where("equipped",">",""),...(cursor?[startAfter(cursor)]:[]),limit(100)];const snap=await getDocsFromServer(query(collection(db,"royalProfiles"),...clauses));return {items:snap.docs.filter(s=>s.id!==auth.currentUser.uid).map(s=>SHOP.find(x=>String(x.id)===s.data().equipped)).filter(Boolean),cursor:snap.docs.at(-1)||null,more:snap.size===100};}
export async function readCollection(uid){if(!auth.currentUser)throw Error("Sign in");const snap=await getDocsFromServer(query(collection(db,"royalInventory",uid,"items"),limit(100)));return snap.docs.filter(s=>s.data().owned===true).map(s=>{const item=SHOP.find(x=>String(x.id)===s.id);return item?{...item,...(s.data().paidWd?{paidWd:s.data().paidWd}:{})}:null;}).filter(Boolean);}
export async function readEquipped(uid){if(!auth.currentUser)throw Error("Sign in");const s=await getDocFromServer(doc(db,"royalProfiles",uid));return s.exists()?SHOP.find(x=>String(x.id)===s.data().equipped)||null:null;}
export async function equip(uid,id){ref(uid);const key=id===""?"":String(itemFor(id).id);await setDoc(doc(db,"royalProfiles",uid),{equipped:key});}
export async function tradeItem(uid,id,action,expectedPrice){const item=itemFor(id),key=String(item.id),r=ref(uid),i=doc(db,"royalInventory",uid,"items",key),p=doc(db,"royalProfiles",uid),pr=doc(db,"royalPrices",key);
if(!["buy","sell"].includes(action))throw Error("Invalid action");
return runTransaction(db,async tx=>{const [s,owned,profile,priceDoc]=await Promise.all([tx.get(r),tx.get(i),tx.get(p),tx.get(pr)]);if(!s.exists())throw Error("Activate wallet");const d=verified(s.data()),has=owned.exists()&&owned.data().owned===true;let next,paidWd;
if(action==="buy"){paidWd=priceDoc.exists()?priceDoc.data().price:defaultItemPrice(item);if(paidWd!==expectedPrice||!Number.isSafeInteger(paidWd)||paidWd<1||has||d.wd<paidWd)throw Error("Already owned or insufficient diamonds");next=verified({...d,wd:d.wd-paidWd});}
else{if(!has)throw Error("Not owned");if(profile.exists()&&profile.data().equipped===key)throw Error("Unequip item before selling");paidWd=owned.data().paidWd;const v=refund({...item,paidWd});next=verified({...d,wd:d.wd+v.wd,gs:d.gs+v.gs,rr:d.rr+v.rr});}
tx.set(r,{...next,shopItem:key,shopAction:action,shopAt:serverTimestamp()});tx.set(i,{owned:action==="buy",at:serverTimestamp(),...(paidWd?{paidWd}:{})});return next;});}

export async function giftSettings(){const s=await getDocFromServer(doc(db,"royalSettings","gifts"));return {ownerEnabled:true,memberEnabled:true,crossGender:false,...(s.exists()?s.data():{})};}
export async function saveGiftSettings(uid,s){ref(uid);await setDoc(doc(db,"royalSettings","gifts"),{ownerEnabled:!!s.ownerEnabled,memberEnabled:!!s.memberEnabled,crossGender:!!s.crossGender});}
export async function sendGift(uid,to,unit,amount,mode="transfer"){
 const source=ref(uid);if(typeof to!=="string"||!to||to===uid||!["wd","gs","rr"].includes(unit)||!Number.isSafeInteger(amount)||amount<1||amount>1000000000||!["transfer","grant"].includes(mode))throw Error("Invalid gift");
 const receipt=doc(collection(db,"royalGifts")),receiver=doc(db,"royalWallets",to),batch=writeBatch(db);
 batch.set(receipt,{from:uid,to,unit,amount,mode,at:serverTimestamp()});
 const patch={giftId:receipt.id,giftAt:serverTimestamp()};
 if(mode==="transfer")batch.update(source,{...patch,[unit]:increment(-amount)});
 batch.update(receiver,{...patch,[unit]:increment(amount)});
 await batch.commit();return receipt.id;
}
export async function giftHistory(uid){ref(uid);const coll=collection(db,"royalGifts");const results=await Promise.all(["from","to"].map(k=>getDocsFromServer(query(coll,where(k,"==",uid),limit(100)))));return results.flatMap(s=>s.docs.map(d=>({id:d.id,...d.data()}))).sort((a,b)=>(b.at?.seconds||0)-(a.at?.seconds||0));}
