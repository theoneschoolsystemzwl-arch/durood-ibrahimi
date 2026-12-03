// Trusted historical eligibility sync. Never writes balances or member records.
// Stable per-mission/per-period certificates are created once; members collect separately.
import {MISSIONS} from "../public/royal-catalog.js";
import {pathToFileURL} from "node:url";
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const dateKey=d=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
const validDay=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const categories=new Set(["Daily","Weekly","Monthly","Annual","Lifetime","Group"]);
export function configuredMissions(settings){
 const rewards=settings?.rewards;
 if(!Array.isArray(rewards)||rewards.length!==102)return [];
 const layout=settings.layout??[...categories].map(id=>({id,rows:MISSIONS.filter(m=>m.category===id)}));
 const seen=new Set();
 return layout.flatMap(c=>categories.has(c.id)?c.rows.map(m=>({...m,category:c.id,reward:typeof m.id==="number"?rewards[m.id-1]:m.reward})):[]).filter(m=>{
  const id=String(m.id);if(seen.has(id))throw Error("Duplicate configured mission");seen.add(id);
  return /^(?:[1-9][0-9]{0,2}|row-[a-z0-9-]{1,75})$/.test(id)&&!(Number(m.id)>=51&&Number(m.id)<=56)&&![101,102].includes(Number(m.id))&&valid(m.target)&&m.target>0&&valid(m.reward)&&m.reward>0&&m.reward<=1000000000;
 });
}
function monday(day){const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);}
export function historicalCertificates({summary,rows,joined,today,missions}){
 const total=summary?.total??0;if(!valid(total))throw Error("Invalid verified group total");
 const days=new Map();
 for(const r of rows){const day=r.date??r.id;if(!validDay(day)||!valid(r.count)||days.has(day))throw Error("Invalid dated group record");if(day<=today)days.set(day,r.count);}
 if(summary?.day&&validDay(summary.day)&&summary.day<=today&&!days.has(summary.day)&&valid(summary.today))days.set(summary.day,summary.today);
 // Never create period certificates if the dated ledger exceeds the verified aggregate.
 if([...days.values()].reduce((a,b)=>a+b,0)>total)throw Error("Dated records exceed group total");
 const by={Daily:new Map(),Weekly:new Map(),Monthly:new Map(),Annual:new Map(),Lifetime:new Map([["all",total]]),Group:new Map([["all",total]])};
 for(const [day,n] of days){if(joined&&day<joined)continue;
  for(const [category,key] of [["Daily",day],["Weekly",monday(day)],["Monthly",day.slice(0,7)],["Annual",day.slice(0,4)]]){const map=by[category];map.set(key,(map.get(key)??0)+n);}
 }
 const out=[];
 for(const m of missions){for(const [period,count] of by[m.category])if(count>=m.target)out.push({id:"mission:"+m.id+":"+period,rowId:String(m.id),category:m.category,period,count,target:m.target,amount:m.reward});}
 return out;
}
function value(x){if(!x)return null;if("integerValue" in x)return Number(x.integerValue);if("stringValue" in x)return x.stringValue;if("booleanValue" in x)return x.booleanValue;if("timestampValue" in x)return x.timestampValue;if("arrayValue" in x)return (x.arrayValue.values??[]).map(value);if("mapValue" in x)return Object.fromEntries(Object.entries(x.mapValue.fields??{}).map(([k,v])=>[k,value(v)]));return null;}
function unpack(d){return {id:d.name.split("/").at(-1),...Object.fromEntries(Object.entries(d.fields??{}).map(([k,v])=>[k,value(v)]))};}
function fields(o){return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,typeof v==="number"?{integerValue:String(v)}:{stringValue:v}]));}
async function sync(){
 const token=process.env.ACCESS_TOKEN;if(!token)throw Error("Trusted credential required");
 const project="durood-e-ibrahimi-global-c74e0",base="https://firestore.googleapis.com/v1/projects/"+project+"/databases/(default)/documents",headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
 async function api(url,opts={}){const r=await fetch(url,{headers,...opts});if(r.status===404&&!opts.method)return null;if(!r.ok)throw Error("Historical sync HTTP "+r.status+" "+(await r.text()).slice(0,200));return r.json();}
 const get=async path=>{const s=await api(base+"/"+path);return s?unpack(s):null;};
 async function list(path){const rows=[];let page="";do{const u=new URL(base+"/"+path);u.searchParams.set("pageSize","200");if(page)u.searchParams.set("pageToken",page);const s=await api(u);if(!s)break;rows.push(...(s.documents??[]).map(unpack));page=s.nextPageToken??"";}while(page);return rows;}
 const settings=await get("royalSettings/achievementRewards"),missions=configuredMissions(settings),members=await list("members"),today=dateKey(new Date());
 let checked=0,created=0,existing=0,issues=0,groupRead=0,legacyEligible=0,accountsWith2400GroupReadings=0,accountsWith2400DuroodReadings=0;
 for(const m of members){if(!["owner","member"].includes(m.role))continue;
  const uid=encodeURIComponent(m.id),root="wazaifGroupStats/main/members/"+uid,dest="royalAchievementEntitlements/"+uid+"/items";
  const [summary,rows,prior,durood]=await Promise.all([get(root),list(root+"/days"),list(dest),get("memberCounts/"+uid)]);
  if(summary?.total===2400)accountsWith2400GroupReadings++;if(durood?.total===2400)accountsWith2400DuroodReadings++;
  checked++;
  if(valid(summary?.total??0)){groupRead+=summary?.total??0;legacyEligible+=[100,1000,10000,100000,1000000,10000000].filter((n,i)=>n<=(summary?.total??0)&&(settings?.rewards?.[50+i]??0)>0).length;}
  let certs;try{certs=historicalCertificates({summary,rows,joined:m.createdAt?dateKey(new Date(m.createdAt)):null,today,missions});}catch{issues++;continue;}
  const known=new Set(prior.map(p=>p.id));existing+=certs.filter(c=>known.has(c.id)).length;
  const additions=certs.filter(c=>!known.has(c.id));
  for(let i=0;i<additions.length;i+=200){const batch=additions.slice(i,i+200);
   const writes=batch.map(({id,...data})=>({update:{name:"projects/"+project+"/databases/(default)/documents/"+dest+"/"+id,fields:fields(data)},currentDocument:{exists:false}}));
   await api(base+":commit",{method:"POST",body:JSON.stringify({writes})});created+=batch.length;
  }
 }
 console.log(JSON.stringify({checked,groupRead,accountsWith2400GroupReadings,accountsWith2400DuroodReadings,configuredHistoricalMissions:missions.length,legacyEligible,created,existing,issues,walletWrites:0}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await sync();
