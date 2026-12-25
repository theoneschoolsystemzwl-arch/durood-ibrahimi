const fs=require("node:fs");
const assert=require("node:assert/strict");
const {initializeTestEnvironment,assertSucceeds,assertFails}=require("@firebase/rules-unit-testing");
const {doc,setDoc,getDoc,updateDoc,serverTimestamp}=require("firebase/firestore");

(async()=>{
 const uid="w2-duration-member";
 const env=await initializeTestEnvironment({
  projectId:"demo-durood-w2",
  firestore:{rules:fs.readFileSync("firestore.rules","utf8")}
 });
 try{
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   await setDoc(doc(db,"members",uid),{
    uid,username:"w2member",name:"W2 Member",memberNumber:2,role:"member",gender:"male",disabled:false
   });
   await setDoc(doc(db,"activeLogins",uid),{
    sessionId:"w2-device",authTime:1700000000,claimedAt:new Date()
   });
   await setDoc(doc(db,"memberWazaif",uid,"items","W2DurationFixture"),{
    uid,wNumber:2,kind:"fixed",title:"Ayat-ul-Kursi",arabic:"الله لا إله إلا هو",
    instructions:"Read daily",purpose:"Personal",goal:1000,
    startDate:"2026-11-12",endDate:"2026-12-25",durationDays:44,
    total:119592,today:2718,day:"2026-12-25",
    dailyLedger:{"2026-12-25":{count:2718,durationMs:1000,intervals:1,tasbihCount:2718,manualCount:0}},
    goalSchedule:{"2026-12-25":1000},continuePeriods:[],
    createdAt:new Date(),updatedAt:new Date()
   });
  });
  const member=env.authenticatedContext(uid,{auth_time:1700000000}).firestore();
  const ref=doc(member,"memberWazaif",uid,"items","W2DurationFixture");
  await assertSucceeds(updateDoc(ref,{
   durationDays:46,endDate:"2026-12-27",updatedAt:serverTimestamp()
  }));
  let saved=(await getDoc(ref)).data();
  assert.equal(saved.durationDays,46);
  assert.equal(saved.endDate,"2026-12-27");
  assert.equal(saved.startDate,"2026-11-12");
  assert.equal(saved.total,119592);
  assert.equal(saved.today,2718);
  assert.deepEqual(saved.dailyLedger,{"2026-12-25":{count:2718,durationMs:1000,intervals:1,tasbihCount:2718,manualCount:0}});
  assert.deepEqual(saved.goalSchedule,{"2026-12-25":1000});
  assert.equal(saved.title,"Ayat-ul-Kursi");
  await assertFails(updateDoc(ref,{
   durationDays:45,endDate:"2026-12-26",updatedAt:serverTimestamp()
  }));
  await assertFails(updateDoc(ref,{
   durationDays:47,endDate:"2026-12-28",startDate:"2026-11-13",updatedAt:serverTimestamp()
  }));
  await assertFails(updateDoc(ref,{
   durationDays:47,endDate:"2026-12-28",dailyLedger:{},updatedAt:serverTimestamp()
  }));
  await assertFails(updateDoc(ref,{
   durationDays:47,endDate:"2026-12-28",total:0,updatedAt:serverTimestamp()
  }));
  await assertFails(updateDoc(ref,{
   durationDays:47,endDate:"2026-99-99",updatedAt:serverTimestamp()
  }));
  saved=(await getDoc(ref)).data();
  assert.equal(saved.durationDays,46);
  assert.equal(saved.endDate,"2026-12-27");
  assert.equal(saved.total,119592);
  assert.equal(saved.dailyLedger["2026-12-25"].count,2718);
  console.log("W2 Spark rules passed: 44 -> 46 days saved; start date, counts, goals and ledger preserved; unauthorized fields denied.");
 }finally{
  await env.cleanup();
 }
})().catch(error=>{console.error(error);process.exit(1);});
