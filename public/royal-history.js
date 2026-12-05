// Calculate historical eligibility from verified saved group data.
// Stable per-mission/per-period certificates are created once; members collect separately.
import {MISSIONS} from "./royal-catalog.js?v=3";
const valid=n=>Number.isSafeInteger(n)&&n>=0;
export const dateKey=d=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
const validDay=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const categories=new Set(["Daily","Weekly","Monthly","Annual","Lifetime","Group"]);
export function configuredMissions(settings){
 const rewards=settings?.rewards;
 if(!Array.isArray(rewards)||rewards.length!==102)return [];
 const layout=settings.layout??[...categories].map(id=>({id,rows:MISSIONS.filter(m=>m.category===id)}));
 const seen=new Set();
 return layout.flatMap(c=>categories.has(c.id)?c.rows.map(m=>({...m,category:c.id,reward:typeof m.id==="number"?rewards[m.id-1]:m.reward})):[]).filter(m=>{
  const id=String(m.id);if(seen.has(id))throw Error("Duplicate configured mission");seen.add(id);
  return !isPrayerRow(m.id)&&/^(?:[1-9][0-9]{0,2}|row-[a-z0-9-]{1,75})$/.test(id)&&!(Number(m.id)>=51&&Number(m.id)<=56)&&![101,102].includes(Number(m.id))&&valid(m.target)&&m.target>0&&valid(m.reward)&&m.reward>0&&m.reward<=1000000000;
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

// Historical manual counts are credited separately from the original Durood/RS
// ledger. The dated credit can be created only once, even on repeated audits.
export const LEGACY_MANUAL_CUTOFF="2026-12-03";
export function missingManualGroupCount(reader,group){
 const taps=reader?.total??0,manual=reader?.manualTotal??0;
 if(![taps,manual,group].every(valid)||group<taps||group>taps+manual)return null;
 return taps+manual-group;
}
export function effectiveGroupHistory(summary,rows,credits,creditTotal){
 const total=summary?.total??0;if(!valid(total)||!valid(creditTotal))throw Error("Invalid group evidence");
 const days=new Map(rows.map(r=>[r.date??r.id,r.count]));
 if(summary?.day&&!days.has(summary.day))days.set(summary.day,summary.today);
 if([...days.values()].some(n=>!valid(n))||[...days.values()].reduce((a,b)=>a+b,0)>total)throw Error("Invalid dated group evidence");
 if(credits.some(r=>!valid(r.count)||!validDay(r.id))||credits.reduce((a,r)=>a+r.count,0)!==creditTotal)throw Error("Invalid manual credit evidence");
 for(const r of credits)days.set(r.id,(days.get(r.id)??0)+r.count);
 if(!valid(total+creditTotal))throw Error("Invalid combined total");
 return {summary:{total:total+creditTotal},rows:[...days].map(([id,count])=>({id,count}))};
}

// Daily prayer rewards are cumulative milestones, but each receipt pays only the increment.
export const PRAYER_REWARD_START="2026-12-05";
export const DEFAULT_PRAYER_REWARDS=Object.freeze([100,200,300,400,500]);
export const prayerRowId=i=>"row-prayer-"+i;
export const isPrayerRow=id=>/^row-prayer-[1-5]$/.test(String(id));
export function prayerRewards(settings){
 const rates=settings?.prayerRewards??DEFAULT_PRAYER_REWARDS;
 if(!Array.isArray(rates)||rates.length!==5||!rates.every((n,i)=>valid(n)&&n<=1000000000&&(i===0||n>=rates[i-1])))throw Error("Invalid cumulative prayer rewards");
 return [...rates];
}
export function prayerCount(statuses){
 return ["fajr","dhuhr","asr","maghrib","isha"].filter(k=>["jamat","solo","made"].includes(statuses?.[k])).length;
}
export function prayerCertificates(rows,settings,today){
 const rates=prayerRewards(settings),out=[];
 for(const r of rows){
  const day=r.id??r.date;if(!validDay(day)||day<PRAYER_REWARD_START||day>today)continue;
  const count=prayerCount(r.statuses);
  for(let i=1;i<=count;i++){
   const amount=rates[i-1]-(rates[i-2]??0);if(!amount)continue;
   const rowId=prayerRowId(i);
   out.push({id:"mission:"+rowId+":"+day,rowId,category:"Prayer",period:day,count,target:i,amount});
  }
 }
 return out;
}
