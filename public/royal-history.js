// Calculate historical eligibility from verified saved group data.
// Stable per-mission/per-period certificates are created once; members collect separately.
import {MISSIONS} from "./royal-catalog.js?v=3";
const valid=n=>Number.isSafeInteger(n)&&n>=0;
export const dateKey=d=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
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
