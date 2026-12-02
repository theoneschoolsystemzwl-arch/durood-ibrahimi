import {auth,db} from "./firebase-client.js";
import {doc,getDocFromServer,runTransaction} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
export const RATE=100000;
export const MILESTONES=Object.freeze([100,1000,10000,100000,1000000,10000000].map((target,i)=>Object.freeze({target,reward:[100,500,1000,5000,25000,100000][i]})));
export const CURRENCIES=Object.freeze([{code:"wd",name:"White Diamond",symbol:"💎",color:"#cceaff"},{code:"gs",name:"Golden Sapphire",symbol:"◆",color:"#f0c43e"},{code:"rr",name:"Royal Ruby",symbol:"♦",color:"#f47b9a"}]);
function ref(uid){if(!uid||auth.currentUser?.uid!==uid)throw Error("Sign in again");return doc(db,"royalWallets",uid);}
function verified(d){if(!d||!["wd","gs","rr"].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0&&d[k]<=9000000000000000))throw Error("Invalid wallet");const claimed=d.claimed??0;if(!Number.isInteger(claimed)||claimed<0||claimed>MILESTONES.length)throw Error("Invalid claim index");return {...d,claimed};}
export async function readWallet(uid){const r=ref(uid),s=await getDocFromServer(r);return s.exists()?verified(s.data()):null;}
export async function initializeWallet(uid){const r=ref(uid);return runTransaction(db,async tx=>{const s=await tx.get(r);if(s.exists())return verified(s.data());const d={wd:0,gs:0,rr:0,claimed:0};tx.set(r,d);return d;});}
export async function exchange(uid,from,amount){if(!["wd","gs"].includes(from)||!Number.isSafeInteger(amount)||amount<=0||amount>90000000000)throw Error("Invalid amount");const to=from==="wd"?"gs":"rr",cost=amount*RATE,r=ref(uid);
return runTransaction(db,async tx=>{const s=await tx.get(r);if(!s.exists())throw Error("Initialize wallet first");const d=verified(s.data());if(d[from]<cost)throw Error("Insufficient balance");const next=verified({...d,[from]:d[from]-cost,[to]:d[to]+amount});tx.set(r,next);return next;});}

export async function readRecordedTotal(uid){ref(uid);const s=await getDocFromServer(doc(db,"memberCounts",uid));const n=s.exists()?s.data().total:0;if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid recorded total");return n;}
export async function claimNext(uid){const r=ref(uid),count=doc(db,"memberCounts",uid);
return runTransaction(db,async tx=>{const [s,c]=await Promise.all([tx.get(r),tx.get(count)]);if(!s.exists())throw Error("Initialize wallet first");const d=verified(s.data()),m=MILESTONES[d.claimed];if(!m||!c.exists()||!Number.isSafeInteger(c.data().total)||c.data().total<m.target)throw Error("Milestone not reached");const next=verified({...d,wd:d.wd+m.reward,claimed:d.claimed+1});tx.set(r,next);return next;});}
