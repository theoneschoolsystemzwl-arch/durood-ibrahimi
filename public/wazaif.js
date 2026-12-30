// W2 estimate date colors compare with the same visible end date shown in the W2 card/reader.
// Authenticated Wazaif: one owner-controlled group task and private member tasks.
// No personal task is ever stored in another member's browser or Firestore path.
import {app,auth,db} from "./firebase-client.js";
import {createDurableTasbihSync} from "./tasbih-durable-sync.js?v=manual-save-only-20261222-v68";
import {readingDay,groupReadingDay,recordPersonalWazifa,recordGroupWazifaOnly} from "./wazaif-counter.js?v=immutable-manual-audit-20261228-v1";
import {collection,doc,onSnapshot,query,limit,serverTimestamp,setDoc,updateDoc,deleteDoc,deleteField,runTransaction,getDocFromServer,getDocsFromServer,where,startAfter,orderBy}
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {wazifaSerial,validMemberSerial,assignLegacyWazifaSerial,createPersonalWazifaWithSerial,
  sharePersonalWazifa,acceptSharedWazifa,discardSharedWazifa,inboxCollection}
  from "./wazifa-sharing.js?v=9";

const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const builtinInstructionTexts=new Set(["ہر مرتبہ مکمل درودِ ابراہیمی پڑھنے کے بعد تسبیح کو ایک بار دبائیں۔","درودِ ابراہیمی کی مشترکہ روزانہ تلاوت","ہر مرتبہ مکمل وظیفہ پڑھ کر تسبیح کو ایک بار دبائیں۔","مقصد درج نہیں کیا گیا۔"]);
function localizeBuiltin(value){return builtinInstructionTexts.has(value)?globalThis.duroodStaticLocale?.textFor(value)||value:value;}
const wzNumberFormat=new Intl.NumberFormat("en");
const fmt=n=>wzNumberFormat.format(Math.max(0,Number(n)||0));
const fmtSigned=n=>wzNumberFormat.format(Number(n)||0);
const dayOk=s=>typeof s==="string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s+"T12:00:00Z")) && new Date(s+"T12:00:00Z").toISOString().slice(0,10)===s;
const spanDays=(a,b)=>dayOk(a)&&dayOk(b)&&b>=a?Math.floor((Date.parse(b+"T12:00:00Z")-Date.parse(a+"T12:00:00Z"))/86400000)+1:0;
const addDays=(start,offset)=>dayOk(start)&&Number.isSafeInteger(offset)?
  new Date(Date.parse(start+"T12:00:00Z")+offset*86400000).toISOString().slice(0,10):"";
const dayDistance=(start,end)=>dayOk(start)&&dayOk(end)?
  Math.round((Date.parse(end+"T12:00:00Z")-Date.parse(start+"T12:00:00Z"))/86400000):0;
function continuationPeriods(task){
 return Array.isArray(task?.continuePeriods)?task.continuePeriods:[];
}
function periodOnDay(task,day=readingDay()){
 return continuationPeriods(task).find(p=>p&&day>=p.startDate&&
   (p.mode==="daily"||(p.mode==="fixed"&&day<=p.endDate)))||null;
}
function legacyContinuation(task){
 return task?.kind==="fixed" && dayOk(task.continueStartDate) &&
   task.continueStartDate>task.endDate &&
   Number.isSafeInteger(task.continueDailyGoal) && task.continueDailyGoal>0 &&
   Number.isSafeInteger(task.continueBaseTotal) && task.continueBaseTotal>=0;
}
function hasContinuation(task){
 return legacyContinuation(task)||continuationPeriods(task).length>0;
}
function continuationActive(task,today=readingDay()){
 return !!periodOnDay(task,today)||
   (legacyContinuation(task)&&today>=task.continueStartDate);
}
function lastPlanEnd(task){
 const plans=continuationPeriods(task);
 if(plans.length){
   const last=plans[plans.length-1];
   return last.mode==="daily"?"":last.endDate;
 }
 return legacyContinuation(task)?"":task?.endDate||"";
}
function fixedExpired(task,today=readingDay()){
 const end=task?.kind==="fixed"?lastPlanEnd(task):"";
 return !!(end&&dayOk(end)&&today>end);
}
function activeDailyGoal(task,today=readingDay()){
 if(task?.kind==="fixed"||task?.kind==="daily")return targetForDay(task,today);
 return Number(task?.goal||0);
}
function continuationGoal(t,day){
 const h=t?.continueGoalHistory||{},days=Object.keys(h).filter(k=>dayOk(k)&&k<=day).sort();
 return days.length?Number(h[days[days.length-1]]):Number(t?.continueDailyGoal||0);
}
function periodDailyGoal(p,day){
 if(p.mode==="daily")return Number(p.goal||0);
 const n=spanDays(p.startDate,p.endDate),i=dayDistance(p.startDate,day);
 if(!n||i<0||i>=n)return 0;
 const goal=Number(p.goal||0);
 return Math.floor(goal/n)+(i<goal%n?1:0);
}
function pausePeriods(task){return Array.isArray(task?.pausePeriods)?task.pausePeriods:[];}
function pausedOn(task,day){return pausePeriods(task).some(p=>p&&day>=p.startDate&&(!p.endDate||day<p.endDate));}
function savedOn(task,day){return Number(task?.dailyLedger?.[day]?.count|| (task?.day===day?task.today:0)||0)>0;}
function isDailyPlan(task,day=readingDay()){
 return !!task&&(task.kind==="daily"||periodOnDay(task,day)?.mode==="daily"||
   (legacyContinuation(task)&&day>=task.continueStartDate));
}
function goalVersion(t,day,phase=t?.startDate){
 const history=t?.goalSchedule||{};
 const key=Object.keys(history).filter(k=>dayOk(k)&&k<=day&&history[k]?.phase===phase).sort().at(-1);
 return key?{...history[key],date:key}:null;
}
function scopedGoalSchedule(task,parts,scope,today=readingDay(),phase=task.startDate,mode=task.kind,end=task.endDate){
 const history={...(task.goalSchedule||{})},total=parts.reduce((a,n)=>a+n,0);
 const effective=scope==="start"?phase:(today<phase?phase:today);
 const oldVersion=goalVersion(task,phase,phase),prior=periodOnDay(task,phase);
 const oldGoal=prior?.goal??task.goal;
 const extra=prior?[]:task.extraPhrases||[];
 const originalParts=[Math.max(1,Number(oldGoal)-extra.reduce((a,p)=>a+Number(p.goal||0),0)),...extra.map(p=>Number(p.goal))];
 if(scope==="start"){
  for(const key of Object.keys(history))if(history[key]?.phase===phase)delete history[key];
 }else if(!oldVersion&&effective>phase)history[phase]={phase,goal:Number(oldGoal),parts:originalParts};
 const entry={phase,goal:total,parts};
 if(mode==="fixed"&&effective>phase&&effective<=end){
  let previous=0;
  for(let d=phase;d<effective;d=addDays(d,1))previous+=targetForDay(task,d);
  const n=spanDays(effective,end),remaining=Math.max(0,total-previous);
  entry.dailyBase=Math.floor(remaining/n);entry.remainder=remaining%n;
 }
 history[effective]=entry;
 return history;
}
// Daily corrections may also replace an earlier incorrect schedule.
function dailyGoalHistoryDiffers(task,parts){
 if(task?.kind!=="daily"||hasContinuation(task))return false;
 const total=parts.reduce((n,p)=>n+p,0);
 return Object.values(task.goalSchedule||{}).some(v=>v?.phase===task.startDate&&
   (Number(v.goal)!==total||(Array.isArray(v.parts)&&JSON.stringify(v.parts)!==JSON.stringify(parts))));
}
function versionDailyGoal(v,day){return Number(v.dailyBase||0)+(dayDistance(v.date,day)<Number(v.remainder||0)?1:0);}
function targetForDay(t,day){
 if(pausedOn(t,day)&&!savedOn(t,day))return 0;
 if(!t||day<t.startDate)return 0;
 if(t.kind==="fixed"){
  if(day<=t.endDate){
   const v=goalVersion(t,day),goal=v?.goal??t.goal;
   if(v&&Number.isSafeInteger(v.dailyBase))return versionDailyGoal(v,day);
   const n=spanDays(t.startDate,t.endDate),i=dayDistance(t.startDate,day),base=Math.floor(goal/n);
   return n&&i>=0?base+(i<goal%n?1:0):0;
  }
  const period=periodOnDay(t,day);
  if(period){const v=goalVersion(t,day,period.startDate);if(v){if(period.mode==="daily")return v.goal;if(Number.isSafeInteger(v.dailyBase))return versionDailyGoal(v,day);return periodDailyGoal({...period,goal:v.goal},day);}return periodDailyGoal(period,day);}
  return legacyContinuation(t)&&day>=t.continueStartDate?continuationGoal(t,day):0;
 }
 return t.kind==="daily"?Number(goalVersion(t,day)?.goal??t.goal??0):0;
}
// Only personal plans carry a signed balance across dates. Group goals never use this.
function personalEffectiveTarget(task,day){
 if(!task||!dayOk(task.startDate)||day<task.startDate||task.kind==="open")return 0;
 if(pausedOn(task,day)&&!savedOn(task,day))return 0;
 let balance=0;
 for(let d=task.startDate,i=0;d<day&&i<3660;i++,d=addDays(d,1)){
  if(pausedOn(task,d)&&!savedOn(task,d))continue;
  const count=Math.max(0,Number(task.dailyLedger?.[d]?.count??(task.day===d?task.today:0))||0);
  balance+=targetForDay(task,d)-count;
 }
 return targetForDay(task,day)+balance;
}
function runningGoal(t,day){
 let sum=Math.max(0,Number(t.goal||0));
 if(t?.kind!=="fixed"||!hasContinuation(t))return sum;
 for(let d=addDays(t.endDate,1),i=0;d&&d<=day&&i<3660;i++,d=addDays(d,1))
  sum+=targetForDay(t,d);
 return sum;
}
function fixedCountComplete(t,day=readingDay()){
 if(t?.kind!=="fixed"||day<t.startDate)return false;
 const latest=continuationPeriods(t).at(-1);
 if(legacyContinuation(t)||latest?.mode==="daily"||(latest&&day<latest.startDate))return false;
 const end=latest?.endDate||t.endDate;
 const goal=latest?runningGoal(t,end):Number(t.goal||0);
 return goal>0&&Number(t.total||0)>=goal;
}
function dailyConversionHint(t){
 if(t?.kind!=="fixed")return "";
 if(continuationPeriods(t).length)
  return '<p class="wz-daily-convert-note">پرانا ہدف اور تمام سابقہ ادوار محفوظ ہیں۔ نئی مقررہ مدت صرف "اگلا ہدف" سے بنائیں۔</p>';
 if(legacyContinuation(t))return '<p class="wz-daily-convert-note">پہلے '+fmt(spanDays(t.startDate,t.endDate))+' دن اور اصل '+fmt(t.goal)+' کا ہدف محفوظ ہے۔ روزانہ وظیفہ جاری ہے۔</p>';
 return fixedExpired(t)?'<p class="wz-daily-convert-note">مقررہ مدت مکمل ہے۔ سیٹنگ میں "اگلا ہدف" منتخب کریں؛ سابقہ ریکارڈ محفوظ رہے گا۔</p>':"";
}
// Current visible dates come from the latest continuation, not the
// immutable historical first period. The same source feeds card and reader.
function visibleWazifaPeriod(task,today=readingDay()){
 const latest=continuationPeriods(task).at(-1);
 const legacy=legacyContinuation(task);
 const start=latest?.startDate||(legacy?task.continueStartDate:task.startDate);
 const end=latest?(latest.mode==="fixed"?latest.endDate:""):
   (legacy?"":task.endDate);
 const mode=latest?.mode||(legacy?"daily":task.kind);
 const days=mode==="fixed"?spanDays(start,end):Math.max(0,dayOk(start)&&today>=start?spanDays(start,today):0);
 const elapsed=mode==="fixed"?Math.min(days,Math.max(0,dayDistance(start,today)+1)):days;
 return {startDate:start,endDate:end,mode,days,elapsed,remaining:mode==="fixed"?Math.max(0,days-elapsed):0};
}
function isWazifaTwo(task){
 const serials=[task?.wNumber,task?.wazifaNumber,task?.wazifaSerial,task?.serial]
  .map(value=>String(value??"").trim().toUpperCase().replace(/[\s_-]/g,""));
 const id=String(task?.id??"").trim().toUpperCase().replace(/[\s_-]/g,"");
 const title=String(task?.title??task?.name??task?.wazifaName??"")
  .replace(/[\u064B-\u065F\u0670]/g,"").replace(/[\s_-]+/g,"").replace(/[()]/g,"").trim().toLowerCase();
 // Match common Urdu/Arabic spellings and both Ayat-ul-Kursi / Ayatul Kursi forms.
 const ayatTitle=/^(?:آيتالكرسي|آيةالكرسي|آیتالکرسی|ayatulkursi)$/.test(title);
 return serials.includes("2")||serials.includes("W2")||
  Number(task?.wNumber)===2||Number(task?.wazifaNumber)===2||
  Number(task?.fixedLayoutVersion)===2||id==="W2"||id==="FIXEDWAZIFA2"||ayatTitle;
}
function fixedPlan(task){
 // W2 is the legacy Ayat-ul-Kursi fixed plan; render it by permanent serial too,
 // even if an older record has a legacy kind value.
 if(task?.kind!=="fixed"&&!isWazifaTwo(task))return null;
 const days=spanDays(task.startDate,task.endDate);
 if(!days){
  // Keep the W2 dashboard visible even when a legacy private record has
  // missing/invalid dates. Never invent dates or alter its saved counters.
  if(!isWazifaTwo(task))return null;
  const goal=Math.max(0,Number(task.goal)||0);
  const total=Math.max(0,Number(task.total)||0);
  return {days:0,elapsed:0,remaining:0,currentDay:0,continuing:false,extraDays:0,
   goal,total,todayTotal:0,daily:0,remainingCount:Math.max(0,goal-total),todayLeft:0,
   progress:goal?Math.min(100,Math.floor(total*100/goal)):0};
 }
 const today=readingDay();
 const elapsed=Math.max(0,Math.min(days,dayDistance(task.startDate,today)+1));
 const remaining=fixedCountComplete(task,today)?0:days-elapsed;
 const continuing=continuationActive(task,today);
 // Extend the original goal by the current daily goal for each continued day.
 // Never reset or separate the lifetime reading total.
 const fixedGoal=Math.max(0,Number(task.goal)||0);
 const firstContinuation=continuationPeriods(task)[0]?.startDate||
    (legacyContinuation(task)?task.continueStartDate:"");
 const continuationDays=firstContinuation&&today>=firstContinuation?spanDays(firstContinuation,today):0;
 const extraDays=continuationDays;
 const daily=personalEffectiveTarget(task,today);
 const goal=hasContinuation(task)?runningGoal(task,today):fixedGoal;
 const total=Math.max(0,Number(task.total)||0);
 const todayTotal=(continuing||today<=task.endDate)&&task.day===today?
   Math.max(0,Number(task.today)||0):0;
 return {days,elapsed,remaining,currentDay:Math.max(0,dayDistance(task.startDate,today)+1),
  continuing,extraDays,goal,total,todayTotal,daily,
  remainingCount:Math.max(0,goal-total),todayLeft:daily-todayTotal,
  progress:goal?Math.min(100,Math.floor(total*100/goal)):0};
}
function w2EstimateDailyTarget(task,today=readingDay()){
 // Use the scheduled daily quota, not the accumulated arrears balance.
 const scheduled=Math.max(0,Number(targetForDay(task,today))||0);
 if(scheduled)return scheduled;
 // When the original fixed period has ended, retain its daily pace for the estimate.
 const days=spanDays(task?.startDate,task?.endDate),goal=Math.max(0,Number(task?.goal)||0);
 return days>0&&goal>0?Math.ceil(goal/days):0;
}
function w2CompletionEstimate(remaining,dailyTarget,today=readingDay()){
 const left=Math.max(0,Number(remaining)||0),daily=Math.max(0,Number(dailyTarget)||0);
 if(!daily)return {date:today,count:left,target:left,percent:0,days:0};
 if(!left)return {date:today,count:0,target:daily,percent:100,days:0};
 const days=Math.ceil(left/daily),count=left%daily||daily;
 const percent=Math.min(100,Math.max(0,(daily-count)*100/daily));
 return {date:addDays(today,Math.max(0,days-1)),count,target:daily,percent,days};
}
function w2EstimateDateStatus(estimatedDate,endDate){
 if(!dayOk(estimatedDate)||!dayOk(endDate))return "";
 if(estimatedDate>endDate)return "late";
 if(estimatedDate===endDate)return "on-time";
 return "early";
}
function w2EstimateMarkup(remaining,dailyTarget,endDate=""){
 const e=w2CompletionEstimate(remaining,dailyTarget);
 const status=w2EstimateDateStatus(e.date,endDate);
 const boxClass=status?" wz-w2-estimate-"+status:"";
 const percent=e.percent;
 return '<div class="wz-stat wz-w2-estimate'+boxClass+'" data-wz-estimate-box>'+
  '<strong id="wz-estimate-date" data-wz-estimate-date dir="ltr">'+esc(e.date||"—")+'</strong>'+
  '<div class="wz-w2-estimate-reading"><bdi id="wz-estimate-count" class="wz-w2-estimate-count">'+fmt(e.count)+'</bdi>'+
  '<span id="wz-estimate-percent" class="wz-w2-estimate-percent">'+Math.floor(percent)+'%</span>'+
  '<small id="wz-estimate-days" class="wz-w2-estimate-days">'+fmt(e.days)+' دن</small></div>'+
  '<progress id="wz-estimate-bar" max="100" value="'+percent+'" aria-label="موجودہ مرحلے کی پیش رفت"></progress></div>';
}
function fixedPlanMarkup(task,reader=false){
 const p=fixedPlan(task);if(!p)return "";
 const visible=visibleWazifaPeriod(task);
 const dateTile=(label,date,attr="")=>'<div class="wz-stat"><small>'+label+'</small><strong dir="ltr"'+(attr?' '+attr:"")+'>'+esc(date)+'</strong></div>';
 const statTile=(label,value,id="",due)=>'<div class="wz-stat"'+(due?' data-wz-due="'+due+'"':"")+'><small>'+label+'</small><strong'+(id?' id="'+id+'"':'')+'>'+fmtSigned(value)+'</strong></div>';
 if(isWazifaTwo(task)){
  const dailyTarget=w2EstimateDailyTarget(task);
  const rows='<div class="wz-plan-row wz-plan-row-three">'+
   statTile("کل دن",p.days)+statTile("مکمل دن",p.elapsed)+statTile("باقی دن",p.remaining)+
   '</div><div class="wz-plan-row wz-plan-row-two">'+
   dateTile("آغاز تاریخ",visible.startDate)+dateTile("اختتام تاریخ",visible.endDate||"جاری","data-wz-visible-end-date")+w2EstimateMarkup(p.remainingCount,dailyTarget,visible.endDate)+
   '</div>'+(reader?'<div class="wz-w2-summary-inline">'+
   '<div class="wz-five-target-row"><span class="wz-five-target-copy"><small>روزانہ ہدف</small><strong id="wz-five-target-detail" dir="ltr">'+fmtSigned(dailyTarget)+'</strong></span></div>'+
   heroStat("مجموعی ہدف",fmt(p.goal),"target","wz-hero-goal")+
   heroStat("باقی",fmt(p.remainingCount),"hourglass","wz-hero-left",overallDue(p.remainingCount))+
   heroStat("کل پڑھی گئی تعداد",fmt(p.total),"book","wz-hero-total")+
   '</div>':'<div class="wz-plan-row wz-plan-row-four">'+
   statTile("روزانہ ہدف",dailyTarget)+statTile("مجموعی ہدف",p.goal)+
   statTile("باقی ہدف",p.remainingCount,"",overallDue(p.remainingCount))+
   statTile("کل پڑھی گئی",p.total)+
   '</div>');
  // In the reader, the original hero stats and count-progress bar already show
  // total read, remaining count, overall goal, and count progress. Do not add
  // duplicate tiles or a second/new progress bar beneath them.
  if(reader)return '<section class="wz-fixed-plan wz-fixed-v2" aria-label="فکس وظیفے کی پیش رفت">'+rows+'</section>';
  return '<section class="wz-fixed-plan wz-fixed-v2" aria-label="فکس وظیفے کی پیش رفت">'+rows+
   '<div class="wz-plan-bar-label"><span>تعداد کی پیش رفت</span><strong id="wz-fixed-card-percent">'+p.progress+'%</strong></div>'+
   '<progress class="wz-plan-progress" max="100" value="'+p.progress+'" aria-label="وظیفے کی تعداد کی پیش رفت"></progress>'+
   '<p class="wz-plan-foot">باقی '+p.remaining+' دن · باقی تعداد '+fmt(p.remainingCount)+'</p></section>';
 }
 const dailyTile=statTile(p.continuing?"ڈیلی ہدف":"روزانہ مطلوبہ تعداد",p.daily);
 return '<section class="wz-fixed-plan" aria-label="فکس وظیفے کی پیش رفت">'+
 '<div class="wz-plan-tiles">'+
 statTile("اصل دن",p.days)+statTile(p.continuing?"موجودہ دن":"مکمل دن",p.continuing?p.currentDay:p.elapsed)+
 (p.continuing?'<div class="wz-stat wz-stat-extra"><small>اضافی دن</small><strong>+'+fmt(p.extraDays)+'</strong></div>':statTile("باقی دن",p.remaining))+
 dateTile("آغاز کی تاریخ",visible.startDate)+(visible.startDate!==task.startDate?dateTile("اصل آغاز کی تاریخ",task.startDate):"")+dateTile("اختتامی تاریخ",visible.endDate||"جاری")+
 (fixedCountComplete(task)?'<div class="wz-stat" data-wz-due="done"><small>حالت</small><strong>مکمل</strong></div>':"")+
 statTile("کل پڑھے گئے",p.total,reader?"wz-fixed-total":"")+
 dailyTile+statTile("کل ہدف",p.goal)+
 statTile("مجموعی باقی",p.remainingCount,reader?"wz-fixed-left":"",overallDue(p.remainingCount))+
 statTile("آج پڑھا",p.todayTotal,reader?"wz-fixed-today":"")+
 statTile("آج باقی",personalTodayLeft(task)??p.todayLeft,reader?"wz-fixed-today-left":"",dueStatus(personalTodayLeft(task)))+
 '<div class="wz-stat"><small>فیصد تکمیل</small><strong>'+p.progress+'%</strong></div>'+
 '</div><div class="wz-plan-bar-label"><span>تعداد کی پیش رفت</span><strong id="'+(reader?'wz-fixed-percent':'wz-fixed-card-percent')+'">'+p.progress+'%</strong></div>'+
 '<progress class="wz-plan-progress" max="100" value="'+p.progress+'" aria-label="وظیفے کی تعداد کی پیش رفت"></progress>'+
 '<div class="wz-plan-bar-label"><span>'+(p.continuing?'پہلے '+fmt(p.days)+' دن مکمل':'دنوں کی پیش رفت')+'</span><strong>'+
 (p.continuing?fmt(p.days)+' دن مکمل + '+fmt(p.extraDays)+' اضافی':p.elapsed+' / '+p.days)+'</strong></div>'+
 '<progress class="wz-plan-progress wz-days-progress" max="'+p.days+'" value="'+p.elapsed+'" aria-label="مکمل شدہ دن"></progress>'+
 '<p class="wz-plan-foot">'+(p.continuing?'+'+fmt(p.extraDays)+' اضافی دن · روزانہ ہدف '+fmtSigned(p.daily)+' · مجموعی باقی '+fmt(p.remainingCount):
  'باقی '+p.remaining+' دن · باقی تعداد '+fmt(p.remainingCount))+'</p></section>';
}
const defaultGroup=()=>({
 title:"درودِ ابراہیمی",arabic:"اللَّهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ وَعَلَىٰ آلِ مُحَمَّدٍ كَمَا صَلَّيْتَ عَلَىٰ إِبْرَاهِيمَ وَعَلَىٰ آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ.\nاللَّهُمَّ بَارِكْ عَلَىٰ مُحَمَّدٍ وَعَلَىٰ آلِ مُحَمَّدٍ كَمَا بَارَكْتَ عَلَىٰ إِبْرَاهِيمَ وَعَلَىٰ آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ.",
 instructions:"ہر مرتبہ مکمل درودِ ابراہیمی پڑھنے کے بعد تسبیح کو ایک بار دبائیں۔",
 purpose:"درودِ ابراہیمی کی مشترکہ روزانہ تلاوت",kind:"group",active:true,
 countAsDurood:true,dailyGoal:200,yearlyGoal:1000000,startDate:groupReadingDay()
});
const state={
 profile:null,group:null,groupExists:false,groupStats:null,groupMember:null,groupDays:{},groupDaysReady:false,yearStats:null,personal:[],
 mode:"list",formScope:"personal",editId:null,readerId:null,panel:null,error:"",
 inbox:[],shareFor:null,shareNotice:"",migrating:false,migrationPromise:null,
 subscriptions:[],started:false,personalStarted:false,personalReady:false,noticeDismissed:false,noticeManual:false,noticeAutoOpen:false,bootstrapTried:false,busy:false,
 tapQueue:0,tapMetaQueue:[],historyDay:null,continueFor:null,continueEdit:false,historyLimit:60,draftDay:null,tapBusy:false,pendingBack:false,dialFloating:false,skipDialClick:false,clockStart:null,clockMs:0,clockTapCount:0,clockIntervals:0,clockLastTap:null,tapGapMs:0,tapGapTotalMs:0,
 seenDay:readingDay(),seenGroupDay:groupReadingDay(),soundEnabled:true,soundLevel:20,motorEnabled:true,motorStrength:20,immersive:false,lastTapAt:0
};

const wzSync=createDurableTasbihSync({
 prefix:"durood-wazaif-sync-v3",autoSaveMs:0,autoSaveTaskId:null,manualOnly:true,notifyStatus:false,
 getUid:()=>auth.currentUser?.uid,
 send:op=>op.taskId==="_group_"?
  recordGroupWazifaOnly(op.count,op.day,op.id):
  recordPersonalWazifa(op.taskId,op.count,op.day,{
   durationMs:op.durationMs,intervals:op.intervals,source:op.source,inputMethod:op.source,syncId:op.id}),
 onChange:()=>scheduleHeroReaderRefresh()
});
// Keep the durable write and dial response immediate, but batch the expensive
// ledger/status redraw outside the pointer handler so the marquee can keep moving.
let wzHeroRefreshTimer=null;
function scheduleHeroReaderRefresh(){
 if(wzHeroRefreshTimer!==null)return;
 wzHeroRefreshTimer=setTimeout(()=>{
  wzHeroRefreshTimer=null;
  if(["personal-reader","group-reader"].includes(state.mode))refreshHeroReader();
 },90);
}
function setWzText(el,value){
 if(el&&el.textContent!==String(value)){
  if(el.childNodes.length===1&&el.firstChild.nodeType===3)el.firstChild.data=String(value);
  else el.textContent=String(value);
 }
}
function updateWzSyncStatus(){
 const save=$('[data-wazifa-action="save-taps"]');if(!save)return;
 const {error,online,busy}=wzSync.status();
 const id=state.mode==="group-reader"?"_group_":state.readerId;
 const pending=wzSync.pending(id);
 const message=error&&error!=="offline"?"سنک میں خرابی: "+error:pending&&!online?"انٹرنیٹ بند ہے؛ گنتی محفوظ ہے۔":pending&&busy?"گنتی سنک ہو رہی ہے…":"";
 if(save.title!==message)save.title=message;
 const note=$("#wz-sync-status");if(note){note.hidden=!message;setWzText(note,message);}
}
function resetWzSession(){
 state.tapQueue=0;state.lastTapAt=0;state.clockMs=0;state.clockStart=null;
 state.clockLastTap=null;state.clockTapCount=0;state.clockIntervals=0;state.tapGapMs=0;state.tapGapTotalMs=0;
 persistDraft();refreshHeroReader();
}
function checkWzIdle(){
 if(state.lastTapAt&&Date.now()-state.lastTapAt>=300000&&state.clockStart!==null){
  state.clockMs=elapsedTime();state.clockStart=null;state.clockLastTap=null;persistDraft();
 }
}

const owner=()=>state.profile?.role==="owner";
try{
 state.soundEnabled=localStorage.getItem("durood-wz-sound")!=="0";
 state.motorEnabled=localStorage.getItem("durood-tap-motor-v5-enabled")!=="0";
 state.motorStrength=normalizeMotorStrength(localStorage.getItem("durood-tap-motor-v6-strength20")??(Number(localStorage.getItem("durood-tap-motor-v5-strength")??10)*2));

  const storedSoundLevel=Number(localStorage.getItem("durood-wz-sound-level20")??(Number(localStorage.getItem("durood-wz-sound-level")??10)*2));
  state.soundLevel=Number.isFinite(storedSoundLevel)?Math.min(20,Math.max(0,Math.round(storedSoundLevel))):20;

}catch{}
let wzTapAudio=null;

let wzFullscreenHistory=false;
let wzFullscreenScroll=null;
function setWazifaImmersive(enabled,fromBack=false){
 const wasImmersive=state.immersive;
 state.immersive=!!enabled;
 if(state.immersive&&!wasImmersive){
  wzFullscreenScroll={x:window.scrollX,y:window.scrollY};
  try{
   history.pushState({...history.state,wzTasbihFullscreen:true},"");
   wzFullscreenHistory=true;
  }catch{}
 }else if(!state.immersive&&wasImmersive){
  const savedScroll=wzFullscreenScroll;wzFullscreenScroll=null;
  if(savedScroll)requestAnimationFrame(()=>window.scrollTo(savedScroll.x,savedScroll.y));
  const shouldPop=wzFullscreenHistory&&!fromBack&&history.state?.wzTasbihFullscreen;
  wzFullscreenHistory=false;
  if(shouldPop)try{history.back();}catch{}
 }
 document.body.classList.toggle("wz-immersive-reader",state.immersive);
 requestAnimationFrame(syncArabicTicker);
 const button=$("#wazaif-root [data-wazifa-action='toggle-fullscreen']");
 if(button){
  button.setAttribute("aria-pressed",String(state.immersive));
  button.textContent=state.immersive?"فل سکرین بند کریں":"فل سکرین";
 }
 let nativeMode=false;
 try{
  if(typeof window.DuroodAndroid?.setImmersive==="function"){
   window.DuroodAndroid.setImmersive(state.immersive);nativeMode=true;
  }
 }catch{}
 // Standard browsers may support native fullscreen while older Android
 // WebViews do not. Either way the in-app focus mode above remains usable.
 if(!nativeMode){
  try{
   if(state.immersive&&!document.fullscreenElement&&document.documentElement.requestFullscreen){
    const pending=document.documentElement.requestFullscreen();
    pending?.catch?.(()=>{});
   }else if(!state.immersive&&document.fullscreenElement){
    const pending=document.exitFullscreen?.();pending?.catch?.(()=>{});
   }
  }catch{}
 }
}
document.addEventListener("fullscreenchange",()=>{
 if(!document.fullscreenElement&&state.immersive&&typeof window.DuroodAndroid?.setImmersive!=="function")
  setWazifaImmersive(false);
});
function exitWazifaFullscreen(){
 if(state.immersive)setWazifaImmersive(false);
}
window.addEventListener("durood-exit-immersive",exitWazifaFullscreen);
try{
 if(window.parent!==window)window.parent.addEventListener("durood-exit-immersive",exitWazifaFullscreen);
}catch{}
window.addEventListener("popstate",()=>{
 if(state.immersive&&!history.state?.wzTasbihFullscreen)
  setWazifaImmersive(false,true);
});
document.addEventListener("keydown",event=>{
 if(event.key==="Escape"&&state.immersive&&!document.querySelector("dialog[open]")){
  event.preventDefault();exitWazifaFullscreen();
 }
});
function normalizeMotorStrength(value){
 const n=Number(value);
 return Number.isFinite(n)?Math.min(20,Math.max(0,Math.round(n))):20;
}
// A single short native waveform per accepted count; never wait for a hold.
let lastTapMotorOutcome="off",lastMotorDiagnostic="";
function requestTapMotor(allowBrowser=true){
 lastMotorDiagnostic="";
 if(!state.motorEnabled||state.motorStrength===0)return "off";
 const frames=[window];
 try{if(window.parent!==window&&window.parent.location.origin===location.origin)frames.push(window.parent);}catch{}
 for(const frame of frames){
  try{
   const api=frame.DuroodAndroid;
   if(typeof api?.pulseTasbihMotor==="function"){
    // The existing Android bridge accepts levels 1–10; preserve its contract.
    const accepted=api.pulseTasbihMotor(Math.ceil(state.motorStrength/2))===true;
    // Avoid a second synchronous Android bridge call on each tap.
    return accepted?"native":"unavailable";
   }
  }catch{return "unavailable";}
 }
 lastMotorDiagnostic="browser-only";
 if(!allowBrowser)return "unavailable";
 // Ordinary browsers do not expose motor amplitude; use a short web pulse only.
 for(const frame of frames){
  try{if(frame.navigator.vibrate?.(Math.max(10,Math.round(180*state.motorStrength/20)))===true)return "web";}catch{}
 }
 return "web-pending";
}
// Inspect the actual installed Android bridge without starting a vibration or changing the count.
function inspectTapMotorBridge(){
 if(!state.motorEnabled||state.motorStrength===0){lastMotorDiagnostic="";showTapMotorDiagnostic("off");return;}
 const frames=[window];
 try{if(window.parent!==window&&window.parent.location.origin===location.origin)frames.push(window.parent);}catch{}
 for(const frame of frames){
  try{
   const api=frame.DuroodAndroid;
   if(!api)continue;
   if(typeof api.pulseTasbihMotor!=="function"||typeof api.tapMotorDiagnostic!=="function"){
    lastMotorDiagnostic="old-native";showTapMotorDiagnostic("unavailable");return;
   }
   lastMotorDiagnostic=String(api.tapMotorDiagnostic());
   showTapMotorDiagnostic(lastMotorDiagnostic==="v6|ready"?"ready":"status");return;
  }catch{lastMotorDiagnostic="error:bridge";showTapMotorDiagnostic("unavailable");return;}
 }
 lastMotorDiagnostic="browser-only";showTapMotorDiagnostic("unavailable");
}
function showTapMotorDiagnostic(outcome){
 const note=$("#wz-motor-status");if(!note)return;
 const d=lastMotorDiagnostic;
 let message="";
 if(outcome==="off")message="وائبریشن بند";
 else if(d.includes("system-off"))message="فون کی Settings میں Touch vibration آن کریں۔";
 else if(d.includes("no-motor"))message="فون کی وائبریشن موٹر دستیاب نہیں۔";
 else if(d.includes("permission"))message="Android وائبریشن کی اجازت نہیں۔";
 else if(d.includes("untrusted")||d.includes("error"))message="Android موٹر سگنل ناکام: "+d.split("|").pop();
 else if(d==="old-native")message="پرانا Android موٹر ورژن؛ نئی APK درکار ہے۔";
 else if(d==="browser-only")message="براؤزر موڈ: Android موٹر دستیاب نہیں؛ نئی APK چیک کریں۔";
 else if(outcome==="ready")message="Android موٹر v6 منسلک ہے؛ تسبیح پر ٹچ کریں۔";
 else if((outcome==="native"||outcome==="status")&&d.includes("requested-hz:"))message="Android موٹر v6: سگنل "+d.split("requested-hz:")[1]+" Hz (درخواست)۔";
 else if((outcome==="native"||outcome==="status")&&d.includes("requested-pulse:"))message="Android موٹر v6: سگنل "+d.split("requested-pulse:")[1]+" (درخواست)۔";
 else if(outcome==="native")message="Android موٹر کو سگنل بھیجا گیا؛ حقیقی وائبریشن کی تصدیق فون پر کریں۔";
 else message="وائبریشن سگنل قبول نہیں ہوا۔";
 if(note.title!==message)note.title=message;
 setWzText(note,message);
}
function updateTapMotorControls(){
 const toggle=$('[data-wazifa-action="toggle-vibration"]');
 if(toggle){
  toggle.setAttribute("aria-pressed",String(state.motorEnabled));
  toggle.textContent=state.motorEnabled?"وائبریشن ON":"وائبریشن OFF";
 }
 const strength=$("#wz-motor-strength");if(strength)strength.textContent=String(state.motorStrength);
}
function saveTapMotorSettings(){
 try{
  localStorage.setItem("durood-tap-motor-v5-enabled",state.motorEnabled?"1":"0");
  localStorage.setItem("durood-tap-motor-v6-strength20",String(state.motorStrength));
 }catch{}
 updateTapMotorControls();inspectTapMotorBridge();
}
function playWazifaFeedback(){
 if(!state.soundEnabled||state.soundLevel===0)return;
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return;
  if(!wzTapAudio||wzTapAudio.state==="closed")wzTapAudio=new Audio();
  const context=wzTapAudio;
  const play=()=>{
   if(!state.soundEnabled||state.soundLevel===0||context.state!=="running")return;
   const oscillator=context.createOscillator(),gain=context.createGain(),at=context.currentTime;
   oscillator.type="sine";oscillator.frequency.setValueAtTime(880,at);
   gain.gain.setValueAtTime(0.001,at);
   gain.gain.linearRampToValueAtTime(0.30*state.soundLevel/20,at+0.005);
   gain.gain.exponentialRampToValueAtTime(0.001,at+0.085);
   oscillator.connect(gain);gain.connect(context.destination);
   oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
   oscillator.start(at);oscillator.stop(at+0.09);
  };
  // Resume inside the user gesture, then schedule the tone on a running clock.
  if(context.state==="running")play();
  else void context.resume().then(play).catch(()=>{});
 }catch{}
}

const currentGroup=()=>state.group||defaultGroup();
// Count only outstanding daily-plan days. Occasional/fixed one-off plans stay
// in the lower W-number section; this is presentation-only and never mutates records.
function personalArrearsDays(task){
 // Fixed-duration plans are also daily reading plans while they have arrears.
 if(!pendingPersonalTask(task))return 0;
 return datedProgress(task).filter(row=>row.remaining>0).length;
}
const personalList=()=>state.personal.slice().sort((a,b)=>{
 const aDays=personalArrearsDays(a),bDays=personalArrearsDays(b);
 if((aDays>0)!==(bDays>0))return aDays>0?-1:1;
 if(aDays>0&&bDays>0&&aDays!==bDays)return aDays-bDays;
 return (Number(a.wNumber)||9999999999)-(Number(b.wNumber)||9999999999) ||
  (Number(a.createdAt?.seconds)||0)-(Number(b.createdAt?.seconds)||0) ||
  a.id.localeCompare(b.id);
});
async function reconcileLegacySerials(){
 if(state.migrating||!auth.currentUser||state.profile?.uid!==auth.currentUser.uid)return state.migrationPromise;
 const legacy=state.personal.filter(item=>!Number.isSafeInteger(item.wNumber)||item.wNumber<1)
   .sort((a,b)=>(Number(a.createdAt?.seconds)||0)-(Number(b.createdAt?.seconds)||0)||a.id.localeCompare(b.id));
 if(!legacy.length)return;
 const uid=state.profile.uid;state.migrating=true;
 state.migrationPromise=(async()=>{
   for(const item of legacy){
     if(auth.currentUser?.uid!==uid)break;
     await assignLegacyWazifaSerial(item.id);
   }
 })().catch(setError).finally(()=>{state.migrating=false;state.migrationPromise=null;});
 return state.migrationPromise;
}
function stop(){
  resetPersonalDeleteTap();
  wzSync.stop();
  state.subscriptions.forEach(fn=>{try{fn();}catch{}});
  state.subscriptions=[];state.started=false;state.personalStarted=false;state.personalReady=false;state.migrating=false;state.migrationPromise=null;
}
function setMember(profile){
  if(!profile?.uid)return;
  if(state.profile?.uid===profile.uid){state.profile=profile;return;}
  stop();
  logBook={task:"_group_",day:"",key:"",events:[],busy:false,complete:false,error:false};
  state.profile=profile;state.noticeDismissed=false;state.noticeManual=false;state.noticeAutoOpen=false;wzSync.start(profile.uid);state.group=null;state.groupExists=false;state.groupStats=null;
  state.yearStats=null;state.groupMember=null;state.groupDays={};state.groupDaysReady=false;state.personal=[];state.inbox=[];state.shareFor=null;state.shareNotice="";state.mode="list";state.error="";
  state.bootstrapTried=false;state.tapQueue=0;state.lastTapAt=0;state.tapMetaQueue=[];state.historyDay=null;state.continueFor=null;state.continueEdit=false;state.tapBusy=false;state.historyLimit=60;state.draftDay=null;
}
function setError(e){
  state.error=String(e?.code||e?.message||e||"رابطہ دستیاب نہیں").slice(0,180);
  const form=$("#wazifa-form")||$("#wz-continue-form")||$("#wz-shared-form");
  if(form){
    let region=form.querySelector(".wz-error");
    if(!region){region=document.createElement("p");region.className="wz-error";form.append(region);}
    region.textContent=state.error;
  }else {
   const reader=$("#wz-hero-error");
   if(reader){reader.textContent=state.error;reader.hidden=false;}else render();
  }
}
async function initializeGroup(){
  if(!owner()||state.groupExists||state.bootstrapTried)return;
  state.bootstrapTried=true;
  const value=defaultGroup();
  try{
    await setDoc(doc(db,"wazaifSettings","group"),{
      ...value,createdAt:serverTimestamp(),updatedAt:serverTimestamp()
    });
  }catch(e){setError("گروپ کی پہلی سیٹنگ محفوظ نہیں ہو سکی: "+(e.code||e.message));}
}
function subscribePersonal(){
 if(state.personalStarted||!state.profile?.uid||auth.currentUser?.uid!==state.profile.uid)return;
 const uid=state.profile.uid;state.personalStarted=true;
 const ownCollection=query(collection(db,"memberWazaif",uid,"items"),limit(100));
 state.subscriptions.push(onSnapshot(ownCollection,{includeMetadataChanges:true},snap=>{
   if(auth.currentUser?.uid!==uid||state.profile?.uid!==uid)return;
   state.personal=snap.docs.map(d=>({id:d.id,...d.data()}));
   if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)try{window.parent.duroodCacheTasks?.(uid,state.personal);}catch{}
   state.personalReady=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites;
   refreshPendingNotice();
   if(state.mode!=="form")render();
   if(state.personalReady&&$("#wazaif-root"))void reconcileLegacySerials();
 },err=>{if(auth.currentUser?.uid===uid){state.personalReady=false;refreshPendingNotice();console.warn("Personal reminder records unavailable",err?.code);}}));
}
function pendingPersonalTask(task){
 const today=readingDay();
 if(!["daily","fixed"].includes(task.kind)||!dayOk(task.startDate)||task.startDate>today||pausedOn(task,today))return null;
 const rows=datedProgress(task);
 const last=rows.at(-1);if(!last)return null;
 const current=last.day===today?last:null;
 const todayGoal=targetForDay(task,today);
 const todayRead=Math.max(0,Number(task.dailyLedger?.[today]?.count??(task.day===today?task.today:0))||0);
 const previousRead=(current?last.cumulativeRead-last.count:last.cumulativeRead);
 const previousGoal=(current?last.cumulativeGoal-last.goal:last.cumulativeGoal);
 const todayDue=Math.max(0,todayGoal-todayRead-Math.max(0,previousRead-previousGoal));
 const priorDue=Math.max(0,previousGoal-previousRead-Math.max(0,todayRead-todayGoal));
 return todayDue+priorDue>0?{taskId:task.id,title:task.title,today:todayDue,previous:priorDue,total:todayDue+priorDue}:null;
}
// Persist the reminder cooldown per account on this installation, even across refresh/logout.
const pendingNoticeCooldownMs=24*60*60*1000;
const pendingNoticeLastSeen=new Map();
function pendingNoticeKey(uid){return "durood-pending-notice-last-shown-v1:"+uid;}
function pendingNoticeLastTime(uid){
 if(!uid)return 0;
 let saved=0;
 try{saved=Number(localStorage.getItem(pendingNoticeKey(uid)))||0;}catch{}
 return Math.max(saved,pendingNoticeLastSeen.get(uid)||0);
}
function markPendingNoticeTime(){
 const uid=state.profile?.uid;
 if(!uid||auth.currentUser?.uid!==uid)return;
 const now=Date.now();pendingNoticeLastSeen.set(uid,now);
 try{localStorage.setItem(pendingNoticeKey(uid),String(now));}catch{}
}
function pendingNoticeDue(){
 const last=pendingNoticeLastTime(state.profile?.uid);
 return !last||Date.now()-last>=pendingNoticeCooldownMs;
}
function hidePendingNotice(host){
 if(!host)return;
 if(host.open)host.close();
 host.hidden=true;
}
function recoveryNoticeState(){
 const source=$("recovery-notices");
 if(!owner()||!source?.isConnected||source.ownerUid!==auth.currentUser?.uid||state.profile?.uid!==auth.currentUser?.uid)return {ids:[],failed:false,loading:false};
 return {ids:Array.isArray(source.requestIds)?source.requestIds:[],failed:source.failed===true,loading:source.requestIds===null&&!source.failed};
}
function updatePendingBell(count,open,recoveryCount=0){
 const bell=$("[data-wz-toggle-notice]");if(!bell)return;
 bell.setAttribute("aria-expanded",String(open));
 bell.classList.toggle("has-pending",count>0||recoveryCount>0);
 bell.classList.toggle("has-recovery",recoveryCount>0);
 const recoveryBadge=bell.querySelector("[data-recovery-notice-count]");
 if(recoveryBadge){recoveryBadge.hidden=recoveryCount===0;recoveryBadge.textContent=String(recoveryCount);}
 bell.setAttribute("aria-label",document.documentElement.lang==="en"?"Notifications: "+recoveryCount+" password reset requests, "+count+" pending recitations":"اطلاعات: "+recoveryCount+" پاس ورڈ ری سیٹ درخواستیں، "+count+" بقایا وظائف");
 const badge=bell.querySelector("[data-wz-notice-count]");
 if(badge){badge.hidden=count===0;badge.textContent=String(count);}
}
function refreshPendingNotice(){
 refreshReceiptBar();
 try{window.dispatchEvent(new Event('durood-widget-sync'));}catch{}
 const host=$("#wz-dashboard-pending");
 if(!host)return;
 if(!state.profile?.uid||auth.currentUser?.uid!==state.profile.uid){hidePendingNotice(host);updatePendingBell(0,false);return;}
 const recoveryOnly=host.dataset.recoveryOnly==="true";
 if(!recoveryOnly)subscribePersonal();
 const group=recoveryOnly?null:window.duroodGroupPendingNotice?.();
 const rows=recoveryOnly?[]:[...(group&&group.total>0?[{...group,isGroup:true}]:[]),...(state.personalReady?personalList().map(pendingPersonalTask).filter(Boolean):[])];
 const recovery=recoveryNoticeState();
 const autoEligible=host.dataset.auto==="true"&&rows.length>0;
 const shouldOpen=!state.noticeDismissed&&(state.noticeManual||(autoEligible&&(state.noticeAutoOpen||pendingNoticeDue())));
 if(!shouldOpen){hidePendingNotice(host);updatePendingBell(rows.length,false,recovery.ids.length);return;}
 const english=document.documentElement.lang==="en";
 const title=english?"Notifications":"اطلاعات";
 const empty=state.personalReady?(english?"No confirmed pending recitations.":"کوئی تصدیق شدہ بقایا وظیفہ نہیں۔"):(english?"Loading your records…":"آپ کا ریکارڈ لوڈ ہو رہا ہے…");
 const markup='<div class="wz-pending-head"><strong id="wz-pending-title">'+title+'</strong><button type="button" class="wz-pending-close" aria-label="'+(english?"Close":"بند کریں")+'" data-wz-dismiss-notice>×</button></div>'+
 (owner()?'<div class="recovery-notice-heading">'+(english?"Password reset requests":"پاس ورڈ ری سیٹ کی درخواستیں")+(recovery.ids.length?' ('+recovery.ids.length+')':'')+'</div>':'')+
 (recovery.ids.length?'<ol>'+recovery.ids.map(id=>'<li><button type="button" class="button secondary recovery-request-link" data-recovery-notice-open="'+esc(id)+'" dir="auto">'+esc(id)+' — '+(english?"Open profile":"پروفائل کھولیں")+'</button></li>').join("")+'</ol>':owner()?'<p class="wz-pending-empty">'+(recovery.failed?(english?"Requests unavailable.":"درخواستیں لوڈ نہیں ہو سکیں۔"):recovery.loading?(english?"Loading requests…":"درخواستیں لوڈ ہو رہی ہیں…"):(english?"No pending requests.":"کوئی درخواست نہیں۔"))+'</p>':'')+
 (!recoveryOnly?'<div class="recovery-notice-heading">'+(english?"Pending recitations":"باقی وظائف کی یاد دہانی")+'</div>':'')+
 (!recoveryOnly?(rows.length?'<ol>'+rows.map((row,i)=>'<li><button type="button" data-wz-notice-open="'+(row.isGroup?'group':'personal')+'" data-wz-notice-id="'+esc(row.taskId||'')+'" style="display:flex;align-items:flex-start;gap:6px;width:100%;padding:0;min-height:0;border:0;background:transparent;color:inherit;text-align:start;font:inherit;cursor:pointer"><span class="wz-pending-index">'+(i+1)+'</span><span style="flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:1px 6px;font-size:.83rem;line-height:1.6"><strong dir="auto">'+esc(row.title||"")+'</strong><span class="wz-pending-total">'+(row.previous===null?(english?"Confirmed pending: ":"تصدیق شدہ باقی: "):(english?"Total pending: ":"کل باقی: "))+fmt(row.total)+'</span><small>'+(english?"Today: ":"آج باقی: ")+fmt(row.today)+' · '+(english?"Previous: ":"سابقہ باقی: ")+(row.previous===null?"—":fmt(row.previous))+'</small></span><span aria-hidden="true">›</span></button></li>').join("")+'</ol>':'<p class="wz-pending-empty">'+empty+'</p>'):'');
 if(host.innerHTML!==markup)host.innerHTML=markup;
 host.hidden=false;
 if(!host.open&&host.isConnected)host.show();
 if(host.open&&!state.noticeManual&&!state.noticeAutoOpen){
   state.noticeAutoOpen=true;markPendingNoticeTime();
 }
 updatePendingBell(rows.length,host.open,recovery.ids.length);
}
function dismissPendingNotice(){
 const host=$("#wz-dashboard-pending");
 if(host?.open)markPendingNoticeTime();
 state.noticeDismissed=true;state.noticeManual=false;state.noticeAutoOpen=false;
 refreshPendingNotice();
}
document.addEventListener("click",event=>{
 const pendingButton=event.target?.closest?.("[data-wz-notice-open]");
 if(pendingButton){
  if(!pendingButton.closest("#wz-dashboard-pending")?.open||!state.profile?.uid||auth.currentUser?.uid!==state.profile.uid||state.busy||state.tapBusy)return;
  const kind=pendingButton.dataset.wzNoticeOpen,id=pendingButton.dataset.wzNoticeId;
  if(kind==="group"){if(!state.groupExists||currentGroup().active!==true)return;}
  else if(kind==="personal"){const task=state.personal.find(item=>item.id===id);if(!task||!pendingPersonalTask(task))return;}
  else return;
  const bridge=window.duroodClassicBridge;
  if(typeof bridge?.openWazaifList!=="function")return;
  dismissPendingNotice();
  back(); // Persist any previous draft through the existing reader exit path.
  bridge.openWazaifList();
  const root=$("#wazaif-root");
  const launch=kind==="group"?root?.querySelector('[data-wazifa-action="read-group"]'):
   Array.from(root?.querySelectorAll('[data-wazifa-action="read-personal"]')||[]).find(button=>button.dataset.wazifaId===id);
  if(launch&&!launch.disabled)launch.click(); // Reuse the existing reader, date, and offline-count handling.
  return;
 }
 const requestButton=event.target?.closest?.("[data-recovery-notice-open]");
 if(requestButton){const id=requestButton.dataset.recoveryNoticeOpen;if(owner()&&recoveryNoticeState().ids.includes(id)){dismissPendingNotice();window.duroodOpenRecoveryProfile?.(id);}return;}
 if(event.target?.closest?.("[data-wz-dismiss-notice]")){dismissPendingNotice();return;}
 if(event.target?.closest?.("[data-wz-toggle-notice]")){
  const host=$("#wz-dashboard-pending");if(!host)return;
  if(host.open){dismissPendingNotice();return;}
  state.noticeDismissed=false;state.noticeManual=true;refreshPendingNotice();
 }
});
document.addEventListener("cancel",event=>{
 if(event.target?.id!=="wz-dashboard-pending")return;
 event.preventDefault();dismissPendingNotice();
},true);

function subscribe(){
  if(state.started||!state.profile||!auth.currentUser)return;
  const uid=state.profile.uid;state.started=true;
  const safe=callback=>snap=>{if(auth.currentUser?.uid!==uid)return;callback(snap);};
  const err=e=>{if(auth.currentUser?.uid===uid)setError(e);};
  state.subscriptions.push(onSnapshot(doc(db,"wazaifSettings","group"),safe(snap=>{
    state.groupExists=snap.exists();
    state.group=snap.exists()?snap.data():null;
    if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)try{window.parent.duroodCacheGroup?.(uid,state.group);}catch{}
    if(!snap.exists()&&!snap.metadata.fromCache&&owner())initializeGroup();
    if(state.mode!=="form")render();
  }),err));
  state.subscriptions.push(onSnapshot(doc(db,"wazaifGroupStats","main"),safe(snap=>{
    state.groupStats=snap.exists()?snap.data():null;if(state.mode!=="form")render();
  }),err));
  state.subscriptions.push(onSnapshot(doc(db,"wazaifGroupStats","main","years",String(new Date().getFullYear())),safe(snap=>{
    state.yearStats=snap.exists()?snap.data():null;if(state.mode!=="form")render();
  }),err));
  const ownGroup=doc(db,"wazaifGroupStats","main","members",uid);
  state.subscriptions.push(onSnapshot(ownGroup,safe(snap=>{
    state.groupMember=snap.exists()?snap.data():null;
    if(state.mode==="group-reader")refreshHeroReader();else if(state.mode==="list")render();
  }),err));
  state.subscriptions.push(onSnapshot(collection(ownGroup,"days"),safe(snap=>{
    state.groupDays=Object.fromEntries(snap.docs.map(d=>[d.id,d.data()]));
    state.groupDaysReady=!snap.metadata.fromCache;
    if(state.mode==="group-reader")refreshHeroReader();else if(state.mode==="list")render();
  }),err));
  subscribePersonal();
  state.subscriptions.push(onSnapshot(query(inboxCollection(uid),limit(100)),safe(snap=>{
    state.inbox=snap.docs.map(d=>({id:d.id,...d.data()}))
      .sort((a,b)=>(Number(a.createdAt?.seconds)||0)-(Number(b.createdAt?.seconds)||0));
    if(state.mode==="list")render();
  }),err));
}
function metric(label,value,extra=""){
 return '<div class="wz-metric"><small>'+esc(label)+'</small><strong>'+fmt(value)+'</strong>'+(extra?'<small>'+esc(extra)+'</small>':'')+'</div>';
}
function compactCount(label,number){
 return '<div class="wz-inline-count"><small>'+esc(label)+'</small><strong>'+(number===null?'—':fmt(number))+'</strong></div>';
}
// Long Arabic passages get a deliberate scroll switch. In the default
// state the *page* keeps scrolling when the reader swipes on Arabic text.
// The switch unlocks a bounded Arabic pane for lengthy verses/Surahs.
// A recovered attachment may have an unknown page count (0) until opened; the original bytes determine it.
const pdfMark=value=>/^\[\[WZPDF:[a-f0-9]{32}:(?:0|[1-9]\d{0,2}):[1-9]\d?\]\]$/.test(String(value??""));
const pendingPdf=new WeakMap();
function pdfViewerMarkup(value,scope,auto=false){
 if(!pdfMark(value))return "";
 return '<div class="wz-pdf-viewer" data-wz-pdf-marker="'+esc(value)+'" data-wz-pdf-scope="'+esc(scope)+'"><button type="button" class="wz-button" data-wazifa-action="pdf-view">اصل PDF تصویر کھولیں</button><div data-wz-pdf-host'+(auto?' data-wz-pdf-auto':'')+'></div></div>';
}
async function showSavedPdf(container){
 const host=container?.querySelector("[data-wz-pdf-host]");if(!host||host.dataset.started)return;
 const uid=auth.currentUser?.uid;if(!uid)return;host.dataset.started="1";
 const button=container.querySelector("[data-wazifa-action='pdf-view']");if(button)button.hidden=true;
 try{const p=await import("./wazifa-pdf.js?v=6");if(!host.isConnected||auth.currentUser?.uid!==uid)return;
  const value=container.dataset.wzPdfMarker,scope=container.dataset.wzPdfScope;
  await p.mountPdfViewer(host,()=>p.loadPdfAttachment(value,uid,scope),p.pdfMarker(value)?.pages);
 }catch(e){host.textContent=String(e?.message||e);delete host.dataset.started;if(button)button.hidden=false;}
}
function autoPdfView(root){root.querySelectorAll("[data-wz-pdf-auto]").forEach(host=>void showSavedPdf(host.closest("[data-wz-pdf-marker]")));}
function arabicOrPdf(value,scope,tag="p",auto=false){
 return pdfMark(value)?pdfViewerMarkup(value,scope,auto):arabicScrollControl(value)+'<'+tag+arabicDisplayAttrs(value)+' lang="ar" dir="rtl">'+esc(value)+'</'+tag+'>';
}
function arabicScrollControl(value){
 return String(value??"").trim().length>250?
  '<button type="button" class="wz-arabic-scroll-toggle" data-wazifa-action="toggle-arabic-scroll" aria-pressed="false">↕ عربی اسکرول کھولیں</button>' : "";
}
function arabicDisplayAttrs(value){
 return String(value??"").trim().length>250?
  ' class="wz-arabic wz-arabic-scroll" tabindex="0" aria-label="مکمل عربی عبارت پڑھنے کے لیے اوپر اسکرول کھولیں دبائیں"' :
  ' class="wz-arabic"';
}
// Each launch tab contains one clean, single-line name (no tasbih emoji).
// Avoid repeating the suffix when the Wazifa name already contains it.
function tasbihTabLabel(title){
 const name=String(title||"").trim();
 const lang=globalThis.duroodStaticLocale?.selection()||"ur";
 return /تسبیح\s*$/u.test(name)?name:name+" "+(lang==="ur"?"تسبیح":"Tasbih");
}
function overallDue(left){
 return left>0?"overall-pending":dueStatus(left);
}
function dueStatus(left){
 return Number.isFinite(left)?(left>0?"pending":"done"):"unknown";
}
function personalTodayLeft(task){
 const day=readingDay();
 if(task.kind==="open"||!canEnterDay(task,day))return null;
 // The list, fixed-plan card and reader share the same accrued balance.
 return selectedDayFigures(false,task,task,day,task.id).pending;
}
function todayRemainingMarkup(left){
 if(!Number.isFinite(left)||left<=0)return "";
 return '<span class="wz-today-remaining" role="status" aria-label="TODAY REMAINING '+esc(fmt(left))+'"><i aria-hidden="true"></i><span>TODAY REMAINING</span> <bdi dir="ltr">'+esc(fmt(left))+'</bdi></span>';
}
function wazifaLaunchLight(task,left){
 // Green means today's target is complete; red means the whole fixed task is complete;
 // yellow marks an open-ended task that has no numeric target.
 if(taskStatus(task)==="مکمل")return "complete";
 if(task.kind==="open"||left===null)return "open";
 if(Number.isFinite(left)&&left<=0)return "today-done";
 return "pending";
}
function wazifaLaunchTitle(title,serial,left,task=null){
 task=task||state.personal.find(item=>wazifaSerial(item)===serial)||null;
 const light=task?wazifaLaunchLight(task,left):"pending";
 return '<bdi class="wz-launch-serial" dir="ltr">'+esc(serial)+'</bdi><span class="wz-cta-single" lang="ur" dir="rtl">'+esc(tasbihTabLabel(title))+'</span><span class="wz-target-light" data-wz-light="'+light+'" aria-hidden="true"></span>';
}
function groupSessionInfo(g){
 const today=groupReadingDay(),p=window.duroodAnnualTargetPeriod?.(g);if(!p)return "";
 const count=state.groupDaysReady?Object.entries(state.groupDays).filter(([day])=>day>=p.start&&day<=p.end&&day<=today).reduce((sum,[,row])=>sum+(Number.isSafeInteger(row.count)&&row.count>=0?row.count:0),0):null;
 return '<p class="wz-help" dir="rtl">اسلامی سال: <bdi>'+esc(p.start)+'</bdi> تا <bdi>'+esc(p.end)+'</bdi> (12 ربیع الاول'+(p.confirmed?'':'، تخمینی')+')<br>نیا سال 13 ربیع الاول: <bdi>'+esc(p.next)+'</bdi> • میرا اس سال محفوظ شمار: '+(count===null?'—':fmt(count))+'</p>';
}
function groupCard(){
 const g=currentGroup(),enabled=g.active===true,ready=state.groupExists;
 const stats=state.groupMember||{},today=groupReadingDay();
 const asDurood=g.countAsDurood!==false;
 const figures=asDurood?window.duroodGroupReaderFigures?.():null;
 const todayCount=asDurood?(figures?.today??null):ownGroupDay(today);
 const all=asDurood?(figures?.total??null):(state.groupMember===null?null:Number(stats.total||0));
 const goal=window.duroodMemberGroupTargets?.(today)?.dailyGoal;
 const remaining=enabled&&ready&&goal>0&&todayCount!==null?Math.max(0,goal-todayCount-wzSync.pending("_group_",today)):null;
 return '<article class="wz-card wz-group '+(enabled?'is-live':'is-off')+'"><details class="wz-accordion">'+
 '<summary class="wz-accordion-heading"><span class="wz-accordion-name"><small>گروپ وظیفہ</small><strong>'+esc(g.title)+'</strong>'+todayRemainingMarkup(remaining)+'</span>'+
 '<span class="wz-accordion-meta"><span class="wz-state '+(enabled?'on':'')+'"><i class="wz-led"></i>'+(enabled?'جاری ہے':'بند ہے')+'</span><span class="wz-accordion-chevron" aria-hidden="true">⌄</span></span></summary>'+
 '<div class="wz-accordion-body">'+
 '<button type="button" hidden data-wazifa-action="read-group" '+(!enabled||!ready?'disabled':'')+' aria-label="'+esc(tasbihTabLabel(g.title))+' کھولیں">'+wazifaLaunchTitle(g.title,"G1",remaining)+'</button>'+
 arabicOrPdf(g.arabic,"group")+
 groupCardPlan(g,today,todayCount,all,remaining)+
 (asDurood&&state.groupMember!==null?'<p class="wz-help">صرف گروپ وظیفے میں درج شمار: '+fmt(Number(stats.total||0))+'</p>':"")+groupSessionInfo(g)+
 '<p class="wz-help" data-no-translate>'+esc(localizeBuiltin(g.instructions))+'</p>'+
 '<div class="wz-actions">'+(owner()?'<button type="button" class="wz-button" data-wazifa-action="edit-group">مالک کی گروپ سیٹنگ</button>':'')+'</div>'+
 (!ready?'<p class="wz-help">گروپ کی سیٹنگ Firebase میں محفوظ ہونے کے بعد مشترکہ تسبیح شروع ہوگی۔</p>':'')+
 '</div></details></article>';
}
function taskStatus(task){
 const now=readingDay();
 if(pausedOn(task,now))return "موقوف";
 if(task.startDate>now)return "شروع نہیں ہوا";
 if(fixedCountComplete(task,now))return "مکمل";
 const active=periodOnDay(task,now);
 if(active)return active.mode==="fixed"?"فکس جاری":"روزانہ جاری";
 if(continuationActive(task,now))return "روزانہ جاری";
 if(fixedExpired(task,now))return "مدت مکمل";
 return "جاری";
}
// Common outer-card board, using the same tile and progress styles as fixed plans.
function cardPlanBoard({tiles,progress,progressLabel="تعداد کی پیش رفت",daysProgress=null,daysLabel="دنوں کی پیش رفت",foot=""}){
 const tile=([label,value,due])=>'<div class="wz-stat"'+(due?' data-wz-due="'+due+'"':"")+'><small>'+esc(label)+'</small><strong dir="auto">'+esc(value)+'</strong></div>';
 const bar=(label,value,cls="")=>'<div class="wz-plan-bar-label"><span>'+esc(label)+'</span><strong>'+(value===null?"—":fmt(value)+"%")+'</strong></div>'+
 (value===null?"":'<progress class="wz-plan-progress '+cls+'" max="100" value="'+value+'" aria-label="'+esc(label)+'"></progress>');
 return '<section class="wz-fixed-plan" dir="rtl" aria-label="وظیفے کی پیش رفت"><div class="wz-plan-tiles">'+tiles.map(tile).join("")+'</div>'+
 bar(progressLabel,progress)+(daysProgress===null?"":bar(daysLabel,daysProgress,"wz-days-progress"))+
 (foot?'<p class="wz-plan-foot">'+esc(foot)+'</p>':"")+'</section>';
}
function boardCount(n){return n===null||n===undefined?"—":fmtSigned(n);}
function boardPercent(read,goal){return read===null||goal===null||!(goal>0)?null:Math.min(100,Math.max(0,Math.floor(read*100/goal)));}
function personalCardSummary(task){
 // Route W2 by its permanent serial before the generic daily/open summaries.
 if(task.kind==="fixed"||isWazifaTwo(task))return fixedPlanMarkup(task);
 const today=readingDay(),days=spanDays(task.startDate,today),daily=task.kind==="daily";
 const read=Math.max(0,Number(task.dailyLedger?.[today]?.count??(task.day===today?task.today:0))||0);
 const total=Math.max(0,Number(task.total)||0);
 const rows=daily?datedProgress(task):[],last=rows.at(-1);
 const goal=daily?(last?.cumulativeGoal||0):Math.max(0,Number(task.goal)||0);
 const compared=daily?(last?.cumulativeRead||0):total;
 const dayGoal=daily?targetForDay(task,today):null;
 const left=Math.max(0,goal-compared),percent=boardPercent(compared,goal);
 const todayLeft=personalTodayLeft(task);
 return cardPlanBoard({tiles:[
 ["اصل مدت",daily?"روزانہ":"اوپن"],["کل دن",fmt(days)],["حالت",taskStatus(task)],
 ["آغاز کی تاریخ",task.startDate||"—"],["اختتامی تاریخ","مقرر نہیں"],["کل پڑھے گئے",fmt(total)],
 ["آج کا ہدف",boardCount(dayGoal)],[daily?"اب تک کا کل ہدف":"کل ہدف",fmt(goal)],["مجموعی باقی",fmt(left),overallDue(left)],
 ["آج پڑھا",fmt(read)],[daily&&todayLeft!==dayGoal-read?"آج + بقایا":"آج باقی",boardCount(todayLeft),dueStatus(todayLeft)],["فیصد تکمیل",percent===null?"—":fmt(percent)+"%"]],
 progress:percent,daysProgress:daily?boardPercent(read,dayGoal):null,daysLabel:"آج کے ہدف کی پیش رفت",
 foot:daily?(total>compared?"مجموعی بقایا تاریخ وار محفوظ شمار سے ہے؛ بے تاریخ پرانا شمار کل پڑھے گئے میں شامل ہے۔":"روزانہ اہداف کا مجموعہ آغاز سے آج تک؛ موقوف دن سیٹنگ کے مطابق۔"):"اوپن وظیفے کا مجموعی ہدف، روزانہ کی مقررہ پابندی نہیں۔"});
}
function groupCardPlan(g,today,todayCount,all,remaining){
 const period=window.duroodAnnualTargetPeriod?.(g);
 const goals=window.duroodMemberGroupTargets?.(today);
 const summary=window.duroodGroupCounterSummary?.(false);
 const n=v=>Number.isFinite(v)&&v>=0?v:null;
 const dayGoal=n(goals?.dailyGoal),annualGoal=period?n(goals?.yearlyGoal):null;
 const annual=n(summary?.annual);
 const left=annual===null||annualGoal===null?null:Math.max(0,annualGoal-annual);
 const dayLeft=dayGoal===null||todayCount===null?null:Math.max(0,dayGoal-todayCount);
 const percent=boardPercent(annual,annualGoal),days=period?spanDays(period.start,period.end):0;
 const elapsed=period?Math.min(days,spanDays(period.start,today)):0;
 return cardPlanBoard({tiles:[
 ["سال کے کل دن",period?fmt(days):"—"],["گزرے دن",period?fmt(elapsed):"—"],["باقی دن",period?fmt(Math.max(0,days-elapsed)):"—"],
 ["وظیفے کا آغاز",g.startDate||"—"],["سال کا اختتام",period?.end||"—"],["میرا کل پڑھا",boardCount(all)],
 ["آج کا ہدف",boardCount(dayGoal)],["میرا سالانہ ہدف",boardCount(annualGoal)],["سالانہ باقی",boardCount(left),overallDue(left)],
 ["آج پڑھا",boardCount(todayCount)],["آج باقی",boardCount(remaining??dayLeft),dueStatus(remaining)],["فیصد تکمیل",percent===null?"—":fmt(percent)+"%"]],
 progress:percent,progressLabel:"سالانہ تعداد کی پیش رفت",daysProgress:period?boardPercent(elapsed,days):null,
 foot:"اسلامی سال کا آغاز: "+(period?.start||"—")+" · اس سال پڑھا: "+boardCount(annual)+" · ہفتہ وار ہدف: "+boardCount(n(goals?.weeklyGoal))+" · ماہانہ ہدف: "+boardCount(n(goals?.monthlyGoal))});
}
function personalCardArabic(task){
 const phrases=[task.arabic,...extraPhrases(task).map(p=>p.arabic)];
 const multi=phrases.length>1;
 return '<section class="wz-card-scripture" dir="rtl">'+(multi?'<p class="wz-caption">درج عربی عبارتیں: <bdi>'+fmt(phrases.length)+'</bdi></p>':"")+phrases.map((value,i)=>'<div class="wz-card-passage">'+(multi?'<div class="wz-caption">عربی عبارت نمبر <bdi>'+fmt(i+1)+'</bdi></div>':"")+arabicOrPdf(value,"personal")+'</div>').join("")+'</section>';
}
function personalCard(task){
 const stateText=taskStatus(task);
 return '<article class="wz-card wz-personal"><details class="wz-accordion">'+
 '<summary class="wz-accordion-heading"><span class="wz-accordion-name"><small>ذاتی وظیفہ · '+esc((periodOnDay(task)?.mode==="daily"||legacyContinuation(task))?"ڈیلی":({daily:"ڈیلی",fixed:"فکس",open:"اوپن"}[task.kind]||""))+'</small><h3><bdi dir="ltr" class="wz-serial">'+esc(wazifaSerial(task))+'</bdi> · '+esc(task.title)+'</h3><span class="wz-today-under-title">'+todayRemainingMarkup(personalTodayLeft(task))+'</span></span>'+
 '<span class="wz-accordion-meta"><span class="wz-state'+(stateText==="جاری"?' on':'')+'">'+(stateText==="جاری"?'<i class="wz-led" aria-hidden="true"></i>جاری ہے':stateText)+'</span><span class="wz-arrears-circle" title="آج سمیت نہ پڑھے گئے دن">'+fmt(personalArrearsDays(task))+'</span><span class="wz-accordion-chevron" aria-hidden="true">⌄</span></span></summary>'+
 '<div class="wz-accordion-body">'+
 '<button type="button" hidden data-wazifa-action="read-personal" data-wazifa-id="'+esc(task.id)+'" '+(stateText==="شروع نہیں ہوا"?'disabled':'')+' aria-label="'+esc(tasbihTabLabel(task.title))+' کھولیں">'+wazifaLaunchTitle(task.title,wazifaSerial(task),personalTodayLeft(task))+'</button>'+
 personalCardArabic(task)+personalCardSummary(task)+
 '<p class="wz-help" data-no-translate>'+esc(localizeBuiltin(task.instructions))+'</p>'+
 '<div class="wz-actions"><button type="button" class="wz-button" data-wazifa-action="edit-personal" data-wazifa-id="'+esc(task.id)+'">سیٹنگ</button>'+
 '<button type="button" class="wz-button" data-wazifa-action="share-personal" data-wazifa-id="'+esc(task.id)+'" '+(!Number.isSafeInteger(task.wNumber)?'disabled':'')+'>دوسرے یوزر کو شیئر کریں</button></div>'+
 (state.shareFor===task.id?'<div class="wz-share-form" role="group"><label for="wz-share-target">'+(owner()?'مرد یا خواتین کی ممبر آئی ڈی (مثلاً M-2 یا F-2)':'صرف اپنی سائیڈ کی ممبر آئی ڈی (مثلاً M-2 یا F-2)')+'</label>'+
 '<div class="wz-share-row"><input id="wz-share-target" placeholder="'+(owner()?"M-2 / F-2":state.profile?.gender==="female"?"F-2":"M-2")+'" dir="ltr" autocomplete="off" maxlength="16" aria-label="وصول کنندہ ممبر آئی ڈی">'+
 '<button type="button" class="wz-button wz-primary" data-wazifa-action="send-personal" data-wazifa-id="'+esc(task.id)+'">وظیفہ بھیجیں</button></div>'+
 '<p class="wz-help">مردوں کی شناخت M-1، M-2 اور خواتین کی F-1، F-2 ہے۔ '+(owner()?'مالک دونوں سائیڈز کو شیئر کر سکتا ہے۔':'شیئرنگ صرف اپنی سائیڈ میں ہوگی۔')+'</p></div>':'')+
 '</div></details></article>';
}
function sharedSetupMarkup(){
 const item=state.inbox.find(x=>x.id===state.sharedFor);
 if(!item)return '<p class="wz-error">موصول شدہ وظیفہ دستیاب نہیں۔</p><button type="button" class="wz-button" data-wazifa-action="back">واپس</button>';
 const kind=["daily","fixed","open"].includes(item.kind)?item.kind:"daily",fixed=kind==="fixed";
 const start=dayOk(item.startDate)?item.startDate:readingDay();
 const duration=fixed?Math.max(1,spanDays(item.startDate,item.endDate)||41):41;
 return '<div class="wz-form-head"><button type="button" class="wz-button" data-wazifa-action="back">واپس</button><h2>'+esc(item.title)+'</h2></div>'+
 '<form id="wz-shared-form" class="wz-form"><p class="wz-help">اصل وظیفے کی تمام سیٹنگ اور اہداف پہلے سے درج ہیں۔ اپنی مرضی سے تبدیل کریں۔ سابقہ گنتی منتقل نہیں ہوگی۔ محفوظ کرتے ہی یہ آپ کا ذاتی وظیفہ بن جائے گا۔</p>'+
 '<label>وظیفے کا نام<input name="title" required maxlength="80" value="'+esc(item.title)+'"></label>'+
 '<label>وظیفے کی قسم<select name="kind" required>'+[["daily","ڈیلی"],["fixed","فکس"],["open","اوپن"]].map(([k,label])=>'<option value="'+k+'" '+(k===kind?'selected':'')+'>'+label+'</option>').join("")+'</select></label>'+
 '<label>آغاز کی تاریخ<input type="date" name="startDate" required value="'+esc(start)+'"></label>'+
 '<label data-share-duration '+(fixed?'':'hidden')+'>فکس وظیفے کے دن<input name="durationDays" type="number" min="1" max="3650" '+(fixed?'required':'')+' value="'+esc(duration)+'"></label>'+
 '<div data-share-end '+(fixed?'':'hidden')+'><label>اختتامی تاریخ (خودکار)<input name="endDate" type="date" readonly value="'+esc(fixed?addDays(start,duration-1):"")+'"></label></div>'+
 '<fieldset><legend>عربی عبارت نمبر 1</legend>'+arabicOrPdf(item.arabic,"shared:"+item.senderUid)+
 '<label>ہدف (ڈیلی میں روزانہ، فکس یا اوپن میں مجموعی)<input type="number" name="goal" required min="1" max="1000000000" value="'+esc(firstPhraseGoal(item))+'"></label></fieldset>'+
 extraPhrases(item).map((p,i)=>'<fieldset><legend>عربی عبارت نمبر '+(i+2)+'</legend>'+arabicOrPdf(p.arabic,"shared:"+item.senderUid)+'<label>ہدف<input type="number" name="extraGoal" required min="1" max="1000000000" value="'+esc(p.goal)+'"></label></fieldset>').join("")+
 '<label>طریقہ / ہدایات<textarea name="instructions" rows="3" maxlength="1200">'+esc(item.instructions||"")+'</textarea></label>'+
 '<label>وظیفے کا مقصد<textarea name="purpose" rows="3" maxlength="1200">'+esc(item.purpose||"")+'</textarea></label>'+
 '<button type="submit" class="wz-button wz-primary">ذاتی وظیفہ محفوظ کریں</button></form>';
}
function syncSharedDates(form){
 const fixed=form.elements.kind.value==="fixed",start=form.elements.startDate.value,n=Number(form.elements.durationDays.value);
 form.querySelector("[data-share-duration]").hidden=!fixed;
 form.elements.durationDays.required=fixed;
 form.elements.durationDays.disabled=!fixed;
 form.querySelector("[data-share-end]").hidden=!fixed;
 form.elements.endDate.disabled=!fixed;
 form.elements.endDate.value=fixed&&dayOk(start)&&Number.isSafeInteger(n)&&n>=1&&n<=3650?addDays(start,n-1):"";
}
async function saveSharedSetup(form){
 if(state.busy)return;
 const data=new FormData(form),id=state.sharedFor;
 state.busy=true;const button=form.querySelector('[type="submit"]');button.disabled=true;
 try{
  await reconcileLegacySerials();
  const result=await acceptSharedWazifa(id,{kind:String(data.get("kind")),goal:Number(data.get("goal")),startDate:String(data.get("startDate")),durationDays:Number(data.get("durationDays")),extraGoals:data.getAll("extraGoal").map(Number),title:String(data.get("title")||"").trim(),instructions:String(data.get("instructions")||"").trim(),purpose:String(data.get("purpose")||"").trim()});
  state.inbox=state.inbox.filter(item=>item.id!==id);
  state.shareNotice="ذاتی وظیفہ "+wazifaSerial(result)+" محفوظ ہو گیا۔";
  state.sharedFor=null;state.error="";state.mode="list";render();
 }catch(e){setError(e);}finally{state.busy=false;if(button.isConnected)button.disabled=false;}
}
async function toggleDailyPause(id){
 if(state.busy)return;
 const uid=auth.currentUser?.uid,today=readingDay(),task=state.personal.find(x=>x.id===id);
 if(!uid||!task||!isDailyPlan(task,today)||task.startDate>today)return;
 state.busy=true;
 try{
  if(wzSync.pending(id))throw Error("پہلے زیر التوا گنتی محفوظ کریں۔");
  const ref=doc(db,"memberWazaif",uid,"items",id);
  await runTransaction(db,async tx=>{
   const snap=await tx.get(ref);if(!snap.exists()||auth.currentUser?.uid!==uid)throw Error("وظیفہ دستیاب نہیں۔");
   const current=snap.data();if(!isDailyPlan(current,today)||current.startDate>today)throw Error("صرف جاری ڈیلی وظیفہ روک سکتے ہیں۔");
   const periods=pausePeriods(current),last=periods.at(-1);
   if(last&&!last.endDate){
    if(today<last.startDate)throw Error("فون کی تاریخ درست کریں۔");
    tx.update(ref,{pausePeriods:[...periods.slice(0,-1),{...last,endDate:today}],updatedAt:serverTimestamp()});
   }else{
    if(periods.length>=1000||last&&today<last.endDate)throw Error("وقفے کی تاریخ درست نہیں۔");
    tx.update(ref,{pausePeriods:[...periods,{startDate:today,endDate:""}],updatedAt:serverTimestamp()});
   }
  });
  const fresh=await getDocFromServer(ref);if(fresh.exists())state.personal=state.personal.map(item=>item.id===id?{id,...fresh.data()}:item);
  state.error="";
  const control=$("#wazifa-form [data-wazifa-action='pause-personal']");
  const updated=state.personal.find(item=>item.id===id);
  if(control&&updated&&state.editId===id&&state.mode==="form"){
   const paused=pausedOn(updated,readingDay());
   control.textContent=paused?"▶ وظیفہ دوبارہ جاری کریں (Resume)":"⏸ وظیفہ روکیں (Pause)";
   control.classList.toggle("wz-primary",paused);
   control.setAttribute("aria-pressed",String(paused));
  }
  render();
 }catch(e){setError(e);}finally{state.busy=false;}
}
function inboxMarkup(){
 if(!state.inbox.length)return "";
 return '<section class="wz-inbox"><h2 class="wz-subtitle">موصول شدہ وظائف · '+fmt(state.inbox.length)+'</h2>'+
 '<p class="wz-help">وظیفہ محفوظ کرنے سے آپ کے اکاؤنٹ میں اگلا W نمبر خود بن جائے گا۔ حذف کرنے سے یہ مستقل ذاتی فہرست میں شامل نہیں ہوگا۔</p>'+
 state.inbox.map(item=>'<article class="wz-card wz-received">'+
 '<header class="wz-card-head"><div><span class="wz-caption">شیئرڈ وظیفہ · بھیجنے والا <bdi dir="ltr">'+esc(item.senderSerial)+'</bdi></span>'+
 '<h3>'+esc(item.title)+'</h3></div></header>'+
 arabicOrPdf(item.arabic,"shared:"+item.senderUid)+
 extraPhrases(item).map((p,i)=>'<div class="wz-caption">عربی عبارت نمبر '+(i+2)+'</div>'+arabicOrPdf(p.arabic,"shared:"+item.senderUid)).join("")+
 '<p class="wz-help" data-no-translate>'+esc(localizeBuiltin(item.instructions))+'</p>'+
 '<div class="wz-actions"><button type="button" class="wz-button wz-primary" data-wazifa-action="accept-share" data-wazifa-id="'+esc(item.id)+'">اپنی سیٹنگ بنائیں</button>'+
 '<button type="button" class="wz-button wz-delete" data-wazifa-action="reject-share" data-wazifa-id="'+esc(item.id)+'">حذف کریں</button></div></article>').join('')+'</section>';
}
function listMarkup(){
 return '<header class="wz-title"><h1>میرے وظائف</h1><button type="button" class="wz-button wz-primary" data-wazifa-action="new">+ نیا وظیفہ</button></header>'+
 '<p class="wz-help">ہر اکاؤنٹ کے وظائف W-1 سے شروع ہوتے ہیں؛ حذف شدہ نمبر کی خالی جگہ پہلے استعمال ہوگی۔</p>'+
 groupCard()+inboxMarkup()+'<h2 class="wz-subtitle">میرے ذاتی وظائف</h2>'+
 (state.shareNotice?'<p class="wz-notice" role="status">'+esc(state.shareNotice)+'</p>':'')+
 (personalList().length?personalList().map(personalCard).join(''):'<div class="wz-empty">ابھی کوئی ذاتی وظیفہ شامل نہیں۔ اوپر نیا وظیفہ دبائیں۔</div>');
}
function autoGroupGoalMarkup(){
 const goals=window.duroodAggregateGroupTargets?.();
 const labels=[["dailyGoal","روزانہ ہدف"],["weeklyGoal","ہفتہ وار ہدف"],["monthlyGoal","ماہانہ ہدف"],["yearlyGoal","سالانہ ہدف"]];
 return labels.map(([key,label])=>'<label class="wz-goal-field">'+label+'<input type="text" readonly value="'+(goals?Number.isSafeInteger(goals[key])?fmt(goals[key]):"تاریخ دستیاب نہیں":"لوڈ ہو رہا ہے")+'"></label>').join("")+
 '<p class="wz-help">موجودہ سائیڈ کے تمام فعال ممبرز کے اپنی تسبیح میں محفوظ روزانہ اہداف کا مجموعہ۔ ہفتہ 7 دن، مہینہ موجودہ کیلنڈر کے دن، سالانہ ہدف ہر ممبر کی رکنیت یا سیشن کے آغاز (جو بعد میں ہو) سے اختتام تک کے دنوں کے مطابق ہے۔</p>';
}
function extraPhrases(task){return Array.isArray(task?.extraPhrases)?task.extraPhrases:[];}
function firstPhraseGoal(task){return Math.max(1,Number(task?.goal||0)-extraPhrases(task).reduce((n,p)=>n+Number(p.goal||0),0));}
function phraseEditorRow(p={},i=0){
 return '<fieldset data-wz-extra-row style="min-width:0;border:1px solid #35b995;border-radius:10px;padding:8px;margin:8px 0"><legend>عربی عبارت نمبر '+(i+2)+'</legend><label>عربی عبارت<textarea class="wz-extra-arabic" name="extraArabic" dir="rtl" lang="ar" rows="1" required style="font-family:Noto Naskh Arabic,serif;font-size:1.42rem;line-height:2;min-height:0!important;max-height:none!important;box-sizing:border-box;overflow-y:hidden;resize:none">'+esc(p.arabic||"")+'</textarea></label><label>ہدف<input name="extraGoal" type="number" min="1" max="1000000000" required value="'+esc(p.goal||100)+'"></label><button type="button" class="wz-button" data-wazifa-action="remove-phrase">عبارت ہٹائیں</button></fieldset>';
}
function syncPhraseEditor(form){
 const host=form.querySelector("#wz-extra-phrases");if(!host)return;
 const group=form.elements.kind.value==="group";host.hidden=group;
 for(const row of host.querySelectorAll("[data-wz-extra-row]")){
  for(const input of row.querySelectorAll("input,textarea"))input.disabled=group;
  const area=row.querySelector("textarea");if(!group){sizeArabicEditor(area);area.setCustomValidity(arabicLengthError(area.value));}
 }
 const rows=[...host.querySelectorAll("[data-wz-extra-row]")];rows.forEach((row,i)=>row.querySelector("legend").textContent="عربی عبارت نمبر "+(i+2));
 const first=Number((form.elements.kind.value==="daily"?form.elements.dailyGoal:form.elements.goal).value)||0;
 const sum=first+rows.reduce((n,row)=>n+(Number(row.querySelector("input").value)||0),0);
 host.querySelector("output").textContent=fmt(sum);
 const scope=form.querySelector("[data-wz-goal-scope]"),original=state.personal.find(w=>w.id===state.editId);
 if(scope&&original){
  const currentParts=[first,...rows.map(row=>Number(row.querySelector("input").value)||0)];
  const oldParts=[firstPhraseGoal(original),...extraPhrases(original).map(p=>Number(p.goal))];
  const changed=!group&&JSON.stringify(currentParts)!==JSON.stringify(oldParts);
  const daily=form.elements.kind.value==="daily"&&original.kind==="daily"&&!hasContinuation(original);
  const canCorrect=daily&&dailyGoalHistoryDiffers(original,currentParts);
  const show=changed||canCorrect;
  scope.hidden=!show;
  for(const input of scope.querySelectorAll("input")){input.required=show;input.disabled=!show;}
  // Save daily edits without a mandatory extra click; allow correction
  // from day one even if the current numeric goal is unchanged.
  if(show&&daily&&!scope.querySelector("input:checked"))scope.querySelector('[value="today"]').checked=true;
 }
 host.querySelector('[data-wazifa-action="add-phrase"]').disabled=rows.length>=9||pdfMark(form.elements.arabic.value);
}
function goalScopeMarkup(){return '<fieldset data-wz-goal-scope hidden style="border:1px solid #35b995;border-radius:10px;padding:10px;margin:6px 0"><legend>ہدف کی تبدیلی کب سے؟</legend><label class="wz-toggle"><input type="radio" name="goalScope" value="today"> آج سے — پچھلے اہداف برقرار</label><label class="wz-toggle"><input type="radio" name="goalScope" value="start"> پہلے دن سے — سابقہ ہدف اور بقایا بھی درست کریں</label><p class="wz-help">صرف ہدف اور بقایا حساب تبدیل ہوگا؛ پڑھی ہوئی گنتی نہیں بدلے گی۔</p></fieldset>';}
function formMarkup(){
 const g=state.formScope==="group";
 const original=g?currentGroup():state.personal.find(w=>w.id===state.editId)||{};
 const continued=hasContinuation(original),legacy=legacyContinuation(original),expired=original.kind==="fixed"&&fixedExpired(original);
 const kind=g?"group":legacy?"daily":original.kind||"daily";
 const kinds=[["daily","ڈیلی وظیفہ","ہر روز پڑھنا ہے"],["fixed","فکس وظیفہ","مقررہ تاریخ تک"],["open","اوپن وظیفہ","اپنی مرضی سے"]];
 if(owner())kinds.push(["group","گروپ وظیفہ","تمام ممبرز کے لیے"]);
 const title=g?"گروپ وظیفے کی سیٹنگ":state.editId?"ذاتی وظیفے میں ترمیم":"نیا وظیفہ";
 const annual=window.duroodAnnualTargetPeriod?.(original);
 return '<div class="wz-form-head"><button type="button" class="wz-button" data-wazifa-action="back">بند کریں</button><h2>'+title+'</h2></div>'+
 '<form id="wazifa-form" class="wz-form"><label>وظیفے کا نام<input name="title" required maxlength="80" placeholder="مثلاً آیت الکرسی" value="'+esc(original.title||'')+'"></label>'+
 '<label id="wz-arabic-label" '+(pdfMark(original.arabic)?'hidden':'')+'>1۔ عربی عبارت / درود<textarea name="arabic" lang="ar" dir="rtl" id="wz-arabic-input" rows="1" style="min-height:0!important;max-height:none!important;box-sizing:border-box;overflow-y:hidden;resize:none" required aria-describedby="wz-arabic-length" placeholder="مکمل عربی عبارت یا پوری سورۃ یہاں پیسٹ کریں">'+esc(original.arabic||'')+'</textarea></label>'+
 '<p id="wz-arabic-length" class="wz-arabic-length" role="status" aria-live="polite">الفاظ: 0 / 25,000</p>'+
 '<div class="wz-form-goals"><label class="wz-goal-field" data-wz-goal="daily">روزانہ ہدف<input name="dailyGoal" type="number" min="1" max="1000000000" value="'+esc(legacy?activeDailyGoal(original):expired?Math.ceil(original.goal/spanDays(original.startDate,original.endDate)):original.dailyGoal||(original.goal?firstPhraseGoal(original):200))+'"></label>'+
 '<label class="wz-goal-field" data-wz-goal="total">کل ہدف<input name="goal" type="number" min="1" max="1000000000" '+(continued?'readonly ':'')+'value="'+esc(original.goal?firstPhraseGoal(original):1000)+'"></label>'+
 '<label class="wz-goal-field" data-wz-goal="week">ہفتہ وار ہدف<input name="weeklyGoal" type="number" min="1" max="1000000000" value="'+esc(original.weeklyGoal||"")+'"></label>'+
 '<label class="wz-goal-field" data-wz-goal="month">ماہانہ ہدف<input name="monthlyGoal" type="number" min="1" max="1000000000" value="'+esc(original.monthlyGoal||"")+'"></label>'+
 '<label class="wz-goal-field" data-wz-goal="year">سالانہ کل ہدف<input name="yearlyGoal" type="number" min="1" max="1000000000" value="'+esc(original.yearlyGoal||1000000)+'"></label></div>'+
 (!g&&state.editId?goalScopeMarkup():"")+
  '<div id="wz-extra-phrases" '+(g?'hidden':'')+'><div id="wz-extra-rows">'+extraPhrases(original).map(phraseEditorRow).join("")+'</div><button type="button" class="wz-button wz-primary" data-wazifa-action="add-phrase" style="width:100%">＋ مزید عربی عبارت شامل کریں</button><p class="wz-help">تمام عبارتوں کا مجموعی ہدف: <output></output></p></div>'+
 '<div class="wz-pdf-tools"><button type="button" class="wz-button" data-wazifa-action="pdf-upload">↑ PDF اپلوڈ</button><input id="wz-pdf-file" type="file" accept="application/pdf,.pdf" hidden aria-label="PDF منتخب کریں"><button type="button" class="wz-button" data-wazifa-action="pdf-remove" '+(pdfMark(original.arabic)?'':'hidden')+'>PDF ہٹائیں / عبارت لکھیں</button></div><div id="wz-pdf-editor-preview">'+(pdfMark(original.arabic)?pdfViewerMarkup(original.arabic,g?"group":"personal",true):"")+'</div><p id="wz-pdf-status" class="wz-pdf-status" role="status" aria-live="polite"></p>'+
 '<label>طریقہ / ہدایات<textarea name="instructions" rows="3" maxlength="1200" placeholder="پڑھنے کا طریقہ">'+esc(original.instructions||'')+'</textarea></label>'+
 '<label>وظیفے کا مقصد<textarea name="purpose" rows="3" maxlength="1200" placeholder="اس وظیفے کا مقصد">'+esc(original.purpose||'')+'</textarea></label>'+
 '<p class="wz-label">وظیفے کی قسم منتخب کریں</p><div class="wz-kind">'+kinds.map(([id,name,description])=>
   '<label class="wz-kind-choice"><input type="radio" name="kind" value="'+id+'" '+(kind===id?'checked':'')+(continued&&id!==kind?' disabled':expired&&id==="open"?' disabled':'')+'><span><b>'+name+'</b><small>'+description+'</small></span></label>'
 ).join('')+'</div>'+
 '<div class="wz-form-goals" data-wz-auto-goals hidden>'+autoGroupGoalMarkup()+'</div>'+
 '<div class="wz-dates" data-wz-annual-dates hidden><label>موجودہ اسلامی سال کا آغاز<input name="annualStartDate" type="date" readonly value="'+esc(annual?.start||groupReadingDay())+'"></label>'+
 '<label>12 ربیع الاول — پاکستانی عیسوی تاریخ مقرر کریں<input name="annualEndDate" type="date" value="'+esc(annual?.end||"")+'"></label><p class="wz-help" id="wz-hijri-preview"></p><p class="wz-help">پاکستان میں رویتِ ہلال کے مطابق 12 ربیع الاول کی اصل تاریخ مالک خود محفوظ کرے۔ اسی دن کے اختتام پر سال مکمل، اگلے دن 13 ربیع الاول سے نیا سال شروع ہوگا۔ آئندہ سال کی خودکار تاریخ تخمینی ہے، اسے بھی درست کر سکتے ہیں۔ پرانی گنتی نہیں مٹے گی۔</p></div>'+
 '<div class="wz-dates"><label>آغاز کی تاریخ<input name="startDate" type="date" required '+(continued?'readonly ':'')+'value="'+esc(original.startDate||(g?groupReadingDay():readingDay()))+'"></label>'+
 '<label data-wz-end>اختتامی تاریخ (خودکار)<input name="endDate" type="date" readonly value="'+esc(original.endDate||'')+'"></label></div>'+
 '<label class="wz-fixed-days" data-wz-days>کتنے دن کا وظیفہ؟<input name="durationDays" type="number" min="1" max="3650" '+(continued?'readonly ':'')+'value="'+esc(original.kind==="fixed"&&spanDays(original.startDate,original.endDate)||41)+'"></label>'+
 dailyConversionHint(original)+
 (state.editId&&!g&&expired?'<div class="wz-continue-prompt"><p>مقررہ مدت مکمل ہوگئی۔ کیا آپ اس وظیفے کو اگلے دن سے جاری رکھنا چاہتے ہیں؟ سابقہ ہدف اور ریکارڈ محفوظ رہیں گے۔</p><button type="button" class="wz-button wz-primary" data-wazifa-action="continue-personal" data-wazifa-id="'+esc(original.id)+'">اگلا ہدف مقرر کریں</button></div>':'')+
 (state.editId&&!g&&continuationPeriods(original).length?'<div class="wz-continue-prompt"><p>موجودہ مرحلے کا ہدف، آغاز یا اختتامی تاریخ درست کر سکتے ہیں۔ پہلے کا ریکارڈ محفوظ رہے گا۔</p><button type="button" class="wz-button wz-primary" data-wazifa-action="edit-continuation" data-wazifa-id="'+esc(original.id)+'">موجودہ ہدف اور تاریخ تبدیل کریں</button></div>':'')+
 (state.editId&&!g&&Number(original.wNumber)===1&&hasContinuation(original)?'<div class="wz-continue-prompt"><p>W1 کی ایکسٹینشن واپس کرنے سے اصل اختتامی تاریخ اور اصل ہدف بحال ہوں گے۔ ایکسٹینشن کے دوران محفوظ شدہ پڑھائی اور کل گنتی برقرار رہے گی۔</p><button type="button" class="wz-button wz-delete" data-wazifa-action="cancel-extension" data-wazifa-id="'+esc(original.id)+'">ایکسٹینشن منسوخ کریں</button></div>':'')+
 '<div class="wz-date-preview" id="wz-date-preview" role="status"></div>'+
 '<label class="wz-toggle" data-wz-group><input type="checkbox" name="active" '+(g&&original.active===false?'':'checked')+'> گروپ وظیفہ فعال رکھیں</label>'+
 '<label class="wz-toggle" data-wz-group><input type="checkbox" name="countAsDurood" '+(!g||original.countAsDurood!==false?'checked':'')+'> یہ درود شریف ہے (مجموعی درود میں بھی شمار کریں)</label>'+
 '<p class="wz-help">گروپ سیٹنگ صرف Owner کو نظر آئے گی؛ ذاتی وظیفہ صرف اپنے اکاؤنٹ میں محفوظ ہوگا۔</p>'+
 (!g&&state.editId?'<button type="button" class="wz-button" data-wazifa-action="save-arabic-only">صرف عربی عبارت محفوظ کریں</button><p class="wz-help">عبارت کی اصلاح سے سابقہ گنتی، ہدف اور تاریخ تبدیل نہیں ہوں گے۔</p>':'')+
 '<button type="submit" class="wz-button wz-primary" '+(state.busy?'disabled':'')+'>محفوظ کریں</button>'+
 (!g&&state.editId&&isDailyPlan(original)&&original.startDate<=readingDay()?'<div class="wz-actions"><button type="button" class="wz-button '+(pausedOn(original,readingDay())?'wz-primary':'')+'" data-wazifa-action="pause-personal" data-wazifa-id="'+esc(state.editId)+'">'+(pausedOn(original,readingDay())?'▶ وظیفہ دوبارہ جاری کریں (Resume)':'⏸ وظیفہ روکیں (Pause)')+'</button></div>':'')+
 (state.editId&&!g?'<div class="wz-personal-delete-row"><button type="button" class="wz-button wz-delete wz-delete-compact" data-wazifa-action="delete-personal" data-wazifa-id="'+esc(state.editId)+'" title="وظیفہ حذف کرنے کے لیے مسلسل پانچ بار دبائیں"><span>وظیفہ حذف کریں</span><bdi dir="ltr" class="wz-delete-tap-count" data-wz-delete-count aria-live="polite">0/5</bdi></button></div>':'')+
 '</form>';
}
// Decorative icons match the emerald screenshot but all numbers remain live.
function heroIcon(name){
 const paths={
  target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12l8-8m-3 0h3v3"/>',
  book:'<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1m0-14c3-2 6-2 9-1v14c-3-1-6-1-9 1V6Z"/>',
  hourglass:'<path d="M6 3h12M6 21h12M7 3c0 5 3 6 5 9-2 3-5 4-5 9m10-18c0 5-3 6-5 9 2 3 5 4 5 9"/>',
  date:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-12 4h6"/>',
  check:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m5 5 2 2 4-5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  bolt:'<path d="M13 2 4 13h7l-1 9 10-12h-7z"/>',
  meter:'<path d="M4 18a10 10 0 1 1 16 0M12 13l4-5M3 20h18"/>',
  percent:'<circle cx="12" cy="12" r="9"/><path d="M8 16 16 8M8 8h.01M16 16h.01"/>'
 };
 return '<svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'+(paths[name]||paths.target)+'</svg>';
}
function heroStat(label,value,icon,id,due){
 return '<div class="wz-hero-stat"'+(due?' data-wz-due="'+due+'"':'')+'>'+'<div class="wz-hero-stat-copy"><small>'+esc(label)+'</small><strong'+(id?' id="'+id+'"':'')+'>'+esc(value)+'</strong></div></div>';
}
function heroTile(label,value,icon,id){
 return '<div class="wz-hero-tile">'+'<small>'+esc(label)+'</small><strong'+(id?' id="'+id+'"':'')+'>'+esc(value)+'</strong></div>';
}
function durationText(ms){
 const whole=Math.max(0,Math.floor(Number(ms)||0)),seconds=Math.floor(whole/1000);
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
   .map(n=>String(n).padStart(2,"0")).join(":")+"."+String(Math.floor(whole%1000/100));
}

// Source totals on older dates may lack separate source fields.
// Render an unattributed remainder in the dated/manual column without rewriting Firestore.
function compactTasbihClock(ms){
 const tenths=Math.max(0,Math.floor((Number(ms)||0)/100));
 const seconds=Math.floor(tenths/10),fraction=tenths%10;
 const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds/60)%60,second=seconds%60;
 return (hours?hours+":"+String(minutes).padStart(2,"0")+":"+String(second).padStart(2,"0"):
  minutes?minutes+":"+String(second).padStart(2,"0"):String(second))+"."+fraction;
}

function readingSources(entry={},fallbackCount=0){
 const raw=Number(entry?.count),count=Number.isFinite(raw)&&raw>=0?raw:Math.max(0,Number(fallbackCount)||0);
 const tasbih=Math.min(count,Math.max(0,Number(entry?.tasbihCount)||0));
 const explicitManual=Math.min(Math.max(0,count-tasbih),Math.max(0,Number(entry?.manualCount)||0));
 const legacy=Math.max(0,count-tasbih-explicitManual);
 return {count,tasbih,manual:explicitManual+legacy,legacy};
}
function readingPace(record,live=false){
 const ledger=record?.dailyLedger&&typeof record.dailyLedger==="object"?record.dailyLedger:{};
 let duration=0,intervals=0;
 for(const entry of Object.values(ledger)){
  const ms=Number(entry?.durationMs||0),n=Math.max(0,Number(entry?.intervals||0));
  // Earlier sessions stored N-1 button gaps instead of N completed readings.
  const greenCount=readingSources(entry).tasbih;
   const divisor=n>0&&greenCount>n+1?n:Math.max(n,greenCount);
  if(Number.isFinite(ms)&&ms>0&&Number.isFinite(divisor)&&divisor>0){duration+=ms;intervals+=divisor;}
 }
 if(live&&state.tapQueue>0){
  const liveMs=elapsedTime();
  if(liveMs>0){duration+=liveMs;intervals+=state.tapQueue;}
 }
 return intervals>0?duration/intervals:0;
}
function readingTimes(record,live=false){
 const ledger=record?.dailyLedger&&typeof record.dailyLedger==="object"?record.dailyLedger:{};
 let tasbih=0,manualCount=0;
 for(const entry of Object.values(ledger)){
  tasbih+=Math.max(0,Number(entry?.durationMs)||0);
  manualCount+=readingSources(entry).manual;
 }
 if(live&&state.tapQueue>0)tasbih+=elapsedTime();
 const speed=readingPace(record,live),manual=speed>0?Math.round(manualCount*speed):0;
 return {tasbih,manual,total:tasbih+manual,hasSpeed:speed>0,manualCount};
}
function dailyFigures(group,w,record,queued=0){
 const today=group?groupReadingDay():readingDay(),rows=group?[]:datedProgress(record);
 const r=rows.find(row=>row.day===today),entry=record?.dailyLedger?.[today]||{};
 const goal=group?memberGroupDailyGoal(w,today):Number(r?.netGoal??personalEffectiveTarget(w,today));
 const saved=group?ownGroupDay(today):
  Number(r?.count??(record?.day===today?record.today:0))||0;
 const queuedToday=state.draftDay===today?queued:0;
 const previous=Math.max(0,Number(r?.previousDue||0)),credit=Math.max(0,Number(r?.previousCredit||0));
 const read=saved+queuedToday,sources=readingSources(entry,saved);
 return {goal,previous,tasbih:(group?saved:sources.tasbih)+queuedToday,
  manual:group?0:sources.manual,read,pending:group?Math.max(0,goal-read):goal-read};
}
function selectedDayFigures(group,w,record,day=readingDay(),personalId=w?.id||state.readerId){
 const selected=group?groupReadingDay():day;
 const entry=record?.dailyLedger?.[selected]||{};
 const dated=group?null:datedProgress(record).find(item=>item.day===selected);
 const taskId=group?"_group_":personalId;
 const queuedManual=group?0:wzSync.pending(taskId,selected,"manual");
 const queuedTasbih=wzSync.pending(taskId,selected,"tasbih");
 const base=group?ownGroupDay(selected):
  Math.max(0,Number(dated?.count??entry.count??(record?.day===selected?record.today:0))||0);
 const source=readingSources(entry,base);
 const dailyGoal=group?memberGroupDailyGoal(w,selected):Number(dated?.goal??targetForDay(w,selected));
 // A pending entry on an earlier date must affect the selected day's balance
 // exactly as its confirmed dated ledger entry will after Save.
 const priorQueued=group?0:Object.entries(wzSync.byDay?.(taskId)||{}).reduce(
  (sum,[date,count])=>date<selected&&date>=record.startDate?sum+Math.max(0,Number(count)||0):sum,0);
 const priorBalance=Math.max(0,Number(dated?.previousCredit)||0)-Math.max(0,Number(dated?.previousDue)||0)+priorQueued;
 const previous=Math.max(0,-priorBalance),credit=Math.max(0,priorBalance);
 const goal=group?dailyGoal:dailyGoal+previous-credit;
 const read=base+queuedManual+queuedTasbih;
 const tasbih=(group?base:source.tasbih)+queuedTasbih;
 const manual=(group?0:source.manual)+queuedManual;
 // Match the existing reminder: today's obligation is settled first, then prior debt.
 const previousRemaining=Math.max(0,previous-Math.max(0,read-Math.max(0,dailyGoal-credit)));
 return {goal,dailyGoal,previousRemaining,priorQueued,tasbih,manual,read,pending:group?Math.max(0,goal-read):goal-read};
}
// Read-only catch-up advice for a personal fixed-duration plan. It never changes
// the original daily target, carried balance or the saved recitation ledger.
function redistributedDailyTarget(w,record,today=readingDay()){
 const period=visibleWazifaPeriod(w,today);
 if(period.mode!=="fixed"||!dayOk(period.endDate)||today<period.startDate)return null;
 const d=selectedDayFigures(false,w,record,today);
 const base=Math.max(0,targetForDay(w,today));
 let days=0;
 for(let day=addDays(today,1);day<=period.endDate;day=addDays(day,1)){
  if(!pausedOn(w,day)||savedOn(w,day))days++;
 }
 const due=Math.max(0,d.pending);
 const extra=days?Math.ceil(due/days):Math.max(0,d.goal-base);
 const target=days?base+extra:Math.max(0,d.goal);
 const percent=target?Math.min(100,d.read*100/target):100;
 return {base,days,due,extra,target,read:d.read,remaining:Math.max(0,target-d.read),percent};
}
function catchupDetailText(catchup){
 const difference=catchup.target-catchup.read;
 return fmt(catchup.target)+" − "+fmt(catchup.read)+" = "+(difference<0?"−"+fmt(-difference):fmt(difference));
}
function overallProgressDetail(goal,total){
 return fmt(goal)+" − "+fmt(total)+" = "+fmtSigned(goal-total);
}
function fiveTargetProgress(d){
 const goal=Math.max(0,Number(d.goal)||0);
 const read=Math.max(0,Number(d.read)||0);
 return goal>0?Math.min(100,100*read/goal):100;
}
function fiveTargetDetail(d){
 return fmtSigned(d.goal)+" − "+fmt(d.read)+" = "+fmtSigned(d.goal-d.read);
}
function fiveTargetLine(w,record){
 const day=state.draftDay||readingDay();
 const d=selectedDayFigures(false,w,record,day);
 return '<div class="wz-five-target-row"><span class="wz-five-target-copy"><small>روزانہ ہدف</small><strong id="wz-five-target-detail" dir="ltr">'+fmtSigned(d.dailyGoal)+'</strong></span></div>';
}
function fiveFigureMarkup(group,w,record){
 const day=group?groupReadingDay():state.draftDay||readingDay();
 const d=selectedDayFigures(group,w,record,day);
 const dailyPercent=d.goal>0?Math.min(100,Math.max(0,d.read*100/d.goal)):0;
 return (!group&&isWazifaTwo(w)?'<div class="wz-five-target-row"><span class="wz-five-target-copy"><b id="wz-five-target-percent" dir="ltr">'+dailyPercent.toFixed(2)+'%</b><strong id="wz-five-target-equation" dir="ltr">'+fiveTargetDetail(d)+'</strong><small>آج کا ہدف − آج پڑھا = باقی</small></span></div><progress id="wz-five-target-line" class="wz-five-target-line" max="100" value="'+dailyPercent+'" aria-label="آج کے ہدف کی فیصد پیش رفت"></progress>':'')+
  '<section class="wz-today-due" aria-label="منتخب تاریخ کی پڑھی گئی اور باقی گنتی">'+
  '<div class="wz-today-due-cell"><small>آج کا باقی ہدف</small><strong id="wz-five-pending" class="wz-due-number '+(d.pending>0?'is-pending':'is-done')+'" dir="ltr">'+fmtSigned(d.pending)+'</strong></div>'+
  '<div class="wz-today-due-cell"><small>کل</small><strong id="wz-five-read">'+fmt(d.read)+'</strong></div>'+
  '<div class="wz-today-due-cell"><small>دستی</small><strong id="wz-five-manual">'+fmt(d.manual)+'</strong></div>'+
  '<div class="wz-today-due-cell"><small>تسبیح</small><strong id="wz-five-tasbih">'+fmt(d.tasbih)+'</strong></div>'+
  '<div class="wz-today-due-cell"><small>ہدف</small><strong id="wz-five-goal" dir="ltr">'+fmtSigned(d.goal)+'</strong></div>'+
  '</section>';
}
function displayRecordDate(key){
 if(!dayOk(key))return key;
 return new Intl.DateTimeFormat("ur-PK",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric",numberingSystem:"latn"})
  .format(new Date(key+"T12:00:00Z"));
}
function canEnterDay(record,day){
 return !!record&&dayOk(day)&&day>=record.startDate&&day<=readingDay()&&!pausedOn(record,day)&&
  (record.kind!=="fixed"||day<=record.endDate||
   !!periodOnDay(record,day)||
   (legacyContinuation(record)&&day>=record.continueStartDate));
}
function adjacentWazifaDay(task,selected,step){
 if(!task||!dayOk(task.startDate)||!dayOk(selected))return null;
 const today=readingDay();
 for(let day=addDays(selected,step);day>=task.startDate&&day<=today;day=addDays(day,step)){
  if(canEnterDay(task,day))return day;
 }
 return null;
}
function wazifaCalendarMarkup(record){
 const month=state.pickerMonth||(state.draftDay||readingDay()).slice(0,7);
 const [year,monthNo]=month.split("-").map(Number);
 const first=new Date(Date.UTC(year,monthNo-1,1)).getUTCDay();
 const last=new Date(Date.UTC(year,monthNo,0)).getUTCDate();
 const selected=state.draftDay||readingDay();
 let cells="";
 for(let i=0;i<first;i++)cells+='<span class="wz-cal-empty" aria-hidden="true"></span>';
 for(let d=1;d<=last;d++){
  const day=month+"-"+String(d).padStart(2,"0");
  const enabled=canEnterDay(record,day);
  cells+='<button type="button" class="wz-cal-day'+(selected===day?' is-selected':'')+
   (day===readingDay()?' is-today':'')+'" data-wazifa-action="calendar-date" data-wazifa-day="'+day+'"'+
   (enabled?'':' disabled title="وظیفے کی مدت سے باہر"')+' aria-label="'+esc(displayRecordDate(day))+'"'+
   (selected===day?' aria-pressed="true"':'')+'>'+d+'</button>';
 }
 const label=new Intl.DateTimeFormat("ur-PK",{timeZone:"UTC",month:"long",year:"numeric",numberingSystem:"latn"})
  .format(new Date(month+"-01T12:00:00Z"));
 return '<div class="wz-cal-box" dir="rtl"><h3 id="wz-calendar-title">تسبیح کی تاریخ منتخب کریں</h3>'+
  '<p class="wz-cal-note">وظیفے کی اصل تاریخِ آغاز: <button type="button" class="wz-button" data-wazifa-action="calendar-date" data-wazifa-day="'+esc(record.startDate)+'"'+(canEnterDay(record,record.startDate)?'':' disabled')+'>'+esc(displayRecordDate(record.startDate))+'</button></p>'+
  '<div class="wz-cal-nav"><button type="button" class="wz-cal-arrow" data-wazifa-action="calendar-prev" aria-label="پچھلا مہینہ">‹</button>'+
  '<strong>'+esc(label)+'</strong>'+
  '<button type="button" class="wz-cal-arrow" data-wazifa-action="calendar-next" aria-label="اگلا مہینہ">›</button></div>'+
  '<div class="wz-cal-grid wz-cal-weekdays">'+["اتوار","پیر","منگل","بدھ","جمعرات","جمعہ","ہفتہ"].map(x=>'<span>'+x+'</span>').join("")+'</div>'+
  '<div class="wz-cal-grid">'+cells+'</div>'+
  '<label class="wz-cal-native-label">یا تاریخ منتخب کریں <input id="wz-cal-native-date" type="date" min="'+esc(record.startDate)+'" max="'+readingDay()+'" value="'+esc(selected)+'"></label>'+
  '<p class="wz-cal-note">آج کی تسبیح سبز، پچھلی منتخب تاریخ کی تسبیح پیلے دستی شمار میں محفوظ ہوگی۔</p>'+
  '<button type="button" class="wz-button" data-wazifa-action="calendar-close">منسوخ</button></div>';
}
function changeWazifaDay(day){
 const task=state.personal.find(item=>item.id===state.readerId);
 if(!canEnterDay(task,day)){
  setError("منتخب تاریخ وظیفے کی فعال مدت میں نہیں ہے۔");return false;
 }
 state.draftDay=day;state.clockMs=0;state.clockStart=null;state.clockLastTap=null;state.clockTapCount=0;
 state.clockIntervals=0;state.tapGapMs=0;state.tapGapTotalMs=0;
 const hidden=$("#wz-save-date");if(hidden)hidden.value=day;
 const label=$("#wz-selected-date");if(label)label.textContent=displayRecordDate(day);
 state.error="";const error=$("#wz-hero-error");if(error)error.hidden=true;
 refreshHeroReader();
 return true;
}
function datedProgress(record){
 const ledger=record?.dailyLedger&&typeof record.dailyLedger==="object"?record.dailyLedger:{};
 const today=readingDay(),start=dayOk(record?.startDate)?record.startDate:today;
 const dates=[];
 let cumulativeGoal=0,cumulativeRead=0;
 for(let d=start,i=0;d<=today&&i<3660;i++,d=addDays(d,1)){
  if(pausedOn(record,d)&&!savedOn(record,d))continue;
  const entry=ledger[d]||{},goal=targetForDay(record,d),count=Math.max(0,Number(entry.count??(record?.day===d?record.today:0))||0);
  // Fixed plans have no synthetic daily rows outside their scheduled periods.
  // Keep any genuine historical readings intact, including legacy data.
  if(record?.kind==="fixed"&&d>record.endDate&&!count&&!periodOnDay(record,d)&&
    !(legacyContinuation(record)&&d>=record.continueStartDate))continue;
  const previousDue=Math.max(0,cumulativeGoal-cumulativeRead);
  const previousCredit=Math.max(0,cumulativeRead-cumulativeGoal);
  cumulativeGoal+=goal;cumulativeRead+=count;
  const netGoal=goal+previousDue-previousCredit;
  const advanceUsed=Math.min(goal,previousCredit);
  const advanceOut=Math.max(0,cumulativeRead-cumulativeGoal);
  dates.push({day:d,entry,goal,count,previousDue,previousCredit,netGoal,advanceUsed,advanceOut,
   cumulativeGoal,cumulativeRead,balance:cumulativeRead-cumulativeGoal,
   pendingAtDay:Math.max(0,cumulativeGoal-cumulativeRead)});
 }
 // Later excess readings may settle a previously overdue day, without
 // moving the recitations out of their original daily row.
 let futureBest=-Infinity;
 for(let i=dates.length-1;i>=0;i--){
  futureBest=Math.max(futureBest,dates[i].balance);
  dates[i].remaining=Math.max(0,-futureBest);
 }
 return dates;
}
function historyEditMarkup(record,day){
 const entry=record?.dailyLedger?.[day]||{},count=Math.max(0,Number(entry.count||0));
 const permitted=canEnterDay(record,day);
 return '<form class="wz-edit-form" id="wz-manual-form" data-day="'+esc(day)+'">'+
 '<h3 id="wz-edit-title">روزانہ گنتی میں تبدیلی</h3>'+
 '<p class="wz-edit-date"><time datetime="'+esc(day)+'">'+esc(displayRecordDate(day))+'</time></p>'+
 '<div class="wz-edit-saved"><small>موجودہ محفوظ تعداد</small><strong>'+fmt(count)+'</strong></div>'+
 (permitted?'<div class="wz-edit-fields">'+
 '<label>تعداد لکھیں (اضافے کے لیے +، کمی کے لیے −)<input type="text" inputmode="numeric" name="amount" pattern="[+-]?[0-9]+" maxlength="11" autocomplete="off" placeholder="مثلاً 14173، +14173 یا -20" dir="ltr" required></label></div>':
 '<p class="wz-history-note">اس تاریخ کا اندراج وظیفے کی فعال مدت میں نہیں ہے۔</p>')+
 '<p class="wz-edit-error" id="wz-edit-error" role="alert" hidden></p>'+
 '<div class="wz-modal-actions">'+
 (permitted?'<button type="submit" class="wz-button wz-primary">محفوظ کریں</button>':'')+
 '</div>'+
 '</form>';
}
function wazifaHistoryMarkup(record){
 const ledger=record?.dailyLedger&&typeof record.dailyLedger==="object"?record.dailyLedger:{};
 const allRows=datedProgress(record);
 const pace=readingPace(record);
 const countedDays=Object.values(ledger).reduce((n,e)=>n+Math.max(0,Number(e?.count||0)),0);
 const historicUnallocated=Math.max(0,Number(record?.total||0)-countedDays);
 const rows=allRows.slice(-state.historyLimit).reverse().map(r=>{
  const {day,entry:e,count,goal,remaining,netGoal}=r;
  const signedBalance=netGoal-count;
  const source=readingSources(e,count),green=source.tasbih,yellow=source.manual;
  const time=Math.max(0,Number(e.durationMs||0));
  const outside=goal===0&&count===0&&remaining===0&&
    record.kind==="fixed"&&day>record.endDate&&!periodOnDay(record,day)&&
    !(legacyContinuation(record)&&day>=record.continueStartDate);
  const fulfilled=!outside&&remaining===0;
  const status=outside?'<span class="wz-day-neutral">مدت مکمل</span>':
    signedBalance<0?'<span class="wz-day-complete">✓ '+fmt(-signedBalance)+' زائد پڑھا گیا</span>':
    fulfilled?'<span class="wz-day-complete">✓ '+(signedBalance>0?"بقایا مکمل، ہدف پورا":"ہدف مکمل")+'</span>':
    '<span class="wz-day-pending" role="status">● آج کا باقی ہدف پورا کریں — '+fmt(remaining)+' بقایا</span>';
  const item=(label,n,klass="")=>'<div class="wz-ledger-slot"><span class="wz-ledger-label">'+label+'</span><span class="wz-ledger-item '+klass+'"><strong dir="ltr" '+(n<0?'style="color:#68e5a0" ':'')+'class="'+(Math.abs(n)>=100000?"wz-value-xl":n>=10000?"wz-value-wide":"")+'">'+fmtSigned(n)+'</strong></span></div>';
  return '<section class="wz-history-entry '+(fulfilled?"wz-day-ok":outside?"wz-day-idle":"wz-day-due")+
   '" dir="rtl" aria-label="'+esc(displayRecordDate(day))+' کا محفوظ ریکارڈ">'+
   '<div class="wz-clear-heading"><time datetime="'+day+'">'+esc(displayRecordDate(day))+'</time>'+
   '<span class="wz-clear-state">'+status+'</span></div>'+
   '<div class="wz-history-row wz-history-clear wz-ledger-entry '+(fulfilled?"wz-day-ok":outside?"wz-day-idle":"wz-day-due")+'"><div class="wz-ledger-lines"><div class="wz-ledger-line wz-ledger-five">'+
   item("ہدف",netGoal,"wz-ledger-goal"+(netGoal<0?" wz-ledger-green":""))+
   item("تسبیح",green,"wz-ledger-green")+item("دستی",yellow,"wz-ledger-yellow")+
   item("کل",count,"wz-ledger-total")+
   '<div class="wz-ledger-slot wz-ledger-edit-slot"><span class="wz-ledger-label">تبدیلی</span>'+
   '<button type="button" class="wz-history-edit wz-ledger-edit-button" data-wazifa-action="history-day" data-wazifa-day="'+day+
   '" title="تبدیلی کھولنے کے لیے تین بار ٹیپ کریں" aria-label="'+esc(displayRecordDate(day))+' کے اعداد میں تبدیلی کے لیے تین بار دبائیں">تبدیلی</button></div>'+
   '</div></div>'+

   '<div class="wz-clear-foot"><span class="wz-clear-clock">'+heroIcon("clock")+
   '<span>تسبیح <bdi dir="ltr">'+durationText(time)+'</bdi></span>'+
   (yellow?'<span>دستی '+(pace>0?'<bdi dir="ltr">'+durationText(Math.round(yellow*pace))+'</bdi> تخمینی':'وقت نامعلوم')+'</span>':"")+
   '<span>کل <bdi dir="ltr">'+durationText(time+(pace>0?Math.round(yellow*pace):0))+'</bdi></span></span>'+
   (signedBalance<0?'<span class="wz-day-complete" style="color:#68e5a0;font-weight:800" dir="ltr">'+fmtSigned(signedBalance)+'</span>':"")+
   '</div></div></section>';
 }).join("");
 const more=allRows.length>state.historyLimit?'<button type="button" class="wz-button wz-history-more" data-wazifa-action="history-more">مزید پرانا ریکارڈ دکھائیں</button>':"";
 return (historicUnallocated?'<p class="wz-history-unallocated">پرانے مجموعی شمار میں سے '+fmt(historicUnallocated)+' کی الگ تاریخ محفوظ نہیں تھی؛ اس لیے انہیں کسی غلط دن کے ہدف میں شامل نہیں کیا گیا۔</p>':"")+
 (rows||'<div class="wz-history-empty">ابھی ریکارڈ نہیں۔</div>')+more;
}
function memberGroupDailyGoal(w,day=groupReadingDay()){
 const goals=window.duroodMemberGroupTargets?.(day);
 return Math.max(0,Number(goals?.dailyGoal)||0);
}
function ownGroupDay(day){
 const saved=state.groupDays[day];
 if(saved)return Math.max(0,Number(saved.count)||0);
 return state.groupMember?.day===day?Math.max(0,Number(state.groupMember.today)||0):0;
}
function groupHistoryMarkup(w){
 const today=groupReadingDay();
 // Only the authenticated member's registration timestamp sets the first row.
 // Group launch dates and old counters must never backdate another member.
 const raw=state.profile?.createdAt??state.profile?.joined;
 const joined=raw?.toDate?.()??(Number.isFinite(raw?.seconds)?new Date(raw.seconds*1000):raw instanceof Date?raw:null);
 const membership=joined instanceof Date&&Number.isFinite(joined.getTime())?groupReadingDay(joined):null;
 if(!membership||membership>today)return '<p class="wz-history-note">رکنیت کی اصل تاریخ دستیاب ہونے تک روزانہ ریکارڈ نہیں دکھایا جا سکتا۔</p>';
 const start=membership,dates=[];
 for(let day=start;day<=today;day=addDays(day,1)){
  const saved=ownGroupDay(day);
  dates.push({day,goal:memberGroupDailyGoal(w,day),count:state.groupDaysReady||saved>0?saved:null});
 }
 // Same backward-only settlement as the Durood group reader and reminder.
 const settled=window.duroodSettleGroupDates?.(dates)||[];
 const rows=settled.slice(-Math.min(3660,state.historyLimit)).reverse().map(r=>{
  const {day,goal,count,remaining:left,settledLater,usedForPrevious,extra}=r;
  const pending=wzSync.pending("_group_",day);
  const cell=(label,n,klass="")=>'<div class="wz-ledger-slot"><span class="wz-ledger-label">'+label+'</span><span class="wz-ledger-item '+klass+'"><strong>'+(n===null?"—":fmt(n))+'</strong></span></div>';
  const status=left===null?"ریکارڈ لوڈ ہو رہا ہے":left?"بقایا "+fmt(left):settledLater?"✓ سابقہ بقایا مکمل":"✓ ہدف مکمل";
  return '<section class="wz-history-entry '+(left===0?"wz-day-ok":"wz-day-due")+'"><div class="wz-clear-heading"><time datetime="'+esc(day)+'">'+esc(displayRecordDate(day))+'</time><span class="wz-clear-state">'+status+(settledLater?" • بعد میں پورا "+fmt(settledLater):"")+(usedForPrevious?" • پچھلے بقایا میں شامل "+fmt(usedForPrevious):"")+(extra?" • اضافی "+fmt(extra):"")+'</span></div><div class="wz-ledger-lines"><div class="wz-ledger-line wz-ledger-five">'+cell("ہدف",goal,"wz-ledger-goal")+cell("تسبیح",count,"wz-ledger-green")+cell("محفوظ",count)+cell("سنک باقی",pending,"wz-ledger-yellow")+cell("باقی",left,"wz-ledger-total")+'</div></div></section>';
 });
 return '<p class="wz-help">تاریخِ رکنیت: '+esc(displayRecordDate(start))+' • میری مجموعی تسبیح: '+fmt(Number(state.groupMember?.total||0))+(state.groupDaysReady?"":" • ریکارڈ لوڈ ہو رہا ہے")+'<br>آج کا ہدف پہلے پورا ہوگا، اضافی تلاوت پچھلے بقایا کو پورا کرے گی۔ باقی اضافی تعداد کل شمار میں محفوظ رہے گی، اگلے دن کا ہدف کم نہیں ہوگا۔</p>'+rows.join("")+
 (spanDays(start,today)>state.historyLimit?'<button type="button" class="wz-button" data-wazifa-action="history-more">مزید پرانا ریکارڈ</button>':"");
}
function groupCounterSummaryMarkup(){
 const s=window.duroodGroupCounterSummary?.(false)||{};
 const f=n=>Number.isSafeInteger(n)&&n>=0?fmt(n):"—";
 const sub=(label,value)=>'<small>'+label+' <bdi>'+value+'</bdi></small>';
 const box=(label,value,extra="")=>'<div><small>'+label+'</small><strong><bdi>'+value+'</bdi></strong>'+extra+'</div>';
 return box("تاریخِ رکنیت",esc(s.joined||"—"),sub("پڑھے گئے دن",f(s.readDays)))+
 box("گروپ کا مجموعی ورد",f(s.groupTotal))+
 box("میرا مجموعی ورد",f(s.total),sub("میرا سالانہ ورد",f(s.annual)))+
 box("روزانہ ہدف",f(s.goal),sub("آج پڑھا",f(s.today))+
 '<small>پچھلا بقایا '+f(s.previousDue)+' · آج باقی <bdi style="color:'+(s.remaining==null?"inherit":s.remaining===0?"#6effa0":"#ff777f")+'">'+f(s.remaining)+'</bdi></small>');
}
function heroReadingState(group,w,record){
 const today=group?groupReadingDay():readingDay();
 const daily=!group&&w.kind==="daily";
 const dailyFiguresNow=group?null:selectedDayFigures(false,w,record,today,w.id);
 const todayCount=group?ownGroupDay(today):dailyFiguresNow.read;
 const queued=group?0:wzSync.pending(w.id);
 // The personal reader displays confirmed counts plus locally durable taps.
 // Only the original journal is sent to Firebase; the projected total is never written.
 const total=Math.max(0,Number(record.total)||0)+queued;
 const plan=!group?fixedPlan(w):null;
 const continuing=!group&&continuationActive(w,today);
 const accrued=daily?datedProgress(record).at(-1):null;
 // A daily plan's configured goal is per day, not its lifetime obligation.
 // Use the same dated ledger as the list card; never count undated legacy totals
 // toward dated obligations. Queued readings update the display without resaving.
 const progressRead=daily?Math.max(0,Number(accrued?.cumulativeRead||0)+queued):total;
 const dailyGoal=group?memberGroupDailyGoal(w,today):daily?targetForDay(w,today):
  w.kind==="open"?activeDailyGoal(w,today):personalEffectiveTarget(w,today)-(dailyFiguresNow.priorQueued||0);
 const totalGoal=continuing?plan.goal:
  group?Number(window.duroodAggregateGroupTargets?.()?.yearlyGoal||0):
  daily?Math.max(0,Number(accrued?.cumulativeGoal||0)):Number(w.goal||0);
 const left=Math.max(0,totalGoal-progressRead);
 const percent=totalGoal?Math.min(100,progressRead*100/totalGoal):0;
 const dayLeft=group?Math.max(0,dailyGoal-todayCount):daily?Math.max(0,dailyFiguresNow.pending):
  (personalTodayLeft(w)??Math.max(0,dailyGoal-todayCount));
 return {todayCount,total,progressRead,plan,dailyGoal,totalGoal,left,percent,dayLeft,continuing,daily,
  previous:daily?dailyFiguresNow.previousRemaining:0};
}
// Reader-only Arabic ticker preferences; no impact on the saved recitation count.
let wzArabicSpeed=300,wzArabicFont=24,wzArabicPaused=false;
try{
 const speed=Number(localStorage.getItem("durood-wz-marquee-speed-v3")||300);
 const font=Number(localStorage.getItem("durood-wz-marquee-font")||24);
 if(Number.isFinite(speed))wzArabicSpeed=Math.max(10,Math.min(400,speed));
 if(Number.isFinite(font))wzArabicFont=Math.max(16,Math.min(40,font));
}catch{}
function arabicTickerMarkup(arabic){
 return '<section class="wz-arabic-ticker" aria-label="چلتی ہوئی عربی عبارت">'+
 '<div class="wz-ticker-window"><span class="wz-ticker-text" lang="ar" dir="rtl">'+esc(String(arabic||"").replace(/\s+/g," ").trim())+'</span></div>'+
 '<div class="wz-ticker-controls" dir="ltr">'+
 '<div class="wz-ticker-setting"><span>رفتار</span><button type="button" data-wazifa-action="ticker-speed-down" aria-label="رفتار کم کریں">−</button><output id="wz-ticker-speed">'+wzArabicSpeed+'</output><button type="button" data-wazifa-action="ticker-speed-up" aria-label="رفتار بڑھائیں">+</button></div>'+
 '<button type="button" class="wz-ticker-pause" data-wazifa-action="ticker-toggle-pause" aria-pressed="'+wzArabicPaused+'">'+(wzArabicPaused?'▶ چلائیں':'⏸ روکیں')+'</button>'+
 '<div class="wz-ticker-setting"><span>فونٹ</span><button type="button" data-wazifa-action="ticker-font-down" aria-label="فونٹ چھوٹا کریں">−</button><output id="wz-ticker-font">'+wzArabicFont+'</output><button type="button" data-wazifa-action="ticker-font-up" aria-label="فونٹ بڑا کریں">+</button></div></div></section>';
}
let wzTickerAnimation=null,wzTickerSignature="";
function applyArabicTickerPause(){
 const button=$('[data-wazifa-action="ticker-toggle-pause"]');
 if(button){button.setAttribute("aria-pressed",String(wzArabicPaused));setWzText(button,wzArabicPaused?"▶ چلائیں":"⏸ روکیں");}
 const line=$("#wazaif-root .wz-ticker-text");if(!line)return;
 if(wzTickerAnimation?.effect?.target===line){
  if(wzArabicPaused&&wzTickerAnimation.playState!=="paused")wzTickerAnimation.pause();
  else if(!wzArabicPaused&&wzTickerAnimation.playState==="paused")wzTickerAnimation.play();
 }
 line.style.animationPlayState=wzArabicPaused?"paused":"running";
}
function fitWzFullscreenDial(){
 const card=$("#wazaif-root .wz-session-card"),dial=card?.querySelector("#wz-dial");
 if(!card||!dial)return;
 if(!state.immersive){card.style.removeProperty("--wz-fit-dial");return;}
 const cs=getComputedStyle(card);
 const num=v=>parseFloat(v)||0;
 const children=Array.from(card.children).filter(el=>el!==dial&&getComputedStyle(el).display!=="none");
 const used=children.reduce((sum,el)=>{
  const s=getComputedStyle(el);return sum+el.getBoundingClientRect().height+num(s.marginTop)+num(s.marginBottom);
 },0);
 const available=card.clientHeight-num(cs.paddingTop)-num(cs.paddingBottom)-used-num(cs.rowGap)*children.length-12;
 const width=card.clientWidth-num(cs.paddingLeft)-num(cs.paddingRight);
 card.style.setProperty("--wz-fit-dial",Math.max(0,Math.floor(Math.min(420,width*.88,available)))+"px");
}
function syncArabicTicker(){
 const viewport=$("#wazaif-root .wz-ticker-window"),line=viewport?.querySelector(".wz-ticker-text");
 if(!line){fitWzFullscreenDial();return;}
 line.style.fontSize=wzArabicFont+"px";
 viewport.style.setProperty("--wz-arabic-size",wzArabicFont+"px");
 viewport.style.height=Math.max(50,Math.ceil(wzArabicFont*1.85+4))+"px";
 fitWzFullscreenDial();
 const speed=$("#wz-ticker-speed"),font=$("#wz-ticker-font");
 if(speed)speed.textContent=String(wzArabicSpeed);
 if(font)font.textContent=String(wzArabicFont);
 const width=line.scrollWidth,view=viewport.clientWidth;
 if(!width||!view)return;
 const duration=(width+view)/wzArabicSpeed*1000;
 const prev=wzTickerAnimation;
 const signature=[width,view,wzArabicSpeed,wzArabicFont,line.textContent].join("|");
 if(prev?.effect?.target===line&&wzTickerSignature===signature&&prev.playState!=="idle"){applyArabicTickerPause();return;}
 const previousSignature=wzTickerSignature;
 wzTickerSignature=signature;
 const sameText=prev?.effect?.target===line||previousSignature===signature;
 const position=prev&&sameText?Number(prev.currentTime||0)/Number(prev.effect.getTiming().duration||1):0;
 prev?.cancel();
 if(typeof line.animate==="function"){
  wzTickerAnimation=line.animate([{transform:"translate3d("+(-width)+"px,0,0)"},{transform:"translate3d("+view+"px,0,0)"}],
   {duration,iterations:Infinity,easing:"linear"});
  wzTickerAnimation.currentTime=(position%1)*duration;
 }else{
  line.style.setProperty("--wz-ticker-distance",view+"px");
  line.style.animationDuration=duration+"ms";
  line.classList.add("wz-ticker-css");
 }
 applyArabicTickerPause();
}
window.addEventListener("resize",()=>requestAnimationFrame(()=>{syncArabicTicker();const form=$("#wazifa-form");if(form){sizeArabicEditor(form.elements.arabic);syncPhraseEditor(form);}}));
function sequenceState(w,day=state.draftDay||readingDay()){
 const extra=extraPhrases(w);if(!extra.length||hasContinuation(w))return null;
 const version=goalVersion(w,day);
 const phrases=[{arabic:w.arabic,goal:firstPhraseGoal(w)},...extra].map((p,i)=>({...p,goal:version?.parts?.[i]??p.goal})).slice(0,version?.parts?.length??(extra.length+1));
 const saved=w.kind==="daily"?Number(w.dailyLedger?.[day]?.count??(w.day===day?w.today:0)??0):Number(w.total||0);
 const queued=wzSync.pending(w.id,w.kind==="daily"?day:null);
 let left=Math.max(0,saved+queued),i=0;
 while(i<phrases.length&&left>=phrases[i].goal){left-=phrases[i].goal;i++;}
 return {phrases,index:Math.min(i,phrases.length-1),count:i===phrases.length?phrases.at(-1).goal:left,done:i===phrases.length};
}
function sequenceLabel(q){return q.done?"تمام عبارتیں مکمل":("عبارت "+(q.index+1)+" / "+q.phrases.length+" — "+fmt(q.count)+" / "+fmt(q.phrases[q.index].goal));}
function readerMarkup(group){
 const w=group?currentGroup():state.personal.find(x=>x.id===state.readerId);
 if(!w)return '<button class="wz-button" data-wazifa-action="back">وظائف واپس</button>';
 const record=group?state.groupMember||{}:w;
 const s=heroReadingState(group,w,record);
 const visible=!group?visibleWazifaPeriod(w):null;
 const days=visible?.days||0,elapsed=visible?.elapsed||0,remaining=visible?.remaining||0;
 const showDates=!!s.plan;
 const readerW2=!group&&isWazifaTwo(w)&&!!s.plan;
 const today=group?groupReadingDay():readingDay();
 const history=group?groupHistoryMarkup(w):wazifaHistoryMarkup(record);
 const saveControl='<button type="button" class="wz-button wz-primary wz-reader-save" data-wazifa-action="save-taps" '+(state.tapQueue?'':'disabled')+'>'+
 'محفوظ کریں <b id="wz-unsaved">'+fmt(state.tapQueue)+'</b></button>';
 const progress=s.percent;
 const catchup=group?null:redistributedDailyTarget(w,record,today);
 return '<div class="wz-hero-reader" dir="rtl">'+
 '<div class="wz-hero-ornament" aria-hidden="true"></div>'+
 '<div class="wz-hero-content">'+
 '<button class="wz-hero-back" type="button" data-wazifa-action="back">‹ '+esc("وظائف واپس")+'</button>'+
 '<h2 class="wz-hero-title"><span aria-hidden="true">❖</span>'+esc(w.title)+'<span aria-hidden="true">❖</span></h2>'+ 
 '<section class="wz-reading-text wz-reading-text-visible" aria-label="وظیفے کی مکمل تفصیل">'+
 '<h3>عربی عبارت</h3><div id="wz-active-phrase">'+arabicOrPdf((!group&&sequenceState(w))?sequenceState(w).phrases[sequenceState(w).index].arabic:w.arabic,group?"group":"personal","div",true)+'</div>'+(!group&&sequenceState(w)?'<p id="wz-sequence-status" class="wz-help">'+esc(sequenceLabel(sequenceState(w)))+'</p>':"")+
 '<p class="wz-reading-instruction"><b>پڑھنے کا طریقہ:</b> '+esc(localizeBuiltin(w.instructions||"ہر مرتبہ مکمل وظیفہ پڑھ کر تسبیح کو ایک بار دبائیں۔"))+'</p>'+
 '<p class="wz-reading-purpose"><b>وظیفے کا مقصد:</b> '+esc(localizeBuiltin(w.purpose||"مقصد درج نہیں کیا گیا۔"))+'</p></section>'+
 '<section class="wz-session-card'+(readerW2?' wz-session-w2':'')+'" aria-label="تسبیح کاؤنٹر اور روزانہ کا حساب">'+
 (group?'<div class="wz-group-counter-grid" id="wz-group-counter-summary">'+groupCounterSummaryMarkup()+'</div>':readerW2?"":showDates?'<div class="wz-hero-six">'+
 heroTile("روزانہ ہدف",fmtSigned(s.dailyGoal),"target","wz-mini-goal")+
 heroTile("کل دن",visible.mode==="daily"?"روزانہ":fmt(days),"date")+
 heroTile("مکمل دن",fmt(s.continuing?s.plan.currentDay:elapsed),"check")+
 heroTile(s.continuing?"اضافی دن":"باقی دن",s.continuing?"+"+fmt(s.plan.extraDays):fmt(remaining),"date")+
 heroTile("آغاز تاریخ",w.startDate,"date")+
 heroTile("اختتامی تاریخ",visible.endDate||"جاری","date")+
 '</div>':'<div class="wz-hero-six wz-hero-six-basic'+(s.daily?' wz-hero-six-daily':'')+'">'+
 heroTile(group?"میرا روزانہ ہدف":"روزانہ ہدف",fmtSigned(s.dailyGoal),"target","wz-mini-goal")+
 (s.daily?heroTile("پچھلا بقایا",fmt(s.previous),"hourglass","wz-mini-previous"):"")+
 heroTile(group?"میرا آج پڑھا":"آج پڑھا",fmt(group?ownGroupDay(today):s.todayCount),"book","wz-mini-today")+
 heroTile("آج باقی",fmtSigned(group?Math.max(0,s.dailyGoal-ownGroupDay(today)):s.dayLeft),"hourglass","wz-mini-left")+'</div>')+
 (group||readerW2?"":'<div class="wz-hero-topstats">'+
 heroStat("کل پڑھی گئی تعداد",fmt(s.total),"book","wz-hero-total")+
 heroStat(s.continuing?"مجموعی باقی":"باقی",fmt(s.left),"hourglass","wz-hero-left",overallDue(s.left))+
 heroStat(s.continuing?"کل ہدف":s.daily?"اب تک کا کل ہدف":"مجموعی ہدف",fmt(s.totalGoal),"target","wz-hero-goal")+
 '</div>')+
 (readerW2?fixedPlanMarkup(w,true):"")+
 (readerW2?'<div class="wz-w2-progress-group" role="group" aria-label="تینوں پیش رفت بارز">':"")+
 '<div class="wz-progress-trio'+(group?'':' wz-personal-progress')+'" role="group" aria-label="مجموعی اور روزانہ ہدف">'+
 (group?"":'<div class="wz-hero-progress wz-progress-line">'+
 '<span class="wz-progress-copy"><small>مجموعی ہدف</small><strong id="wz-overall-detail" dir="ltr">'+overallProgressDetail(s.totalGoal,s.progressRead??s.total)+'</strong><b id="wz-hero-progress-label" dir="ltr">'+progress.toFixed(2)+'%</b></span>'+
 '<progress id="wz-hero-progress-bar" max="100" value="'+progress+'" aria-label="مجموعی تکمیل"></progress></div>')+
 (group?'<div class="wz-daily-progress wz-progress-line">'+
 '<progress id="wz-daily-progress-bar" max="100" value="0" aria-label="'+(group?"منتخب تاریخ کے روزانہ ہدف کی پیش رفت":"آج کے اصل روزانہ ہدف کی پیش رفت")+'"></progress>'+
 '<span class="wz-progress-copy"><b id="wz-daily-progress-label" dir="ltr">0.00%</b>'+
 '<small id="wz-daily-progress-detail" dir="ltr">0 / '+fmtSigned(s.dailyGoal)+'</small></span></div>':'<div id="wz-daily-row" class="wz-daily-progress wz-progress-line" '+(catchup?'hidden':'')+'>'+
 '<span class="wz-progress-copy"><small>روزانہ ہدف</small><small id="wz-daily-progress-detail" dir="ltr">0 / '+fmtSigned(s.dailyGoal)+'</small><b id="wz-daily-progress-label" dir="ltr">0.00%</b></span>'+
 '<progress id="wz-daily-progress-bar" max="100" value="0" aria-label="'+(group?"منتخب تاریخ کے روزانہ ہدف کی پیش رفت":"آج کے اصل روزانہ ہدف کی پیش رفت")+'"></progress></div>')+
 (group?"":'<div id="wz-catchup-row" class="wz-catchup-progress wz-progress-line" '+(catchup?'':'hidden')+'>'+
 '<span class="wz-progress-copy"><small>روزانہ + بقایا</small><strong id="wz-catchup-detail" dir="ltr">'+(catchup?catchupDetailText(catchup):"")+'</strong><small class="wz-catchup-left" id="wz-catchup-remaining">'+(catchup&&catchup.read>catchup.target?"اضافی":"بقایا")+'</small><b id="wz-catchup-percent" dir="ltr">'+(catchup?catchup.percent.toFixed(2):'0.00')+'%</b></span>'+
 '<progress id="wz-catchup-bar" max="100" value="'+(catchup?.percent??0)+'" aria-label="بقایا سمیت نئے روزانہ ہدف کی پیش رفت"></progress></div>')+'</div>'+
 '<div class="wz-daily-toolbar">'+
 (group?"":readerW2?"":fiveTargetLine(w,record))+
 fiveFigureMarkup(group,w,record)+
 '</div>'+
 (readerW2?'</div>':"")+
 '<div class="wz-reader-controls-row'+(group?'':' wz-personal-controls')+'">'+
 (group?'<div class="wz-hero-speed wz-group-speed" aria-label="تسبیح کی رفتار">':'<div class="wz-hero-speed" aria-label="تسبیح کی رفتار">')+
 '<div><small>فی گھنٹہ</small><strong id="wz-speed-hour">—</strong></div>'+
 '<div><small>فی منٹ</small><strong id="wz-speed-min">—</strong></div>'+
 '<div><small>SEC</small><strong id="wz-speed-sec">—</strong></div>'+
 (group?saveControl:"")+
 '</div>'+
 (group?'<span class="wz-current-date">'+esc(displayRecordDate(today))+'<small style="display:block">'+esc(window.duroodHijri?.format(today,w)||"—")+'</small></span>':
 '<div class="wz-date-select"><input id="wz-save-date" type="hidden" value="'+esc(state.draftDay||today)+'">'+
 '<button type="button" class="wz-day-step" data-wazifa-action="day-prev" aria-label="پچھلا دن">−</button>'+
 '<button type="button" class="wz-date-button" data-wazifa-action="open-date-picker" aria-label="تسبیح کی تاریخ منتخب کریں">'+
 '<span id="wz-selected-date">'+esc(displayRecordDate(state.draftDay||today))+'</span></button>'+
 '<button type="button" class="wz-day-step" data-wazifa-action="day-next" aria-label="اگلا دن">+</button></div>')+
 (!group?saveControl:"")+
 '</div>'+

 '<div class="wz-daily-toolbar wz-reader-feedback-bar">'+
 '<div class="wz-reader-feedback" aria-label="ساؤنڈ، وائبریشن اور فل سکرین">'+
 '<div class="wz-feedback-control">'+
  '<button type="button" class="wz-feedback-button" data-wazifa-action="toggle-sound" aria-pressed="'+state.soundEnabled+'">'+(state.soundEnabled?'ساؤنڈ ON':'ساؤنڈ OFF')+'</button>'+
  '<div class="wz-feedback-level"><button type="button" data-wazifa-action="sound-down" aria-label="ساؤنڈ کم کریں">−</button>'+
  '<output id="wz-sound-level" aria-label="ساؤنڈ کی سطح">'+state.soundLevel+'</output>'+
  '<button type="button" data-wazifa-action="sound-up" aria-label="ساؤنڈ بڑھائیں">+</button></div></div>'+
 '<div class="wz-feedback-control">'+
  '<button type="button" class="wz-feedback-button" data-wazifa-action="toggle-vibration" aria-pressed="'+state.motorEnabled+'">'+(state.motorEnabled?'وائبریشن ON':'وائبریشن OFF')+'</button>'+
  '<div class="wz-feedback-level"><button type="button" data-wazifa-action="vibration-down" aria-label="وائبریشن کم کریں">−</button>'+
  '<output id="wz-motor-strength" aria-label="وائبریشن کی طاقت">'+state.motorStrength+'</output>'+
  '<button type="button" data-wazifa-action="vibration-up" aria-label="وائبریشن بڑھائیں">+</button></div></div>'+
 '<button type="button" class="wz-reader-fullscreen" data-wazifa-action="toggle-fullscreen" aria-pressed="false">فل سکرین</button>'+
 '</div>'+
 '</div>'+
 (pdfMark(w.arabic)?"":arabicTickerMarkup((!group&&sequenceState(w))?sequenceState(w).phrases[sequenceState(w).index].arabic:w.arabic))+
 '<button type="button" id="wz-dial" class="wz-dial wz-hero-dial'+(state.dialFloating?' is-floating':'')+'" style="--wz-ring:'+(state.tapQueue>0?(state.tapQueue%100||100):0)+'%" data-wazifa-action="tap">'+
 '<svg class="wz-dial-ring-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">'+
 '<circle class="wz-dial-ring-track" cx="50" cy="50" r="46" pathLength="100"/>'+
 '<circle class="wz-dial-ring-fill" cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="100" stroke-dashoffset="'+(100-(state.tapQueue>0?(state.tapQueue%100||100):0))+'"/></svg>'+
 '<strong id="wz-dial-number">'+fmt(state.tapQueue)+'</strong>'+
 '<span class="wz-dial-clock"><span>سیشن کا وقت <bdi id="wz-clock" dir="ltr">'+compactTasbihClock(elapsedTime())+'</bdi></span></span>'+
 '<span class="wz-dial-plus" aria-hidden="true">+</span><span class="wz-dial-invite">پڑھیں یا تسبیح کریں</span>'+
 '<span class="wz-tap-duration" title="ایک تسبیح کا دورانیہ"><bdi id="wz-last-tap-duration" dir="ltr">'+lastTapDurationText(state.tapGapMs)+'</bdi><span>sec</span></span>'+
 '</button></section>'+
  (group?'<button type="button" class="wz-button" data-group-daily-goal>روزانہ ہدف مقرر کریں</button>':"")+
  '<h3 class="wz-record-title">روزانہ محفوظ ریکارڈ</h3>'+
 '<div id="wz-record-history">'+history+'</div>'+
  
 
 '<p id="wz-sync-status" class="wz-help" role="status" hidden></p>'+
 '<p id="wz-session-note" class="wz-help" role="status"></p>'+
 
 '<p id="wz-hero-error" class="wz-error" '+(state.error?'':'hidden')+'>'+esc(state.error)+'</p>'+
 '</div></div>'+(group?"":'<dialog class="wz-edit-dialog" id="wz-edit-dialog" aria-labelledby="wz-edit-title"></dialog><dialog class="wz-date-dialog" id="wz-date-dialog" aria-labelledby="wz-calendar-title"></dialog>');
}
function refreshHeroReader(){
 const root=$("#wazaif-root");if(!root||!root.querySelector("#wz-dial"))return;
 const group=state.mode==="group-reader",w=group?currentGroup():state.personal.find(x=>x.id===state.readerId);
 // A transaction snapshot may arrive slightly before its queue receipt is removed.
 // Preserve the live display during explicit Save, then repaint the confirmed ledger.
 if(!group&&state.tapBusy){updateWzSyncStatus();return;}
 const record=group?(state.groupMember||{}):w;
 if(!w||!record)return;
 const s=heroReadingState(group,w,record);
 const summary=root.querySelector("#wz-group-counter-summary");
 if(summary){const html=groupCounterSummaryMarkup();if(summary.innerHTML!==html)summary.innerHTML=html;}
 const taskId=group?"_group_":state.readerId;
 state.tapQueue=wzSync.pending(taskId);
 const todayCount=s.todayCount,total=s.total,progressRead=s.progressRead??total;
 const dayLeft=s.dayLeft;
  const left=Math.max(0,s.totalGoal-progressRead);
  const percent=s.totalGoal?Math.min(100,progressRead*100/s.totalGoal):0;
 const set=(id,value)=>setWzText(root.querySelector("#"+id),value);
 const sequence=!group&&extraPhrases(w).length?sequenceState(w):null;
  if(sequence){
   const holder=root.querySelector("#wz-active-phrase"),phrase=sequence.phrases[sequence.index].arabic;
   if(holder&&holder.dataset.activeIndex!==String(sequence.index)){holder.innerHTML=arabicOrPdf(phrase,"personal","div");holder.dataset.activeIndex=String(sequence.index);const line=root.querySelector(".wz-ticker-text");if(line){const next=phrase.replace(/\s+/g," ").trim();if(line.textContent!==next){line.textContent=next;requestAnimationFrame(syncArabicTicker);}}}
   set("wz-sequence-status",sequenceLabel(sequence));
  }
  set("wz-dial-number",fmt(sequence?sequence.count:group?state.tapQueue:wzSync.pending(taskId,state.draftDay||readingDay())));set("wz-unsaved",fmt(state.tapQueue));
 const save=root.querySelector('[data-wazifa-action="save-taps"]');
 if(save)save.disabled=state.tapBusy||state.tapQueue===0;
 set("wz-hero-total",fmt(total));set("wz-hero-left",fmt(left));set("wz-hero-goal",fmt(s.totalGoal));
 if(!group&&isWazifaTwo(w)){
  set("wz-fixed-total",fmt(total));set("wz-fixed-left",fmt(left));set("wz-fixed-percent",Math.floor(percent)+"%");
  const estimate=w2CompletionEstimate(left,w2EstimateDailyTarget(w));
  set("wz-estimate-date",estimate.date||"—");set("wz-estimate-count",fmt(estimate.count));
   const estimateDateNode=root.querySelector("[data-wz-estimate-date]");
   const estimateBoxNode=root.querySelector("[data-wz-estimate-box]");
   const visibleEndDateNode=root.querySelector("[data-wz-visible-end-date]");
   if(estimateDateNode&&estimateBoxNode){
    // Compare the estimate with the visible end-date tile; recolor every font in the estimate tile.
    const displayedEstimateDate=estimateDateNode.textContent.trim();
    const displayedEndDate=visibleEndDateNode?.textContent.trim()||"";
    const status=w2EstimateDateStatus(displayedEstimateDate,displayedEndDate);
    for(const name of ["late","on-time","early"])estimateBoxNode.classList.toggle("wz-w2-estimate-"+name,status===name);
   }
  const estimatePercent=estimate.target?Math.min(100,Math.max(0,(estimate.target-estimate.count)*100/estimate.target)):100;
  const estimateBar=root.querySelector("#wz-estimate-bar");if(estimateBar&&estimateBar.value!==estimatePercent)estimateBar.value=estimatePercent;
  set("wz-estimate-percent",Math.floor(estimatePercent)+"%");
  set("wz-estimate-days",fmt(estimate.days)+" دن");
  const fixedBar=root.querySelector("#wz-fixed-progress");if(fixedBar&&fixedBar.value!==percent)fixedBar.value=percent;
  const fixedDays=root.querySelector("#wz-fixed-days-progress");if(fixedDays&&s.plan&&fixedDays.value!==s.plan.elapsed)fixedDays.value=s.plan.elapsed;
 }
 const overallTile=root.querySelector("#wz-hero-left")?.closest(".wz-hero-stat");
 if(overallTile)overallTile.dataset.wzDue=overallDue(left);
 set("wz-hero-progress-label",percent.toFixed(2)+"%");
 set("wz-overall-detail",overallProgressDetail(s.totalGoal,progressRead));
 set("wz-hero-today",fmt(todayCount));set("wz-hero-day-left",fmtSigned(dayLeft));
  if(s.continuing)set("wz-hero-days-left",fmt(left));
 const ownToday=group?ownGroupDay(groupReadingDay()):todayCount;
 set("wz-mini-goal",fmtSigned(s.dailyGoal));if(s.daily)set("wz-mini-previous",fmt(s.previous));set("wz-mini-today",fmt(ownToday));set("wz-mini-left",fmtSigned(group?Math.max(0,s.dailyGoal-ownToday):dayLeft));
 const d=selectedDayFigures(group,w,record,group?groupReadingDay():state.draftDay||readingDay());
 set("wz-today-read",fmt(d.read));
 for(const [id,value] of [["wz-five-goal",d.goal],["wz-five-tasbih",d.tasbih],
  ["wz-five-manual",d.manual],["wz-five-read",d.read],["wz-five-pending",d.pending]])set(id,fmtSigned(value));
 if(!group){
  set("wz-five-target-detail",fmtSigned(d.dailyGoal));
  set("wz-five-target-equation",fmtSigned(d.goal)+" − "+fmt(d.read)+" = "+fmtSigned(d.goal-d.read));
  const targetBar=root.querySelector("#wz-five-target-line");
  const targetPercent=d.goal>0?Math.min(100,Math.max(0,d.read*100/d.goal)):0;
  set("wz-five-target-percent",targetPercent.toFixed(2)+"%");
  if(targetBar&&targetBar.value!==targetPercent)targetBar.value=targetPercent;
 }
 const pendingCell=root.querySelector("#wz-five-pending");
 if(pendingCell){pendingCell.classList.toggle("is-pending",d.pending>0);
  pendingCell.classList.toggle("is-done",d.pending<=0);}
 const t=readingTimes(record,true);
 set("wz-time-real",durationText(t.tasbih));
 set("wz-time-est",t.hasSpeed?durationText(t.manual):"—");
 set("wz-time-all",durationText(t.total));
 updateWzSyncStatus();
 const bar=root.querySelector("#wz-hero-progress-bar");if(bar&&bar.value!==percent)bar.value=percent;
 const catchupRow=root.querySelector("#wz-catchup-row");
 if(catchupRow){
  const catchup=group?null:redistributedDailyTarget(w,record);
  catchupRow.hidden=!catchup;
  const originalRow=root.querySelector("#wz-daily-row");
  if(originalRow)originalRow.hidden=!!catchup&&!isWazifaTwo(w);
  if(catchup){
   set("wz-catchup-percent",catchup.percent.toFixed(2)+"%");
   set("wz-catchup-detail",catchupDetailText(catchup));
   set("wz-catchup-remaining",catchup.read>catchup.target?"اضافی":"بقایا");
   const title=catchup.days?
    fmt(catchup.base)+" + "+fmt(catchup.extra)+" = "+fmt(catchup.target)+"؛ بقایا "+fmt(catchup.due)+" ÷ "+fmt(catchup.days)+" دن":
    "آج کا بقایا "+fmt(catchup.due);
   if(catchupRow.title!==title)catchupRow.title=title;
   const catchupBar=root.querySelector("#wz-catchup-bar");if(catchupBar&&catchupBar.value!==catchup.percent)catchupBar.value=catchup.percent;
  }
 }
 // Personal daily bar measures only today's original daily target and today's readings.
 // Carry-over debt/credit remains unchanged in the existing balance calculations.
 const dailyTarget=group?d.goal:targetForDay(w,readingDay());
 const dailyRead=group?d.read:(state.draftDay===readingDay()?d.read:selectedDayFigures(false,w,record,readingDay()).read);
 const dailyPercent=dailyTarget>0?Math.min(100,dailyRead*100/dailyTarget):(!group&&w.kind!=="open"?100:0);
 set("wz-daily-progress-label",dailyPercent.toFixed(2)+"%");
 set("wz-daily-progress-detail",fmt(dailyRead)+" / "+fmtSigned(dailyTarget));
 const dayBar=root.querySelector("#wz-daily-progress-bar");if(dayBar&&dayBar.value!==dailyPercent)dayBar.value=dailyPercent;
 const dial=root.querySelector("#wz-dial");
 const ringCycle=state.tapQueue>0?(state.tapQueue%100||100):0;
 dial.style.setProperty("--wz-ring",ringCycle+"%");
 const ringCircle=dial.querySelector?.(".wz-dial-ring-fill");
 if(ringCircle)ringCircle.setAttribute("stroke-dashoffset",String(100-ringCycle));
 if(group){const history=root.querySelector("#wz-record-history");if(history){const markup=groupHistoryMarkup(w);if(history.dataset.groupMarkup!==markup){history.innerHTML=markup;history.dataset.groupMarkup=markup;}}}
 if(!group){
   const history=root.querySelector("#wz-record-history");
   if(history){
     // The Edit button may keep keyboard focus after the dialog closes.
     // Never let that focus suppress a confirmed new Firestore daily count.
     // Rebuild only when the server record, day or list limit changes.
     const ts=record.updatedAt;
     const stamp=[ts?.seconds??"",ts?.nanoseconds??"",
       record.total??0,record.day??"",state.historyLimit,readingDay()].join(":");
     if(history.dataset.wzRenderStamp!==stamp){
       history.innerHTML=wazifaHistoryMarkup(record);
       history.dataset.wzRenderStamp=stamp;
     }
   }
 }
}

function continuationFormMarkup(){
 const task=state.personal.find(item=>item.id===state.continueFor);
 const edit=state.continueEdit;
 const plans=continuationPeriods(task),last=plans.at(-1);
 if(!task||(edit?!last:!fixedExpired(task)))return '<p class="wz-error">اگلا مرحلہ دستیاب نہیں۔</p>';
 const previousEnd=lastPlanEnd(task),next=edit?last.startDate:addDays(previousEnd,1);
 const mode=edit?last.mode:"daily";
 const duration=edit&&last.mode==="fixed"?last.durationDays:
   last?.mode==="fixed"?last.durationDays:
   Math.max(1,Number(task.durationDays)||spanDays(task.startDate,task.endDate)||41);
 const dailyGoal=edit&&last.mode==="daily"?(goalVersion(task,readingDay(),last.startDate)?.goal??last.goal):activeDailyGoal(task,previousEnd)||200;
 const fixedGoal=edit&&last.mode==="fixed"?(goalVersion(task,readingDay(),last.startDate)?.goal??last.goal):task.goal||1000;
 return '<div class="wz-form-head"><button type="button" class="wz-button" data-wazifa-action="back">واپس</button><h2>'+(edit?'موجودہ ہدف میں ترمیم':'اگلا وظیفہ اور نیا ہدف')+'</h2></div>'+
 '<form id="wz-continue-form" class="wz-form" data-edit-period="'+(edit?'1':'0')+'" data-period-signature="'+esc(edit?JSON.stringify(last):'')+'" data-previous-end="'+esc(previousEnd)+'">'+
 '<p class="wz-help">'+esc(task.title)+' · '+esc(wazifaSerial(task))+'</p>'+(edit?goalScopeMarkup():"")+
 '<p class="wz-help">'+(edit?'اس مرحلے کا ہدف دوبارہ لکھیں۔ پڑھی ہوئی گنتی، پہلے مراحل اور تاریخیں محفوظ رہیں گی؛ اسی مرحلے کا بقایا نئے ہدف کے مطابق دوبارہ حساب ہوگا۔':
   'پچھلی مدت '+esc(previousEnd)+' کو مکمل ہوگئی۔ کیا آپ اسے جاری رکھنا چاہتے ہیں؟ پرانی گنتی اور تمام تاریخیں محفوظ رہیں گی۔')+'</p>'+
 '<label>اس مرحلے کے آغاز کی تاریخ<input name="nextStart" type="date" value="'+esc(next)+'" '+(edit?'':'readonly')+'></label>'+
 '<p class="wz-label">'+(edit?'موجودہ وظیفے کی قسم':'اگلے وظیفے کی قسم')+'</p><div class="wz-kind">'+
 '<label class="wz-kind-choice"><input type="radio" name="nextMode" value="daily" '+(mode==="daily"?'checked':'')+(edit&&mode!=="daily"?' disabled':'')+'><span><b>ڈیلی وظیفہ</b><small>روزانہ بغیر آخری تاریخ کے</small></span></label>'+
 '<label class="wz-kind-choice"><input type="radio" name="nextMode" value="fixed" '+(mode==="fixed"?'checked':'')+(edit&&mode!=="fixed"?' disabled':'')+'><span><b>فکس وظیفہ</b><small>دوبارہ 41 دن یا اپنی مدت</small></span></label></div>'+
 '<div data-wz-next-daily><label>روزانہ ہدف<input name="nextDailyGoal" type="number" min="1" max="1000000000" value="'+esc(dailyGoal)+'"></label></div>'+
 '<div data-wz-next-fixed hidden><label>فکس وظیفے کا مجموعی ہدف<input name="nextFixedGoal" type="number" min="1" max="1000000000" value="'+esc(fixedGoal)+'"></label>'+
 '<label>کتنے دن کا وظیفہ؟<input name="nextDuration" type="number" min="1" max="3650" value="'+esc(duration)+'"></label>'+
 '<label>اختتامی تاریخ<input name="nextEnd" type="date" value="'+esc(edit&&last.mode==="fixed"?last.endDate:addDays(next,duration-1))+'" '+(edit?'':'readonly')+'></label></div>'+
 (edit?'<p class="wz-help">تاریخ یا مدت بدلنے پر محفوظ گنتی کو خارج کرنا جائز نہیں؛ پرانے مراحل اور وظیفے کی قسم برقرار رہیں گے۔</p>':'')+
 '<div class="wz-date-preview" id="wz-next-preview" role="status"></div>'+
 '<div class="wz-actions"><button type="submit" class="wz-button wz-primary">'+(edit?'تبدیلی محفوظ کریں':'نیا ہدف محفوظ کریں')+'</button>'+
 '<button type="button" class="wz-button" data-wazifa-action="back">منسوخ</button></div></form>';
}
function syncContinuationForm(changed=""){
 const form=$("#wz-continue-form");if(!form)return;
 const mode=form.elements.nextMode.value, fixed=mode==="fixed";
 form.querySelector("[data-wz-next-daily]").hidden=fixed;
 form.querySelector("[data-wz-next-fixed]").hidden=!fixed;
 form.elements.nextDailyGoal.required=!fixed;
 form.elements.nextFixedGoal.required=fixed;
 form.elements.nextDuration.required=fixed;
 form.elements.nextEnd.required=fixed;
 const scope=form.querySelector("[data-wz-goal-scope]");if(scope){scope.hidden=false;for(const input of scope.querySelectorAll("input"))input.required=true;}
 const preview=form.querySelector("#wz-next-preview"),start=form.elements.nextStart.value;
 if(fixed){
   const endField=form.elements.nextEnd,daysField=form.elements.nextDuration;
   if(changed==="nextEnd"&&form.dataset.editPeriod==="1"&&
      spanDays(start,endField.value)>0)daysField.value=String(spanDays(start,endField.value));
   else if(dayOk(start)&&Number.isSafeInteger(Number(daysField.value))&&
      Number(daysField.value)>=1&&Number(daysField.value)<=3650)
     endField.value=addDays(start,Number(daysField.value)-1);
   const duration=Number(daysField.value),goal=Number(form.elements.nextFixedGoal.value);
   const good=dayOk(start)&&dayOk(endField.value)&&
     spanDays(start,endField.value)===duration&&duration>=1&&duration<=3650;
   preview.textContent=good?"اختتام: "+endField.value+" · روزانہ مطلوبہ تعداد: "+
     fmt(Math.ceil(goal/duration)):"آغاز، اختتام، کل دن اور مجموعی ہدف درست درج کریں۔";
 }else preview.textContent="آغاز: "+start+" · روزانہ ہدف: "+fmt(Number(form.elements.nextDailyGoal.value));
}


let logBook={task:"_group_",day:"",key:"",events:[],busy:false,complete:false,error:false};
function logText(en,ur,id){
 const lang=document.documentElement.lang;
 return lang==="ur"?ur:lang==="id"?id:en;
}
// Confirmed, date-wise save notifications. No Firestore reads while collapsed.
let receiptNotice={uid:null,open:false,day:"",rows:[],busy:false,error:false,loaded:false,latest:null,toast:false,request:0};
let receiptToastTimer=null;
function receiptMath(row){
 const delta=Number.isSafeInteger(row?.delta)?row.delta:Number.isSafeInteger(row?.beforeTotal)&&Number.isSafeInteger(row?.afterTotal)?row.afterTotal-row.beforeTotal:null;
 if(!Number.isSafeInteger(delta))return null;
 for(const [a,b,kind] of [["beforeDay","afterDay","day"],["beforeTotal","afterTotal","total"]])
  if(Number.isSafeInteger(row[a])&&Number.isSafeInteger(row[b])&&row[a]>=0&&row[b]>=0&&row[b]-row[a]===delta)return {before:row[a],after:row[b],delta,kind};
 return null;
}
function mergeReceiptMath(previous,result){
 const next=receiptMath(result);
 if(!previous)return next?{...next,continuous:true}:{continuous:false};
 if(!next||!previous.continuous||previous.kind!==next.kind||previous.after!==next.before)return {continuous:false};
 return {...previous,after:next.after,delta:previous.delta+next.delta};
}
function receiptEquation(balance){
 if(!balance||balance.continuous===false)return "";
 return fmt(balance.before)+(balance.delta<0?" − ":" + ")+fmt(Math.abs(balance.delta))+" = "+fmt(balance.after);
}
function receiptLabel(kind){return kind==="day"?logText("Daily count","روزانہ شمار","Jumlah harian"):logText("Overall count","مجموعی شمار","Jumlah keseluruhan");}
function receiptTaskName(id){
 if(id==="_group_"||id==="_durood_")return logText("Group","گروپ وظیفہ","Wazifa grup")+" · "+currentGroup().title;
 const task=state.personal.find(item=>item.id===id);
 return task?wazifaSerial(task)+" · "+task.title:logText("Archived wazifa","سابقہ وظیفہ","Wazifa arsip")+" · "+id;
}
function receiptDayLimit(){return [readingDay(),groupReadingDay()].sort().at(-1);}
function resetReceiptNotice(uid){
 clearTimeout(receiptToastTimer);
 receiptNotice={uid,open:false,day:receiptDayLimit(),rows:[],busy:false,error:false,loaded:false,latest:null,toast:false,request:0};
}
function receiptNoticeRows(rows){
 const groups=new Map();
 for(const row of rows.slice().sort((a,b)=>b.createdAt.seconds-a.createdAt.seconds||b.createdAt.nanoseconds-a.createdAt.nanoseconds)){
  const id=row.taskId==="_durood_"?"_group_":row.taskId;
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(row);
 }
 const time=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Karachi",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
 return Array.from(groups,([id,items])=>'<section class="wz-receipt-group"><h3 dir="auto">'+esc(receiptTaskName(id))+' <small>'+fmt(items.length)+'</small></h3>'+
  items.map(row=>{
   const balance=receiptMath(row),equation=receiptEquation(balance);
   const method=(row.inputMethod||row.source)==="manual"?logText("Manual","دستی","Manual"):logText("Tasbih","تسبیح","Tasbih");
   const delta=Number.isSafeInteger(row.delta)?row.delta:null;
   return '<div class="wz-receipt-entry"><span class="wz-receipt-check" aria-label="'+logText("Saved","محفوظ","Tersimpan")+'">✓</span><div><small>'+esc(time.format(row.createdAt.toDate()))+' PKT · '+method+'</small>'+
    (equation?'<strong><bdi dir="ltr">'+esc(equation)+'</bdi></strong><small>'+receiptLabel(balance.kind)+'</small>':'<strong><bdi dir="ltr">'+(delta===null?"±":delta<0?"−":"+")+fmt(Math.abs(delta??row.amount))+'</bdi></strong>')+'</div></div>';
  }).join("")+'</section>').join("");
}
function receiptSuccessMarkup(latest){
 if(!latest)return "";
 const balance=latest.balance,equation=receiptEquation(balance);
 return '<div class="wz-receipt-success wz-receipt-toast" role="status"><span class="wz-receipt-check" aria-hidden="true">✓</span><div><strong>'+logText("Successfully saved","کامیابی سے محفوظ ہوگیا","Berhasil disimpan")+'</strong><small dir="auto">'+esc(latest.title)+' · <bdi>'+esc(latest.day)+'</bdi></small>'+
  (equation?'<b class="wz-receipt-equation"><bdi dir="ltr">'+esc(equation)+'</bdi></b><small>'+receiptLabel(balance.kind)+'</small>':'<bdi dir="ltr">'+(latest.delta<0?"−":"+")+fmt(Math.abs(latest.delta))+'</bdi>')+
  (latest.verifiedCount!==null&&(!equation||balance.kind!=="day")?'<small>'+logText("Current day total","اس تاریخ کا موجودہ کل","Jumlah tanggal ini")+' <bdi>'+fmt(latest.verifiedCount)+'</bdi></small>':'')+'</div>'+
  '<button type="button" data-receipt-close aria-label="'+logText("Close","بند کریں","Tutup")+'">×</button></div>';
}
function refreshReceiptBar(){
 const main=$("#main-content"),pending=$("#wz-dashboard-pending"),uid=auth.currentUser?.uid;
 if(!main||!pending||pending.dataset.recoveryOnly==="true"||!uid||state.profile?.uid!==uid){
  $("#wz-receipt-bar")?.remove();if(receiptNotice.uid!==uid)resetReceiptNotice(uid||null);return;
 }
 if(receiptNotice.uid!==uid)resetReceiptNotice(uid);
 let bar=$("#wz-receipt-bar");
 if(!bar){
  bar=document.createElement("section");bar.id="wz-receipt-bar";bar.className="wz-receipt-bar";
  bar.setAttribute("aria-label",logText("Save notifications","محفوظ انٹریوں کی اطلاعات","Notifikasi penyimpanan"));main.prepend(bar);
 }
 const book=receiptNotice,date=book.day||receiptDayLimit();
 const button='<button type="button" class="wz-receipt-toggle" data-receipt-toggle aria-expanded="'+book.open+'" aria-controls="wz-receipt-panel"><span aria-hidden="true">✓</span><strong>'+logText("Save notifications","محفوظ انٹریوں کی اطلاعات","Notifikasi penyimpanan")+'</strong><span aria-hidden="true">'+(book.open?"−":"+")+'</span></button>';
 const results=book.busy?'<p role="status">'+logText("Loading confirmed receipts…","تصدیق شدہ رسیدیں لوڈ ہو رہی ہیں…","Memuat bukti terkonfirmasi…")+'</p>':
  book.error?'<p role="alert">'+logText("Could not load receipts. Please refresh.","رسیدیں لوڈ نہیں ہو سکیں؛ دوبارہ تازہ کریں۔","Gagal memuat bukti.")+'</p>':
  book.loaded?(book.rows.length?receiptNoticeRows(book.rows):'<p>'+logText("No saved receipts on this date.","اس تاریخ کی کوئی محفوظ رسید نہیں۔","Tidak ada bukti pada tanggal ini.")+'</p>'):"";
 const panel=book.open?'<div id="wz-receipt-panel"><div class="wz-receipt-controls"><label>'+logText("Ledger date","کھاتے کی تاریخ","Tanggal catatan")+' <input type="date" data-receipt-day value="'+esc(date)+'" max="'+receiptDayLimit()+'"></label><button type="button" data-receipt-refresh>'+logText("Refresh","تازہ کریں","Muat ulang")+'</button></div>'+results+'</div>':'<div id="wz-receipt-panel" hidden></div>';
 const html=button+panel+(book.toast?receiptSuccessMarkup(book.latest):"");
 if(bar._receiptMarkup!==html){
  bar._receiptMarkup=html;bar.innerHTML=html;
  window.duroodPaintActivity?.();
 }
}
async function loadReceiptNotice(){
 const book=receiptNotice,uid=book.uid,day=book.day;
 if(!book.open||!uid||auth.currentUser?.uid!==uid||!dayOk(day))return;
 const request=++book.request;
 book.busy=true;book.error=false;book.loaded=false;book.rows=[];refreshReceiptBar();
 const rows=[];
 try{
  const ref=collection(db,"memberWazaif",uid,"syncReceipts");
  let cursor=null;
  do{
   const filters=[where("day","==",day)];if(cursor)filters.push(startAfter(cursor));
   const page=await getDocsFromServer(query(ref,...filters,limit(100)));
   if(receiptNotice!==book||book.request!==request||auth.currentUser?.uid!==uid)return;
   rows.push(...page.docs.map(d=>({...d.data(),receiptId:d.id})).filter(row=>row.day===day&&row.createdAt?.toDate));
   cursor=page.size===100?page.docs[page.size-1]:null;
  }while(cursor);
  book.rows=rows;book.loaded=true;
 }catch(error){if(receiptNotice===book&&book.request===request)book.error=true;}
 finally{if(receiptNotice===book&&book.request===request){book.busy=false;refreshReceiptBar();}}
}
function showReceiptSuccess(task,day,delta,balance,verifiedCount){
 if(receiptNotice.uid!==auth.currentUser?.uid)resetReceiptNotice(auth.currentUser?.uid);
 receiptNotice.latest={title:wazifaSerial(task)+" · "+task.title,day,delta,balance,verifiedCount};receiptNotice.toast=true;
 clearTimeout(receiptToastTimer);
 receiptToastTimer=setTimeout(()=>{receiptNotice.toast=false;refreshReceiptBar();},8500);
 refreshReceiptBar();
 if(receiptNotice.open){receiptNotice.day=day;void loadReceiptNotice();}
}
document.addEventListener("click",event=>{
 const button=event.target?.closest?.("#wz-receipt-bar button");if(!button)return;
 if(button.hasAttribute("data-receipt-toggle")){
  receiptNotice.open=!receiptNotice.open;
  if(receiptNotice.open)void loadReceiptNotice();
  else{receiptNotice.request++;receiptNotice.busy=false;refreshReceiptBar();}
 }else if(button.hasAttribute("data-receipt-refresh"))void loadReceiptNotice();
 else if(button.hasAttribute("data-receipt-close")){receiptNotice.toast=false;refreshReceiptBar();}
});
document.addEventListener("change",event=>{
 const input=event.target?.closest?.("#wz-receipt-bar [data-receipt-day]");if(!input)return;
 if(dayOk(input.value)&&input.value<=receiptDayLimit()){receiptNotice.day=input.value;void loadReceiptNotice();}
 else input.value=receiptNotice.day;
});
function renderLog(root){
 const t=logText, all=logBook.task==="_all_", group=logBook.task==="_group_";
 const task=group?currentGroup():state.personal.find(row=>row.id===logBook.task);
 const ledger=group?state.groupDays:task?.dailyLedger||{};
 const latest=all||group?groupReadingDay():readingDay();
 if(!logBook.day)logBook.day=latest;
 const day=logBook.day;
 const tab=(id,label,title)=>'<button type="button" class="wz-button" data-log-task="'+esc(id)+'" aria-pressed="'+(logBook.task===id)+'" title="'+esc(title)+'">'+esc(label)+'</button>';
 const choices=tab("_group_",t("Group wazifa 1","گروپ وظیفہ 1","Wazifa grup 1"),currentGroup().title)+
   tab("_all_",t("All wazaif","تمام وظائف","Semua wazifa"),t("Full day","پورا دن","Sehari penuh"))+
   '<div class="wz-log-grid">'+personalList().map(row=>tab(row.id,wazifaSerial(row),row.title)).join("")+'</div>';
 const stamp=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Karachi",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
 const rows=logBook.events.slice().sort((a,b)=>b.createdAt.seconds-a.createdAt.seconds||b.createdAt.nanoseconds-a.createdAt.nanoseconds);
 const names=new Map(personalList().map(row=>[row.id,wazifaSerial(row)+" · "+row.title]));
 const groupLabel=t("Group","گروپ","Grup")+" · "+currentGroup().title;
 function nameOf(id){
   if(id==="_group_"||id==="_durood_")return groupLabel;
   return names.get(id)||t("Archived wazifa","سابقہ وظیفہ","Wazifa arsip")+" · "+id;
 }
 const added=t("Added","اضافہ","Ditambah"),removed=t("Deducted","کمی","Dikurangi");
 const unknown=t("Sign unknown","نشان نامعلوم","Tanda tidak diketahui");
 function signedChange(row){
   if(hasBalances(row))return row.afterTotal-row.beforeTotal;
   if(Number.isSafeInteger(row.delta))return row.delta;
   if(row.amount<0||row.source==="tasbih")return row.amount;
   if(row.source==="manual"&&row.kind==="personal"&&/^[a-f0-9]{32}$/.test(row.receiptId)){
     const op=readManualOperation(manualOperationKey(row.taskId,row.day));
     const step=parseInt(row.receiptId.slice(24),16);
     if(op&&manualReceipt(op.token,step)===row.receiptId&&
        Math.min(1000,Math.abs(op.amount)-1000*step)===row.amount)return Math.sign(op.amount)*row.amount;
   }
   return null;
 }
 function hasBalances(row){
   return Number.isSafeInteger(row.beforeTotal)&&Number.isSafeInteger(row.afterTotal)&&
     Math.abs(row.afterTotal-row.beforeTotal)===row.amount;
 }
 function signedNumber(n){return '<bdi dir="ltr">'+(n<0?'−':n>0?'+':'')+fmt(Math.abs(n))+'</bdi>';}
 const body=rows.map(row=>{
   const method=row.inputMethod||row.source;
   const source=method==="manual"?t("Manual","دستی","Manual"):t("Tasbih","تسبیح","Tasbih");
   const delta=signedChange(row);
   const change=delta===null?unknown+' <bdi dir="ltr">±'+fmt(row.amount)+'</bdi>':(delta<0?removed:added)+' '+signedNumber(delta);
   const balance=n=>hasBalances(row)?'<bdi>'+fmt(n)+'</bdi>':'—';
   return '<tr><td><bdi>'+esc(stamp.format(row.createdAt.toDate()))+'</bdi></td><td>'+esc(nameOf(row.taskId))+'<br><small><bdi>'+esc(row.day)+'</bdi></small></td><td>'+balance(row.beforeTotal)+'</td><td>'+change+'<br><small>'+esc(source)+(row.auditEntry?' · '+t("Immutable audit","ناقابلِ ترمیم آڈٹ","Audit tetap"):'')+'</small></td><td>'+balance(row.afterTotal)+'</td></tr>';
 }).join("");
 const key=JSON.stringify([state.profile.uid,logBook.task,day]);
 const hasDay=Object.hasOwn(ledger,day);
 let summary=hasDay?t("Saved day total","اس دن کا محفوظ کل","Total harian tersimpan")+" "+fmt(ledger[day].count):"";
 if(hasDay&&!group){
   const e=ledger[day];
   if(Number.isFinite(e.manualCount))summary+=" · "+t("Manual","دستی","Manual")+" "+fmt(e.manualCount);
   if(Number.isFinite(e.tasbihCount))summary+=" · "+t("Tasbih","تسبیح","Tasbih")+" "+fmt(e.tasbihCount);
 }
 let chart="";
 if(logBook.complete&&rows.length){
   const sums=[0,0,0];
   for(const row of rows){
     const change=signedChange(row);
     sums[change===null?2:change<0?1:0]+=Math.abs(change??row.amount);
   }
   const peak=Math.max(1,...sums);
   chart='<figure class="wz-log-chart"><figcaption>'+t("Daily changes","دن کا گراف","Grafik perubahan harian")+'</figcaption>'+
     [added,removed,unknown].map((label,i)=>i===2&&!sums[i]?"":'<div><span>'+label+'</span><span class="wz-log-track"><i style="width:'+100*sums[i]/peak+'%"></i></span><bdi>'+["＋","−","±"][i]+fmt(sums[i])+'</bdi></div>').join("")+'</figure>';
 }
 const columns=[t("Saved at (PKT)","تاریخ و وقت (پاکستان)","Disimpan (PKT)"),t("Wazifa / ledger date","وظیفہ / کھاتے کی تاریخ","Wazifa / tanggal catatan"),t("Before","پہلا ٹوٹل","Sebelum"),t("Change","اضافہ / کمی","Perubahan"),t("After","نیا ٹوٹل","Sesudah")];
 root.innerHTML='<h1>'+t("Log","لاگ","Riwayat")+'</h1><div class="wz-log-tabs">'+choices+'</div>'+
  '<h2>'+esc(all?t("All wazaif","تمام وظائف","Semua wazifa"):nameOf(logBook.task))+'</h2>'+
  '<div class="wz-log-date" dir="ltr"><button type="button" class="wz-button" data-log-step="-1" aria-label="'+t("Previous day","پچھلا دن","Hari sebelumnya")+'">−</button>'+
  '<label>'+ (all?t("Date saved (PKT)","محفوظ ہونے کی تاریخ (پاکستان)","Tanggal simpan (PKT)"):t("Ledger date","کھاتے کی تاریخ","Tanggal catatan"))+'<input type="date" id="wz-log-day" value="'+esc(day)+'" max="'+latest+'"></label>'+
  '<button type="button" class="wz-button" data-log-step="1" aria-label="'+t("Next day","اگلا دن","Hari berikutnya")+'" '+(day>=latest?'disabled':'')+'>+</button></div>'+
  (summary?'<p>'+esc(summary)+'</p>':'')+chart+
  '<div class="wz-log-scroll"><table><thead><tr>'+columns.map(c=>'<th scope="col">'+c+'</th>').join("")+'</tr></thead><tbody>'+body+'</tbody></table></div>'+
  '<p role="status">'+(logBook.error?t("Could not load receipts.","رسیدیں لوڈ نہیں ہو سکیں۔","Gagal memuat bukti."):logBook.busy?t("Loading…","لوڈ ہو رہا ہے…","Memuat…"):!body&&logBook.complete?t("No saved receipts for this date.","اس تاریخ کی کوئی رسید موجود نہیں۔","Tidak ada bukti untuk tanggal ini."):"")+'</p>'+
  (rows.some(row=>signedChange(row)===null)?'<small>'+t("Earlier manual receipts show the amount only. Addition or subtraction was not recorded.","پرانی دستی رسیدوں میں صرف مقدار محفوظ ہے۔ اضافہ یا کمی کی سمت دستیاب نہیں۔","Bukti manual lama hanya menyimpan jumlah tanpa arah koreksi.")+'</small>':'')+
  (!logBook.busy?'<button class="wz-button" id="wz-log-refresh">'+t("Refresh log","لاگ تازہ کریں","Muat ulang")+'</button>':'');
 for(const item of root.querySelectorAll("[data-log-task]"))item.onclick=()=>resetLog(item.dataset.logTask,day);
 for(const step of root.querySelectorAll("[data-log-step]"))step.onclick=()=>{
   const next=addDays(day,Number(step.dataset.logStep));
   if(dayOk(next)&&next<=latest)resetLog(logBook.task,next);
 };
 root.querySelector("#wz-log-day").onchange=e=>{
   if(dayOk(e.target.value)&&e.target.value<=latest)resetLog(logBook.task,e.target.value);
   else e.target.value=day;
 };
 const refresh=root.querySelector("#wz-log-refresh");
 if(refresh)refresh.onclick=()=>resetLog(logBook.task,day);
 if(logBook.key!==key)void readLogDay(key);
}
function resetLog(task,day){
 logBook={task,day,key:"",events:[],busy:false,complete:false,error:false};
 render();
}
async function readLogDay(key){
 const book=logBook,uid=state.profile.uid;
 book.key=key;book.busy=true;
 const root=$("#wazaif-root[data-log-view]");
 if(root)renderLog(root);
 try{
   // The selected Log date means the date the action was MADE (Pakistan time),
   // not the historical ledger date that the user may have edited.
   const start=new Date(book.day+"T00:00:00+05:00");
   const end=new Date(start.getTime()+86400000);
   const matchesTask=row=>book.task==="_all_"||
     (book.task==="_group_"?["_group_","_durood_"].includes(row.taskId):row.taskId===book.task);
   const receiptRef=collection(db,"memberWazaif",uid,"syncReceipts");
   let receiptCursor=null;
   do{
     const filters=[where("createdAt",">=",start),where("createdAt","<",end),orderBy("createdAt","desc")];
     if(receiptCursor)filters.push(startAfter(receiptCursor));
     const page=await getDocsFromServer(query(receiptRef,...filters,limit(100)));
     if(logBook!==book||auth.currentUser?.uid!==uid)return;
     book.events.push(...page.docs.map(doc=>({...doc.data(),receiptId:doc.id}))
       .filter(row=>row.createdAt?.toDate&&matchesTask(row)));
     receiptCursor=page.size===100?page.docs[page.docs.length-1]:null;
   }while(receiptCursor);
   if(book.task!=="_group_"){
     // Manual edits are separately retained even after a Wazifa is completed.
     // Query by action timestamp so edits made today to any previous ledger
     // date appear in today's Log.
     const auditRef=collection(db,"memberWazaif",uid,"manualAudit");
     let auditCursor=null;
     do{
       const filters=[where("createdAt",">=",start),where("createdAt","<",end),orderBy("createdAt","desc")];
       if(auditCursor)filters.push(startAfter(auditCursor));
       const page=await getDocsFromServer(query(auditRef,...filters,limit(100)));
       if(logBook!==book||auth.currentUser?.uid!==uid)return;
       book.events.push(...page.docs.map(doc=>({...doc.data(),receiptId:doc.id,auditEntry:true}))
         .filter(row=>row.createdAt?.toDate&&matchesTask(row)));
       auditCursor=page.size===100?page.docs[page.docs.length-1]:null;
     }while(auditCursor);
   }
   // Avoid showing a manual receipt twice when its matching immutable audit
   // event is also present.
   const auditKeys=new Set(book.events.filter(row=>row.auditEntry).map(row=>[
     row.taskId,row.day,row.amount,row.delta,row.createdAt?.seconds??0,row.createdAt?.nanoseconds??0
   ].join("|")));
   book.events=book.events.filter(row=>row.auditEntry||
     !(row.kind==="personal"&&row.inputMethod==="manual"&&auditKeys.has([
       row.taskId,row.day,row.amount,row.delta??row.amount,
       row.createdAt?.seconds??0,row.createdAt?.nanoseconds??0
     ].join("|"))));
   book.complete=true;
 }catch(error){book.error=true;console.warn("Wazifa log unavailable",error.code);}
 finally{
   book.busy=false;
   const current=$("#wazaif-root[data-log-view]");
   if(current&&logBook===book&&auth.currentUser?.uid===uid)renderLog(current);
 }
}

function render(){
 const root=$("#wazaif-root");
 if(!root||!state.profile)return;
 if(!["personal-reader","group-reader"].includes(state.mode)&&state.immersive)setWazifaImmersive(false);
 if(!state.started)subscribe();
 if(root.hasAttribute("data-log-view")){renderLog(root);return;}
 if(state.personalReady)void reconcileLegacySerials();
 if(state.mode==="shared-form"){
   if(root.querySelector("#wz-shared-form"))return;
   root.innerHTML=sharedSetupMarkup();return;
 }
 if(state.mode==="form"){
   if(root.querySelector("#wazifa-form"))return;
   root.innerHTML=formMarkup();syncForm();autoPdfView(root);
   const resize=()=>{const f=root.querySelector("#wazifa-form");if(f){sizeArabicEditor(f.elements.arabic);syncPhraseEditor(f);}};
   requestAnimationFrame(resize);document.fonts?.ready?.then(resize);return;
 }
 if(state.mode==="continuation-form"){
   if(root.querySelector("#wz-continue-form"))return;
   root.innerHTML=continuationFormMarkup();syncContinuationForm();return;
 }
 if(state.mode==="personal-reader"||state.mode==="group-reader"){
   if(root.querySelector("#wz-dial")){refreshHeroReader();return;}
   root.innerHTML=readerMarkup(state.mode==="group-reader");autoPdfView(root);
   inspectTapMotorBridge();
   if(state.immersive)setWazifaImmersive(true);
   requestAnimationFrame(syncArabicTicker);
   document.fonts?.ready?.then(syncArabicTicker);
   refreshHeroReader();return;
 }
 root.innerHTML=listMarkup()+(state.error?'<p class="wz-error">'+esc(state.error)+'</p>':'');
}
function pdfStatus(form,message,error=false){
 const el=form.querySelector("#wz-pdf-status");if(el){el.textContent=message;el.classList.toggle("is-error",error);}
}
async function importWazifaPdf(form,file){
 const field=form.elements.arabic,prior=String(field.value??""),uid=auth.currentUser?.uid;
 if(prior.trim()&&!window.confirm("موجودہ عبارت کی جگہ PDF کی اصل تصویر دکھائیں؟"))return;
 const button=form.querySelector("[data-wazifa-action='pdf-upload']");button.disabled=true;
 pdfStatus(form,"PDF کھول رہے ہیں…");
 try{
  const p=await import("./wazifa-pdf.js?v=6"),prepared=await p.preparePdf(file);
  if(!form.isConnected||auth.currentUser?.uid!==uid)return;
  if(field.value!==prior)throw Error("عبارت بدل چکی ہے۔ دوبارہ PDF منتخب کریں۔");
  const previous=pendingPdf.get(form)?.previous??prior;
  pendingPdf.set(form,{...prepared,previous,uid});
  field.value=prepared.marker;form.querySelector("#wz-arabic-label").hidden=true;field.required=false;
  form.querySelector("[data-wazifa-action='pdf-remove']").hidden=false;
  const host=form.querySelector("#wz-pdf-editor-preview");
  host.innerHTML='<div class="wz-pdf-viewer"><div data-wz-pdf-host></div></div>';
  syncArabicCounter(form);pdfStatus(form,"اصل PDF: "+p.pdfMarker(prepared.marker).pages+" صفحات۔ OCR کی ضرورت نہیں۔");
  await p.mountPdfViewer(host.querySelector("[data-wz-pdf-host]"),prepared.bytes,p.pdfMarker(prepared.marker).pages);
 }catch(error){pdfStatus(form,error?.message||"PDF نہیں کھل سکی۔",true);}
 finally{button.disabled=false;}
}
// Keep the inactive Arabic editor at one line; expand to fit its content while editing.
function sizeArabicEditor(el){
 if(!el||!el.getClientRects?.().length)return;
 const css=getComputedStyle(el),px=v=>parseFloat(v)||0;
 const padding=px(css.paddingTop)+px(css.paddingBottom),border=px(css.borderTopWidth)+px(css.borderBottomWidth);
 const oneLine=Math.ceil(px(css.lineHeight)||px(css.fontSize)*2||32)+padding+border;
 el.style.setProperty("height",oneLine+"px","important");
 el.style.setProperty("height",Math.max(oneLine,el.scrollHeight+border+2)+"px","important");
}
function syncArabicCounter(form){
 if(!form)return;
 const textarea=form.elements.arabic,notice=form.querySelector("#wz-arabic-length");
 if(!textarea||!notice)return;
 sizeArabicEditor(textarea);
 const value=String(textarea.value??"");
 if(/^\[\[WZPDF:[a-f0-9]{32}:\d{1,3}:\d{1,2}\]\]$/.test(value)){
  notice.textContent="PDF — اصل صفحات، الفاظ کی حد لاگو نہیں";notice.classList.toggle("is-over-limit",false);textarea.setCustomValidity("");return;
 }
 const count=arabicWordCount(value),maximum=25000,error=arabicLengthError(value);
 notice.textContent="عربی الفاظ: "+count.toLocaleString("en")+" / "+maximum.toLocaleString("en")+(error?" — "+error:"");
 notice.classList.toggle("is-over-limit",Boolean(error));
 textarea.setCustomValidity(error);
}
function arabicWordCount(value){
 const text=String(value??"").trim();
 return text?text.split(/\s+/u).length:0;
}
function arabicLengthError(value){
 if(arabicWordCount(value)>25000)return "عربی عبارت 25,000 الفاظ سے زیادہ نہیں ہو سکتی۔";
 if(new TextEncoder().encode(String(value??"").trim()).length>600000)return "عربی عبارت کا ڈیٹا 600,000 بائٹس سے زیادہ ہے۔";
 return "";
}
function syncForm(){
 const form=$("#wazifa-form");if(!form)return;
 syncArabicCounter(form);
 form.elements.arabic.required=!pdfMark(form.elements.arabic.value);
 const kind=form.elements.kind.value;
 form.querySelectorAll('[data-wz-goal]').forEach(el=>{
   const type=el.dataset.wzGoal;
   el.hidden=kind==="group"||!(kind==="daily"?type==="daily":type==="total");
   el.querySelector("input").required=!el.hidden;
   el.querySelector("input").disabled=el.hidden;
 });
 form.querySelector("[data-wz-auto-goals]").hidden=kind!=="group";
 const annualFields=form.querySelector("[data-wz-annual-dates]");
 annualFields.hidden=kind!=="group";
 for(const input of annualFields.querySelectorAll("input")){input.required=kind==="group";input.disabled=kind!=="group";}
 if(kind==="group"){
  const end=form.elements.annualEndDate,start=form.elements.annualStartDate;
  const period=window.duroodAnnualTargetPeriod?.(currentGroup());
  end.min=start.value;
  const valid=window.duroodHijri?.validEnd(end.value,period);
  end.setCustomValidity(valid?"":"پاکستانی 12 ربیع الاول کی درست تاریخ منتخب کریں۔");
  const note=form.querySelector("#wz-hijri-preview");
  if(note)note.textContent=valid?"12 ربیع الاول: "+end.value+" • 13 ربیع الاول (نیا سال): "+window.duroodHijri.nextDay(end.value):"12 ربیع الاول کی تخمینی تاریخ کے قریب درست دن منتخب کریں۔";
 }else form.elements.annualEndDate.setCustomValidity("");
 const end=form.querySelector("[data-wz-end]");
 const daysField=form.querySelector("[data-wz-days]");
 end.hidden=kind!=="fixed";daysField.hidden=kind!=="fixed";
 const duration=Number(form.elements.durationDays.value),start=form.elements.startDate.value;
 const valid=Number.isSafeInteger(duration)&&duration>=1&&duration<=3650&&dayOk(start);
 const stop=kind==="fixed"&&valid?addDays(start,duration-1):"";
 form.elements.endDate.value=stop;
 end.querySelector("input").required=kind==="fixed";
 daysField.querySelector("input").required=kind==="fixed";
 end.querySelector("input").disabled=kind!=="fixed";
 daysField.querySelector("input").disabled=kind!=="fixed";
 form.querySelectorAll("[data-wz-group]").forEach(el=>el.hidden=kind!=="group");
 syncPhraseEditor(form);
 const goal=Number(form.elements.goal.value||0)+(kind==="fixed"?[...form.querySelectorAll('[name="extraGoal"]')].reduce((n,e)=>n+(Number(e.value)||0),0):0);
 const preview=$("#wz-date-preview");
 if(kind==="fixed"&&valid){
   preview.innerHTML='<div class="wz-plan-tiles">'+
    '<div class="wz-stat"><small>کل دن</small><strong>'+fmt(duration)+'</strong></div>'+
    '<div class="wz-stat"><small>روزانہ مطلوبہ تعداد</small><strong>'+fmt(Math.ceil(goal/duration))+'</strong></div>'+
    '<div class="wz-stat"><small>آغاز</small><strong dir="ltr">'+start+'</strong></div>'+
    '<div class="wz-stat"><small>اختتام</small><strong dir="ltr">'+stop+'</strong></div></div>';
 }else{
   preview.textContent=kind==="fixed"?"آغاز کی درست تاریخ اور 1 سے 3650 تک کل دن درج کریں۔":
    kind==="daily"?"روزانہ وظیفہ شروع ہوگا، آخری تاریخ مقرر نہیں۔":
    kind==="open"?"مجموعی ہدف ہوگا، اختتامی تاریخ مقرر نہیں۔":
    "یہ گروپ وظیفہ تمام ممبرز کو سب سے اوپر نظر آئے گا۔";
 }
}
async function cancelPersonalExtension(id,button){
  const uid=auth.currentUser?.uid;
  const task=state.personal.find(item=>item.id===id);
  if(!uid||!task||Number(task.wNumber)!==1||!hasContinuation(task)||state.busy)return;
  if(wzSync.pending(id)>0){
    setError("پہلے زیرِ التوا پڑھائی محفوظ کریں، پھر ایکسٹینشن منسوخ کریں۔");return;
  }
  if(!window.confirm("W1 کی ایکسٹینشن منسوخ کر کے اصل اختتامی تاریخ اور اصل ہدف بحال کریں؟ ایکسٹینشن کے دوران پڑھی گئی تعداد اور روزانہ ریکارڈ محفوظ رہیں گے۔"))return;
  state.busy=true;button.disabled=true;
  try{
    const ref=doc(db,"memberWazaif",uid,"items",id);
    await runTransaction(db,async tx=>{
      const snap=await tx.get(ref);
      if(auth.currentUser?.uid!==uid||!snap.exists())throw Error("وظیفہ یا اکاؤنٹ تبدیل ہو گیا۔");
      const fresh=snap.data();
      if(Number(fresh.wNumber)!==1||!hasContinuation(fresh))throw Error("W1 کی ایکسٹینشن پہلے ہی تبدیل ہو چکی ہے۔ صفحہ تازہ کریں۔");
      tx.update(ref,{
        continuePeriods:deleteField(),
        continueStartDate:deleteField(),
        continueDailyGoal:deleteField(),
        continueBaseTotal:deleteField(),
        continueGoalHistory:deleteField(),
        updatedAt:serverTimestamp()
      });
    });
    state.error="";
    state.shareNotice="W1 کی ایکسٹینشن منسوخ ہو گئی؛ اصل ہدف اور اختتامی تاریخ بحال ہیں۔ محفوظ شدہ پڑھائی برقرار ہے۔";
    state.mode="list";state.editId=null;render();
  }catch(error){setError("ایکسٹینشن منسوخ نہیں ہو سکی: "+(error.code||error.message));}
  finally{state.busy=false;if(button.isConnected)button.disabled=false;}
}
function openContinuationForm(id,edit=false){
 const task=state.personal.find(item=>item.id===id);
 if(!task||(edit?!continuationPeriods(task).length:!fixedExpired(task)))return;
 state.continueFor=id;state.continueEdit=edit;state.mode="continuation-form";state.error="";
 const root=$("#wazaif-root");if(root)root.innerHTML="";
 render();
}
function openForm(scope,id=null){
 resetPersonalDeleteTap();
 if(scope==="group"&&!owner())return;
 state.formScope=scope;state.editId=id;
 state.mode="form";state.error="";
 const root=$("#wazaif-root");if(root)root.innerHTML="";
 render();
}
function back(){
 resetPersonalDeleteTap();
 if(state.immersive)setWazifaImmersive(false);
 persistDraft();wzSync.schedule(0);
 if(state.tapBusy){state.pendingBack=true;return;}
 state.pendingBack=false;state.mode="list";state.panel=null;state.readerId=null;state.historyDay=null;state.tapQueue=0;state.lastTapAt=0;state.tapMetaQueue=[];state.clockLastTap=null;state.dialFloating=false;state.skipDialClick=false;state.draftDay=null;
 const root=$("#wazaif-root");if(root)root.innerHTML="";
 state.continueFor=null;state.continueEdit=false;
 render();
}
// Text-only correction: do not write count, date, goal, or plan fields.
async function saveArabicOnly(form,button){
 if(state.busy||!form||state.formScope!=="personal"||!state.editId)return;
 const uid=auth.currentUser?.uid,id=state.editId;
 if(!uid)return;
 const arabic=form.elements.arabic.value.trim();
 const extras=[...form.querySelectorAll("[data-wz-extra-row]")].map(row=>row.querySelector("textarea").value.trim());
 if(!arabic||arabicLengthError(arabic)||extras.some(t=>!t||arabicLengthError(t))||
   new TextEncoder().encode(arabic+extras.join("")).length>600000){
   setError("عربی عبارت درست درج کریں؛ مجموعی عربی ڈیٹا 600,000 بائٹس سے زیادہ نہیں ہو سکتا۔");return;
 }
 state.busy=true;button.disabled=true;
 try{
  const ref=doc(db,"memberWazaif",uid,"items",id);
  await runTransaction(db,async tx=>{
   const snap=await tx.get(ref);
   if(auth.currentUser?.uid!==uid||!snap.exists())throw Error("وظیفہ یا اکاؤنٹ تبدیل ہو گیا۔");
   const old=snap.data(),oldExtras=extraPhrases(old);
   if(extras.length!==oldExtras.length)throw Error("عبارت شامل یا حذف کرنے کے لیے عام محفوظ کریں استعمال کریں۔");
   if(pdfMark(arabic)&&(arabic!==old.arabic||extras.length))throw Error("نئی PDF کے لیے عام محفوظ کریں استعمال کریں۔");
   const patch={arabic,updatedAt:serverTimestamp()};
   if(oldExtras.length)patch.extraPhrases=oldExtras.map((p,i)=>({arabic:extras[i],goal:p.goal}));
   tx.update(ref,patch);
  });
  state.shareNotice="عربی عبارت محفوظ ہو گئی؛ سابقہ گنتی اور اہداف برقرار ہیں۔";
  state.error="";state.mode="list";state.editId=null;render();
 }catch(e){setError("عبارت محفوظ نہیں ہو سکی: "+(e.code||e.message));}
 finally{state.busy=false;if(button.isConnected)button.disabled=false;}
}
async function saveForm(form){
 if(state.busy)return;
 const data=new FormData(form);
 const kind=String(data.get("kind")||"");
 if(!["daily","fixed","open","group"].includes(kind))return;
 if(kind==="group"&&!owner())return;
 const title=String(data.get("title")||"").trim(),arabic=String(data.get("arabic")||"").trim();
 const arabicError=arabicLengthError(arabic);
 if(arabicError){setError(arabicError);return;}
 const startDate=String(data.get("startDate")||"");
 const durationDays=Number(data.get("durationDays"));
 const endDate=kind==="fixed"&&Number.isSafeInteger(durationDays)&&durationDays>=1&&durationDays<=3650?
   addDays(startDate,durationDays-1):"";
 const phrases=kind==="group"?[]:[...form.querySelectorAll("[data-wz-extra-row]")].map(row=>({arabic:row.querySelector("textarea").value.trim(),goal:Number(row.querySelector("input").value)}));
 if(phrases.some(p=>!p.arabic||arabicLengthError(p.arabic)||!Number.isSafeInteger(p.goal)||p.goal<1||p.goal>1000000000)||phrases.length>9||new TextEncoder().encode(arabic+phrases.map(p=>p.arabic).join("")).length>600000){setError("تمام عبارتیں اور ہدف درست درج کریں؛ مجموعی عربی ڈیٹا 600,000 بائٹس سے زیادہ نہیں ہو سکتا۔");return;}
 if(phrases.length&&pdfMark(arabic)){setError("متعدد عبارتوں کے لیے پہلی عبارت بھی متن کی صورت میں لکھیں۔");return;}
 const extraGoal=phrases.reduce((n,p)=>n+p.goal,0);
 const goal=Number(data.get("goal"))+extraGoal,dailyGoal=Number(data.get("dailyGoal"))+extraGoal,yearlyGoal=Number(data.get("yearlyGoal")),weeklyGoal=Number(data.get("weeklyGoal")),monthlyGoal=Number(data.get("monthlyGoal"));
 if(!title||!arabic||!dayOk(startDate)||(kind==="fixed"&&(!dayOk(endDate)||endDate<startDate))){
   setError("عنوان، عبارت اور تاریخ درست درج کریں۔");return;
 }
 const valid=n=>Number.isSafeInteger(n)&&n>=1&&n<=1000000000;
 if((kind==="daily"&&!valid(dailyGoal))||(kind==="fixed"||kind==="open")&&!valid(goal)){
   setError("ہدف 1 سے ایک ارب کے درمیان مکمل عدد درج کریں۔");return;
 }
 const common={title,arabic,instructions:String(data.get("instructions")||"").trim(),
  purpose:String(data.get("purpose")||"").trim(),startDate};
 state.busy=true;const button=form.querySelector('[type="submit"]');button.disabled=true;
 let localPdfOnly=false;
 try{
   const attachment=pendingPdf.get(form);
   if(attachment&&attachment.marker===arabic){
    const scope=kind==="group"?"group":"personal",uid=auth.currentUser?.uid;
    if(uid!==attachment.uid)throw Error("اکاؤنٹ تبدیل ہو چکا ہے۔");
    const p=await import("./wazifa-pdf.js?v=6");
    const result=await p.savePdfAttachment(attachment,uid,scope,(n,total)=>pdfStatus(form,"PDF محفوظ ہو رہی ہے: "+n+" / "+total));
    localPdfOnly=result.localOnly;
   }else if(pdfMark(arabic)){
    if((state.formScope==="group")!==(kind==="group"))throw Error("PDF کو نئے وظیفے میں دوبارہ اپلوڈ کریں۔");
    const p=await import("./wazifa-pdf.js?v=6");
    await p.ensurePdfCloud(arabic,auth.currentUser.uid,kind==="group"?"group":"personal");
   }
   if(kind==="group"){
     const prior=currentGroup(),legacy=n=>valid(n)?n:1;
     let annualStartDate=String(data.get("annualStartDate")||""),annualEndDate=String(data.get("annualEndDate")||"");
     const realDate=d=>dayOk(d)&&new Date(d+"T12:00:00Z").toISOString().slice(0,10)===d;
     if(!realDate(annualStartDate)||!realDate(annualEndDate)||annualEndDate<annualStartDate)throw Error("سیشن کی درست آغاز اور اختتامی تاریخ مقرر کریں۔");
     const current=window.duroodAnnualTargetPeriod?.(prior);
     if(!window.duroodHijri?.validEnd(annualEndDate,current)||annualStartDate!==current?.start)throw Error("موجودہ سال کے لیے 12 ربیع الاول کی درست پاکستانی تاریخ مقرر کریں۔");
     if(current.confirmed&&current.start===annualStartDate&&current.end===annualEndDate&&prior.annualStartDate&&prior.annualEndDate){annualStartDate=prior.annualStartDate;annualEndDate=prior.annualEndDate;}
     const value={...common,annualStartDate,annualEndDate,kind:"group",dailyGoal:legacy(prior.dailyGoal),weeklyGoal:legacy(prior.weeklyGoal),monthlyGoal:legacy(prior.monthlyGoal),yearlyGoal:legacy(prior.yearlyGoal),
       active:data.has("active"),countAsDurood:data.has("countAsDurood"),updatedAt:serverTimestamp()};
     const ref=doc(db,"wazaifSettings","group");
     if(state.groupExists)await updateDoc(ref,value);
     else await setDoc(ref,{...value,createdAt:serverTimestamp()});
   }else{
     const config={...common,kind,goal:kind==="daily"?dailyGoal:goal,
       endDate,durationDays:kind==="fixed"?durationDays:0,updatedAt:serverTimestamp()};
     const uid=auth.currentUser.uid;
     const existing=state.editId?state.personal.find(item=>item.id===state.editId):null;
     // W-2 title rename must be handled before generic continuation edits.
     // A completed/continued W-2 can change its title without touching its plan,
     // Arabic text, totals, dates or reading history.
     if(existing&&isWazifaTwo(existing)){
       if(kind!=="fixed"||startDate!==existing.startDate)
         throw Error("W2 کا آغاز اور وظیفے کی قسم تبدیل نہیں ہو سکتی۔");
       const samePlan=endDate===existing.endDate&&durationDays===Number(existing.durationDays||spanDays(existing.startDate,existing.endDate)||1);
       if(hasContinuation(existing)&&!samePlan)
         throw Error("جاری W2 میں صرف نام تبدیل کیا جا سکتا ہے؛ مدت اور سابقہ ریکارڈ محفوظ رہیں گے۔");
       if(!samePlan&&(endDate<existing.endDate||durationDays<Number(existing.durationDays||1)))
         throw Error("W2 میں صرف مدت بڑھائی جا سکتی ہے؛ آغاز اور سابقہ ریکارڈ تبدیل نہیں ہوں گے۔");
       const patch={title,updatedAt:serverTimestamp()};
       if(!samePlan){patch.durationDays=durationDays;patch.endDate=endDate;}
       await updateDoc(doc(db,"memberWazaif",uid,"items",state.editId),patch);
     }else if(kind==="fixed"&&(!existing||Number(existing.wNumber)===2||Number(existing.fixedLayoutVersion)===2))config.fixedLayoutVersion=2;
      if(existing&&!hasContinuation(existing)&&kind===existing.kind){
       const parts=[Number(kind==="daily"?data.get("dailyGoal"):data.get("goal")),...phrases.map(p=>p.goal)];
       const oldParts=[firstPhraseGoal(existing),...extraPhrases(existing).map(p=>p.goal)];
       const scope=String(data.get("goalScope")||"");
       const changed=JSON.stringify(parts)!==JSON.stringify(oldParts);
       const historyCorrection=kind==="daily"&&scope==="start"&&dailyGoalHistoryDiffers(existing,parts);
       if(changed||historyCorrection){
        const effectiveScope=scope||(kind==="daily"?"today":"");
        if(!["today","start"].includes(effectiveScope))throw Error("ہدف کی تبدیلی کے لیے آج سے یا پہلے دن سے منتخب کریں۔");
        config.goalSchedule=scopedGoalSchedule(existing,parts,effectiveScope);
       }
      }
      if(phrases.length||extraPhrases(existing).length)config.extraPhrases=phrases;
      if((phrases.length||extraPhrases(existing).length)&&existing&&hasContinuation(existing))throw Error("جاری شدہ فکس وظیفے کے سابقہ مرحلے کی عبارتیں فی الحال تبدیل نہیں کی جا سکتیں۔");
      if((phrases.length||extraPhrases(existing).length)&&existing&&wzSync.pending(existing.id))throw Error("پہلے سابقہ گنتی محفوظ کریں۔");
      if(existing&&extraPhrases(existing).length){
       const today=readingDay(),saved=existing.kind==="daily"?Number(existing.dailyLedger?.[today]?.count??(existing.day===today?existing.today:0)??0):Number(existing.total||0);
       const old=[{arabic:existing.arabic,goal:firstPhraseGoal(existing)},...extraPhrases(existing)];
       const next=[{arabic,goal:Number(kind==="daily"?data.get("dailyGoal"):data.get("goal"))},...phrases];
       if(saved>0&&(kind!==existing.kind||next.length<old.length))throw Error("محفوظ گنتی کے ساتھ سابقہ عبارت حذف یا وظیفے کی قسم تبدیل نہیں ہو سکتی؛ عبارت اور ہدف کی اصلاح کر سکتے ہیں۔");
      }
     if(existing&&isWazifaTwo(existing)){
       // W2 was saved by the dedicated title/plan handler above; do not run
       // generic edit persistence afterwards.
     }else if(existing&&existing.kind==="fixed"&&kind==="daily"&&(legacyContinuation(existing)||fixedExpired(existing))){
       if(!valid(dailyGoal))throw Error("درست روزانہ ہدف درج کریں۔");
       const already=hasContinuation(existing),start=addDays(existing.endDate,1),today=readingDay();
       const effectiveDay=today<start?start:today;
       const change=already?{continueDailyGoal:dailyGoal,
        continueGoalHistory:{...(existing.continueGoalHistory||{[start]:existing.continueDailyGoal}),[effectiveDay]:dailyGoal},
        updatedAt:serverTimestamp()}:
        {continueStartDate:start,continueDailyGoal:dailyGoal,
         continueBaseTotal:Number(existing.total||0),continueGoalHistory:{[start]:dailyGoal},
         updatedAt:serverTimestamp()};
       await updateDoc(doc(db,"memberWazaif",uid,"items",state.editId),change);
     }else if(existing&&hasContinuation(existing)){
       if(kind!=="fixed"||goal!==existing.goal||startDate!==existing.startDate||
          endDate!==existing.endDate){
         throw Error("جاری وظیفے کے پرانے 41 دن یا ہدف تبدیل نہیں کیے جا سکتے۔");
       }
       await updateDoc(doc(db,"memberWazaif",uid,"items",state.editId),{
         title,arabic,instructions:common.instructions,purpose:common.purpose,updatedAt:serverTimestamp()
       });
     }else if(state.editId)await updateDoc(doc(db,"memberWazaif",uid,"items",state.editId),config);
     else {
       await reconcileLegacySerials();
       const result=await createPersonalWazifaWithSerial(config);
       state.shareNotice="وظیفہ "+wazifaSerial(result)+" محفوظ ہو گیا۔";
     }
   }
   if(localPdfOnly)state.shareNotice="PDF صرف اسی موبائل میں محفوظ ہوئی ہے۔";
   state.error="";state.mode="list";state.editId=null;
   const root=$("#wazaif-root");if(root)root.innerHTML="";
   render();
 }catch(e){setError("محفوظ نہیں ہو سکا: "+(e.code||e.message));}
 finally{state.busy=false;if(button.isConnected)button.disabled=false;}
}
async function saveContinuationForm(form){
 if(state.busy)return;
 const mode=String(new FormData(form).get("nextMode")||"");
 const daily=Number(form.elements.nextDailyGoal.value);
 const fixedGoal=Number(form.elements.nextFixedGoal.value);
 const duration=Number(form.elements.nextDuration.value);
 const startDay=form.elements.nextStart.value;
 const endDay=mode==="fixed"?form.elements.nextEnd.value:"";
 const valid=n=>Number.isSafeInteger(n)&&n>=1&&n<=1000000000;
 if(!["fixed","daily"].includes(mode)||
    (mode==="daily"&&!valid(daily))||
    (mode==="fixed"&&(!valid(fixedGoal)||!Number.isSafeInteger(duration)||duration<1||duration>3650||
      !dayOk(endDay)||spanDays(startDay,endDay)!==duration))||!dayOk(startDay)){
   setError("نیا ہدف اور مدت درست درج کریں۔");return;
 }
 const uid=auth.currentUser?.uid,id=state.continueFor;
 if(!uid||!id){setError("دوبارہ لاگ اِن کریں۔");return;}
 state.busy=true;const button=form.querySelector('[type="submit"]');
 if(button)button.disabled=true;
 try{
   await runTransaction(db,async tx=>{
     const ref=doc(db,"memberWazaif",uid,"items",id);
     const snap=await tx.get(ref);
     if(!snap.exists())throw Error("وظیفہ موجود نہیں۔");
     const current=snap.data(),previousEnd=lastPlanEnd(current);
     const edit=form.dataset.editPeriod==="1",old=continuationPeriods(current);
     if(current.kind!=="fixed"||legacyContinuation(current))
       throw Error("یہ مرحلہ تبدیل نہیں کیا جا سکتا۔");
     if(edit){
       const latest=old.at(-1);
       if(!latest||JSON.stringify(latest)!==form.dataset.periodSignature||
          latest.mode!==mode)
         throw Error("مرحلے میں دوسری جگہ تبدیلی ہوئی ہے۔ سیٹنگ دوبارہ کھولیں۔");
       const lastFixedEnd=old.length>1?old[old.length-2].endDate:current.endDate;
       if(!dayOk(lastFixedEnd)||startDay<=lastFixedEnd)
         throw Error("نئی تاریخ پچھلے مرحلے کی اختتامی تاریخ کے بعد ہونی چاہیے۔");
       const newPeriod={...latest,startDate:startDay,
         endDate:mode==="fixed"?endDay:"",
         durationDays:mode==="fixed"?duration:0,
         goal:mode==="fixed"?fixedGoal:daily};
       // A corrected date must never push an already saved recitation outside
       // its period. This checks all dated rows in the transaction snapshot.
       const ledger=current.dailyLedger||{};
       for(const [date,entry] of Object.entries(ledger)){
         if(Number(entry?.count||0)<=0||date<latest.startDate||
             (latest.mode==="fixed"&&date>latest.endDate))continue;
         if(date<newPeriod.startDate||
            (newPeriod.mode==="fixed"&&date>newPeriod.endDate))
           throw Error("اس تاریخ کی پڑھی ہوئی گنتی محفوظ ہے ("+date+")؛ اسے نئی مدت سے باہر نہیں کر سکتے۔");
       }
       const nextGoal=mode==="daily"?daily:fixedGoal,oldGoal=goalVersion(current,readingDay(),latest.startDate)?.goal??latest.goal;
       if(nextGoal!==oldGoal){
        const scope=String(new FormData(form).get("goalScope")||"");
        if(!["today","start"].includes(scope))throw Error("آج سے یا پہلے دن سے منتخب کریں۔");
        if(startDay!==latest.startDate||endDay!==latest.endDate)throw Error("ہدف اور مدت کی تبدیلی الگ الگ محفوظ کریں۔");
        tx.update(ref,{goalSchedule:scopedGoalSchedule(current,[nextGoal],scope,readingDay(),latest.startDate,latest.mode,latest.endDate),updatedAt:serverTimestamp()});
       }else if(JSON.stringify(newPeriod)!==JSON.stringify(latest)){
         if(startDay!==latest.startDate&&Object.values(current.goalSchedule||{}).some(v=>v.phase===latest.startDate))throw Error("ہدف کی تاریخی تبدیلی کے بعد اس مرحلے کی آغاز تاریخ تبدیل نہیں ہو سکتی۔");
         tx.update(ref,{continuePeriods:[...old.slice(0,-1),newPeriod],updatedAt:serverTimestamp()});
       }
     }else{
       if(!fixedExpired(current)||previousEnd!==form.dataset.previousEnd)
         throw Error("اس وظیفے کا مرحلہ دوسری جگہ تبدیل ہو گیا۔ دوبارہ کھولیں۔");
       if(old.length>=50)throw Error("اس وظیفے میں مزید مرحلے شامل نہیں ہو سکتے۔");
       const start=addDays(previousEnd,1);
       const period={mode,startDate:start,
         endDate:mode==="fixed"?addDays(start,duration-1):"",
         durationDays:mode==="fixed"?duration:0,
         goal:mode==="fixed"?fixedGoal:daily};
       tx.update(ref,{continuePeriods:[...old,period],updatedAt:serverTimestamp()});
     }
   });
   state.continueFor=null;state.continueEdit=false;state.error="";
   state.shareNotice=form.dataset.editPeriod==="1"?"موجودہ ہدف اور تاریخ درست ہوگئے؛ پرانی گنتی محفوظ ہے۔":"اگلے مرحلے کا ہدف محفوظ ہوگیا؛ پچھلا ریکارڈ محفوظ ہے۔";
   state.mode="list";
   const root=$("#wazaif-root");if(root)root.innerHTML="";
   render();
 }catch(error){setError("محفوظ نہیں ہو سکا: "+(error.code||error.message));}
 finally{state.busy=false;if(button?.isConnected)button.disabled=false;}
}
function draftStorageKey(){
 const id=state.mode==="group-reader"?"_group_":state.readerId;
 return auth.currentUser&&id?"durood-wazifa-draft-v2-"+auth.currentUser.uid+"-"+id:null;
}
function lastTapDurationText(ms){
 return Number.isFinite(ms)&&ms>0?(Math.round(ms/100)/10).toFixed(1):"—";
}
function elapsedTime(){
 return Math.max(0,Math.floor(state.clockMs+(state.clockStart===null?0:performance.now()-state.clockStart)));
}
function persistDraft(){
 const key=draftStorageKey();if(!key)return;
 try{
  if(state.tapQueue>0)localStorage.setItem(key,JSON.stringify({
   day:state.draftDay,count:state.tapQueue,ms:elapsedTime(),clockTapCount:state.clockTapCount,lastTapAt:state.lastTapAt}));
  else localStorage.removeItem(key);
 }catch{}
}
function restoreDraft(){
 state.tapQueue=0;state.tapMetaQueue=[];
 const taskId=state.mode==="group-reader"?"_group_":state.readerId;
 const key=draftStorageKey();if(!key)return;
 try{
  const draft=JSON.parse(localStorage.getItem(key)||"null");
  const task=state.personal.find(w=>w.id===state.readerId);
  if(draft&&dayOk(draft.day)&&(state.mode==="group-reader"||(task&&draft.day>=task.startDate&&draft.day<=readingDay()))&&
    Number.isSafeInteger(draft.count)&&draft.count>0&&draft.count<=1000000){
   state.draftDay=draft.day;state.tapQueue=draft.count;
   state.clockMs=Math.min(86400000,Math.max(0,Number(draft.ms)||0));
   state.clockTapCount=Math.max(0,Math.floor(Number(draft.clockTapCount??draft.count)||0));
   state.lastTapAt=Math.max(0,Number(draft.lastTapAt)||Date.now());
   const marker=key+"-v3-imported";
   if(!localStorage.getItem(marker)){
    let remaining=wzSync.pending(taskId)?0:draft.count;
    while(remaining>0){
     const n=Math.min(1000,remaining);
     if(!wzSync.enqueue({taskId,day:draft.day,
       count:n,source:draft.day===readingDay()?"tasbih":"manual",durationMs:0,
       intervals:draft.day===readingDay()?n:0}))break;
     remaining-=n;
    }
    if(remaining===0)localStorage.setItem(marker,"1");
   }
  }
 }catch{}
 state.tapQueue=wzSync.pending(taskId);
 if(state.mode==="personal-reader"&&canEnterDay(state.personal.find(w=>w.id===state.readerId),readingDay()))state.draftDay=readingDay();
 else if(state.mode==="personal-reader"&&state.tapQueue&&!wzSync.pending(taskId,state.draftDay))state.draftDay=Object.keys(wzSync.byDay(taskId)).sort()[0]||readingDay();
}
function startClock(){
 state.clockStart=null;state.clockLastTap=null;state.clockMs=0;state.clockTapCount=0;state.clockIntervals=0;state.tapGapMs=0;state.tapGapTotalMs=0;
 state.tapQueue=0;state.lastTapAt=0;state.tapMetaQueue=[];state.draftDay=readingDay();
}
function rollPersonalReadingDay(){
 const today=readingDay(),previous=state.seenDay;
 if(previous===today)return;
 state.seenDay=today;
 if(state.mode==="personal-reader"&&(!state.draftDay||state.draftDay===previous)){
  const task=state.personal.find(item=>item.id===state.readerId);
  // Do not select a date after a fixed plan ends, or within a continuation gap.
  const day=canEnterDay(task,today)?today:canEnterDay(task,state.draftDay)?state.draftDay:
    adjacentWazifaDay(task,today,-1)||task?.startDate||today;
  state.draftDay=day;state.clockLastTap=null;state.clockIntervals=0;state.tapGapMs=0;state.tapGapTotalMs=0;
  const picker=$("#wz-save-date");if(picker)picker.value=day;
  const selected=$("#wz-selected-date");if(selected)selected.textContent=displayRecordDate(day);
  refreshHeroReader();
 }else if(state.mode==="list"){
  render();
 }
}
function tap(){
 rollPersonalReadingDay();
 if(state.skipDialClick){state.skipDialClick=false;return;}
 if(state.busy||state.tapBusy||!auth.currentUser||!["group-reader","personal-reader"].includes(state.mode))return;
 if(state.mode==="group-reader"&&window.duroodEnsureMemberDailyGoal?.()===false)return;
 if(state.mode==="personal-reader"){
  const task=state.personal.find(item=>item.id===state.readerId);
  if(!canEnterDay(task,state.draftDay||readingDay())){
   setError("منتخب تاریخ وظیفے کی مدت میں نہیں ہے۔");return;
  }
 }
 const sequenceTask=state.mode==="personal-reader"?state.personal.find(item=>item.id===state.readerId):null;
 const beforeSequence=sequenceState(sequenceTask);
 if(beforeSequence&&(beforeSequence.done||wzSync.status().busy))return;
 const pressedAt=performance.now();
 // Only suppress events closer than 50 ms; no minimum touch/hold duration.
 if(state.clockLastTap!==null&&pressedAt-state.clockLastTap<50)return false;
 const gap=state.clockLastTap===null?0:pressedAt-state.clockLastTap;
 const today=state.mode==="group-reader"?groupReadingDay():readingDay();
 const day=state.mode==="group-reader"?today:state.draftDay||today,isToday=day===today;
 const durationMs=isToday&&state.clockLastTap!==null?
  Math.min(86400000,Math.max(0,Math.round(pressedAt-state.clockLastTap))):0;
 if(!wzSync.enqueue({taskId:state.mode==="group-reader"?"_group_":state.readerId,
   day,source:isToday?"tasbih":"manual",count:1,
   durationMs,intervals:isToday?1:0})){
  setError("فون کی اسٹوریج میں محفوظ نہیں ہو سکا؛ گنتی نہیں بڑھائی گئی۔");return;
 }
 // Start the live session on the first successfully recorded tap.
 if(state.clockStart===null)state.clockStart=pressedAt;
 state.clockTapCount++;
 // Keep the separate one-tap duration based on completed tap intervals.
 state.tapGapMs=gap;
 if(gap>0){state.tapGapTotalMs+=gap;state.clockIntervals++;}
 state.clockLastTap=pressedAt;
 state.tapQueue=wzSync.pending(state.mode==="group-reader"?"_group_":state.readerId);state.lastTapAt=Date.now();
 // Trigger the motor on the confirmed tap, before rendering or sound.
 // Even a very brief touch is sufficient; there is no minimum press duration.
 lastTapMotorOutcome="off";
 try{lastTapMotorOutcome=requestTapMotor();}catch{}
 try{playWazifaFeedback();}catch{}
 const afterSequence=sequenceState(sequenceTask);
 if(beforeSequence&&afterSequence&&(afterSequence.index!==beforeSequence.index||afterSequence.done&&!beforeSequence.done)){
  for(const delay of [180,360])setTimeout(()=>{try{requestTapMotor();playWazifaFeedback();}catch{}},delay);
 }
 try{const k=draftStorageKey();if(k)localStorage.setItem(k+"-v3-imported","1");}catch{}
 persistDraft();
 const el=$("#wz-dial-number");setWzText(el,fmt(afterSequence?afterSequence.count:wzSync.pending(state.mode==="group-reader"?"_group_":state.readerId,day)));
 if(afterSequence&&(afterSequence.index!==beforeSequence?.index||afterSequence.done!==beforeSequence?.done))scheduleHeroReaderRefresh();
 const dial=$("#wz-dial");
 if(dial){
  const cycle=state.tapQueue%100||100;
  dial.style.setProperty("--wz-ring",cycle+"%");
  const ringCircle=dial.querySelector?.(".wz-dial-ring-fill");
  if(ringCircle)ringCircle.setAttribute("stroke-dashoffset",String(100-cycle));
 }
 const unsaved=$("#wz-unsaved");setWzText(unsaved,fmt(state.tapQueue));
 const save=$('[data-wazifa-action="save-taps"]');if(save)save.disabled=false;
 // The 125ms clock tick updates pace independently of the pointer handler.
 return true;
}
async function drain(){
 if(state.tapBusy)return;
 const personal=state.mode==="personal-reader";
 const id=personal?state.readerId:"_group_",uid=auth.currentUser?.uid;
 if(!id||!uid||!wzSync.pending(id))return;
 const before=wzSync.pending(id);
 const sameReader=()=>auth.currentUser?.uid===uid&&state.profile?.uid===uid&&
  state.mode===(personal?"personal-reader":"group-reader")&&(!personal||state.readerId===id);
 // Paint the final accepted tap before freezing the live personal totals for Save.
 if(personal)try{refreshHeroReader();}catch{}
 state.tapBusy=true;
 const save=$('[data-wazifa-action="save-taps"]');if(save)save.disabled=true;
 try{
  try{updateWzSyncStatus();}catch{}
  await wzSync.flush(id);
  if(!sameReader())return;
  state.tapQueue=wzSync.pending(id);
  let verified=false;
  if(personal&&state.tapQueue<before){
   // The write is already acknowledged. Read back the authoritative total and dated ledger
   // so removing pending taps never leaves old numbers onscreen after a successful save.
   try{
    const fresh=await getDocFromServer(doc(db,"memberWazaif",uid,"items",id));
    if(!sameReader())return;
    if(fresh.exists()){
     const latest={id:fresh.id,...fresh.data()};
     const current=state.personal.find(item=>item.id===id);
     const newer=(a,b)=>(a?.seconds??0)>(b?.seconds??0)||
       ((a?.seconds??0)===(b?.seconds??0)&&(a?.nanoseconds??0)>(b?.nanoseconds??0));
     if(!newer(current?.updatedAt,latest.updatedAt))
      state.personal=state.personal.map(item=>item.id===id?latest:item);
     const history=$("#wz-record-history");if(history)delete history.dataset.wzRenderStamp;
     verified=true;
    }
   }catch(error){console.warn("Tasbih saved; ledger refresh pending",error?.code||error?.message);}
  }
  if(!sameReader())return;
  if(!state.tapQueue&&!wzSync.status().error){
   state.error="";resetWzSession();
   const note=$("#wz-session-note");
   if(note)note.textContent=personal&&!verified?"گنتی Firebase میں محفوظ ہو گئی؛ تازہ ریکارڈ لوڈ ہو رہا ہے۔":"گنتی Firebase میں محفوظ ہو گئی۔";
  }else persistDraft();
 }catch(error){if(sameReader()){setError(error);persistDraft();}}
 finally{
  if(sameReader()){
   state.tapBusy=false;
   const remaining=wzSync.pending(id);state.tapQueue=remaining;
   const button=$('[data-wazifa-action="save-taps"]');if(button)button.disabled=!remaining;
   const dial=$("#wz-dial-number"),unsaved=$("#wz-unsaved");if(dial)dial.textContent=fmt(remaining);if(unsaved)unsaved.textContent=fmt(remaining);
   updateWzSyncStatus();
   try{refreshHeroReader();}catch(error){console.debug("Saved count redraw",error);}
   if(state.pendingBack)back();
  }else if(auth.currentUser?.uid===uid&&state.profile?.uid===uid){state.tapBusy=false;}
 }
}
function tick(){
 if(!["personal-reader","group-reader"].includes(state.mode)||document.hidden)return;
 const value=elapsedTime();
 const clock=$("#wz-clock");
 setWzText(clock,compactTasbihClock(value));
 const tapDuration=$("#wz-last-tap-duration");
 setWzText(tapDuration,lastTapDurationText(state.tapGapMs));
 // Live session pace starts with the first tap and updates between taps.
 // Keep it independent of pending/server-confirmed counts and the last-tap timer.
 const seconds=state.clockTapCount>0&&value>0?value/(1000*state.clockTapCount):0;
 const pace=n=>Number.isFinite(n)&&n>0?n.toLocaleString("en",{minimumFractionDigits:1,maximumFractionDigits:1}):"—";
 const perZikr=seconds>0?pace(seconds):"—";
 const perMinute=seconds>0?pace(60/seconds):"—";
 const perHour=seconds>0?(3600/seconds).toLocaleString("en",{maximumFractionDigits:0}):"—";
 for(const [id,text] of [["#wz-speed-sec",perZikr],["#wz-speed-min",perMinute],["#wz-speed-hour",perHour]]){
  const node=$(id);setWzText(node,text);
 }
 checkWzIdle();
 if(state.seenGroupDay!==groupReadingDay()){
  state.seenGroupDay=groupReadingDay();
  if(state.mode==="group-reader"){state.draftDay=groupReadingDay();refreshHeroReader();}
 }
 rollPersonalReadingDay();
}
setInterval(tick,125);
let longHoldTimer=null;
let activeFeedbackPress=null,handledFeedbackClick=null,pendingMotorClick=false;
const dialMoveTolerance=10;
function feedbackPressAction(target){
 const button=target?.closest?.('#wz-dial[data-wazifa-action="tap"]');
 return button&&!button.disabled?button:null;
}
function cancelDialGesture(){
 clearTimeout(longHoldTimer);
 if(activeFeedbackPress)activeFeedbackPress.cancelled=true;
}
document.addEventListener("pointerdown",event=>{
 const button=feedbackPressAction(event.target);
 if(!button||event.button>0||event.isPrimary===false)return;
 clearTimeout(longHoldTimer);
 state.skipDialClick=false;
 handledFeedbackClick="tap";pendingMotorClick=false;
 const press={id:event.pointerId,button,x:event.clientX,y:event.clientY,cancelled:false};
 activeFeedbackPress=press;
 // Do not count until a genuine tap is completed; scrolling starts with pointerdown too.
 longHoldTimer=setTimeout(()=>{
  if(activeFeedbackPress!==press||press.cancelled||!button.isConnected)return;
  press.cancelled=true;
  state.dialFloating=!state.dialFloating;
  button.classList.toggle("is-floating",state.dialFloating);
 },5000);
},true);
document.addEventListener("pointermove",event=>{
 const press=activeFeedbackPress;
 if(!press||press.id!==event.pointerId)return;
 if(Math.hypot(event.clientX-press.x,event.clientY-press.y)>dialMoveTolerance)cancelDialGesture();
},true);
document.addEventListener("pointerup",event=>{
 const press=activeFeedbackPress;
 if(!press||press.id!==event.pointerId)return;
 clearTimeout(longHoldTimer);activeFeedbackPress=null;
 if(press.cancelled||!press.button.isConnected||
    Math.hypot(event.clientX-press.x,event.clientY-press.y)>dialMoveTolerance)return;
 const hit=document.elementFromPoint(event.clientX,event.clientY);
 if(!hit||!press.button.contains(hit))return;
 // A confirmed stationary touch counts exactly once and vibrates immediately on release.
 const counted=tap();pendingMotorClick=counted===true&&lastTapMotorOutcome==="web-pending";
},true);
document.addEventListener("pointercancel",event=>{
 if(activeFeedbackPress?.id===event.pointerId){cancelDialGesture();activeFeedbackPress=null;}
},true);
document.addEventListener("scroll",cancelDialGesture,{capture:true,passive:true});
document.addEventListener("contextmenu",event=>{
 if(feedbackPressAction(event.target)){cancelDialGesture();event.preventDefault();}
},true);
function consumeFeedbackClick(event,action){
 if(handledFeedbackClick===action&&(event.detail!==0||["touch","pen","mouse"].includes(event.pointerType))){
  handledFeedbackClick=null;
  if(pendingMotorClick){pendingMotorClick=false;try{showTapMotorDiagnostic(requestTapMotor());}catch{}}
  return true;
 }
 handledFeedbackClick=null;pendingMotorClick=false;return false;
}

document.addEventListener("visibilitychange",()=>{
 if(document.hidden)resetPersonalDeleteTap();
 if(!document.hidden){checkWzIdle();wzSync.schedule(0);}
 if(document.hidden&&state.clockStart!==null){
   state.clockMs=elapsedTime();state.clockStart=null;state.clockLastTap=null;persistDraft();
 }
 if(document.hidden)wzSync.schedule(0);
});
window.addEventListener("pagehide",()=>{resetPersonalDeleteTap();persistDraft();wzSync.schedule(0);});
setInterval(checkWzIdle,20000);
// Dated records open only on the third tap of their own edit button.
function advanceHistoryEditTap(tracker,day,now){
 if(tracker.day!==day||now-tracker.last>2200||now<tracker.last){
  tracker.day=day;tracker.count=0;
 }
 tracker.count+=1;tracker.last=now;
 if(tracker.count<3)return false;
 tracker.day="";tracker.count=0;tracker.last=0;return true;
}
// A manual edit is one durable operation, even if Firestore acknowledges
// the transaction after the phone refreshes or loses its connection.
const manualOperations=new Map();
function manualOperationKey(taskId,day){
 const uid=auth.currentUser?.uid;
 if(!uid)throw Error("لاگ اِن ضروری ہے۔");
 return "durood-wz-manual-operation-v1-"+uid+"-"+taskId+"-"+day;
}
function readManualOperation(key){
 if(manualOperations.has(key))return manualOperations.get(key);
 try{
   const raw=localStorage.getItem(key);
   if(!raw)return null;
   const value=JSON.parse(raw);
   if(!/^[a-f0-9]{32}$/.test(value.token)||!Number.isSafeInteger(value.amount)||
      value.amount===0||!Number.isSafeInteger(value.saved)||value.saved<0||
      value.saved>Math.abs(value.amount))return null;
   manualOperations.set(key,value);return value;
 }catch{return null;}
}
function storeManualOperation(key,value){
 // Refuse a new save if the durable retry token cannot be stored.
 localStorage.setItem(key,JSON.stringify(value));
 manualOperations.set(key,value);
}
function removeManualOperation(key){
 localStorage.removeItem(key);manualOperations.delete(key);
}
function newManualToken(){
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
function manualAdditionSource(day,amount,today=readingDay()){
 return amount>0&&day===today?"tasbih":"manual";
}
function validManualAmount(raw,amount,operation,removalCapacity){
 return /^[-+]?\d+$/.test(raw)&&Number.isSafeInteger(amount)&&amount>=1&&amount<=1000000000&&
   (operation==="add"||(operation==="remove"&&amount<=removalCapacity));
}
function manualReceipt(token,step){
 return token.slice(0,24)+step.toString(16).padStart(8,"0");
}
// Reconcile completed receipts against the authoritative record, never
// permanently lock a date because its local count is stale.
async function refreshManualEditForm(task,day,form){
 const uid=auth.currentUser?.uid,modal=$("#wz-edit-dialog");
 if(!uid||!modal||!form||form.dataset.loading==="1")return;
 const submit=form.querySelector('[type="submit"]'),feedback=form.querySelector("#wz-edit-error");
 if(submit)submit.disabled=true;
 form.dataset.ready="0";form.dataset.loading="1";
 if(feedback){feedback.hidden=false;feedback.textContent="تازہ ریکارڈ حاصل کیا جا رہا ہے…";}
 try{
  const fresh=await getDocFromServer(doc(db,"memberWazaif",uid,"items",task.id));
  if(auth.currentUser?.uid!==uid||state.readerId!==task.id||
     state.historyDay!==day||!modal.open||modal.querySelector("form")!==form)return;
  if(!fresh.exists())throw Error("وظیفہ موجود نہیں ہے۔");
  const latest={id:fresh.id,...fresh.data()};
  state.personal=state.personal.map(item=>item.id===task.id?latest:item);
  const key=manualOperationKey(task.id,day),prior=readManualOperation(key);
  if(prior?.status==="complete")removeManualOperation(key);
  modal.innerHTML=historyEditMarkup(latest,day);
  const next=modal.querySelector("form");
  next.dataset.ready="1";
  if(prior?.status==="pending"){
   const input=next.querySelector('[name="amount"]');
   if(input)input.value=String(prior.amount);
   const note=next.querySelector("#wz-edit-error");
   if(note){note.hidden=false;note.textContent="پچھلی نامکمل درخواست فون میں محفوظ ہے؛ اسی تعداد کو دوبارہ بھیجا جا رہا ہے۔";}
   // Replay only an existing, user-submitted operation with its original receipt.
   // No new count is generated from the UI or an assumed amount.
   if(navigator.onLine!==false&&input&&next.querySelector('[type="submit"]')){
     setTimeout(()=>{if(next.isConnected&&modal.open&&auth.currentUser?.uid===uid&&state.readerId===task.id&&state.historyDay===day&&!state.busy&&!state.tapBusy&&input.value===String(prior.amount))next.requestSubmit();},250);
   }
  }
  refreshHeroReader();
 }catch(error){
  if(!form.isConnected)return;
  if(feedback){feedback.hidden=false;feedback.textContent="تازہ ریکارڈ نہیں ملا۔ انٹرنیٹ چیک کرکے دوبارہ کوشش کریں۔";}
  if(submit){submit.disabled=false;submit.textContent="ریکارڈ تازہ کریں";submit.formNoValidate=true;}
 }finally{form.dataset.loading="0";}
}
function isManualBackdropClick(event,modal){
 if(!modal?.open||event.target!==modal)return false;
 const r=modal.getBoundingClientRect();
 return event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom;
}
function closeManualEdit(modal){
 if(!modal?.open)return;
 state.historyDay=null;
 if(typeof modal.close==="function")modal.close();else modal.removeAttribute("open");
}
document.addEventListener("close",event=>{if(event.target?.id==="wz-edit-dialog")state.historyDay=null;},true);
// Deletion requires five deliberate consecutive taps on the same personal task.
const PERSONAL_DELETE_TAPS=5,PERSONAL_DELETE_GAP_MS=5000;
const personalDeleteTap={uid:"",id:"",count:0,last:0,button:null,timer:null};
function paintPersonalDeleteTap(button,count){
 const output=button?.querySelector("[data-wz-delete-count]");
 if(output)output.textContent=count+"/"+PERSONAL_DELETE_TAPS;
 button?.classList.toggle("is-armed",count>0);
}
function resetPersonalDeleteTap(){
 if(personalDeleteTap.timer!==null)clearTimeout(personalDeleteTap.timer);
 paintPersonalDeleteTap(personalDeleteTap.button,0);
 Object.assign(personalDeleteTap,{uid:"",id:"",count:0,last:0,button:null,timer:null});
}
function personalDeleteAllowed(uid,id,button){
 return !!uid&&auth.currentUser?.uid===uid&&state.profile?.uid===uid&&state.mode==="form"&&state.formScope==="personal"&&state.editId===id&&button?.isConnected&&!button.disabled&&!state.busy&&!state.tapBusy;
}
async function handlePersonalDeleteTap(button,id){
 const uid=auth.currentUser?.uid;
 if(!personalDeleteAllowed(uid,id,button)){resetPersonalDeleteTap();return;}
 if(wzSync.pending(id)){resetPersonalDeleteTap();setError("پہلے فون میں محفوظ گنتی Firebase پر منتقل کریں؛ وظیفہ ابھی حذف نہیں ہو سکتا۔");return;}
 const now=Date.now();
 if(personalDeleteTap.button!==button||personalDeleteTap.uid!==uid||personalDeleteTap.id!==id||now<personalDeleteTap.last||now-personalDeleteTap.last>=PERSONAL_DELETE_GAP_MS)resetPersonalDeleteTap();
 if(personalDeleteTap.timer!==null)clearTimeout(personalDeleteTap.timer);
 Object.assign(personalDeleteTap,{uid,id,button,last:now,timer:null,count:personalDeleteTap.count+1});
 paintPersonalDeleteTap(button,personalDeleteTap.count);
 if(personalDeleteTap.count<PERSONAL_DELETE_TAPS){personalDeleteTap.timer=setTimeout(resetPersonalDeleteTap,PERSONAL_DELETE_GAP_MS);return;}
 const confirmed=window.confirm("یہ ذاتی وظیفہ حذف کریں؟ اس کا ذاتی ریکارڈ بھی ختم ہوگا۔");
 resetPersonalDeleteTap();
 if(!confirmed||!personalDeleteAllowed(uid,id,button))return;
 if(wzSync.pending(id)){setError("پہلے فون میں محفوظ گنتی Firebase پر منتقل کریں؛ وظیفہ ابھی حذف نہیں ہو سکتا۔");return;}
 state.busy=true;button.disabled=true;
 try{
  await deleteDoc(doc(db,"memberWazaif",uid,"items",id));
  if(auth.currentUser?.uid===uid&&state.profile?.uid===uid&&state.mode==="form"&&state.editId===id)back();
 }catch(error){if(auth.currentUser?.uid===uid&&state.profile?.uid===uid)setError(error);}
 finally{state.busy=false;if(button.isConnected)button.disabled=false;}
}
document.addEventListener("keydown",event=>{
 if(event.repeat&&["Enter"," "].includes(event.key)&&event.target?.closest?.('[data-wazifa-action="delete-personal"]')){event.preventDefault();event.stopImmediatePropagation();}
},true);
const historyEditTap={day:"",count:0,last:0};
document.addEventListener("click",event=>{
 if(!event.target?.closest?.('[data-wazifa-action="delete-personal"]')&&personalDeleteTap.count)resetPersonalDeleteTap();
 const editModal=$("#wz-edit-dialog");
 if(isManualBackdropClick(event,editModal)){
  event.preventDefault();event.stopImmediatePropagation();
  if(!state.busy)closeManualEdit(editModal);
  return;
 }
 const button=event.target.closest("[data-wazifa-action]");
 if(!button)return;
 const action=button.dataset.wazifaAction,id=button.dataset.wazifaId;
 event.preventDefault();event.stopImmediatePropagation();
 if(action==="add-phrase"||action==="remove-phrase"){
  const form=button.closest("#wazifa-form");if(!form)return;
  const rows=form.querySelector("#wz-extra-rows");if(!rows)return;
  if(action==="add-phrase"&&rows.children.length<9){rows.insertAdjacentHTML("beforeend",phraseEditorRow({},rows.children.length));syncForm();rows.lastElementChild.querySelector("textarea").focus();}
  if(action==="remove-phrase"){button.closest("[data-wz-extra-row]")?.remove();syncForm();}
  return;
 }
 if(action==="pdf-view"){void showSavedPdf(button.closest("[data-wz-pdf-marker]"));return;}
 if(action==="pdf-remove"){
  const form=button.closest("#wazifa-form");if(!form||!window.confirm("PDF ہٹا کر عربی عبارت لکھیں؟"))return;
  const previous=pendingPdf.get(form)?.previous;pendingPdf.delete(form);form.elements.arabic.value=previous&&!pdfMark(previous)?previous:"";form.querySelector("#wz-arabic-label").hidden=false;form.elements.arabic.required=true;form.querySelector("#wz-pdf-editor-preview").innerHTML="";button.hidden=true;syncArabicCounter(form);pdfStatus(form,"");return;
 }
 if(action==="pdf-upload"){
  const form=button.closest("#wazifa-form");if(!form)return;
  form.querySelector("#wz-pdf-file").click();return;
 }
 if(action==="toggle-arabic-scroll"){
  const passage=button.nextElementSibling;
  if(!passage?.classList.contains("wz-arabic-scroll"))return;
  const enabled=passage.classList.toggle("is-scroll-enabled");
  button.setAttribute("aria-pressed",String(enabled));
  button.textContent=enabled?"اسکرول بند کریں":"↕ عربی اسکرول کھولیں";
  passage.setAttribute("aria-label",enabled?
   "عربی عبارت: اوپر نیچے سوائپ کرکے مکمل پڑھیں":
   "عربی اسکرول کھولنے کے لیے اوپر والا بٹن دبائیں");
  return;
 }
 if(action==="ticker-toggle-pause"){
  wzArabicPaused=!wzArabicPaused;applyArabicTickerPause();return;
 }
 if(["ticker-speed-up","ticker-speed-down","ticker-font-up","ticker-font-down"].includes(action)){
  const delta=action.endsWith("-up")?1:-1;
  if(action.startsWith("ticker-speed"))wzArabicSpeed=Math.max(10,Math.min(400,wzArabicSpeed+5*delta));
  else wzArabicFont=Math.max(16,Math.min(40,wzArabicFont+2*delta));
  try{localStorage.setItem("durood-wz-marquee-speed-v3",String(wzArabicSpeed));localStorage.setItem("durood-wz-marquee-font",String(wzArabicFont));}catch{}
  syncArabicTicker();return;
 }
 if(["sound-up","sound-down"].includes(action)){
  const key="soundLevel";
  state[key]=Math.min(20,Math.max(0,state[key]+(action.endsWith("-up")?1:-1)));
  try{localStorage.setItem("durood-wz-sound-level20",String(state[key]));}catch{}
  const output=$("#wz-sound-level");if(output)output.textContent=String(state[key]);
  if(state.soundEnabled)playWazifaFeedback();
  return;
 }
 if(action==="vibration-up"||action==="vibration-down"){
  state.motorStrength=normalizeMotorStrength(state.motorStrength+(action==="vibration-up"?1:-1));
  saveTapMotorSettings();
  return;
 }
 if(action==="toggle-vibration"){
  state.motorEnabled=!state.motorEnabled;
  if(state.motorEnabled&&state.motorStrength===0)state.motorStrength=20;
  saveTapMotorSettings();
  return;
 }
 if(action==="toggle-sound"){
  state.soundEnabled=!state.soundEnabled;
  if(state.soundEnabled&&state.soundLevel===0)state.soundLevel=20;
  try{
   localStorage.setItem("durood-wz-sound",state.soundEnabled?"1":"0");
   localStorage.setItem("durood-wz-sound-level20",String(state.soundLevel));
  }catch{}
  button.setAttribute("aria-pressed",String(state.soundEnabled));
  button.textContent=state.soundEnabled?"ساؤنڈ ON":"ساؤنڈ OFF";
  const output=$("#wz-sound-level");if(output)output.textContent=String(state.soundLevel);
  if(state.soundEnabled)playWazifaFeedback();
  return;
 }
 if(action==="toggle-fullscreen"){
  // Works in the existing Android WebView even when native fullscreen is unsupported.
  setWazifaImmersive(!state.immersive);
  return;
 }
 if(action==="day-prev"||action==="day-next"){
  if(state.mode!=="personal-reader")return;
  const selected=state.draftDay||readingDay();
  const task=state.personal.find(item=>item.id===state.readerId);
  const target=adjacentWazifaDay(task,selected,action==="day-next"?1:-1);
  if(target)changeWazifaDay(target);
  return;
 }
 if(action==="save-arabic-only"){void saveArabicOnly($("#wazifa-form"),button);return;}
 if(action==="new")return openForm("personal");
 if(action==="share-personal"&&id){
   state.shareFor=state.shareFor===id?null:id;state.shareNotice="";render();return;
 }
 if(action==="send-personal"&&id){
   const input=$("#wz-share-target"),target=input?.value?.trim();
   if(!validMemberSerial(target)){setError("درست ممبر نمبر لکھیں، مثلاً M-2 یا F-2");return;}
   if(state.busy)return;
   state.busy=true;button.disabled=true;
   sharePersonalWazifa(id,target,state.profile).then(result=>{
     state.shareFor=null;state.shareNotice="وظیفہ "+result.recipient+" کو شیئر کر دیا گیا۔";
     state.error="";render();
   }).catch(setError).finally(()=>{state.busy=false;if(button.isConnected)button.disabled=false;});
   return;
 }
 if(action==="accept-share"&&id){
   if(state.busy)return;
   state.sharedFor=id;state.mode="shared-form";state.error="";render();return;
 }
 if(action==="pause-personal"&&id){void toggleDailyPause(id);return;}
 if(action==="reject-share"&&id){
   if(!window.confirm("اس شیئرڈ وظیفے کو بغیر محفوظ کیے حذف کریں؟"))return;
   if(state.busy)return;
   state.busy=true;button.disabled=true;
   discardSharedWazifa(id).then(()=>{
     state.shareNotice="شیئرڈ وظیفہ حذف ہو گیا؛ آپ کے ذاتی وظائف میں شامل نہیں ہوا۔";
     state.error="";render();
   }).catch(setError).finally(()=>{state.busy=false;if(button.isConnected)button.disabled=false;});
   return;
 }
 if(action==="edit-group")return openForm("group");
 if(action==="edit-personal")return openForm("personal",id);
 if(action==="continue-personal")return openContinuationForm(id);
 if(action==="edit-continuation")return openContinuationForm(id,true);
 if(action==="cancel-extension"&&id){void cancelPersonalExtension(id,button);return;}
 if(action==="back")return back();
 if(action==="read-group"){
   if(!state.groupExists||currentGroup().active!==true)return;
   state.error="";state.readerId=null;state.tapQueue=0;startClock();
   if(currentGroup().countAsDurood!==false){
     try{window.parent.duroodSelectOfflineTask?.(state.profile.uid,"_durood_");}catch{}
     window.duroodClassicBridge?.openGroupReader?.();
     return;
   }
   try{window.parent.duroodSelectOfflineTask?.(state.profile.uid,"_group_");}catch{}
   state.mode="group-reader";state.historyDay=null;state.historyLimit=60;state.tapMetaQueue=[];state.draftDay=groupReadingDay();restoreDraft();
   const root=$("#wazaif-root");if(root)root.innerHTML="";render();root?.scrollIntoView({block:"start",behavior:"auto"});window.duroodEnsureMemberDailyGoal?.();return;
 }
 if(action==="read-personal"){
   const selected=state.personal.find(item=>item.id===id);
   if(!selected||taskStatus(selected)==="شروع نہیں ہوا")return;
   try{window.parent.duroodSelectOfflineTask?.(state.profile.uid,id);}catch{}
   state.readerId=id;state.mode="personal-reader";state.historyDay=null;state.historyLimit=60;state.error="";startClock();restoreDraft();
   if(!canEnterDay(selected,state.draftDay))state.draftDay=adjacentWazifaDay(selected,readingDay(),-1)||selected.startDate;
   const root=$("#wazaif-root");if(root)root.innerHTML="";render();root?.scrollIntoView({block:"start",behavior:"auto"});return;
 }
 if(action==="open-date-picker"){
   if(state.mode!=="personal-reader")return;
   const task=state.personal.find(item=>item.id===state.readerId);
   const modal=$("#wz-date-dialog");if(!task||!modal)return;
   state.pickerMonth=(state.draftDay||readingDay()).slice(0,7);
   modal.innerHTML=wazifaCalendarMarkup(task);
   if(typeof modal.showModal==="function")modal.showModal();else modal.setAttribute("open","");
   return;
 }
 if(action==="calendar-close"){
   const modal=$("#wz-date-dialog");
   if(modal?.open&&typeof modal.close==="function")modal.close();else modal?.removeAttribute("open");
   return;
 }
 if(action==="calendar-prev"||action==="calendar-next"){
   const task=state.personal.find(item=>item.id===state.readerId);
   const month=state.pickerMonth;const modal=$("#wz-date-dialog");
   if(!task||!month||!modal)return;
   const [y,m]=month.split("-").map(Number);
   const next=new Date(Date.UTC(y,m-1+(action==="calendar-prev"?-1:1),1)).toISOString().slice(0,7);
   if(next<task.startDate.slice(0,7)||next>readingDay().slice(0,7))return;
   state.pickerMonth=next;modal.innerHTML=wazifaCalendarMarkup(task);return;
 }
 if(action==="calendar-date"){
   if(changeWazifaDay(button.dataset.wazifaDay)){
    const modal=$("#wz-date-dialog");
    if(modal?.open&&typeof modal.close==="function")modal.close();else modal?.removeAttribute("open");
   }
   return;
 }
 if(action==="save-taps")return void drain();
 if(action==="history-more"){
  state.historyLimit=Math.min(3660,state.historyLimit+60);
  const task=state.personal.find(x=>x.id===state.readerId),target=$("#wz-record-history");
  if(state.mode==="group-reader"&&target)target.innerHTML=groupHistoryMarkup(currentGroup());
   else if(task&&target)target.innerHTML=wazifaHistoryMarkup(task);
  return;
 }
 if(action==="history-day"&&button.matches(".wz-ledger-edit-button")&&button.dataset.wazifaDay){
   const record=state.personal.find(x=>x.id===state.readerId),day=button.dataset.wazifaDay;
   const modal=$("#wz-edit-dialog");
   if(!modal||!record||!dayOk(day)||day<record.startDate||day>readingDay())return;
   if(!advanceHistoryEditTap(historyEditTap,day,Date.now())){
    button.textContent="تبدیلی "+historyEditTap.count+"/3";
    return;
   }
   state.historyDay=day;
   modal.innerHTML=historyEditMarkup(record,day);
    void Promise.resolve().then(()=>refreshManualEditForm(record,day,modal.querySelector("form")));
   if(typeof modal.showModal==="function")modal.showModal();
   else modal.setAttribute("open","");
   return;
 }
 if(action==="tap"){if(!consumeFeedbackClick(event,action))return tap();return;}
 if(action==="delete-personal"&&id){void handlePersonalDeleteTap(button,id);return;}
},true);
document.addEventListener("submit",event=>{
 if(personalDeleteTap.count)resetPersonalDeleteTap();
 if(event.target?.id==="wz-shared-form"){event.preventDefault();event.stopImmediatePropagation();void saveSharedSetup(event.target);return;}
 if(event.target?.id==="wz-continue-form"){
  event.preventDefault();event.stopImmediatePropagation();
  void saveContinuationForm(event.target);return;
 }
 if(event.target?.id==="wz-manual-form"){
  event.preventDefault();event.stopImmediatePropagation();
  const form=event.target,task=state.personal.find(w=>w.id===state.readerId);
  if(!task||state.busy||state.tapBusy){
   const note=form.querySelector("#wz-edit-error");
   if(note){note.hidden=false;note.textContent=!task?"وظیفہ دوبارہ کھولیں۔":"پچھلی گنتی محفوظ ہو رہی ہے؛ مکمل ہونے پر دوبارہ محفوظ کریں۔";}
   return;
  }
  const data=new FormData(form),day=form.dataset.day,raw=String(data.get("amount")||"").trim();
  if(form.dataset.ready!=="1"){void refreshManualEditForm(task,day,form);return;}
  const operation=raw.startsWith("-")?"remove":"add";
  const amount=Number(raw.replace(/^[+-]/,""));
  const allowed=canEnterDay(task,day);
  const savedCount=Number(task.dailyLedger?.[day]?.count||0);
  const priorKey=auth.currentUser?.uid?manualOperationKey(task.id,day):null;
  const priorOp=priorKey?readManualOperation(priorKey):null;
  const removalCapacity=priorOp?.status==="pending"&&priorOp.amount===-amount?Math.max(savedCount,Number(priorOp.baseCount)||0,amount):savedCount;
  if(!allowed||!validManualAmount(raw,amount,operation,removalCapacity)){
   const error=form.querySelector("#wz-edit-error");if(error){error.hidden=false;error.textContent="1 سے 1,000,000,000 تک مکمل تعداد درج کریں۔ کمی صرف اسی دن کی محفوظ تعداد تک ہو سکتی ہے۔";}return;
  }
  const feedback=form.querySelector("#wz-edit-error");
  const signedAmount=operation==="remove"?-amount:amount;
  let key,op;
  try{
    key=manualOperationKey(task.id,day);
    op=readManualOperation(key);
    if(op?.status==="complete"){
      // Do not replay a completed operation from an already-open stale form.
      void refreshManualEditForm(task,day,form);return;
    }
    if(op&&op.amount!==signedAmount)
      throw Error("پچھلی درخواست نامکمل ہے: "+(op.amount>0?"+":"")+op.amount+
        "۔ پہلے وہی تعداد دوبارہ محفوظ کریں۔");
    if(!op){
      op={token:newManualToken(),amount:signedAmount,saved:0,
        source:manualAdditionSource(day,signedAmount),
        baseCount:savedCount,status:"pending",createdAt:Date.now()};
      storeManualOperation(key,op);
    }
  }catch(error){
    if(feedback){feedback.hidden=false;feedback.textContent=error.message;}
    return;
  }
  const savingUid=auth.currentUser?.uid;
  let verifiedCount=null;
  state.busy=true;const submit=form.querySelector('[type="submit"]');
  if(submit)submit.disabled=true;
  if(feedback){feedback.hidden=false;feedback.textContent="منتخب تاریخ کی گنتی Firebase میں محفوظ کی جا رہی ہے…";}
  (async()=>{
    while(op.saved<amount){
      if(auth.currentUser?.uid!==savingUid)throw Error("اکاؤنٹ تبدیل ہو گیا؛ اصل اکاؤنٹ میں دوبارہ کوشش کریں۔");
      const step=Math.min(1000,amount-op.saved);
      const index=Math.floor(op.saved/1000);
      // The same receipt ID is replayed on retries, never counted twice.
      const result=await recordPersonalWazifa(task.id,operation==="remove"?-step:step,day,{
        durationMs:0,intervals:0,source:op.source==="tasbih"&&op.amount>0?"tasbih":"manual",
        inputMethod:"manual",syncId:manualReceipt(op.token,index)
      });
      op.confirmedBalance=mergeReceiptMath(op.saved>0?(op.confirmedBalance||{continuous:false}):null,result);
      op.saved+=step;
      storeManualOperation(key,op);
    }
    op.status="complete";
    storeManualOperation(key,op);
    // The write already succeeded. Read the authoritative ledger back from
    // Firebase so a delayed collection snapshot cannot leave the UI at zero.
    // A transient read error must not turn a successful Save into a retry.
    try{
      if(auth.currentUser?.uid!==savingUid)return;
      const fresh=await getDocFromServer(doc(db,"memberWazaif",savingUid,"items",task.id));
      if(fresh.exists()&&auth.currentUser?.uid===savingUid){
        const latest={id:fresh.id,...fresh.data()};
        verifiedCount=Number(latest.dailyLedger?.[day]?.count??0);
        state.personal=state.personal.map(item=>item.id===task.id?latest:item);
        const history=$("#wz-record-history");if(history)delete history.dataset.wzRenderStamp;
      }
    }catch(readError){
      // onSnapshot still provides eventual refresh; the durable receipt
      // keeps a repeat press from adding the same recitations twice.
      console.warn("Saved manual Wazifa, server refresh pending:",readError?.code||readError?.message);
    }
  })().then(()=>{
    if(auth.currentUser?.uid!==savingUid||state.readerId!==task.id)return;
    state.error="";state.historyDay=null;
    const dialog=$("#wz-edit-dialog");
    if(dialog?.open&&typeof dialog.close==="function")dialog.close();
    else dialog?.removeAttribute("open");
    state.shareNotice=displayRecordDate(day)+" — دستی "+(signedAmount<0?"کمی ":"اضافہ ")+fmt(amount)+" محفوظ ہوگیا۔"+(verifiedCount===null?" ریکارڈ کی تازہ تصدیق باقی ہے۔":" اس تاریخ کا کل: "+fmt(verifiedCount));
    refreshHeroReader();
    const note=$("#wz-session-note");if(note)note.textContent=state.shareNotice;
    showReceiptSuccess(task,day,signedAmount,op.confirmedBalance,verifiedCount);
   })
   .catch(error=>{
    if(feedback){
      feedback.hidden=false;
      feedback.textContent=(op.saved?"محفوظ "+fmt(op.saved)+"؛ باقی "+fmt(amount-op.saved)+
        " ہیں۔ اسی تعداد سے دوبارہ کوشش کریں۔ ":"محفوظ نہیں ہوا: ")+
        (/resource-exhausted|quota/i.test(String(error?.code||error?.message||error))?"Firebase کی حد عارضی طور پر پوری ہے؛ درخواست فون میں محفوظ ہے۔ حد بحال ہونے پر اسی تاریخ پر وہی تعداد دوبارہ محفوظ کریں۔":String(error?.code||error?.message||error));
    }
   }).finally(()=>{state.busy=false;if(submit?.isConnected)submit.disabled=false;});
  return;
 }
 if(event.target?.id!=="wazifa-form")return;
 event.preventDefault();event.stopImmediatePropagation();
 saveForm(event.target);
},true);
document.addEventListener("change",event=>{
 if(personalDeleteTap.count)resetPersonalDeleteTap();
 if(event.target?.closest("#wz-shared-form")&&["kind","startDate","durationDays"].includes(event.target.name)){syncSharedDates(event.target.closest("form"));return;}
 if(event.target?.id==="wz-pdf-file"){
  const input=event.target,form=input.closest("#wazifa-form"),file=input.files?.[0];input.value="";
  if(form&&file)void importWazifaPdf(form,file);return;
 }
 if(event.target?.closest("#wz-continue-form")){syncContinuationForm(event.target.name);return;}
 if(event.target?.id==="wz-save-date"||event.target?.id==="wz-cal-native-date"){
  if(changeWazifaDay(event.target.value)){
   const dialog=$("#wz-date-dialog");
   if(dialog?.open&&typeof dialog.close==="function")dialog.close();
   else dialog?.removeAttribute("open");
  }else event.target.value=state.draftDay||readingDay();
  return;
 }
 if(event.target?.closest("#wazifa-form")){
   const form=event.target.closest("#wazifa-form");
   if(event.target.name==="kind" && event.target.value==="group"&&!owner())return;
   syncForm();
 }
},true);
document.addEventListener("focusin",event=>{
 if(event.target?.matches?.('#wz-arabic-input,.wz-extra-arabic'))sizeArabicEditor(event.target);
},true);
document.addEventListener("focusout",event=>{
 if(event.target?.matches?.('#wz-arabic-input,.wz-extra-arabic'))sizeArabicEditor(event.target);
},true);
document.addEventListener("input",event=>{
 if(personalDeleteTap.count)resetPersonalDeleteTap();
 if(event.target?.closest("#wz-continue-form")&&
    ["nextStart","nextEnd","nextDuration","nextFixedGoal","nextDailyGoal"].includes(event.target.name)){
   syncContinuationForm(event.target.name);return;
 }
 if(event.target?.closest("#wazifa-form")&&event.target.name==="arabic"){
   syncArabicCounter(event.target.closest("#wazifa-form"));return;
 }
 if(event.target?.closest("#wazifa-form")&&["durationDays","startDate","goal","dailyGoal","extraArabic","extraGoal"].includes(event.target.name))syncForm();
},true);
// Unsubmitted taps already live in the durable journal. Reload is safe.
document.addEventListener("durood:before-refresh",event=>{
 if(state.tapBusy||state.busy||wzSync.status().busy){event.preventDefault();return;}
 persistDraft();
});
window.duroodWazaif={
 widgetSummary:()=>{
  if(!state.profile?.uid||auth.currentUser?.uid!==state.profile.uid)return null;
  subscribePersonal();if(!state.personalReady)return null;
  const personal=personalList().map(task=>{const row=pendingPersonalTask(task);return row?{...row,title:wazifaSerial(task)+" · "+row.title}:null;}).filter(Boolean);
  const group=window.duroodGroupPendingNotice?.();
  const rows=[...(group?.total>0?[{...group,title:"گروپ وظیفہ · "+group.title}]:[]),...personal];
  return {count:rows.length,remaining:rows.reduce((sum,row)=>sum+Math.max(0,Number(row.total)||0),0),tasks:rows.slice(0,100).map(row=>({title:String(row.title).slice(0,150),today:Math.max(0,Number(row.today)||0),total:Math.max(0,Number(row.total)||0)}))};
 },
 setMember,render,back,
 refreshPendingNotice,resetPendingNotice:()=>{state.noticeDismissed=false;state.noticeManual=false;state.noticeAutoOpen=false;},
 groupData:currentGroup,
 groupArabicMarkup:()=>pdfMark(currentGroup().arabic)?pdfViewerMarkup(currentGroup().arabic,"group"):null,
 refreshGroupTargets:()=>{refreshPendingNotice();if(state.mode==="group-reader")refreshHeroReader();else if(state.mode==="list")render();const el=$("#wazifa-form [data-wz-auto-goals]");if(el){const html=autoGroupGoalMarkup();if(el.innerHTML!==html)el.innerHTML=html;}},
 activeGroup:()=>state.groupExists&&currentGroup().active===true,
 groupCountsAsDurood:()=>currentGroup().countAsDurood!==false
};

/* One outer Wazifa tab: first tap reveals its details; the very next tap
   on that same tab opens its existing reader, with no timing requirement. */
let wazifaOuterTabTap={summary:null};
document.addEventListener("click",event=>{
 const summary=event.target?.closest?.("#wazaif-root .wz-accordion-heading");
 if(!summary)return;
 const card=summary.closest(".wz-card.wz-personal,.wz-card.wz-group");
 const details=summary.closest("details.wz-accordion");
 if(!card||!details||state.mode!=="list")return;
 event.preventDefault();
 event.stopPropagation();
 if(event.detail===0){details.open=true;wazifaOuterTabTap={summary:null};return;}
 const second=wazifaOuterTabTap.summary===summary&&details.open;
 details.open=true;
 if(!second){wazifaOuterTabTap={summary};return;}
 wazifaOuterTabTap={summary:null};
 const launch=card.querySelector('[data-wazifa-action="read-personal"],[data-wazifa-action="read-group"]');
 if(launch&&!launch.disabled)launch.click();
},true);

// Hosting refresh: publish the already-merged W2 duration extension fix.
