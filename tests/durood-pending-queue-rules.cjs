// Focused Rules tests for the write-only Durood fallback queue.
const fs=require("node:fs");
const {initializeTestEnvironment,assertSucceeds,assertFails}=require("@firebase/rules-unit-testing");
const {doc,collection,query,limit,getDoc,getDocs,setDoc,updateDoc,deleteDoc}=require("firebase/firestore");
(async()=>{
 const env=await initializeTestEnvironment({projectId:"demo-durood",
   firestore:{rules:fs.readFileSync("firestore.rules","utf8")}});
 const a="queue-owner-a",b="queue-owner-b",id="0123456789abcdef0123456789abcdef";
 try{
  const unauth=env.unauthenticatedContext().firestore();
  const owner=env.authenticatedContext(a).firestore();
  const other=env.authenticatedContext(b).firestore();
  const ref=doc(owner,"duroodPending",a,"items",id);
  const payload={uid:a,day:"2026-12-22",amount:17,source:"tasbih",createdAtMs:1797940000000};
  await assertSucceeds(setDoc(ref,payload));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(getDocs(query(collection(owner,"duroodPending",a,"items"),limit(100))));
  await assertFails(getDoc(doc(other,"duroodPending",a,"items",id)));
  await assertFails(getDocs(query(collection(other,"duroodPending",a,"items"),limit(100))));
  await assertFails(setDoc(doc(other,"duroodPending",a,"items",id),payload));
  await assertFails(setDoc(doc(unauth,"duroodPending",a,"items",id),payload));
  await assertSucceeds(setDoc(ref,payload));
  await assertFails(updateDoc(ref,{amount:18}));
  await assertFails(setDoc(doc(owner,"duroodPending",a,"items","bad-id"),payload));
  await assertFails(setDoc(doc(owner,"duroodPending",a,"items","1123456789abcdef0123456789abcdef"),{...payload,amount:1001}));
  await assertFails(setDoc(doc(owner,"duroodPending",a,"items","2123456789abcdef0123456789abcdef"),{...payload,uid:b}));
  await assertSucceeds(deleteDoc(ref));
  console.log("Durood pending queue Rules passed: self-only, read-independent create, immutable retry, bounded payload.");
 }finally{await env.cleanup();}
})().catch(error=>{console.error(error);process.exitCode=1;});
