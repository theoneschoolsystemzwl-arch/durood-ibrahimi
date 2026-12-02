import {auth,db} from "./firebase-client.js";
import {doc,getDocFromServer,runTransaction} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
export const RATE=100000;
export const CURRENCIES=Object.freeze([{code:"wd",name:"White Diamond",symbol:"💎",color:"#cceaff"},{code:"gs",name:"Golden Sapphire",symbol:"◆",color:"#f0c43e"},{code:"rr",name:"Royal Ruby",symbol:"♦",color:"#f47b9a"}]);
function ref(uid){if(!uid||auth.currentUser?.uid!==uid)throw Error("Sign in again");return doc(db,"royalWallets",uid);}
function verified(d){if(!d||!["wd","gs","rr"].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0&&d[k]<=9000000000000000))throw Error("Invalid wallet");return d;}
export async function readWallet(uid){const r=ref(uid),s=await getDocFromServer(r);return s.exists()?verified(s.data()):null;}
export async function initializeWallet(uid){const r=ref(uid);return runTransaction(db,async tx=>{const s=await tx.get(r);if(s.exists())return verified(s.data());const d={wd:0,gs:0,rr:0};tx.set(r,d);return d;});}
export async function exchange(uid,from,amount){if(!["wd","gs"].includes(from)||!Number.isSafeInteger(amount)||amount<=0||amount>90000000000)throw Error("Invalid amount");const to=from==="wd"?"gs":"rr",cost=amount*RATE,r=ref(uid);
return runTransaction(db,async tx=>{const s=await tx.get(r);if(!s.exists())throw Error("Initialize wallet first");const d=verified(s.data());if(d[from]<cost)throw Error("Insufficient balance");const next=verified({...d,[from]:d[from]-cost,[to]:d[to]+amount});tx.set(r,next);return next;});}
