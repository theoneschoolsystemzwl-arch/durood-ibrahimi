// Verify the actual wallet API using a server-only Firestore double.
import assert from "node:assert/strict";
import fs from "node:fs";
import {prayerRewards,isPrayerRow} from "../public/royal-history.js";
const records=new Map([["wazaifSettings/group",{active:true}]]);
let rejectWrite=false,ignoreWrite=false;
globalThis.__royalStatusTest={
 auth:{currentUser:{uid:"owner"}},db:{},SHOP:[],prayerRewards,isPrayerRow,
 doc:(_db,...path)=>path.join("/"),
 collection:(_db,...path)=>path.join("/"),where:(...args)=>args,limit:n=>n,startAfter:s=>s.id,
 query:(path,...clauses)=>({path,clauses}),
 getDocsFromServer:async({path,clauses})=>({docs:[...records.entries()].filter(([key,d])=>key.startsWith(path+"/")&&key.split("/").length===path.split("/").length+1&&clauses.filter(Array.isArray).every(([field,op,value])=>d[field]===value)).map(([key,d])=>({id:key.split("/").at(-1),data:()=>d}))}),
 getDocFromServer:async path=>({exists:()=>records.has(path),data:()=>records.get(path)}),
 setDoc:async(path,data)=>{if(rejectWrite)throw Error("denied");if(!ignoreWrite)records.set(path,data);},
 runTransaction:async(_db,fn)=>fn({get:async path=>({exists:()=>records.has(path),data:()=>records.get(path)}),set:(path,data)=>{if(rejectWrite)throw Error("denied");if(!ignoreWrite)records.set(path,data);}}),
 serverTimestamp:()=>({toMillis:()=>123})
};
const source=fs.readFileSync("public/royal-wallet.js","utf8").replace(/^import .*;$/gm,"");
const api=await import("data:text/javascript;base64,"+Buffer.from("const {auth,db,SHOP,doc,getDocFromServer,setDoc,runTransaction,serverTimestamp,collection,where,limit,startAfter,query,getDocsFromServer,prayerRewards,isPrayerRow}=globalThis.__royalStatusTest;\n"+source).toString("base64"));
assert.deepEqual(await api.readExchangeRates(),{wdPerYd:250000,ydPerRr:2});
assert.deepEqual(await api.saveExchangeRates("owner",25000,40),{wdPerYd:25000,ydPerRr:40});
await assert.rejects(api.saveExchangeRates("owner",0,40),/Invalid exchange rate/);
await assert.rejects(api.saveExchangeRates("owner",1,1.5),/Invalid exchange rate/);
await assert.rejects(api.saveExchangeRates("other",1,1),/Sign in/);
records.set("royalWallets/owner",{wd:100000,gs:39,rr:0,claimed:0});
await assert.rejects(api.exchange("owner","wd",1,250000),/rate changed/);
assert.equal(records.get("royalWallets/owner").wd,100000);
assert.equal((await api.exchange("owner","wd",1,25000)).wd,75000);
assert.equal((await api.exchange("owner","gs",1,40)).rr,1);
await assert.rejects(api.exchange("owner","gs",1,40),/Insufficient balance/);
ignoreWrite=true;
await assert.rejects(api.saveExchangeRates("owner",30000,40),/not confirmed/);
ignoreWrite=false;
assert.deepEqual(await api.readGenerationRateStatus(),{firstPercent:50,saved:false});
assert.deepEqual(await api.readGroupRateStatus(),{count:1000,rupees:100,saved:false,active:true,supported:true});
assert.deepEqual(await api.saveGenerationRate("owner",75),{firstPercent:75,saved:true});
assert.deepEqual(await api.saveGroupRate("owner","G1",1000,200),{count:1000,rupees:200,saved:true,active:true,supported:true});
assert.equal((await api.readGenerationRateStatus()).saved,true);
assert.equal((await api.readGroupRateStatus()).saved,true);
records.set("wazaifSettings/group",{active:false});
assert.equal((await api.readGroupRateStatus()).active,false);
records.set("wazaifSettings/group",{active:true});
assert.equal((await api.saveGroupRate("owner","G1",1000,0)).active,false);
assert.equal((await api.readGroupRateStatus("G2")).supported,false);
rejectWrite=true;
await assert.rejects(api.saveGenerationRate("owner",65),/denied/);
await assert.rejects(api.saveGroupRate("owner","G1",1000,100),/denied/);
rejectWrite=false;ignoreWrite=true;
await assert.rejects(api.saveGenerationRate("owner",65),/not confirmed/);
await assert.rejects(api.saveGroupRate("owner","G1",1000,100),/not confirmed/);
ignoreWrite=false;
assert.deepEqual(await api.saveGemRate("owner","wd",250,"rs"),{listPrice:250,discount:0,active:false,currency:"rs",price:250,publishedAt:0});
records.set("royalPrices/gem-gs",{listPrice:400,price:360,discount:10,active:true,currency:"rs",publishedAt:{toMillis:()=>80}});
assert.deepEqual(await api.saveGemRate("owner","gs",600,"wd"),{listPrice:600,price:540,discount:10,active:true,currency:"wd",publishedAt:80});
assert.equal((await api.saveGemRate("owner","rr",500000,"rs")).active,true);
await assert.rejects(api.saveGemRate("owner","wd",0,"rs"),/Invalid gem rate/);
ignoreWrite=true;
await assert.rejects(api.saveGemRate("owner","wd",300,"rs"),/not confirmed/);
ignoreWrite=false;
assert.equal((await api.readAchievementRewards())[10],0);
assert.equal((await api.saveAchievementRewards("owner",{11:35,51:25,102:100}))[10],35);
assert.equal((await api.saveAchievementRewards("owner",{12:12}))[10],35);
await assert.rejects(api.saveAchievementRewards("owner",{11:-1}),/Invalid/);
records.set("royalWallets/owner",{wd:100,gs:2,rr:3,claimed:1});
assert.equal((await api.reverseLegacyFirstReward("owner")).wd,0);
assert.equal(records.get("royalWallets/owner").gs,2);
await assert.rejects(api.reverseLegacyFirstReward("owner"),/No eligible/);
records.set("wazaifGroupStats/main/members/owner",{total:100});
assert.equal((await api.claimNext("owner")).wd,25);
await assert.rejects(api.reverseLegacyFirstReward("owner"),/No eligible/);

// Six existing direct registrations, including a disabled historical record.
records.set("members/owner",{role:"owner"});
for(let i=1;i<=6;i++)records.set("members/ref"+i,{role:"member",inviterUid:"owner",gender:i%2?"male":"female",disabled:i===6});
records.set("members/grandchild",{role:"member",inviterUid:"ref1"});
assert.equal((await api.readMemberRewardProgress("owner")).total,6);
assert.equal((await api.readMemberRewardProgress("owner")).rate,1000);
for(const source of (await api.readMemberRewardProgress("owner")).pending)assert.equal(await api.claimInvitedMember("owner",source),true);
assert.equal((await api.readMemberRewardProgress("owner")).earned,6000);
assert.equal((await api.readMemberRewardProgress("owner")).pending.length,0);
assert.equal(await api.claimInvitedMember("owner","ref1"),false);
assert.equal(records.get("royalWallets/owner").wd,6025);
await assert.rejects(api.claimInvitedMember("owner","grandchild"),/Not a direct/);
const editor=await api.readAchievementEditor();
assert.equal(editor.layout,null);
const custom=[{id:"Daily",name:"Daily",nameUr:"روزانہ",rows:[{id:11,title:"Edited",target:100,reward:77},{id:"row-copy",title:"Edited",target:100,reward:77}]},{id:"cat-custom",name:"Custom",nameUr:"Custom",rows:[]},{id:"Lifetime",name:"Lifetime",nameUr:"مجموعی",rows:[{id:52,title:"1000",target:1000,reward:45}]}];
const saved=await api.saveAchievementEditor("owner",custom,0);assert.equal(saved.revision,1);assert.deepEqual(saved.layout,custom);assert.equal(saved.rewards[50],0);assert.equal(saved.rewards[51],45);
await assert.rejects(api.saveAchievementEditor("owner",custom,0),/changed elsewhere/);
await assert.rejects(api.saveAchievementEditor("owner",[{...custom[0],rows:[{...custom[0].rows[0],id:51}]}],1),/fixed/);
records.set("royalWallets/owner",{wd:0,gs:2,rr:3,claimed:0});
records.set("wazaifGroupStats/main/members/owner",{total:1000});
const skipped=await api.claimNext("owner");assert.equal(skipped.claimed,2);assert.equal(skipped.wd,45);
assert.deepEqual(api.refund({paidWd:125}),{wd:125,gs:0,rr:0});
assert.deepEqual(api.refund({paidPrice:3,paidUnit:"gs"}),{wd:0,gs:3,rr:0});
assert.deepEqual(api.refund({paidPrice:1,paidUnit:"rr"}),{wd:0,gs:0,rr:1});
assert.deepEqual(api.refund({paidPrice:7,paidUnit:"rs"}),{wd:0,gs:0,rr:0,rs:7});
assert.deepEqual(api.refund({unit:"WD",price:1000}),{wd:1000,gs:0,rr:0});
delete globalThis.__royalStatusTest;
console.log("Royal earning statuses: defaults, confirmed saves, inactive, unsupported and rejected writes passed.");
