// Pure regression checks. Never authenticates or reads production data.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const source=fs.readFileSync("public/wazaif.js","utf8");
const counter=fs.readFileSync("public/wazaif-counter.js","utf8");
const sharing=fs.readFileSync("public/wazifa-sharing.js","utf8");
const rules=fs.readFileSync("firestore.rules","utf8");
const start=source.indexOf("const dayOk=");
const end=source.indexOf("const defaultGroup=",start);
assert(start>=0&&end>start,"Date and fixed-plan functions missing");
const ctx={
 readingDay:()=>"2026-11-24",
 fmt:n=>String(n),
 esc:s=>String(s),
 Date,Number,String,Math,Object,Array,JSON,Intl
};
vm.createContext(ctx);
vm.runInContext(source.slice(start,end),ctx);
const f=vm.runInContext("({addDays,spanDays,targetForDay,periodOnDay,runningGoal,fixedExpired,continuationActive,fixedPlan,visibleWazifaPeriod})",ctx);
const original={
 kind:"fixed",title:"درود خضری",goal:110,
 startDate:"2026-10-01",endDate:"2026-10-11",
 total:100,day:"2026-11-24",today:0
};
const extension={
 mode:"fixed",startDate:"2026-10-12",endDate:"2026-11-21",
 durationDays:41,goal:410
};
const daily={
 mode:"daily",startDate:"2026-11-22",endDate:"",
 durationDays:0,goal:20
};
assert.equal(f.fixedExpired(original),true);
const paused={kind:"daily",goal:100,startDate:"2026-11-20",pausePeriods:[{startDate:"2026-11-21",endDate:"2026-11-24"}]};
assert.equal(f.targetForDay(paused,"2026-11-20"),100);
const scopeTask={kind:"daily",startDate:"2026-11-20",goal:200,total:800};
const scopeFn=vm.runInContext("scopedGoalSchedule",ctx);
const changedToday={...scopeTask,goal:100,goalSchedule:scopeFn(scopeTask,[100],"today","2026-11-24")};
assert.equal(f.targetForDay(changedToday,"2026-11-23"),200);
assert.equal(f.targetForDay(changedToday,"2026-11-24"),100);
const changedStart={...changedToday,goal:100,goalSchedule:scopeFn(changedToday,[100],"start","2026-11-24")};
assert.equal(f.targetForDay(changedStart,"2026-11-20"),100);
assert.equal(changedStart.total,800);
const sharedDaily={kind:"daily",startDate:"2026-11-12",endDate:"",durationDays:0,goal:125000,total:0};
const editedShared={...sharedDaily,goal:11,goalSchedule:scopeFn(sharedDaily,[11],"today","2026-12-13")};
assert.equal(f.targetForDay(editedShared,"2026-12-13"),11);
assert.equal(f.targetForDay(editedShared,"2026-12-12"),125000);
assert.equal(vm.runInContext("dailyGoalHistoryDiffers",ctx)(editedShared,[11]),true);
const correctedShared={...editedShared,goalSchedule:scopeFn(editedShared,[11],"start","2026-12-13")};
assert.equal(f.targetForDay(correctedShared,"2026-11-12"),11);
assert.equal(f.targetForDay(correctedShared,"2026-12-13"),11);
assert.equal(f.targetForDay(correctedShared,"2027-01-01"),11);
assert.equal(vm.runInContext("dailyGoalHistoryDiffers",ctx)(correctedShared,[11]),false);
assert.equal(correctedShared.endDate,"");
assert.equal(correctedShared.total,0);
assert(source.includes('const historyCorrection=kind==="daily"&&scope==="start"'));
assert(source.includes('const dayGoal=daily?targetForDay(task,today):null;'));

assert.equal(f.targetForDay(paused,"2026-11-21"),0);
assert.equal(f.targetForDay(paused,"2026-11-23"),0);
assert.equal(f.targetForDay(paused,"2026-11-24"),100);
assert.equal(f.targetForDay({...paused,dailyLedger:{"2026-11-21":{count:20}}},"2026-11-21"),100);
assert.equal(f.targetForDay({...paused,pausePeriods:[{startDate:"2026-11-21",endDate:""}]},"2026-11-24"),0);
assert(sharing.includes("acceptSharedWazifa(inboxId,settings)")&&sharing.includes("kind,goal,startDate,endDate,durationDays"));
assert(source.includes('data-wazifa-action="pause-personal"')&&source.includes("if(pausedOn(record,d)&&!savedOn(record,d))continue;"));
assert(rules.includes("validWzPauseChange"));
assert.equal(f.addDays(original.endDate,1),"2026-10-12");
assert.equal(f.targetForDay({...original,continuePeriods:[extension]},"2026-10-12"),10);
assert.equal(f.targetForDay({...original,continuePeriods:[extension]},"2026-11-21"),10);
assert.equal(f.fixedExpired({...original,continuePeriods:[extension]}),true);
assert.equal(f.fixedExpired({...original,continuePeriods:[extension,daily]}),false);
assert.equal(f.targetForDay({...original,continuePeriods:[extension,daily]},"2026-11-24"),20);
assert.equal(f.targetForDay({...original,continuePeriods:[extension,daily]},"2026-10-08"),10);
assert.equal(f.runningGoal({...original,continuePeriods:[extension,daily]},"2026-11-24"),580);
assert.equal(f.continuationActive({...original,continuePeriods:[extension]}),false);
assert.equal(f.continuationActive({...original,continuePeriods:[extension,daily]}),true);
const correctedFixed={...extension,startDate:"2026-10-13",endDate:"2026-11-22"};
const correctedDaily={...daily,startDate:"2026-11-23"};
const shifted={...original,continuePeriods:[correctedFixed,correctedDaily]};
assert.equal(f.visibleWazifaPeriod(shifted,"2026-11-24").startDate,"2026-11-23");
assert.equal(f.visibleWazifaPeriod(shifted,"2026-11-24").endDate,"");
assert.equal(f.targetForDay(shifted,"2026-11-24"),20);
assert.equal(f.visibleWazifaPeriod({...original,continuePeriods:[correctedFixed]},
  "2026-11-24").startDate,"2026-10-13");
assert.equal(f.visibleWazifaPeriod({...original,continuePeriods:[correctedFixed]},
  "2026-11-24").endDate,"2026-11-22");
assert(source.includes('dateTile("آغاز کی تاریخ",visible.startDate)'));
assert(source.includes('heroTile("اختتامی تاریخ",visible.endDate||"جاری"'));

// The fixed-expiry "next goal" button belongs inside the personal settings,
// never on the main Wazifa card. It must remain tied to the edited Wazifa.
const mainCard=source.slice(source.indexOf("function personalCard("),source.indexOf("function inboxMarkup("));
const editForm=source.slice(source.indexOf("function formMarkup("),source.indexOf("function heroIcon("));
assert(!mainCard.includes('data-wazifa-action="continue-personal"'),
  "Next-goal action must not appear on the main Wazifa card");
assert(editForm.includes('state.editId&&!g&&expired?') &&
  editForm.includes('data-wazifa-action="continue-personal"') &&
  editForm.includes("esc(original.id)"),
  "Next-goal action must appear only in expired personal Wazifa settings");
// After saving, the same latest phase may be reopened for repeated goal
// corrections without reopening the original fixed Wazifa or its ledger.
assert(editForm.includes('state.editId&&!g&&continuationPeriods(original).length?'));
assert(editForm.includes('data-wazifa-action="edit-continuation"'));
assert(source.includes('if(action==="edit-continuation")return openContinuationForm(id,true)'));
assert(source.includes('data-edit-period="'));
assert(source.includes('continuePeriods:[...old.slice(0,-1),newPeriod]'));
assert(source.includes('if(date<newPeriod.startDate||'),
  "Saved recitation dates must not fall outside a corrected period");
assert(source.includes('name="nextEnd" type="date"'));

assert(rules.includes("validWzPeriodRevision"));
assert(rules.includes("affectedKeys().hasOnly(['goal','startDate','endDate','durationDays'])"));
// Both Tasbih launch buttons are elegant single-line tabs. The original
// name + W-number remain in the card heading; no prayer-beads emoji is added.
const wazifaCss=fs.readFileSync("public/wazaif.css","utf8");
const personalCardMarkup=source.slice(source.indexOf("function personalCard("),source.indexOf("function inboxMarkup("));
const groupCardMarkup=source.slice(source.indexOf("function groupCard("),source.indexOf("function taskStatus("));
const readerMarkupSource=source.slice(source.indexOf("function readerMarkup("),source.indexOf("function refreshHeroReader("));
const launchMarkup=source.slice(source.indexOf("function wazifaLaunchTitle("),source.indexOf("function groupSessionInfo("));
assert(personalCardMarkup.includes('wazifaLaunchTitle(task.title,wazifaSerial(task),personalTodayLeft(task))') && launchMarkup.includes('class="wz-cta-single" lang="ur" dir="rtl">\'+esc(tasbihTabLabel(title))'),
  "Personal Tasbih tab must show the Wazifa title and Tasbih in one span");
assert(groupCardMarkup.includes('wazifaLaunchTitle(g.title,"G1",remaining)') && launchMarkup.includes('class="wz-cta-single" lang="ur" dir="rtl">\'+esc(tasbihTabLabel(title))'),
  "Group Tasbih tab must show the Wazifa title and Tasbih in one span");
assert(!personalCardMarkup.includes("📿")&&!groupCardMarkup.includes("📿"),
  "Launch tabs must not show a Tasbih icon");
assert(!personalCardMarkup.includes("wz-cta-action")&&!groupCardMarkup.includes("wz-cta-action"),
  "The launch tab must not split its label over two lines");
assert(wazifaCss.includes(".wz-tasbih-cta .wz-cta-single{"));
assert(wazifaCss.includes("white-space:nowrap")&&wazifaCss.includes("overflow-x:auto"),
  "Tab labels remain on one line, with sideways scroll for unusually long names");
assert(wazifaCss.includes("border-radius:16px 16px 6px 6px"));
assert(personalCardMarkup.includes('<h3><bdi dir="ltr" class="wz-serial"'),
  "Keep the existing name and W number in the card heading");
const sharedArabicRenderer=source.slice(source.indexOf("function arabicOrPdf("),source.indexOf("function arabicScrollControl("));
assert(readerMarkupSource.includes('id="wz-active-phrase"') && readerMarkupSource.includes('arabicOrPdf((!group&&sequenceState(w))?sequenceState(w).phrases[sequenceState(w).index].arabic:w.arabic,group?"group":"personal","div",true)') &&
  sharedArabicRenderer.includes("arabicDisplayAttrs(value)") &&
  sharedArabicRenderer.includes("arabicScrollControl(value)") &&
  sharedArabicRenderer.includes("pdfViewerMarkup(value,scope,auto)"),
  "Long Arabic and original PDF pages must both scroll inside the tasbih reader");
const attrsStart=source.indexOf("function arabicDisplayAttrs("),attrsEnd=source.indexOf("function groupCard(",attrsStart);
assert(attrsStart>0&&attrsEnd>attrsStart);
const arabicCtx={String};vm.createContext(arabicCtx);
vm.runInContext(source.slice(attrsStart,attrsEnd),arabicCtx);
assert.equal(arabicCtx.tasbihTabLabel("آیت الکرسی"),"آیت الکرسی تسبیح");
assert.equal(arabicCtx.tasbihTabLabel("آیت الکرسی تسبیح"),"آیت الکرسی تسبیح");
assert.equal(arabicCtx.tasbihTabLabel("سورۃ یٰسین"),"سورۃ یٰسین تسبیح");
assert(!arabicCtx.arabicDisplayAttrs("بسم الله الرحمن الرحيم").includes("wz-arabic-scroll"),
  "Short Arabic remains fully visible");
assert(arabicCtx.arabicDisplayAttrs("الحمد لله ".repeat(80)).includes('tabindex="0"'),
  "Long Arabic is accessible by keyboard and scrolling");
assert(wazifaCss.includes(".wz-card .wz-arabic-scroll{max-height:min(37dvh,350px)}"));
assert(wazifaCss.includes(".wz-hero-reader .wz-reading-text-visible .wz-arabic-scroll{max-height:min(48dvh,440px)}"));
assert(wazifaCss.includes("overflow-y:auto")&&wazifaCss.includes("touch-action:pan-y"));
// A deleted middle number must be reused for new and incoming tasks.
assert(sharing.includes("while(used.has(serial))serial++"));
assert(sharing.includes("lastNumber:serial"));
assert(sharing.includes("getDocsFromServer(query(personalCollection(uid),limit(100)))"));
// Manual transactions store durable per-attempt tokens; retries use the same receipt.
assert(source.includes("manualReceipt(op.token,index)"));
const manualColorStart=source.indexOf("function manualAdditionSource(");
const manualColorEnd=source.indexOf("function manualReceipt(",manualColorStart);
assert(manualColorStart>=0&&manualColorEnd>manualColorStart);
const manualColorContext={readingDay:()=>"2026-11-30"};
vm.createContext(manualColorContext);
vm.runInContext(source.slice(manualColorStart,manualColorEnd),manualColorContext);
assert.equal(manualColorContext.manualAdditionSource("2026-11-30",100),"tasbih");
assert.equal(manualColorContext.manualAdditionSource("2026-11-29",100),"manual");
assert.equal(manualColorContext.manualAdditionSource("2026-11-30",-100),"manual");
assert(source.includes('source:manualAdditionSource(day,signedAmount)'));
assert(source.includes('inputMethod:"manual",syncId:manualReceipt(op.token,index)'));
assert(source.includes('const method=row.inputMethod||row.source;'));
assert(source.includes('syncId:manualReceipt(op.token,index)'));
assert(counter.includes("if(receipt && (await tx.get(receipt)).exists())return {duplicate:true}"));
assert(counter.includes("day,amount:Math.abs(amount),source,createdAt:serverTimestamp()"));
// A focused ledger edit button must not suppress a confirmed Firebase
// update. Rebuilding only on a new record stamp also prevents needless DOM
// replacement on every Tasbih tap.
const refreshStart=source.indexOf("function refreshHeroReader(){");
const refreshEnd=source.indexOf("\nfunction continuationFormMarkup(){",refreshStart);
assert(refreshStart>0&&refreshEnd>refreshStart);
const existingHistory={dataset:{wzRenderStamp:"old"},innerHTML:"0",contains:()=>true};
const focusedEditButton={};
let historyRenderCount=0;
const dial={style:{setProperty(){}}};
const root={querySelector(selector){
 if(selector==="#wz-dial")return dial;
 if(selector==="#wz-record-history")return existingHistory;
 return null;
}};
const item={id:"TestWazifa",updatedAt:{seconds:1,nanoseconds:10},
 day:"2026-11-24",total:100,dailyLedger:{"2026-11-16":{count:100,manualCount:100,tasbihCount:0}}};
const ledgerEnv={
 state:{mode:"personal-reader",readerId:item.id,personal:[item],tapQueue:0,
  historyLimit:60,draftDay:"2026-11-16"},
 $:()=>root,readingDay:()=>"2026-11-24",wzSync:{pending:()=>0},
 heroReadingState:()=>({todayCount:0,total:100,dailyGoal:100,totalGoal:100}),extraPhrases:()=>[],
 dailyFigures:()=>({goal:100,tasbih:0,manual:0,read:0,pending:100}),
 selectedDayFigures:()=>({goal:100,tasbih:0,manual:100,read:100,pending:0}),
 targetForDay:()=>100,isWazifaTwo:()=>false,
 readingTimes:()=>({tasbih:0,manual:0,total:0,hasSpeed:false}),
 durationText:()=>"",fmt:n=>String(n),fmtSigned:n=>String(n),Math,Number,
 updateWzSyncStatus:()=>{},
 setWzText:(el,value)=>{if(el)el.textContent=String(value);},
 overallProgressDetail:(goal,total)=>String(goal-total),
 wazifaHistoryMarkup:()=>{historyRenderCount++;return '<strong>دستی 100</strong>';},
 document:{activeElement:focusedEditButton}
};
vm.createContext(ledgerEnv);
vm.runInContext(source.slice(refreshStart,refreshEnd),ledgerEnv);
ledgerEnv.refreshHeroReader();
assert.equal(existingHistory.innerHTML,'<strong>دستی 100</strong>',
  "A focused edit button must not leave confirmed saved counts showing zero");
assert.equal(historyRenderCount,1);
ledgerEnv.refreshHeroReader();
assert.equal(historyRenderCount,1,"No unnecessary rerender when the ledger is unchanged");
item.updatedAt={seconds:2,nanoseconds:99};item.total=200;
ledgerEnv.refreshHeroReader();
assert.equal(historyRenderCount,2,"A new server update must repaint the ledger");
assert(source.includes('const fresh=await getDocFromServer('),
  "After manual Save the client must read the confirmed Firebase ledger");
assert(source.includes('state.personal=state.personal.map(item=>item.id===task.id?latest:item)'));
// Arabic text editor must accept a full Surah, never silently truncate a
// paste at the old 3,000-character browser limit. Confirm backend alignment.
const editorSource=source.slice(source.indexOf("function formMarkup("),source.indexOf("function heroIcon("));
assert(/<textarea\b[^>]*name="arabic"[^>]*id="wz-arabic-input"[^>]*rows="1"[^>]*\brequired\b/.test(editorSource));
assert(!editorSource.includes('name="arabic" rows="4" required maxlength="3000"'));
assert(!/textarea name="arabic"[^>]*maxlength=/.test(editorSource),
 "Pasting a long Surah must not be silently cut by HTML maxlength");
assert(source.includes("if(arabicWordCount(value)>25000)"));
assert(rules.includes("d.arabic.toUtf8().size() <= 600000"));
assert(rules.includes(".size() <= 25000"));
assert(editorSource.includes('data-wazifa-action="pdf-upload"')&&!editorSource.includes('data-wazifa-action="pdf-download"'));
assert(editorSource.includes('accept="application/pdf,.pdf"'));
const pdfModule=fs.readFileSync("public/wazifa-pdf.js","utf8");
assert(pdfModule.includes("isEvalSupported:false")&&!pdfModule.includes("downloadArabicPdf")&&!pdfModule.includes("makeArabicPdf"));
assert(pdfModule.includes("page.render(")&&pdfModule.includes("mountPdfViewer")&&!pdfModule.includes("createWorker"));
assert(pdfModule.includes('data-pdf-scroll-toggle aria-pressed="false"') && pdfModule.includes('class="wz-pdf-scroll is-scroll-off"') && pdfModule.includes('scroll.toggleAttribute("data-no-pull",on)'));
assert(pdfModule.includes("data-pdf-scroll-toggle") && pdfModule.includes("IntersectionObserver") && !pdfModule.includes("data-pdf-next") && !pdfModule.includes("data-pdf-prev"));
assert(pdfModule.includes("ensurePdfCloud") && pdfModule.includes("getDocFromServer") && !pdfModule.includes("localOnly:true"));
assert(sharing.includes('await pdf.ensurePdfCloud(data.arabic,uid,"personal")') && sharing.includes('await pdf.savePdfAttachment({marker:initial.arabic,bytes},uid,"personal")'));
assert(rules.includes("wzPdfShareRead(uid,fileId)") && rules.includes("get(ref).data.recipientUid == request.auth.uid"));
assert(rules.includes("fileId.matches('^[a-f0-9]{32}$')"));
assert(source.includes("preparePdf(file)")&&source.includes("savePdfAttachment")&&source.includes("pdfMark"));
assert(rules.includes("match /wazifaPdfPrivate/")&&rules.includes("match /wazifaPdfGroup/"));
const deployedRelease=JSON.parse(fs.readFileSync("public/release.json","utf8")).version;
assert(fs.readFileSync("public/pwa.js","utf8").includes('const RELEASE="'+deployedRelease+'";'));
assert(fs.readFileSync("public/index.html","utf8").includes("pwa.js?v="+deployedRelease));
const editorCss=fs.readFileSync("public/wazaif.css","utf8");
assert(editorCss.includes('textarea[name="arabic"]'));
assert(editorCss.includes("max-height:none")&&editorCss.includes("resize:none"));
assert(editorSource.includes('data-wazifa-action="add-phrase"'));
assert(source.includes('name="extraArabic"')&&source.includes('name="extraGoal"'));
assert(rules.includes("validWzExtraPhrases(d)"));
const counterStart=source.indexOf("function sizeArabicEditor(");
const counterEnd=source.indexOf("function syncForm(){",counterStart);
assert(counterStart>0&&counterEnd>counterStart);
const editorContext={TextEncoder,Math,parseFloat,getComputedStyle:()=>({paddingTop:"10px",paddingBottom:"10px",borderTopWidth:"1px",borderBottomWidth:"1px",lineHeight:"40px"})};
vm.createContext(editorContext);
vm.runInContext(source.slice(counterStart,counterEnd),editorContext);
const editorNotice={textContent:"",classList:{toggle(name,yes){this.over=Boolean(yes);}}};
const editorInput={value:"ب".repeat(7000),setCustomValidity(msg){this.error=msg;}};
const editorForm={elements:{arabic:editorInput},querySelector:()=>editorNotice};
editorContext.syncArabicCounter(editorForm);
assert.equal(editorInput.value.length,7000,"A long pasted Surah must remain intact");
assert.equal(editorInput.error,"");
assert(editorNotice.textContent.includes("1 / 25,000"));
editorInput.value="الحمد ".repeat(25000).trim();
editorContext.syncArabicCounter(editorForm);
assert.equal(editorInput.error,"");
assert(editorNotice.textContent.includes("25,000 / 25,000"));
editorInput.value+=" الحمد";
editorContext.syncArabicCounter(editorForm);
assert(editorInput.error.includes("25,000"));
assert(editorNotice.classList.over,"Oversized Arabic text should give a visible warning");
let boxHeight="";
const box={getClientRects:()=>[{}],scrollHeight:360,style:{setProperty(k,v){if(k==="height")boxHeight=v;}}};
editorContext.sizeArabicEditor(box);
assert.equal(boxHeight,"364px","Saved long Arabic text is fully visible without focusing");
const seqCtx=vm.createContext({goalVersion:()=>null,state:{draftDay:"2026-11-30"},readingDay:()=>"2026-11-30",hasContinuation:()=>false,wzSync:{pending:()=>0},fmt:String});
vm.runInContext(source.slice(source.indexOf("function extraPhrases("),source.indexOf("function phraseEditorRow(")),seqCtx);
vm.runInContext(source.slice(source.indexOf("function sequenceState("),source.indexOf("function readerMarkup(")),seqCtx);
const seqTask={id:"test",kind:"daily",arabic:"A",goal:300,extraPhrases:[{arabic:"B",goal:200}],day:"2026-11-30",today:99};
assert.equal(seqCtx.sequenceState(seqTask).index,0);
seqTask.today=100;assert.equal(seqCtx.sequenceState(seqTask).index,1);assert.equal(seqCtx.sequenceState(seqTask).count,0);
seqTask.today=300;assert.equal(seqCtx.sequenceState(seqTask).done,true);

// Live Firestore rules must validate the same additions.
assert(rules.includes("validWzPeriodAppend"));
assert(rules.includes("wzAllowedContinuedDay"));
assert(rules.includes("lastNumber"));
assert(!rules.includes("getAfter(wzSequencePath(uid)).data.next == number"),
  "Reused W slots must not be denied just because the allocation event counter is higher");
assert(rules.includes("let path=wzSequencePath(uid)") && rules.includes("let after=getAfter(path).data"),
  "W slot allocation must reuse one sequence snapshot to stay within the Firestore expression budget");
assert(rules.includes("after.next == previous + 1"),
  "Every W slot allocation must still advance the immutable event counter");
assert(rules.includes("number == after.get('lastNumber',after.next)"),
  "The W number must match the serial explicitly assigned in the transaction");
console.log("Wazifa regression checks passed (numbering, fixed continuation, dated totals, retry receipts).");

// Member daily targets sum once, legacy personal goals migrate without double-counting.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const start=classic.indexOf("function latestReaderGoal("),end=classic.indexOf("window.duroodMemberGroupTargets=",start);
 assert(start>=0&&end>start);
 const targetContext=vm.createContext({Date,Number,Math,Object,Array,window:{}});
 vm.runInContext(fs.readFileSync("public/hijri-session.js","utf8"),targetContext);
 vm.runInContext("window.duroodHijri=globalThis.duroodHijri",targetContext);
 vm.runInContext(classic.slice(start,end),targetContext);
 const aggregate=vm.runInContext("aggregateGroupTargets",targetContext);
 const member=(goal,date="2026-11-24",joined=date)=>({daily:[{date,goal}],legacy:[],joined});
 const total=aggregate([member(100),member(100)],"2026-11-24");
 assert.equal(total.dailyGoal,200);assert.equal(total.weeklyGoal,1400);assert.equal(total.monthlyGoal,6000);assert.equal(total.yearlyGoal,7600);
 const changed={...member(100,"2026-11-23"),daily:[{date:"2026-11-23",goal:100},{date:"2026-11-28",goal:200}]};
 assert.equal(aggregate([changed],"2026-11-28").weeklyGoal,900,"Five previous days remain at 100; Saturday and Sunday at 200");
 assert.equal(aggregate([changed],"2026-11-28").monthlyGoal,3300,"Historical daily goals are preserved");
 assert.equal(aggregate([{...changed,daily:changed.daily.map(r=>({...r,goal:200}))}],"2026-11-28").weeklyGoal,1400,"Explicit from-start change rewrites previous target dates");
 const example=aggregate([member(100),member(101)],"2026-11-25",{annualStartDate:"2026-11-24",annualEndDate:"2027-08-16"});
 assert.equal(example.dailyGoal,201);
 assert.equal(example.overallGoal,201);assert.equal(example.fullYearGoal,53466);
 assert.equal(example.yearlyGoal,53466);
 assert(classic.includes('gender=m.role==="owner"?"male":(m.gender==="female"?"female":"male")'));
 assert.equal(aggregate([member(100,"2028-02-01")],"2028-02-29").monthlyGoal,2900);
 assert.equal(aggregate([member(100,"2028-02-01")],"2028-02-29").yearlyGoal,33500);
 assert.equal(aggregate([{daily:[{date:"2026-11-24",goal:120}],legacy:[{date:"2026-11-24",mode:"personal",dailyGoal:100}]}],"2026-11-24").dailyGoal,120);
 assert.equal(aggregate([{daily:[],legacy:[{date:"2026-11-24",mode:"owner",dailyGoal:100}]}],"2026-11-24").dailyGoal,0);
 assert.equal(aggregate([member(100),member(0)],"2026-11-24").dailyGoal,100);
 assert.equal(aggregate([{daily:[{date:"2026-11-23",goal:100},{date:"2026-11-24",goal:0}],legacy:[{date:"2026-11-24",mode:"personal",dailyGoal:200}]}],"2026-11-24").dailyGoal,0);
 assert.equal(aggregate([{daily:[],legacy:[{date:"2026-11-24",mode:"personal",dailyGoal:500}]}],"2026-11-24").dailyGoal,0);
 const period={annualStartDate:"2026-11-24",annualEndDate:"2027-08-16"};
 const rolling=aggregate([member(100),member(100,"2026-11-25")],"2026-11-25",period);
 assert.equal(rolling.overallGoal,200);assert.equal(rolling.fullYearGoal,53100);
 assert.equal(rolling.yearlyGoal,53100);
 const next=aggregate([member(100)],"2027-08-17",period);
 // The next session starts immediately after the prior inclusive end.
 assert.equal(next.annualStartDate,"2027-08-17");
 assert.equal(next.annualEndDate,"2028-08-03");
 assert.equal(next.overallGoal,100);assert.equal(next.fullYearGoal,35300);assert.equal(next.yearlyGoal,35300);
 const shortSession=aggregate([member(100)],"2026-12-31",{annualStartDate:"2026-11-24",annualEndDate:"2026-12-31"});
 assert.equal(shortSession.yearlyGoal,26500); // Old Gregorian end is replaced by estimated 12 Rabi al-Awwal.
 assert.equal(aggregate([{daily:[{date:"2026-11-24",goal:100},{date:"2026-11-25",goal:50}]}],"2026-11-25",period).overallGoal,50);
 assert.equal(aggregate([{daily:[{date:"2026-11-24",goal:100}],active:false,inactiveDay:"2026-11-25"}],"2026-11-26",period).overallGoal,0);
 assert.equal(aggregate(null,"2026-11-24"),null);
 const progress=vm.runInContext("memberToDateProgress",targetContext);
 const sixDays=member(100,"2026-11-21");
 assert.equal(progress(sixDays,"2026-11-26",500).target,600);
 assert.equal(progress(sixDays,"2026-11-26",500).status,"short");
 assert.equal(progress(sixDays,"2026-11-26",800).status,"complete");
 assert.equal(progress(sixDays,"2026-11-26",600).status,"complete");
 assert.equal(progress(sixDays,"2026-11-26",null).status,"unknown");
 assert.equal(progress({...sixDays,joined:null},"2026-11-26",500).target,null);
 assert.equal(progress({...sixDays,daily:[{date:"2026-11-21",goal:100},{date:"2026-11-24",goal:200}]},"2026-11-26",900).target,900);
 assert(classic.includes('dialog.addEventListener("click",()=>{if(dialog.open)dialog.close();})'));
 const audit=vm.runInContext("memberTargetAudit",targetContext);
 const four=[member(100,"2026-11-25"),member(100,"2026-11-25"),member(100,"2026-11-26"),member(100,"2026-11-26")];
 const fourResult=aggregate(four,"2026-11-26");
 assert.equal(fourResult.dailyGoal,400);assert.equal(fourResult.overallGoal,400);assert.equal(fourResult.fullYearGoal,14600);assert.equal(fourResult.missingTargets,0);
 assert.equal(aggregate(four,"2026-11-27").overallGoal,400);assert.equal(aggregate(four,"2026-11-27").fullYearGoal,14600);
 assert.equal(aggregate(four,"2026-11-27").dailyGoal,400);
 assert.equal(aggregate(four,"2026-11-27",{annualStartDate:"2026-11-24",annualEndDate:"2027-08-16"}).yearlyGoal,105800);
 assert.equal(aggregate([member(100),member(100)],"2026-11-26").fullYearGoal,7600);
 assert.equal(aggregate([member(100,"2028-01-01")],"2028-02-29").fullYearGoal,36600);
 assert.equal(audit(four,"2026-11-26").reduce((n,r)=>n+r.annual,0),14600);
 const women=[{daily:[],legacy:[{date:"2026-11-24",mode:"personal",dailyGoal:100}]},{daily:[]}];
 assert.equal(aggregate(women,"2026-11-26").missingTargets,2);
 assert.equal(audit(women,"2026-11-26")[0].goal,null);assert.equal(audit(women,"2026-11-26")[0].legacyGoal,100);
 assert.equal(audit([member(0)],"2026-11-26")[0].goal,0);
 assert.equal(aggregate([member(0)],"2026-11-26").missingTargets,0);
 assert(classic.includes('id="member-target-audit"'));
 const daily221=aggregate([member(100),member(100),member(21)],"2026-11-26");
 assert.equal(daily221.overallGoal,221);assert.equal(daily221.fullYearGoal,8398);
 assert.equal(aggregate([member(100),member(100),member(21)],"2026-11-27").fullYearGoal,8398);
 const janSession={annualStartDate:"2027-01-01",annualEndDate:"2027-08-16"};
 const joiners=["2027-01-01","2027-06-01","2027-07-01","2027-08-01"].map(d=>member(100,d));
 const yearOne=aggregate(joiners,"2027-08-01",janSession);
 assert.equal(yearOne.dailyGoal,400);assert.equal(yearOne.yearlyGoal,36800);
 assert.equal(aggregate(joiners,"2027-08-02",janSession).yearlyGoal,36800);
 assert.equal(aggregate(joiners,"2028-01-01",janSession).yearlyGoal,141200);
 const yearTwo=[...joiners,member(100,"2028-06-01")];
 assert.equal(aggregate(yearTwo,"2028-06-01",janSession).yearlyGoal,147600);
 assert.equal(aggregate([{daily:[{date:"2027-01-01",goal:100}]}],"2027-01-01",janSession).yearlyGoal,null);
 assert.equal(aggregate([{...joiners[0],active:false}],"2028-01-01",janSession).yearlyGoal,0);
 const home=classic.slice(classic.indexOf("function overview()"),classic.indexOf("function simulateSave()"));
 assert(home.includes('data-action="open-target-audit"')&&!home.includes('id="member-target-audit"'));
 assert(home.includes('dashboard-group-summary'));
 assert(home.indexOf('data-action="open-target-audit"')<home.indexOf('dashboard-group-summary'));
 assert(home.includes('class="dashboard-quick-strip')&&home.includes('prayerTickerMarkup(currentUser())')&&home.includes('id="global-pkt-clock"'));
 assert(home.indexOf('prayerTickerMarkup(currentUser())')<home.indexOf('id="global-pkt-clock"'));
 assert(home.indexOf('id="global-pkt-clock"')<home.indexOf('data-action="open-target-audit"'));
 assert(classic.includes('section==="overview"?"":prayerTickerMarkup(person)'));
 assert(classic.includes('class="pkt-date"')&&classic.includes('class="pkt-time"'));
 assert(home.includes('class="dashboard-quick-strip" dir="ltr"'));
 assert(!home.includes("currentUser()?.isOwner?'<button type=\"button\" class=\"button secondary target-audit-launch"));
 assert(classic.includes('function openTargetAudit(){\n if(!currentUser()||'));
 assert(classic.includes('query(collection(db,"members"),where("gender","==",side),limit(200))'));
 assert(classic.includes('exists')&&classic.includes('isGoalOwner&&r.meta.gender===side?[["daily","duroodGoals"],["legacy","groupTargets"]]:[["daily","duroodGoals"]]'));
 assert(rules.includes('exists(memberPath(uid)) && matchingGender(get(memberPath(uid)).data));'));
 assert(classic.includes('includeMetadataChanges:true},snap=>{')&&classic.includes('gender===side'));
 assert(!classic.includes('memberReaderGoalRows===null||memberGoalRows===null'));
 const overview=classic.slice(classic.indexOf("function overview()"),classic.indexOf("function simulateSave()"));
 assert(!overview.includes("dashboard-group-progress")&&!overview.includes("data-member-group-progress"));
 assert(!source.includes("data-group-target-settings"));
}

  
// Dashboard reader totals retain the saved count and effective-dated personal target.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const start=classic.indexOf("function latestReaderGoal("),end=classic.indexOf("function effectiveGroupDailyGoal(",start);
 const a=classic.indexOf("function readerCountAndTarget("),b=classic.indexOf("function readerList(",a);
 assert(start>=0&&end>start&&a>=0&&b>a);
 const ctx=vm.createContext({formatNumber:String,displayNumber:n=>"<bdi>"+n+"</bdi>"});
 vm.runInContext(classic.slice(start,end)+classic.slice(a,b),ctx);
 const format=vm.runInContext("readerCountAndTarget",ctx);
 const history=[{date:"2026-11-24",goal:100},{date:"2026-11-25",goal:200},{date:"2026-11-26",goal:0}];
 const row={total:50,manualTotal:25};
 assert.equal(format(row,"2026-11-24",history,true),"75 / 100");
 assert.equal(format(row,"2026-11-25",history,true),"75 / 200");
 assert.equal(format({total:1,manualTotal:101},"2026-11-25",[{date:"2026-11-25",goal:101}],true),"102 / 101");
 assert(!/[<>]/.test(format(row,"2026-11-25",history,true)));
 assert(classic.includes('class="dashboard-reader-read" style="font-size:1.5em"'));
 assert(classic.includes('class="dashboard-reader-target" style="font-size:1em"'));
 assert.equal(format(row,"2026-11-26",history,true),"75 / 0");
 assert.equal(format(row,"2026-11-23",history,true),"75 / —");
 assert.equal(format(row,"2026-11-25",null,true),"75 / —");
 assert.equal(format(row,"2026-11-25",history,false),"75");
 assert(classic.includes('bridge.readerDirectoryGoals(observedUid,(currentProfile?.role==="owner"?allRows:rows).map(r=>[r.meta.uid,r.daily]))'));
}

// Foreground presence is independent of the login lease and group membership.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const begin=classic.indexOf("function presenceOnline("),end=classic.indexOf("function memberLoginMarkup(",begin);
 assert(begin>=0&&end>begin);
 const context=vm.createContext({Date,Number,window:{duroodMemberLoginStatus:{presence:new Map([["a",100000]])}}});
 vm.runInContext(classic.slice(begin,end),context);
 const online=vm.runInContext("presenceOnline",context);
 // Foreground heartbeat is throttled to 120 seconds to protect Spark quota; expire at 180 seconds.
 assert(classic.includes("presenceTimer=setInterval(()=>void pulse(),120000)"));
 assert.equal(online("a",159999),true);assert.equal(online("a",220000),true);assert.equal(online("a",279999),true);assert.equal(online("a",280000),false);assert.equal(online("b",110000),false);
 assert(classic.includes("document.hidden||navigator.onLine===false"));
 assert(classic.includes("directoryGroupName(person.id)"));
 assert(rules.includes("match /memberPresence/{presenceId}"));
 assert(!classic.includes("Open authorized Google password reset"));
}

{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const ctx=vm.createContext({Date,Number,Math,Object,window:{}});
 vm.runInContext(fs.readFileSync("public/hijri-session.js","utf8"),ctx);
 vm.runInContext('window.duroodHijri=globalThis.duroodHijri;let today="2026-11-26";const globalDateKey=()=>today;let dashboardGroupSettings={annualStartDate:"2026-11-24",annualEndDate:"2027-08-16"};let periodCounts={month:244};let periodDatedCounts={"2026-08-01":1000,"2026-11-22":1,"2026-11-23":29,"2026-11-24":214};const annualTargetPeriod=(cfg,day)=>window.duroodHijri.period(cfg,day);',ctx);
 const a=classic.indexOf("function dashboardPeriodCount("),b=classic.indexOf("function periodGoalStatus(",a);
 vm.runInContext(classic.match(/const dashboardCountStart="[^"]+";/)[0]+classic.slice(a,b),ctx);
 assert.equal(vm.runInContext('dashboardPeriodCount("year")',ctx),244);
 assert.equal(vm.runInContext('dashboardPeriodCount("month")',ctx),244);
 vm.runInContext('today="2027-08-17";periodDatedCounts["2027-08-16"]=7;periodDatedCounts["2027-08-17"]=3;',ctx);
 assert.equal(vm.runInContext('dashboardPeriodCount("year")',ctx),3);
}

 // Running targets use each day's saved goal and actual membership start.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const ctx=vm.createContext({Date,Number,Math,Object,Array,window:{}});
 vm.runInContext(fs.readFileSync("public/hijri-session.js","utf8"),ctx);
 vm.runInContext("window.duroodHijri=globalThis.duroodHijri",ctx);
 const a=classic.indexOf("function latestReaderGoal("),b=classic.indexOf("window.duroodMemberGroupTargets=",a);
 vm.runInContext(classic.slice(a,b),ctx);
 const c=classic.indexOf("function runningDashboardTargets("),d=classic.indexOf("function dashboardPeriodCount(",c);
 vm.runInContext(classic.match(/const dashboardCountStart="[^"]+";/)[0]+classic.slice(c,d),ctx);
 const running=vm.runInContext("runningDashboardTargets",ctx);
 const row=(joined,goal=100)=>({joined,active:true,daily:[{date:joined,goal}]});
 const cfg={annualStartDate:"2026-11-23",annualEndDate:"2027-08-16"};
 const four=Array.from({length:4},()=>row("2026-11-23"));
 for(const [day,expected] of [["2026-11-23",400],["2026-11-24",800],["2026-11-25",1200],["2026-11-29",2800]]){
  const g=running(four,day,cfg);assert.equal(g.week,expected);assert.equal(g.month,expected);assert.equal(g.year,expected);assert.equal(g.today,400);
 }
 assert.equal(running(four,"2026-11-30",cfg).week,400);
 assert.equal(running(four,"2026-12-01",cfg).month,400);
 assert.equal(running(four,"2027-08-17",cfg).year,400);
 const changed=[{...row("2026-11-23"),daily:[{date:"2026-11-23",goal:100},{date:"2026-11-25",goal:200}]},row("2026-11-25")];
 assert.equal(running(changed,"2026-11-25",cfg).week,500);
 assert.equal(running(changed,"2026-11-25",cfg).today,300);
 assert.equal(running([row("2026-11-23",0)],"2026-11-25",cfg).week,0);
 assert.equal(running([{joined:"2026-11-23",active:true,daily:[]}],"2026-11-25",cfg).week,null);
 assert.equal(running([{...row("2026-11-23"),joined:null}],"2026-11-25",cfg).year,null);
 assert.equal(running([{...row("2026-11-23"),active:false,inactiveDay:"2026-11-24"}],"2026-11-25",cfg).week,200);
 assert.equal(running(null,"2026-11-25",cfg),null);
 const known=vm.runInContext("knownDashboardTargets",ctx);
 const partial=known([row("2026-11-23",100),{joined:"2026-11-23",active:true,daily:[]}],"2026-11-26",cfg);
 assert.equal(partial.today,100);assert.equal(partial.week,400);assert.equal(partial.month,400);assert.equal(partial.year,400);
 const missingJoin=known([row("2026-11-23",100),{...row("2026-11-23",50),joined:null}],"2026-11-26",cfg);
 assert.equal(missingJoin.today,150);assert.equal(missingJoin.week,400);
 const full=vm.runInContext("aggregateGroupTargets",ctx);
 assert(full(four,"2026-11-25",cfg).yearlyGoal>running(four,"2026-11-25",cfg).year);
}

 // Refresh must preserve locally queued recitations and block only active writes.
 {
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const refresh=fs.readFileSync("public/pull-refresh.js","utf8");
 const guard=source.slice(source.indexOf('document.addEventListener("durood:before-refresh"'),source.indexOf("window.duroodWazaif="));
 let handler, persisted=0, blocked=0;
 const state={tapQueue:500,tapBusy:false,busy:false};
 const ctx=vm.createContext({state,wzSync:{status:()=>({busy:false})},persistDraft:()=>persisted++,document:{addEventListener:(n,fn)=>handler=fn}});
 vm.runInContext(guard,ctx);
 const event={preventDefault:()=>blocked++};
 handler(event);assert.equal(persisted,1);assert.equal(blocked,0);assert.equal(state.tapQueue,500);
 state.tapBusy=true;handler(event);assert.equal(blocked,1);assert.equal(persisted,1);
 assert(classic.includes("data-durood-refresh")&&refresh.includes("window.duroodRefreshPage=fetchLatest"));
 assert(refresh.includes("Promise.race")&&!refresh.includes("caches.delete"));
 // Neither app document permits the browser's vertical overscroll refresh,
 // and no app-level touch handlers may turn an ordinary swipe into navigation.
 for(const file of ["public/index.html","public/classic-app.html"]){
  const page=fs.readFileSync(file,"utf8");
  assert(page.includes('html,body{overscroll-behavior-y:none!important}'));
  assert(/pull-refresh\.js\?v=[^"']+/.test(page));
 }
 const listeners=new Map(),navigations=[];
 let allowed=false;
 const location={href:"https://example.test/",origin:"https://example.test",replace:url=>navigations.push(url)};
 const refreshWindow={location,dispatchEvent:()=>true,Event:class {}};
 refreshWindow.top=refreshWindow;
 vm.runInNewContext(refresh,{window:refreshWindow,location,URL,navigator:{onLine:true},
  CustomEvent:class {},clearTimeout:()=>{},setTimeout:()=>0,
  document:{addEventListener:(name,fn)=>listeners.set(name,fn),dispatchEvent:()=>allowed,
   getElementById:()=>null,createElement:()=>({style:{},setAttribute:()=>{}}),body:{appendChild:()=>{}}}});
 assert.deepEqual([...listeners.keys()],["click"]);
 assert.equal(typeof refreshWindow.duroodRefreshPage,"function");
 assert(!/touch(start|move|end|cancel)|pointerdown|pointerup/.test(refresh));
 const click={target:{closest:()=>true},preventDefault:()=>{},stopImmediatePropagation:()=>{}};
 listeners.get("click")(click);assert.equal(navigations.length,0,"active write blocks explicit refresh");
 allowed=true;listeners.get("click")(click);assert.equal(navigations.length,1,"manual refresh still navigates");
 assert(navigations[0].includes("_refresh="));
 
 }

 // Both group reader variants and the existing personal Save submit only on click.
 {
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const reader=source.slice(source.indexOf("function readerMarkup(group)"),source.indexOf("function refreshHeroReader()"));
 assert(reader.includes('data-wazifa-action="save-taps"'));
 assert(source.includes('if(action==="save-taps")return void drain()'));
 const groupSave=classic.indexOf('data-action="save-durood" disabled');
 const groupDial=classic.indexOf('data-action="count-durood"');
 assert(groupSave>=0&&groupSave<groupDial,"group Save appears above the dial");
 assert(classic.includes('tasbihSync.flush("_durood_")'));
 assert(classic.includes('set(\'group-unsaved\',formatNumber(taps))'));
 // The group reader displays the dated ledger inline, below the dial, and
 // keeps daily goal editing adjacent to its own numeric tile.
 const a=classic.indexOf("function tasbih()"),b=classic.indexOf("function updateClock()",a);
 const readerMarkup=classic.slice(a,b);
 assert(readerMarkup.includes('<section id="group-reader-history" class="reader-history reader-history-inline"'));
 assert(readerMarkup.indexOf('data-action="count-durood"')<readerMarkup.indexOf('id="daily-records"'));
 assert(!readerMarkup.includes('group-reader-history-dialog'),"daily records must not be hidden in a modal");
 const gridMarkup=classic.slice(classic.indexOf("function groupCounterBoxes()"),classic.indexOf("function refreshGroupCounterBoxes()"));
 assert(gridMarkup.includes('id="read-target"')&&gridMarkup.includes('data-group-daily-goal'));
 assert(gridMarkup.includes('reader-goal-tile')&&gridMarkup.includes('reader-edit-goal'));
 assert(classic.includes('.group-reader-screen>.bottom-nav{position:fixed!important'));
 // The shared member profile is the first visible card on the group reader.
 assert(classic.includes('.group-reader-screen>.app-head{flex:none}'));
 assert(!classic.includes('.group-reader-screen>.app-head,:root[data-theme] .group-reader-screen>.main>.next-prayer-ticker{display:none}'));
 assert(classic.includes('women ? womenSectionCard(person) : profileCard(person)'));


 }

// A failed member goal listener must not suppress the other verified goals.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const a=classic.indexOf("const publishGoals=()=>{"),b=classic.indexOf("const isGoalOwner=",a);
 const reports=[];
 const ctx=vm.createContext({stillCurrent:()=>true,goalDirectoryReady:true,observedUid:"owner",side:"male",currentProfile:{role:"owner"},combinedGoalRows:null,dailyProgressDirectory:new Map(),refreshDailyProgress(){},loadDailyProgressHistory(){},refreshDashboardTargetCards(){},scheduleCombinedPublish(){},goalMembers:new Map([["a",{daily:[{date:"2026-11-23",goal:100}],meta:{uid:"a",gender:"male"}}],["b",{daily:null,meta:{uid:"b",gender:"male"}}],["f",{daily:[{date:"2026-11-23",goal:50}],meta:{uid:"f",gender:"female"}}]]),bridge:{readerDirectoryGoals(){},aggregateGoalRows(...args){reports.push(args);}}});
 vm.runInContext(classic.slice(a,b).trim().replace(/\{\s*$/,"")+"\npublishGoals();",ctx);
 assert.equal(reports[0][1],null);assert.equal(reports[0][2].length,1);assert.equal(reports[0][2][0].daily[0].goal,100);
 assert.equal(ctx.combinedGoalRows.male,null);assert.equal(ctx.combinedGoalRows.female[0].daily[0].goal,50);
 vm.runInContext('goalMembers.get("b").daily=[{date:"2026-11-23",goal:50}];publishGoals();',ctx);
 assert.equal(reports[1][1].length,2);assert.equal(ctx.combinedGoalRows.male.length,2);assert.equal(ctx.combinedGoalRows.female.length,1);
}

 // Each card compares its own confirmed period count and accrued goal.
 {
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const css=fs.readFileSync("public/dashboard-reference.css","utf8");
 const a=classic.indexOf("function periodGoalStatus("),b=classic.indexOf("function periodGoalLabel(",a);
 const ctx=vm.createContext({Number});
 vm.runInContext(classic.slice(a,b),ctx);
 const compare=vm.runInContext("periodGoalStatus",ctx);
 assert.equal(compare(99,100),"short");
 assert.equal(compare(100,100),"complete");
 assert.equal(compare(101,100),"complete");
 assert.equal(compare(100,null),"unknown");
 const markup=classic.slice(classic.indexOf("function metricPeriodCards("),classic.indexOf("// Local visual welcome"));
 assert(markup.includes("dashboard-period-numbers"));
 assert(markup.indexOf('class="dashboard-period-goal"')<markup.indexOf('class="dashboard-period-copy"'));
 assert(css.includes(".period-short strong[data-period]")&&css.includes(".period-complete strong[data-period]"));
 }

// Four period headings only; center the unchanged white target and retain accessibility labels.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const css=fs.readFileSync("public/dashboard-reference.css","utf8");
 const markup=classic.slice(classic.indexOf("function metricPeriodCards("),classic.indexOf("// Local visual welcome"));
 assert(markup.includes('<h2 class="dashboard-period-heading"')&&markup.includes("period-target-label")&&markup.includes("period-total-label"),"each period labels the target and total");
 assert(classic.includes("['year','سالانہ'],['month','ماہانہ'],['week','ہفتہ وار'],['today','روزانہ']"));
 assert(markup.includes('lang="ur" dir="rtl"'));
 assert(css.includes("grid-row:1;grid-column:1;align-items:center;justify-content:center;align-self:center;text-align:center"));
 assert(markup.includes('aria-label="پڑھی گئی تعداد"')&&markup.includes('aria-label="'+ "'"));
 assert(css.includes("font:700 clamp(.72rem,3vw,1.15rem)")&&css.includes("font:800 clamp(1rem,4.3vw,1.75rem)"));
}

// Independently compare every period with its own accrued target.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const a=classic.indexOf("function periodGoalStatus("),b=classic.indexOf("function periodGoalLabel(",a);
 const ctx=vm.createContext({Number});
 vm.runInContext(classic.slice(a,b),ctx);
 const compare=vm.runInContext("periodGoalStatus",ctx);
 for(const goal of [221,623,10000,58525]){
   assert.equal(compare(goal-1,goal),"short");
   assert.equal(compare(goal,goal),"complete");
   assert.equal(compare(goal+1,goal),"complete");
 }
 assert.equal(compare(null,221),"unknown");
 assert.equal(compare(270,null),"unknown");
}

// Compare with the verified goal actually displayed, not an incomplete subtotal.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const a=classic.indexOf("function periodGoalStatus("),b=classic.indexOf("function periodGoalLabel(",a);
 const ctx=vm.createContext({Number});
 vm.runInContext(classic.slice(a,b),ctx);
 const goal=vm.runInContext("periodDisplayedVerifiedGoal",ctx),compare=vm.runInContext("periodGoalStatus",ctx);
 assert.equal(compare(221,goal(null,221)),"complete");
 assert.equal(compare(220,goal(null,221)),"short");
 assert.equal(compare(221,goal(222,221)),"short");
 assert.equal(compare(221,goal(null,undefined)),"unknown");
 assert.equal(compare(222,goal(221,999)),"complete");
 const css=fs.readFileSync("public/dashboard-reference.css","utf8");
 assert(css.includes(".dashboard-period-copy strong[data-period]{font:800 clamp(2rem,8.6vw,3.5rem)"));
 assert(css.includes(".dashboard-period-numbers .dashboard-period-goal{grid-row:2;grid-column:1;align-items:flex-end;justify-content:flex-end;align-self:end;text-align:right;direction:ltr"));
 assert(css.includes(".dashboard-period-numbers .dashboard-period-goal bdi{font:700 clamp(.72rem,3vw,1.15rem)"));
}

 // Cached and partial targets may be displayed, but must remain white until verified.
 {
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const a=classic.indexOf("function periodGoalStatus("),b=classic.indexOf("function periodGoalLabel(",a);
 const ctx=vm.createContext({Number});
 vm.runInContext(classic.slice(a,b),ctx);
 const compare=vm.runInContext("periodCardComparison",ctx);
 for(const [count,goal,cached,partial,expected] of [[200,200,undefined,null,"complete"],[201,200,undefined,null,"complete"],[199,200,undefined,null,"short"],[200,null,200,100,"unknown"],[200,null,undefined,200,"unknown"],[199,null,undefined,200,"unknown"],[200,0,undefined,null,"unknown"],[200,null,0,100,"unknown"],[199,null,200,100,"unknown"],[200,null,undefined,null,"unknown"],[null,200,undefined,null,"unknown"]]){
  const result=compare(count,goal,cached,partial);assert.equal(result.status,expected);
  assert.equal(result.color,expected==="complete"?"#6effa0":expected==="short"?"#ff777f":"#ffffff");
 }
 const partial=compare(200,null,undefined,200);
 assert.equal(partial.quality,"partial");assert.equal(partial.displayed,200);assert.equal(partial.celebrate,false);
 const markup=classic.slice(classic.indexOf("function metricPeriodCards("),classic.indexOf("// Local visual welcome"));
 assert(markup.includes('combinedPeriodComparison(m,f,combinedSideCount("male",key),combinedSideCount("female",key))'));
 const daily=compare(284,null,999,221,true);
 assert.equal(daily.displayed,221);assert.equal(daily.status,'complete');assert.equal(daily.celebrate,true);assert.equal(daily.quality,'configured');
 assert.equal(compare(528,null,undefined,623,true).status,'short');
 assert.equal(compare(527,null,undefined,623,true).status,'short');
 assert.equal(compare(284,null,undefined,221,false).status,'unknown');
 assert.equal(compare(null,null,undefined,221,true).status,'unknown');
 assert(!markup.includes("≥ "));
 assert(markup.includes("style=\"color:")&&markup.includes("-webkit-text-fill-color:"));
 }

// Achievement fireworks run one hour, do not restart on rendering or refresh.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const a=classic.indexOf("function periodFireworkState("),b=classic.indexOf("function periodFireworkKey(",a);
 const ctx=vm.createContext({periodFireworkDuration:3600000});
 vm.runInContext(classic.slice(a,b),ctx);
 const state=vm.runInContext("periodFireworkState",ctx);
 const first=state(null,true,1000);assert.equal(first.until,3601000);
 assert.equal(state(first,true,2000).until,3601000);
 assert.equal(state(first,true,4000000).until,3601000);
 assert.equal(state(first,null,2000).until,3601000);
 assert.equal(state(first,false,2000),null);
 assert.equal(state(null,true,4000000).until,7600000);
 assert(!classic.includes("mountFireworks(card,Infinity)"));
 const css=fs.readFileSync("public/dashboard-reference.css","utf8");assert(css.includes("animation-duration:1250ms"));
}

// Group card and reader must use the same dated ledger; summary may lag.
{
 const a=source.indexOf("function memberGroupDailyGoal("),b=source.indexOf("function groupHistoryMarkup(",a);
 const h=source.indexOf("function heroReadingState("),e=source.indexOf("// Reader-only Arabic ticker",h);
 assert(a>=0&&b>a&&h>=0&&e>h);
 const state={groupDays:{"2026-11-26":{count:110}},groupMember:{day:"2026-11-26",today:90,total:350}};
 const ctx=vm.createContext({state,groupReadingDay:()=>"2026-11-26",window:{duroodMemberGroupTargets:()=>({dailyGoal:100}),duroodAggregateGroupTargets:()=>({yearlyGoal:1000})}});
 vm.runInContext(source.slice(a,b)+source.slice(h,e),ctx);
 const read=vm.runInContext("heroReadingState",ctx);
 assert.equal(read(true,{},state.groupMember).todayCount,110);
 assert.equal(read(true,{},state.groupMember).dayLeft,0);
 assert.equal(read(true,{},state.groupMember).total,350);
 state.groupDays={};assert.equal(read(true,{},state.groupMember).todayCount,90);
 assert(source.includes('if(state.mode==="group-reader")refreshHeroReader();else if(state.mode==="list")render();'));
}

// The Durood reader and its outside group card share the confirmed total, not a narrower ledger.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const a=classic.indexOf("function verifiedOwnDuroodTotal("),b=classic.indexOf("function ownGroupTotalText(",a);
 const ctx=vm.createContext({window:{},currentUser:()=>({uid:"member"}),ownerViewingWomen:()=>false,savedMemberWirds:new Map([["member",324]]),savedMemberWirdsComplete:true,dayCount:()=>100,globalDateKey:()=>"2026-11-26"});
 vm.runInContext(classic.slice(a,b),ctx);
 assert.equal(ctx.window.duroodGroupReaderFigures().total,324);
 assert.equal(ctx.window.duroodGroupReaderFigures().today,100);
 assert(classic.includes("const saved=verifiedOwnDuroodTotal();"));assert(classic.includes("duroodGroupCounterSummary(true,true)"));
 assert(groupCardMarkup.includes("figures?.total??null"));
 assert(groupCardMarkup.includes("صرف گروپ وظیفے میں درج شمار"));
}

// Both dashboard views consume the same verified aggregate targets, including the blue cards.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const a=classic.indexOf("const combinedValid="),b=classic.indexOf("function combinedSideTargets",a);
 const c=classic.indexOf("const combinedTargetKeys="),d=classic.indexOf("function targetAuditProgressMarkup",c);
 const male={dailyGoal:221,yearlyGoal:58525,today:221,week:844,month:844,year:844};
 const female={dailyGoal:100,yearlyGoal:26500,today:100,week:100,month:100,year:100};
 const ctx=vm.createContext({combinedGoalRows:null,combinedPublishedTargets:{day:"2026-11-27",male,female},dashboardGroupSettings:{},combinedSideTargets:r=>r[0],globalDateKey:()=>"2026-11-27",currentUser:()=>({isOwner:false}),window:{duroodCurrentSide:"female"},ownerGoalRows:[female],dashboardPartialGoalRows:null,formatNumber:String,esc:String,annualTargetPeriod:()=>null,groupSessionCountdown:()=>""});
 vm.runInContext(classic.slice(a,b)+classic.slice(c,d),ctx);
 const blue=vm.runInContext("dashboardTargetCards()",ctx);
 for(const v of ["321","85025","M 221 + F 100","M 58525 + F 26500"])assert(blue.includes(v),v);
 ctx.window.duroodCurrentSide="male";ctx.ownerGoalRows=[male];
 assert.equal(vm.runInContext("dashboardTargetCards()",ctx),blue);
 ctx.combinedGoalRows={male:[male],female:null};
 const payload=vm.runInContext("combinedLiveTargets()",ctx);
 assert.equal(payload.male.dailyGoal,221);assert.equal(payload.female.dailyGoal,100);
 const compare=vm.runInContext("combinedPeriodComparison",ctx);
 assert.equal(compare(221,100,0,5).goal,321);assert.equal(compare(844,100,629,31).status,"short");
 assert.equal(compare(221,0,221,0).celebrate,true);
}

// Date navigation is available to all signed-in members, without granting
// cross-gender reader access or owner-only historical repair privileges.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const overview=classic.slice(classic.indexOf("function overview()"),classic.indexOf("function simulateSave()"));
 assert(overview.includes('currentUser()?.uid?\'<div class="reader-date-nav"'));
 const handler=classic.slice(classic.indexOf("if (action === 'reader-list-day')"),classic.indexOf("if (action === 'record')"));
 assert(handler.includes("!currentUser()?.uid")&&handler.includes("next>today")&&handler.includes("readerListDay=next===today?null:next"));
 assert(handler.includes("currentUser()?.isOwner&&readerDayLabel()===legacyRepairDay"));
 const watch=classic.slice(classic.indexOf("function watchReaderDate(day)"),classic.indexOf("window.duroodWatchReaderDate=watchReaderDate;"));
 assert(watch.includes("!currentProfile?.uid")&&watch.includes('collection(sideRef,"days",day,"readers")'));
 assert(watch.includes('repairReady=currentProfile?.role!=="owner"'));
 const readerRule=rules.slice(rules.indexOf("match /genderStats/{gender}/days/{day}/readers/{uid}"));
 assert(readerRule.includes("allow read: if validGender(gender) && (owner() || (currentMember() && myGender()==gender));"));
}

// Group daily obligations never carry forward prior excess or shortfall.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const a=classic.indexOf("function dailyCarryTarget("),b=classic.indexOf("function dashboardDailyCarry(",a);
 const ctx=vm.createContext({combinedValid:n=>Number.isSafeInteger(n)&&n>=0});
 vm.runInContext(classic.slice(a,b),ctx);
 const carry=vm.runInContext("dailyCarryTarget",ctx);
 for(const [daily,accrued,allRead,todayRead] of [[100,100,1000,1000],[100,200,1000,0],[100,300,1000,0],[100,300,0,0]]){
  const r=carry(daily,accrued,allRead,todayRead);
  assert.equal(r.total,100);assert.equal(r.pending,0);
 }
 assert.equal(carry(null,100,0,0),null);
}
{
 const personal=vm.runInContext("personalEffectiveTarget",ctx);
 const task={kind:"fixed",startDate:"2026-11-01",endDate:"2026-12-11",goal:125000,day:"2026-11-01",today:5000,total:5000,dailyLedger:{"2026-11-01":{count:5000}}};
 assert.equal(f.targetForDay(task,"2026-11-01"),3049);
 assert.equal(personal(task,"2026-11-02"),1098);
 assert.equal(personal({...task,kind:"daily",goal:100,day:"2026-11-01",today:1000,dailyLedger:{"2026-11-01":{count:1000}}},"2026-11-02"),-800);
}
// Admin welcome configuration keeps valid settings and defaults invalid values.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const a=classic.indexOf("const defaultDashboardWelcome="),b=classic.indexOf("function applyDashboardWelcome(",a);
 const ctx=vm.createContext({});vm.runInContext(classic.slice(a,b),ctx);
 const normalize=vm.runInContext("normalizeDashboardWelcome",ctx);
 assert.equal(normalize(null).duration,30);assert.equal(normalize({duration:10,repeat:0,enabled:false,message:"Welcome",showName:false}).repeat,0);
 assert.equal(normalize({duration:999,message:""}).duration,30);assert.equal(normalize({enabled:false}).enabled,false);
 assert(classic.includes("person.isOwner?welcomeSettingsMarkup()"));assert(classic.includes('currentProfile.role!=="owner"'));
 const themes=fs.readFileSync("public/app-theme.js","utf8");const presets=JSON.parse(themes.match(/const presets=(\[.*\]);/)[1]);assert.equal(presets.length,12);assert.equal(new Set(presets.map(t=>t.id)).size,12);for(const t of presets)assert.equal(t.colors.length,12);
}

// Every decorative theme supplies readable paired foreground and background colors.
{
 const css=fs.readFileSync("public/theme-contrast.css","utf8");
 const luminance=hex=>{const rgb=hex.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]};
 const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
 for(const theme of ["prism-ocean","royal-mosaic","garden-studio","sunset-gallery","nordic-canvas","candy-boutique","desert-atlas","alpine-paper","midnight-jewel","noir-aurora","velvet-lounge","cosmic-onyx"]){
  const block=css.match(new RegExp(':root\\[data-theme="'+theme+'"\\]\\{([^}]+)\\}'))[1];
  const t=Object.fromEntries([...block.matchAll(/--ui-([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map(m=>[m[1],m[2]]));
  for(const [a,b] of [["ink","page"],["ink","surface"],["ink","field"],["ink","raised"],["muted","field"],["on-primary","primary"],["on-selected","selected"],["good","surface"],["bad","surface"],["manual","surface"]])assert(contrast(t[a],t[b])>=4.5,theme+" "+a+"/"+b+" contrast "+contrast(t[a],t[b]));
 }
 assert(css.includes("-webkit-text-fill-color:var(--ui-ink)!important"));
 assert(css.includes("input[readonly]")&&css.includes("::placeholder")&&css.includes("theme-option"));
}

// The audit footer keeps both genders separate and totals only confirmed member rows.
{
 const classic=fs.readFileSync("public/classic-app.html","utf8");
 const start=classic.indexOf("function targetAuditReadTotal("),end=classic.indexOf("function targetAuditMarkup()",start);
 assert(start>=0&&end>start);
 const ctx=vm.createContext({combinedNumber:n=>Number.isSafeInteger(n)?String(n):"—"});
 vm.runInContext(classic.slice(start,end),ctx);
 assert.equal(vm.runInContext('targetAuditReadTotal([{uid:"a"},{uid:"b"}],new Map([["a",882],["z",99]]))',ctx),882);
 assert.equal(vm.runInContext('targetAuditReadTotal([{uid:"a"}],null)',ctx),null);
 assert.match(vm.runInContext('targetAuditSplit(221,169)',ctx),/M 221.*\+ F 169/);
 assert.match(vm.runInContext('targetAuditSplit(null,0)',ctx),/M —.*\+ F 0/);
}

// Offline attendance is journaled before any network write, survives a new workspace, and
// preserves individual prayer statuses rather than replacing the whole day.
{
 const source=fs.readFileSync("public/offline-session.js","utf8").replace(/^import[^\n]*\n/gm,"").replace("export function","function");
 const values=new Map(),localStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};
 const navigator={onLine:false},auth={currentUser:{uid:"test-user"}},window={addEventListener(){}};
 const writes=[];let verified=true;
 const ctx=vm.createContext({localStorage,navigator,auth,window,crypto:{randomUUID:()=>"test-id"},setInterval(){},console,doc:(...args)=>args,setDoc:async(...args)=>writes.push(args),serverTimestamp:()=>0,createDurableTasbihSync:()=>({stop(){}})});
 vm.runInContext(source,ctx);
 const first=vm.runInContext("createOfflineSession",ctx)({auth,db:{},blocked:()=>false,isVerified:()=>verified});
 assert.equal(window.duroodQueuePrayer("test-user","2026-11-28",{fajr:"jamat"}),true);
 assert.equal(writes.length,0);
 const restored=vm.runInContext("createOfflineSession",ctx)({auth,db:{},blocked:()=>false,isVerified:()=>verified});
 navigator.onLine=true;verified=false;await restored.flushPrayers();assert.equal(writes.length,0);
 verified=true;await restored.flushPrayers();assert.equal(writes.length,1);
 assert.equal(writes[0][1].statuses.fajr,"jamat");assert.equal(writes[0][2].merge,true);
 await restored.flushPrayers();assert.equal(writes.length,1);
 assert.equal(window.duroodQueuePrayer("other-user","2026-11-28",{fajr:"solo"}),false);
 console.log("Offline attendance persistence, verified replay and account isolation passed.");
}

// Last tap interval is not session average; seconds always show one decimal.
{
 const source=fs.readFileSync("public/wazaif.js","utf8");
 const a=source.indexOf("function lastTapDurationText("),b=source.indexOf("function elapsedTime(",a);
 assert(a>=0&&b>a);
 const ctx=vm.createContext({});vm.runInContext(source.slice(a,b),ctx);
 const duration=vm.runInContext("lastTapDurationText",ctx);
 assert.equal(duration(0),"—");assert.equal(duration(1234),"1.2");assert.equal(duration(2500),"2.5");assert.equal(duration(75),"0.1");assert.equal(duration(1100),"1.1");assert.equal(duration(1000),"1.0");assert.equal(duration(NaN),"—");
 assert(source.indexOf('state.tapGapMs=gap;')>source.indexOf('if(!wzSync.enqueue({taskId:state.mode'));
 assert(source.includes('id="wz-last-tap-duration"')&&source.includes('lastTapDurationText(state.tapGapMs)'));
}

// Audit: strict dates, timer independent of sync, midnight rollover retains old dated journal.
{
 const source=fs.readFileSync("public/wazaif.js","utf8");
 const a=source.indexOf("const dayOk="),b=source.indexOf("const spanDays=",a);
 const ctx=vm.createContext({Date,Number});vm.runInContext(source.slice(a,b),ctx);
 const valid=vm.runInContext("dayOk",ctx);
 assert.equal(valid("2026-02-30"),false);assert.equal(valid("2028-02-29"),true);
 assert(source.includes("value/(1000*state.clockTapCount)"));
 const start=source.indexOf("function rollPersonalReadingDay("),end=source.indexOf("function tap(",start);
 let refreshed=0;
 const clock=vm.createContext({readingDay:()=>"2026-11-30",state:{seenDay:"2026-11-29",mode:"personal-reader",draftDay:"2026-11-29",tapQueue:17,readerId:"fixed",personal:[{id:"fixed"}]},canEnterDay:()=>true,$:()=>null,refreshHeroReader:()=>{refreshed++;}});
 vm.runInContext(source.slice(start,end)+"\nrollPersonalReadingDay()",clock);
 assert.equal(clock.state.draftDay,"2026-11-30");assert.equal(clock.state.tapQueue,17);assert.equal(refreshed,1,"midnight refreshes the daily progress line");
 clock.state.seenDay="2026-11-29";clock.state.draftDay="2026-11-29";
 clock.canEnterDay=(_,day)=>day==="2026-11-29";
 vm.runInContext("rollPersonalReadingDay()",clock);
 assert.equal(clock.state.draftDay,"2026-11-29","expired fixed plan keeps its last valid date at midnight");
}

// Multi-phrase sharing retains every verified source phrase; the receiver supplies fresh goals.
assert(sharing.includes("outgoing.extraPhrases=data.extraPhrases.map"));
assert(sharing.includes("config.extraPhrases=extra.map") && sharing.includes("config.goal=goal+extraGoals.reduce"));
assert(source.includes('extraGoals:data.getAll("extraGoal").map(Number)'));
assert(!source.includes("متعدد عبارتوں کا شیئر فی الحال دستیاب نہیں۔"));
assert(rules.includes("d.get('extraPhrases',[]) == origin.get('extraPhrases',[])"));

// Received tasks prefill source goals and dates, then become independent private tasks.
assert(source.includes('esc(firstPhraseGoal(item))') && source.includes('esc(p.goal)'));
assert(source.includes('dayOk(item.startDate)?item.startDate:readingDay()'));
assert(source.includes('state.inbox=state.inbox.filter(item=>item.id!==id)'));
assert(sharing.includes('tx.set(newItem,{...config,uid,total:0,today:0') && sharing.includes('tx.delete(received)'));

// Signed personal dated ledger: surplus, next-day credit, and historical debt.
{
 const start=source.indexOf("function datedProgress(record){"),end=source.indexOf("function historyEditMarkup",start);
 const hs=source.indexOf("function wazifaHistoryMarkup(record){"),he=source.indexOf("function memberGroupDailyGoal",hs);
 const ctx=vm.createContext({readingDay:()=>"2026-11-15",dayOk:x=>!!x,addDays:(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10),pausedOn:()=>false,targetForDay:()=>3000,state:{historyLimit:60},readingPace:()=>0,readingSources:(_,n)=>({tasbih:0,manual:n}),fmt:String,fmtSigned:String,esc:String,displayRecordDate:String,durationText:()=>"",heroIcon:()=>""});
 vm.runInContext(source.slice(start,end)+source.slice(hs,he),ctx);
 const task={kind:"daily",startDate:"2026-11-12",total:12000,dailyLedger:{"2026-11-12":{count:7000},"2026-11-14":{count:5000}}};
 const rows=ctx.datedProgress(task);
 assert.deepEqual(Array.from(rows,r=>r.netGoal),[3000,-1000,2000,0]);
 assert.deepEqual(Array.from(rows,r=>r.netGoal-r.count),[-4000,-1000,-3000,0]);
 let html=ctx.wazifaHistoryMarkup(task);
 assert(html.includes("4000 زائد پڑھا گیا")&&html.includes("1000 زائد پڑھا گیا")&&html.includes("3000 زائد پڑھا گیا")&&html.includes("ہدف مکمل"));
 const debt={...task,total:12000,dailyLedger:{"2026-11-12":{count:1000},"2026-11-13":{count:11000}}};
 const cleared=ctx.wazifaHistoryMarkup(debt);
 assert(cleared.includes("بقایا مکمل، ہدف پورا"));
 assert(!cleared.includes("wz-day-pending"),"all historical arrears clear when the latest cumulative target is met");
 const partial={...task,total:2000,dailyLedger:{"2026-11-12":{count:1000},"2026-11-13":{count:1000}}};
 assert(ctx.wazifaHistoryMarkup(partial).includes("2000 بقایا"),"unsettled arrears remain red");
 const after={...debt,total:12000,dailyLedger:{"2026-11-12":{count:1000},"2026-11-13":{count:5000}}};
 assert.equal(ctx.datedProgress(after)[0].remaining,0,"settled past days stay green even if new debt arises");
 assert.equal(ctx.datedProgress(after)[3].remaining,6000);
}

// Completed fixed plans stop creating empty date rows after their scheduled end.
{
 const a=source.indexOf("function datedProgress(record){"),b=source.indexOf("function historyEditMarkup",a);
 vm.runInContext(source.slice(a,b),ctx);
 const fixed={kind:"fixed",startDate:"2026-10-01",endDate:"2026-10-30",goal:125000,total:125000,dailyLedger:{"2026-10-30":{count:125000},"2026-10-31":{count:0}}};
 const rows=ctx.datedProgress(fixed);
 assert.equal(rows.length,30);
 assert.equal(rows.at(-1).day,"2026-10-30");
 assert.equal(rows.at(-1).remaining,0);
 assert.equal(ctx.datedProgress({...fixed,total:0,dailyLedger:{}}).length,30,"expired incomplete plans also stop generating empty rows");
 const next={mode:"fixed",startDate:"2026-11-03",endDate:"2026-11-05",goal:30};
 const extended=ctx.datedProgress({...fixed,continuePeriods:[next]});
 assert.equal(extended.length,33);
 assert.equal(extended.at(-1).day,"2026-11-05");
 assert(!extended.some(r=>r.day==="2026-11-02"));
 const daily={mode:"daily",startDate:"2026-11-08",goal:10};
 assert.equal(ctx.datedProgress({...fixed,continuePeriods:[next,daily]}).at(-1).day,"2026-11-24");
 assert(ctx.datedProgress({...fixed,dailyLedger:{...fixed.dailyLedger,"2026-11-01":{count:5}}}).some(r=>r.day==="2026-11-01"&&r.count===5),"real legacy counts are not discarded");
}
 
// Large manually entered totals are accepted without altering the 1000-count
// secure transaction/receipt size. Removals cannot exceed the saved date.
{
 const a=source.indexOf("function validManualAmount("),b=source.indexOf("function manualReceipt(",a);
 assert(a>=0&&b>a);
 const ctx=vm.createContext({});vm.runInContext(source.slice(a,b),ctx);
 const valid=ctx.validManualAmount;
 for(const amount of [5000,10000,14173,14899,125000,1000000000]){
  assert(valid(String(amount),amount,"add",0));
  assert(valid("+"+amount,amount,"add",0));
 }
 assert(!valid("-14173",14173,"remove",0));
 assert(valid("-14173",14173,"remove",14173));
 assert(!valid("1.5",1.5,"add",0));
 assert(!valid("1000000001",1000000001,"add",0));
 assert(source.includes("const step=Math.min(1000,amount-op.saved);"));
 assert(source.includes("syncId:manualReceipt(op.token,index)"));
}

// Manual plus/minus editor has only Save; backdrop tap never submits.
{
 const a=source.indexOf("function historyEditMarkup("),b=source.indexOf("function wazifaHistoryMarkup(",a);
 assert(source.slice(a,b).includes('type="submit"'));
 assert(!source.slice(a,b).includes("history-cancel"));
 const c=source.indexOf("function isManualBackdropClick("),d=source.indexOf("function closeManualEdit(",c);
 const ctx=vm.createContext({});vm.runInContext(source.slice(c,d),ctx);
 const modal={open:true,getBoundingClientRect:()=>({left:20,right:320,top:100,bottom:400})};
 assert(ctx.isManualBackdropClick({target:modal,clientX:5,clientY:200},modal));
 assert(!ctx.isManualBackdropClick({target:modal,clientX:100,clientY:200},modal));
 assert(!ctx.isManualBackdropClick({target:{},clientX:5,clientY:200},modal));
}

// Family readers merge into the identical ranked card list; no separate heading or duplicate.
{
 const html=fs.readFileSync("public/classic-app.html","utf8");
 const start=html.indexOf("function readerList(){"),end=html.indexOf("const dashboardCountStart=",start);
 const uid="family-id",photo="data:image/jpeg;base64,AAAA";
 const ctx=vm.createContext({readerListDay:null,todayReaders:[{uid:"native",name:"Native",total:100,manualTotal:3}],previousDayReaders:null,
   readerListError:false,users:[{uid:"native",id:1,gender:"Female",name:"Native"}],currentUser:()=>({uid:"owner",isOwner:true}),
   window:{duroodCurrentSide:"female",duroodMemberLoginStatus:{presenceReady:true}},
   familyReaderRows:[{uid,name:"Ahad",total:249,manualTotal:0,lastTap:Date.now()}],
   familyDisplayMeta:new Map([[uid,{label:"M3 A3",level:2}]]),familyPortraits:new Map([[uid,photo]]),familyPresence:new Map(),
   presenceOnline:who=>who===uid,memberLevel:()=>0,readerGoalsByUid:new Map([[uid,[{goal:500}]]]),
   readerCountAndTarget:(r,d,g)=>r.total+" / "+(g?.[0]?.goal??100),readerDayLabel:()=>"2026-12-05",memberReaderGoalRows:null,
   dailyProgressMarkup:()=>'<span>Daily Progress</span>',timeFormat:{format:()=>"12:30"},formatNumber:String,displayNumber:String,displayId:()=>"F1 A1",esc:String,tr:x=>x,avatar:p=>p.photo||"avatar"});
 vm.runInContext(html.slice(start,end),ctx);
 const markup=vm.runInContext("readerList()",ctx);
 assert.equal((markup.match(/<ol class="reader-list">/g)||[]).length,1);
 assert(markup.indexOf("Ahad")<markup.indexOf("Native"));
 assert(markup.includes(photo)&&markup.includes("M3 A3")&&markup.includes("Level 2")&&!markup.includes("Online · reading")&&!markup.includes("Last reading")&&markup.includes("500"));
 assert(!markup.includes("Family · daily Wazifa"));
}

// Fixed-plan catch-up preserves the normal daily goal and spreads today's
// outstanding balance over the future remaining reading days.
{
 const context={
  readingDay:()=>"2026-12-07",
  visibleWazifaPeriod:()=>({mode:"fixed",startDate:"2026-11-12",endDate:"2026-12-22"}),
  dayOk:day=>/^\d{4}-\d{2}-\d{2}$/.test(day),
  addDays:(day,n)=>new Date(Date.parse(day+"T12:00:00Z")+n*86400000).toISOString().slice(0,10),
  selectedDayFigures:()=>({pending:16914,goal:18084,read:1170}),
  targetForDay:()=>3049,pausedOn:()=>false,savedOn:()=>false
 };
 vm.createContext(context);
 vm.runInContext(source.slice(source.indexOf("function redistributedDailyTarget("),source.indexOf("function fiveTargetProgress(")),context);
 const result=context.redistributedDailyTarget({},{});
 assert.equal(result.days,15);assert.equal(result.extra,1128);assert.equal(result.target,4177);
 assert.equal(result.base,3049);
 assert.equal(result.remaining,3007);
 context.fmt=n=>new Intl.NumberFormat("en").format(n);
 context.fmtSigned=context.fmt;
 assert.equal(context.overallProgressDetail(125000,64786),"125,000 − 64,786 = 60,214");
 assert.equal(context.overallProgressDetail(125000,64787),"125,000 − 64,787 = 60,213");
 assert.equal(context.catchupDetailText(result),"4,177 − 1,170 = 3,007");
 assert.equal(context.catchupDetailText({target:100,read:110}),"100 − 110 = −10");
 context.selectedDayFigures=()=>({pending:0,goal:3049,read:3049});
 assert.equal(context.redistributedDailyTarget({},{}).extra,0);
 context.selectedDayFigures=()=>({pending:50,goal:150,read:100});
 assert.equal(context.redistributedDailyTarget({},{}, "2026-12-22").target,150);
 context.visibleWazifaPeriod=()=>({mode:"daily",startDate:"2026-11-12",endDate:""});
 assert.equal(context.redistributedDailyTarget({},{}),null);
}


// A fixed personal plan must show the catch-up bar instead of the original
// separate daily bar; all three values share the same header as the percentage.
assert(source.includes('(catchup?\'hidden\':\'\')'),"Hide the original daily bar when the combined target is available");
assert(source.includes('originalRow.hidden=!!catchup'),"Preserve two visible bars as the current period changes");
assert(source.includes('fmt(catchup.target)+" − "+fmt(catchup.read)+" = "'));
assert(!source.includes('id="wz-catchup-count"'),"No additional catch-up detail line");


// Restore two visible progress tracks, with the remaining amount updated live.
assert(!source.includes('id="wz-catchup-daily-bar"'));
assert(source.includes('set("wz-catchup-detail",catchupDetailText(catchup))'));
assert(source.includes('id="wz-catchup-remaining"'));

// Tap notifications are coalesced, while durable enqueue and immediate dial
// updates remain on the original pointer handler.
{
 const start=source.indexOf("let wzHeroRefreshTimer=null;");
 const end=source.indexOf("function updateWzSyncStatus()",start);
 let callbacks=[],refreshes=0;
 const ctx=vm.createContext({state:{mode:"personal-reader"},setTimeout:fn=>{callbacks.push(fn);return callbacks.length;},refreshHeroReader:()=>refreshes++});
 vm.runInContext(source.slice(start,end),ctx);
 for(let i=0;i<30;i++)ctx.scheduleHeroReaderRefresh();
 assert.equal(refreshes,0);assert.equal(callbacks.length,1);
 callbacks.shift()();assert.equal(refreshes,1);
 ctx.scheduleHeroReaderRefresh();ctx.state.mode="list";callbacks.shift()();assert.equal(refreshes,1);
 const text={data:"1",nodeType:3};
 const el={textContent:"1",childNodes:[text],firstChild:text};
 ctx.setWzText(el,"2");assert.equal(text.data,"2","count updates preserve the existing DOM text node");
}
assert(readerMarkupSource.includes('id="wz-overall-detail"'));
assert(source.includes('set("wz-overall-detail",overallProgressDetail(s.totalGoal,progressRead))'));
assert(source.includes('if(prev?.effect?.target===line&&wzTickerSignature===signature'));

// The red bar uses exactly the same selected-date figures as the five tiles.
{
 const ctx=vm.createContext({fmt:n=>new Intl.NumberFormat("en").format(n),fmtSigned:n=>new Intl.NumberFormat("en").format(n)});
 vm.runInContext(source.slice(source.indexOf("function fiveTargetProgress("),source.indexOf("function fiveTargetLine(")),ctx);
 assert.equal(ctx.fiveTargetDetail({goal:18084,read:3596}),"18,084 − 3,596 = 14,488");
 assert.equal(ctx.fiveTargetProgress({goal:18084,read:3596}).toFixed(2),"19.88");
 assert.equal(ctx.fiveTargetProgress({goal:18084,read:3597}).toFixed(2),"19.89");
}

// Reader V64: the feedback controls sit immediately above Arabic, and neither
// runtime diagnostic takes visual space in the healthy state. Sync failures are visible. Pause/Play preserves animation phase.
{
 assert(readerMarkupSource.includes('id="wz-sync-status" class="wz-help" role="status" hidden')&&!readerMarkupSource.includes('id="wz-motor-status"'));
 assert(readerMarkupSource.indexOf('class="wz-reader-feedback"')>readerMarkupSource.indexOf('class="wz-reader-controls-row'));
 assert(readerMarkupSource.indexOf('class="wz-reader-feedback"')<readerMarkupSource.indexOf('arabicTickerMarkup('));
 const markup=source.slice(source.indexOf("function arabicTickerMarkup("),source.indexOf("let wzTickerAnimation="));
 assert(markup.indexOf("ticker-speed-up")<markup.indexOf("ticker-toggle-pause")&&markup.indexOf("ticker-toggle-pause")<markup.indexOf("ticker-font-down"));
 let animations=0,pauses=0,plays=0;
 const line={textContent:"test",scrollWidth:600,style:{},animate(){animations++;return {effect:{target:this,getTiming:()=>({duration:3000})},currentTime:0,playState:"running",pause(){pauses++;this.playState="paused"},play(){plays++;this.playState="running"},cancel(){this.playState="idle"}};}};
 const viewport={clientWidth:300,style:{setProperty(){}},querySelector:()=>line};
 const button={setAttribute(k,v){this[k]=v;}};
 const ctx=vm.createContext({state:{immersive:false},setWzText:(n,v)=>{n.textContent=v;},$:(q)=>q.includes("ticker-toggle-pause")?button:q.endsWith("wz-ticker-window")?viewport:q.endsWith("wz-ticker-text")?line:null,localStorage:{getItem:()=>null}});
 vm.runInContext(source.slice(source.indexOf("let wzArabicSpeed="),source.indexOf('window.addEventListener("resize",()=>requestAnimationFrame',source.indexOf("let wzArabicSpeed="))),ctx);
 ctx.syncArabicTicker();ctx.syncArabicTicker();assert.equal(animations,1);
 vm.runInContext("wzTickerAnimation.currentTime=1234;wzArabicPaused=true;applyArabicTickerPause()",ctx);assert.equal(pauses,1);assert.equal(line.style.animationPlayState,"paused");
 ctx.syncArabicTicker();assert.equal(animations,1);assert.equal(vm.runInContext("wzTickerAnimation.currentTime",ctx),1234);
 vm.runInContext("wzArabicPaused=false;applyArabicTickerPause()",ctx);assert.equal(plays,1);assert.equal(vm.runInContext("wzTickerAnimation.currentTime",ctx),1234);
 assert.equal(line.style.animationPlayState,"running");
}

// Daily personal reader: use accrued dated targets (not a single day's goal),
// separate previous debt from today's actual target, and update as queued
// catch-up readings arrive. The persisted ledger is never changed here.
{
 const today="2026-12-15",start="2026-11-12";
 const task={id:"W-4",kind:"daily",goal:300,startDate:start,day:"2026-12-02",today:300,total:3000,dailyLedger:{}};
 for(let i=0;i<10;i++){const date=new Date(Date.parse(start)+i*86400000).toISOString().slice(0,10);task.dailyLedger[date]={count:300,tasbihCount:300};}
 task.day="2026-11-21";
 let queued=0;
 const ctx=vm.createContext({readingDay:()=>today,dayOk:x=>!!x,addDays:(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10),
 pausedOn:()=>false,targetForDay:()=>300,readingSources:(_,n)=>({tasbih:n,manual:0}),wzSync:{pending:(id,day,source)=>!source||source==="tasbih"?queued:0},
 fixedPlan:()=>null,continuationActive:()=>false,state:{draftDay:today}});
 const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 vm.runInContext(section("function datedProgress(record){","function historyEditMarkup(")+section("function selectedDayFigures(","// Read-only catch-up advice")+section("function heroReadingState(","// Reader-only Arabic ticker"),ctx);
 let r=ctx.heroReadingState(false,task,task);
 assert.equal(r.totalGoal,10200);assert.equal(r.total,3000);assert.equal(r.progressRead,3000);assert.equal(r.left,7200);
 assert.equal(r.percent.toFixed(2),"29.41");assert.equal(r.dailyGoal,300);assert.equal(r.previous,6900);assert.equal(r.dayLeft,7200);
 queued=400;r=ctx.heroReadingState(false,task,task);
 assert.equal(r.total,3400);assert.equal(r.progressRead,3400);assert.equal(r.left,6800);
 assert.equal(r.todayCount,400);assert.equal(r.previous,6800);assert.equal(r.dayLeft,6800);
 assert.equal(task.total,3000);assert.equal(Object.keys(task.dailyLedger).length,10);
 queued=0;
 const legacy={...task,total:3500};r=ctx.heroReadingState(false,legacy,legacy);
 assert.equal(r.total,3500);assert.equal(r.progressRead,3000);assert.equal(r.left,7200,"undated legacy records never erase dated obligations");
 assert(source.includes('id="wz-mini-previous"')||source.includes('"wz-mini-previous"'));
}

 // Manual save receipt math: daily values take precedence over lifetime balances.
 {
 const a=source.indexOf("function receiptMath("),b=source.indexOf("function receiptLabel(",a);
 const context=vm.createContext({fmt:n=>Number(n).toLocaleString("en"),Number,Math});
 vm.runInContext(source.slice(a,b),context);
 const getMath=vm.runInContext("receiptMath",context),merge=vm.runInContext("mergeReceiptMath",context),equation=vm.runInContext("receiptEquation",context);
 const first={beforeDay:3100,afterDay:3200,beforeTotal:90039,afterTotal:90139,delta:100};
 assert.equal(equation(getMath(first)),"3,100 + 100 = 3,200");
 assert.equal(equation(getMath({beforeDay:3200,afterDay:3090,delta:-110})),"3,200 − 110 = 3,090");
 assert.equal(getMath({beforeTotal:90039,afterTotal:90139,delta:100}).kind,"total");
 assert.equal(equation(merge(merge(null,first),{beforeDay:3200,afterDay:3310,delta:110})),"3,100 + 210 = 3,310");
 assert.equal(equation(merge(merge(null,first),{beforeDay:3300,afterDay:3410,delta:110})),"","Concurrent intervening receipts must not create a false equation");
 assert.equal(equation(getMath({beforeDay:3100,afterDay:3299,delta:100})),"");
 assert(source.includes('where("day","==",day)')&&source.includes('getDocsFromServer(query(ref,...filters,limit(100)))'));
 assert(source.includes("showReceiptSuccess(task,day,signedAmount,op.confirmedBalance,verifiedCount)"));
 assert(counter.includes("beforeDay:prevCount,afterDay:newCount"));
 assert(rules.includes("'beforeDay','afterDay'"));
 }

 // Daily consistency counts complete calendar days, never cumulative surplus.
{
 const html=fs.readFileSync("public/classic-app.html","utf8");
 const start=html.indexOf("function dailyProgressSummary("),end=html.indexOf("function dailyProgressFor(",start);
 const ctx=vm.createContext({
  targetDateValid:s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z")),
  targetAddDays:(d,n)=>new Date(Date.parse(d+"T00:00:00Z")+n*86400000).toISOString().slice(0,10)
 });
 vm.runInContext(html.slice(start,end),ctx);
 const calc=ctx.dailyProgressSummary,meta={joined:"2026-12-01"},goals=[{date:"2026-12-01",goal:10}];
 const score=(end,read)=>JSON.parse(JSON.stringify(calc(meta,goals,end,read)));
 assert.deepEqual(score("2026-12-01",()=>500),{days:1,completed:1,missed:0,readDays:1,unreadDays:0,percent:100});
 assert.deepEqual(score("2026-12-10",day=>day==="2026-12-05"?0:500),{days:10,completed:9,missed:1,readDays:9,unreadDays:1,percent:90});
 assert.deepEqual(score("2026-12-02",day=>day==="2026-12-01"?500:9),{days:2,completed:1,missed:1,readDays:2,unreadDays:0,percent:50});
 assert.deepEqual(score("2026-12-03",day=>day==="2026-12-01"?100:day==="2026-12-02"?4:0),{days:3,completed:1,missed:2,readDays:2,unreadDays:1,percent:33.3});
 assert.equal(score("2026-12-10",day=>day==="2026-12-05"?null:10),null);
 assert.equal(calc({joined:null},goals,"2026-12-10",()=>10),null);
 assert.equal(calc(meta,[],"2026-12-10",()=>10),null);
 assert.equal(calc(meta,[{date:"2026-12-05",goal:10}],"2026-12-05",()=>10).days,1);
 assert.equal(calc({joined:"2026-12-05"},goals,"2026-12-05",()=>10).days,1);
 assert.equal(calc(meta,[...goals,{date:"2026-12-02",goal:0},{date:"2026-12-03",goal:20}],"2026-12-03",()=>10).percent,50);
 assert.equal(calc(meta,[{date:"2026-12-01",goal:0}],"2026-12-10",()=>10),null);
 assert.equal(calc(meta,[...goals,{date:"2026-12-02",goal:20}],"2026-12-02",()=>10).percent,50);
 assert(html.includes('dailyProgressMarkup(row,"compact",readerDayLabel())'));
 assert(html.includes('dailyProgressMarkup(dashboardProgressPerson(),"banner")'));
 assert(html.includes('dailyProgressMarkup(currentUser(),"reader")'));
 assert(!html.includes('dailyProgressMarkup(person)'));
 console.log("Daily Progress: date boundaries, missed days, target changes, no carry-forward, unknown records passed");
}

// Personal deletion: mock all side effects; never access a live member record.
{
 const start=source.indexOf("const PERSONAL_DELETE_TAPS=5"),end=source.indexOf('document.addEventListener("keydown",event=>{',start);
 assert(start>=0&&end>start);
 let now=1000,confirmations=0,deletions=0,confirmed=false,pending=false,timeout=null,backs=0,errors=0;
 const auth={currentUser:{uid:"owner"}},state={profile:{uid:"owner"},mode:"form",formScope:"personal",editId:"w5",busy:false,tapBusy:false};
 function makeButton(){const count={textContent:"0/5"};return {count,isConnected:true,disabled:false,querySelector:()=>count,classList:{toggle(){}}};}
 const env=vm.createContext({auth,state,Date:{now:()=>now},wzSync:{pending:()=>pending},window:{confirm:()=>{confirmations++;return confirmed;}},setTimeout(fn){timeout=fn;return 1;},clearTimeout(){timeout=null;},setError(){errors++;},doc:(_db,...segments)=>segments,db:{},deleteDoc:async path=>{assert.deepEqual(Array.from(path),["memberWazaif","owner","items","w5"]);deletions++;},back:()=>{backs++;}});
 vm.runInContext(source.slice(start,end),env);
 const tap=vm.runInContext("handlePersonalDeleteTap",env),reset=vm.runInContext("resetPersonalDeleteTap",env),button=makeButton();
 for(let i=1;i<=4;i++){await tap(button,"w5");assert.equal(button.count.textContent,i+"/5");assert.equal(confirmations,0);assert.equal(deletions,0);}
 await tap(button,"w5");assert.equal(confirmations,1);assert.equal(deletions,0);assert.equal(button.count.textContent,"0/5");
 await tap(button,"w5");timeout();assert.equal(button.count.textContent,"0/5");
 await tap(button,"w5");now+=5001;await tap(button,"w5");assert.equal(button.count.textContent,"1/5");
 reset();await tap(button,"w5");const other=makeButton();await tap(other,"w5");assert.equal(button.count.textContent,"0/5");assert.equal(other.count.textContent,"1/5");
 auth.currentUser.uid="other";await tap(other,"w5");assert.equal(other.count.textContent,"0/5");assert.equal(deletions,0);auth.currentUser.uid="owner";
 pending=true;await tap(button,"w5");assert.equal(errors,1);assert.equal(deletions,0);pending=false;
 state.editId="w6";await tap(button,"w5");assert.equal(deletions,0);state.editId="w5";
 confirmed=true;for(let i=0;i<5;i++)await tap(button,"w5");assert.equal(confirmations,2);assert.equal(deletions,1);assert.equal(backs,1);assert.equal(button.count.textContent,"0/5");
 assert(source.includes('class="wz-button wz-delete wz-delete-compact"'));
 assert(fs.readFileSync("public/wazaif.css","utf8").includes("#wazifa-form .wz-delete-compact"));
 console.log("Personal deletion: 5 taps, final confirmation, interruption, expiry, account/task and unsynced count safeguards passed");
}

// A recovered PDF may omit its page count; the viewer reads the true count from the original bytes.
{
 const moduleSource=fs.readFileSync("public/wazifa-pdf.js","utf8");
 const parse=vm.runInNewContext(moduleSource.slice(moduleSource.indexOf("export function pdfMarker"),moduleSource.indexOf("async function openDocument")).replace("export function","function")+"\npdfMarker");
 const id="a".repeat(32),marker="[[WZPDF:"+id+":0:13]]";
 assert.equal(parse(marker).pages,0);assert.equal(parse(marker).chunks,13);assert.equal(parse("[[WZPDF:"+id+":501:13]]"),null);
 assert.equal(parse("[[WZPDF:"+id+":20:13]]").pages,20);
 assert.equal(parse("[[WZPDF:"+id+":0:0]]"),null);
 const match=vm.runInNewContext(source.slice(source.indexOf("const pdfMark="),source.indexOf("const pendingPdf="))+"\npdfMark");
 assert.equal(match(marker),true);
 assert(moduleSource.includes('if(expectedPages&&pdf.numPages!==expectedPages)'));
 assert(moduleSource.includes('pdf.numPages>500'));
 console.log("Recovered PDF marker and actual page-count validation passed");
}

// Fixed personal Tasbih: all visible lifetime figures include accepted local
// taps, and the same values survive the handoff to the confirmed ledger.
{
 const today="2026-12-17",previous="2026-12-16";
 const task={id:"FixedWazifa1",kind:"fixed",goal:125000,startDate:"2026-11-12",endDate:"2026-12-22",day:today,today:753,total:95508,
  dailyLedger:{[previous]:{count:94755},[today]:{count:753,tasbihCount:753}}};
 let pendingByDay={[today]:1};
 const sync={byDay:()=>pendingByDay,pending:(id,day,source)=>source==="manual"?0:day?(pendingByDay[day]||0):Object.values(pendingByDay).reduce((a,b)=>a+b,0)};
 const ctx=vm.createContext({readingDay:()=>today,dayOk:x=>!!x,addDays:(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10),
   pausedOn:()=>false,targetForDay:()=>3049,readingSources:(entry,n)=>({tasbih:entry.tasbihCount||0,manual:n-(entry.tasbihCount||0)}),
   wzSync:sync,fixedPlan:()=>({goal:125000}),continuationActive:()=>false,personalEffectiveTarget:()=>15005,
   personalTodayLeft:w=>ctx.selectedDayFigures(false,w,w,today).pending,state:{draftDay:today}});
 const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 vm.runInContext(section("function datedProgress(record){","function historyEditMarkup(")+section("function selectedDayFigures(","// Read-only catch-up advice")+section("function heroReadingState(","// Reader-only Arabic ticker"),ctx);
 let live=ctx.heroReadingState(false,task,task);
 assert.equal(live.total,95509);assert.equal(live.left,29491);assert.equal(live.todayCount,754);
 assert.equal(live.percent.toFixed(2),"76.41");
 assert.equal(task.total,95508,"render never writes the projected count to the record");
 const raw=ctx.selectedDayFigures(false,task,task,today);assert.equal(raw.tasbih,754);
 pendingByDay={[today]:1,[previous]:10};
 const mixed=ctx.selectedDayFigures(false,task,task,today);
 assert.equal(mixed.pending,raw.pending-10,"earlier queued date reduces current outstanding debt");
 live=ctx.heroReadingState(false,task,task);assert.equal(live.total,95519);assert.equal(live.left,29481);
 const confirmed={...task,total:95519,today:754,dailyLedger:{[previous]:{count:94765},[today]:{count:754,tasbihCount:754}}};
 pendingByDay={};
 const saved=ctx.heroReadingState(false,confirmed,confirmed);
 assert.equal(saved.total,live.total);assert.equal(saved.left,live.left);assert.equal(saved.todayCount,live.todayCount);
 assert.equal(ctx.selectedDayFigures(false,confirmed,confirmed,today).pending,mixed.pending);
}

// A successful explicit save reads the confirmed record before repainting,
// even if the realtime collection listener has not delivered its snapshot.
{
 const id="FixedWazifa1",uid="owner",today="2026-12-17";
 const old={id,total:95508,day:today,today:753},fresh={...old,total:95509,today:754,dailyLedger:{[today]:{count:754}}};
 let pending=1,offline=false,reads=0,painted=[],reset=0;
 const state={mode:"personal-reader",readerId:id,profile:{uid},personal:[old],tapBusy:false,tapQueue:1};
 const button={},dial={},unsaved={},note={},history={dataset:{wzRenderStamp:"old"}};
 const ctx=vm.createContext({auth:{currentUser:{uid}},state,db:{},doc:(...args)=>args,
  wzSync:{pending:()=>pending,status:()=>({error:offline?"offline":""}),flush:async()=>{if(!offline)pending=0;}},
  getDocFromServer:async()=>{reads++;assert.equal(state.tapBusy,true);return {exists:()=>true,id,data:()=>fresh};},
  $:q=>q.includes("save-taps")?button:q==="#wz-dial-number"?dial:q==="#wz-unsaved"?unsaved:q==="#wz-session-note"?note:q==="#wz-record-history"?history:null,
  refreshHeroReader:()=>painted.push(state.personal[0].total+pending),updateWzSyncStatus:()=>{},resetWzSession:()=>{reset++;state.tapQueue=0;},
  fmt:String,persistDraft:()=>{},setError:error=>{throw error;},console});
 vm.runInContext(source.slice(source.indexOf("async function drain(){"),source.indexOf("function tick(){")),ctx);
 await ctx.drain();
 assert.deepEqual(painted,[95509,95509]);assert.equal(reads,1);assert.equal(reset,1);
 assert.equal(state.personal[0].total,95509);assert.equal(history.dataset.wzRenderStamp,undefined);
 assert.equal(dial.textContent,"0");assert.equal(button.disabled,true);
 offline=true;pending=2;state.tapQueue=2;await ctx.drain();
 assert.equal(pending,2);assert.equal(reads,1);assert.equal(reset,1);assert.equal(dial.textContent,"2");
 assert.equal(painted.at(-1),95511);assert.equal(button.disabled,false);
 console.log("Personal Tasbih: live lifetime/remaining, dated pending balance, confirmed save and offline retention passed");
}


// W2 estimate date color compares the calculated finish date directly with the task endDate, including when a continuation is active.
{
 const start=source.indexOf("function w2EstimateDateStatus("),end=source.indexOf("function w2EstimateMarkup(",start);
 const ctx=vm.createContext({dayOk:s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)});
 vm.runInContext(source.slice(start,end),ctx);
 const status=ctx.w2EstimateDateStatus;
 assert.equal(status("2026-12-29","2026-12-28"),"late","after end date is red");
 assert.equal(status("2026-12-28","2026-12-28"),"on-time","same date is green");
 assert.equal(status("2026-12-27","2026-12-28"),"early","before end date is yellow");
 assert.equal(status("2026-12-27",""),"","no end date has no comparison color");
 console.log("W2 estimate date colors: late/red, equal/green, early/yellow passed");
}

// W2 identification: recognize the common hyphenated English title as W2.
{
 const start=source.indexOf("function isWazifaTwo("),end=source.indexOf("function fixedPlan(",start);
 assert(start>=0&&end>start);
 const ctx=vm.createContext({});
 vm.runInContext(source.slice(start,end),ctx);
 assert.equal(ctx.isWazifaTwo({title:"Ayat-ul-Kursi"}),true);
 assert.equal(ctx.isWazifaTwo({title:"Ayatul Kursi"}),true);
 assert.equal(ctx.isWazifaTwo({title:"آیت الکرسی"}),true);
 assert.equal(ctx.isWazifaTwo({title:"آية الكرسي"}),true);
 assert.equal(ctx.isWazifaTwo({title:"Other Wazifa"}),false);
 console.log("W2 identity: common Ayat-ul-Kursi title variants passed");
}

// W2 completion estimate: finish date/count segment is derived from the live remaining balance.
{
 assert(source.includes("function w2EstimateDailyTarget("));
 assert(source.includes("function w2CompletionEstimate("));
 assert(source.includes("function w2EstimateDateStatus("));
 assert(source.includes('w2EstimateMarkup(p.remainingCount,dailyTarget,visible.endDate)'));
 assert(source.includes('root.querySelector("[data-wz-estimate-date]")'));
  assert(source.includes('root.querySelector("[data-wz-visible-end-date]")'));
  assert(source.includes('w2EstimateDateStatus(displayedEstimateDate,displayedEndDate)'));
  assert(source.includes('dateTile("اختتام تاریخ",visible.endDate||"جاری","data-wz-visible-end-date")'));
  assert(source.includes('data-wz-estimate-date'));
 assert(source.includes("if(!group&&isWazifaTwo(w)){"));
 // A continuation may display a different end date from the original task period.
 const dateCtx=vm.createContext({dayOk:s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)});
 vm.runInContext(source.slice(source.indexOf("function w2EstimateDateStatus("),source.indexOf("function w2EstimateMarkup(")),dateCtx);
 const compareDate=dateCtx.w2EstimateDateStatus;
 const continuationEnd="2027-01-05",originalEnd="2026-12-28",estimated="2027-01-05";
 assert.equal(compareDate(estimated,continuationEnd),"on-time","compare with the currently displayed continuation end date");
 assert.equal(compareDate(estimated,originalEnd),"late","the original end date must not override the visible continuation end date");
 // User's exact W2 dates: estimated 27 Dec is two days later than visible end 25 Dec.
 assert.equal(compareDate("2026-12-27","2026-12-25"),"late","27 Dec must be red against 25 Dec end");
 assert.equal(compareDate("2026-12-25","2026-12-25"),"on-time","equal dates must be green");
 assert.equal(compareDate("2026-12-23","2026-12-25"),"early","23 Dec must be yellow against 25 Dec end");
 assert(source.includes('root.querySelector("[data-wz-estimate-box]")'));
 assert(source.includes('estimateBoxNode.classList.toggle("wz-w2-estimate-"+name,status===name)'));
 assert(wazifaCss.includes(".wz-w2-estimate.wz-w2-estimate-late *{color:#dc2626!important}"));
 assert(wazifaCss.includes(".wz-w2-estimate.wz-w2-estimate-on-time *{color:#16a34a!important}"));
 assert(wazifaCss.includes(".wz-w2-estimate.wz-w2-estimate-early *{color:#d6a20b!important}"));
 assert(wazifaCss.includes("@keyframes wz-w2-estimate-red-blink"));
 assert(wazifaCss.includes(".wz-fixed-v2 .wz-w2-estimate.wz-w2-estimate-late :is(strong,bdi,span,small)"));
 assert(wazifaCss.includes("animation:wz-w2-estimate-red-blink 1s steps(1,end) infinite"));
 assert(wazifaCss.includes("@media(prefers-reduced-motion:reduce)"));
 assert(wazifaCss.includes("animation:none;"));

 assert(!wazifaCss.includes("#wz-estimate-date.wz-estimate-date-late"));
 assert(source.includes('set("wz-estimate-count",fmt(estimate.count))'));
 assert(source.includes('set("wz-estimate-days",fmt(estimate.days)+" دن")'));
 assert(source.includes('id="wz-estimate-days" class="wz-w2-estimate-days"'));
 assert(wazifaCss.includes(".wz-fixed-v2 .wz-w2-estimate-days{"));
 assert(source.includes('root.querySelector("#wz-estimate-bar")'));
 assert(fs.readFileSync("public/wazaif.css","utf8").includes(".wz-fixed-v2 .wz-plan-row-two{grid-template-columns:repeat(3,minmax(0,1fr))}"));
 const ctx=vm.createContext({readingDay:()=>"2026-12-25",addDays:(d,n)=>new Date(Date.parse(d+"T12:00:00Z")+n*86400000).toISOString().slice(0,10),Math,Number});
 vm.runInContext(source.slice(source.indexOf("function w2CompletionEstimate("),source.indexOf("function w2EstimateMarkup(")),ctx);
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.w2CompletionEstimate(9037,2840))),{date:"2026-12-28",count:517,target:2840,percent:81.79577464788733,days:4});
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.w2CompletionEstimate(8520,2840))),{date:"2026-12-27",count:2840,target:2840,percent:0,days:3});
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.w2CompletionEstimate(8519,2840))),{date:"2026-12-27",count:2839,target:2840,percent:0.035211267605633804,days:3});
 console.log("W2 completion estimate: 28th/517 rolls to 27th/2840 as live remaining count falls");
}

/* Outer Wazifa tab navigation and live remaining badges stay presentation-only. */
const outerTabSource=source.slice(source.indexOf("function todayRemainingMarkup("));
const personalOuterCard=source.slice(source.indexOf("function personalCard(task)"),source.indexOf("function inboxMarkup("));
const groupOuterCard=source.slice(source.indexOf("function groupCard()"),source.indexOf("function taskStatus("));
assert(outerTabSource.includes("wazifaOuterTabTap={summary:null}"));
assert(outerTabSource.includes("const second=wazifaOuterTabTap.summary===summary&&details.open"));
assert(!outerTabSource.includes("700"));
assert(outerTabSource.includes("wazifaOuterTabTap={summary}"));
assert(outerTabSource.includes("details.open=true"));
assert(outerTabSource.includes("launch.click()"));
assert(personalOuterCard.includes("todayRemainingMarkup(personalTodayLeft(task))"));
assert(groupOuterCard.includes("todayRemainingMarkup(remaining)"));
assert(personalOuterCard.includes('hidden data-wazifa-action="read-personal"'));
assert(groupOuterCard.includes('hidden data-wazifa-action="read-group"'));
assert(!personalOuterCard.includes("wz-tasbih-cta"));
assert(!groupOuterCard.includes("wz-tasbih-cta"));
assert(wazifaCss.includes(".wz-today-remaining i"));
assert(wazifaCss.includes("@keyframes wz-today-remaining-blink"));
