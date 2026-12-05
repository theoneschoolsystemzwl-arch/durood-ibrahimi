import assert from "node:assert/strict";
import {configuredMissions,historicalCertificates} from "../public/royal-history.js";
const rewards=Array(102).fill(0);rewards[10]=100;rewards[20]=200;rewards[50]=500;rewards[51]=1000;
const missions=configuredMissions({rewards,layout:[
{id:"Daily",rows:[{id:11,target:100}]},
{id:"Weekly",rows:[{id:21,target:1000}]},
{id:"Monthly",rows:[{id:"row-custom",target:2000,reward:300}]},
{id:"Annual",rows:[{id:"row-year",target:2400,reward:500}]},
{id:"Lifetime",rows:[{id:51,target:100},{id:52,target:1000}]},
{id:"Hourly",rows:[{id:"row-hour",target:100,reward:999}]}
]});
assert.equal(missions.length,4);
const options={summary:{total:2400,day:"2026-12-02",today:400},rows:[{date:"2026-11-28",count:1000},{date:"2026-11-29",count:1000}],joined:"2026-11-28",today:"2026-12-03",missions};
const certs=historicalCertificates(options);
assert.equal(certs.filter(x=>x.category==="Daily").length,3);
assert.equal(certs.filter(x=>x.category==="Weekly").length,1);
assert.equal(certs.find(x=>x.category==="Monthly").count,2000);
assert.equal(certs.find(x=>x.category==="Annual").count,2400);
assert.equal(new Set(certs.map(x=>x.id)).size,certs.length);
assert.deepEqual(historicalCertificates(options),certs);
assert.equal(historicalCertificates({...options,joined:"2026-12-01"}).filter(x=>x.category==="Daily").length,1);
assert.throws(()=>historicalCertificates({...options,summary:{total:1}}),/exceed/);
console.log("2400 historical readings: daily, weekly, monthly, annual, stable certificate IDs and no double count passed");

const {missingManualGroupCount,effectiveGroupHistory}=await import("../public/royal-history.js");
assert.equal(missingManualGroupCount({total:100,manualTotal:200},100),200);
assert.equal(missingManualGroupCount({total:100,manualTotal:200},300),0);
assert.equal(missingManualGroupCount({total:100,manualTotal:200},99),null);
assert.equal(missingManualGroupCount({total:0,manualTotal:200},0),200);
assert.equal(missingManualGroupCount({total:100,manualTotal:200},301),null);
const evidence=effectiveGroupHistory({total:100,day:"2026-12-02",today:100},[],[{id:"2026-12-02",count:200}],200);
assert.deepEqual(evidence,{summary:{total:300},rows:[{id:"2026-12-02",count:300}]});
assert.equal(historicalCertificates({...evidence,missions,joined:"2026-11-01",today:"2026-12-03"}).find(x=>x.category==="Daily").count,300);
assert.throws(()=>effectiveGroupHistory({total:100},[],[{id:"2026-12-02",count:200}],400),/credit evidence/);
console.log("Manual historical gap, already-covered counts, and separate achievement credit validated");

const {prayerRewards,prayerCount,prayerCertificates}=await import("../public/royal-history.js");
assert.deepEqual(prayerRewards(),[100,200,300,400,500]);
assert.equal(prayerCount({fajr:"jamat",dhuhr:"solo",asr:"made",maghrib:"missed",isha:"clear",tahajjud:"solo"}),3);
const full={fajr:"jamat",dhuhr:"solo",asr:"solo",maghrib:"jamat",isha:"solo"};
const prayers=prayerCertificates([{id:"2026-12-04",statuses:full},{id:"2026-12-05",statuses:full},{id:"2026-12-06",statuses:{fajr:"solo",dhuhr:"jamat"}},{id:"2026-12-07",statuses:full}],null,"2026-12-06");
assert.equal(prayers.length,7);
assert.equal(prayers.filter(x=>x.period==="2026-12-05").reduce((a,b)=>a+b.amount,0),500);
assert.equal(prayers.filter(x=>x.period==="2026-12-06").reduce((a,b)=>a+b.amount,0),200);
assert.equal(new Set(prayers.map(x=>x.id)).size,7);
assert.deepEqual(prayerCertificates([{id:"2026-12-05",statuses:full}],{prayerRewards:[10,10,30,40,50]},"2026-12-05").map(x=>x.amount),[10,20,10,10]);
assert.throws(()=>prayerRewards({prayerRewards:[100,0,300,400,500]}));
console.log("Daily prayer rewards: five unique increments, no double payout, daily reset, configurable cumulative rates, no future or prelaunch claims");
