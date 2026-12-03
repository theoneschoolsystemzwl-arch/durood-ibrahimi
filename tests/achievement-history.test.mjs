import assert from "node:assert/strict";
import {configuredMissions,historicalCertificates} from "../scripts/sync-achievement-history.mjs";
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
