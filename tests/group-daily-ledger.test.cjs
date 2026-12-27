const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('public/classic-app.html','utf8');
const cut=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const settle=vm.runInNewContext(cut('function groupDailyLedger(', 'window.duroodSettleGroupDates=')+';groupDailyLedger');
const rowsOf=(counts,goals=counts.map(()=>100))=>counts.map((count,i)=>({day:'2026-12-'+String(i+1).padStart(2,'0'),goal:goals[i],count}));
const pick=(rows,key)=>Array.from(rows,r=>r[key]);
test('three missed days are cleared by 400 on day four but tomorrow still requires 100',()=>{
 const raw=rowsOf([0,0,0,400,0]),ledger=settle(raw);
 assert.deepEqual(pick(ledger,'remaining'),[0,0,0,0,100]);
 assert.deepEqual(pick(ledger,'settledLater'),[100,100,100,0,0]);
 assert.deepEqual(pick(ledger,'usedForPrevious'),[0,0,0,300,0]);
 assert.deepEqual(pick(ledger,'count'),[0,0,0,400,0]);
 assert.deepEqual(pick(ledger,'previousDue'),[0,0,0,0,0]);
 assert.equal(raw[0].remaining,undefined);
 assert.deepEqual(pick(settle(raw),'remaining'),pick(ledger,'remaining'));
});
test('1000 after meeting today cannot prepay any future target',()=>{
 const ledger=settle(rowsOf([1000,0,1000,0,0]));
 assert.deepEqual(pick(ledger,'remaining'),[0,0,0,100,100]);
 assert.deepEqual(pick(ledger,'usedForPrevious'),[0,0,100,0,0]);
 assert.deepEqual(pick(ledger,'previousDue'),[0,0,0,0,100]);
});
test('today is paid first and partial extra clears old debts oldest first',()=>{
 const ledger=settle(rowsOf([0,0,250,50],[100,100,100,100]));
 assert.deepEqual(pick(ledger,'remaining'),[0,50,0,50]);
 assert.deepEqual(pick(ledger,'settledLater'),[100,50,0,0]);
 assert.equal(ledger[2].usedForPrevious,150);
 assert.equal(ledger[3].previousDue,50);
 assert.equal(ledger[3].remaining,50);
});
test('historical goal changes and missing data are not invented or carried forward',()=>{
 const ledger=settle(rowsOf([null,0,150,10],[100,50,100,10]));
 assert.deepEqual(pick(ledger,'remaining'),[null,0,0,0]);
 assert.equal(ledger[3].previousDue,null);
 assert.equal(ledger[2].usedForPrevious,50);
 assert.deepEqual(pick(ledger,'count'),[null,0,150,10]);
});
test('group UI keeps actual readings, turns cleared older rows green and leaves tomorrow red',()=>{
 const joined='2026-12-09',today='2026-12-14';
 const reads={'2026-12-09':{taps:200,manual:0},'2026-12-10':{taps:200,manual:26},'2026-12-11':{taps:120,manual:0},'2026-12-12':{taps:0,manual:0},'2026-12-13':{taps:0,manual:0},'2026-12-14':{taps:27,manual:0},'2026-12-15':{taps:0,manual:0}};
 const count=d=>reads[d].taps+reads[d].manual;
 const ctx={readingFor:()=>({days:{}}),registrationDate:()=>new Date(joined+'T00:00:00Z'),globalDateKey:d=>d.toISOString().slice(0,10),readerGoalFor:()=>100,verifiedDuroodTaps:(_,d)=>reads[d].taps,verifiedDuroodManual:(_,d)=>reads[d].manual,groupKnownDayRead:(_,d)=>count(d),targetDateValid:d=>typeof d==='string',targetAddDays:(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10),groupDailyLedger:settle,parseDay:d=>new Date(d+'T00:00:00Z'),readerHistoryLimit:31,memberReaderGoalRows:null,groupWazifaStartDate:(joined,rows)=>{const first=(rows||[]).filter(r=>typeof r.date==='string'&&Number.isSafeInteger(r.goal)&&r.goal>0).map(r=>r.date).sort()[0]||null;return first?(joined&&joined>first?joined:first):joined;},displayNumber:String,tr:(_,ur)=>ur,joinDate:{format:d=>d.toISOString().slice(0,10)},durationLabel:()=>'-',esc:String};
 ctx.groupMemberDateLedger=vm.runInNewContext(cut('function groupMemberDateLedger(', '// The authenticated member')+';groupMemberDateLedger',ctx);
 const history=vm.runInNewContext(cut('function historyRows(', 'function readingDialogs(')+';historyRows',ctx);
 const rows=(d=today)=>history({id:1},d).split('</li>');
 const check=(row,label,n)=>assert(row.includes('<small>'+label+'</small><strong>'+n+'</strong>'),label);
 const screenshot=rows();
 check(screenshot[0],'باقی',73);check(screenshot[0],'پچھلا بقایا ہدف',200);
 for(let i=1;i<3;i++){assert.match(screenshot[i],/is-pending/);check(screenshot[i],'باقی',100);}
 check(screenshot[4],'آج پڑھا گیا',226);assert(screenshot[4].includes('دستی 26'));
 reads[today]={taps:400,manual:0};
 const later=rows();
 for(let i=0;i<3;i++){assert.match(later[i],/is-complete/);check(later[i],'باقی',0);}
 check(later[0],'آج پڑھا گیا',400);check(later[0],'پچھلا بقایا ہدف',0);
 check(later[1],'آج پڑھا گیا',0);assert(later[1].includes('بعد میں بقایا پورا کیا گیا 100'));
 assert(later[0].includes('پچھلے بقایا میں شامل 200'));
 const tomorrow=rows('2026-12-15');assert.match(tomorrow[0],/is-pending/);check(tomorrow[0],'باقی',100);
});
test('Tasbih server history window uses the first group target, not membership date',()=>{
 const source=fs.readFileSync('public/classic-app.html','utf8');
 const start=source.slice(source.indexOf('readerHistoryWindow(){'),source.indexOf('serverReaderHistory(uid,side,counts)'));
 assert.match(start,/groupWazifaStartDate\(joined,goalRows\)/);
 assert.match(start,/if\(!goalRows\.some\(r=>targetDateValid\(r\?\.date\).*r\.goal>0\)\)return null/);
 assert.doesNotMatch(start,/first=joined/);
});
test('Tasbih attendance starts from the first positive group-wazifa target, not registration',()=>{
 const helper=vm.runInNewContext(cut('function groupWazifaStartDate(', 'function dailyProgressSummary(')+';groupWazifaStartDate',{
  targetDateValid:d=>typeof d==='string'&&/^\\d{4}-\\d{2}-\\d{2}$/.test(d)
 });
 assert.equal(helper('2026-11-22',[{date:'2026-11-24',goal:3500}]),'2026-11-24');
 assert.equal(helper('2026-11-26',[{date:'2026-11-24',goal:3500}]),'2026-11-26');
 assert.equal(helper('2026-11-22',[{date:'2026-11-24',goal:0},{date:'2026-11-25',goal:3500}]),'2026-11-25');
});
test('non-Durood group history uses the same backward-only settlement',()=>{
 const wz=fs.readFileSync('public/wazaif.js','utf8');
 const code=wz.slice(wz.indexOf('function groupHistoryMarkup('),wz.indexOf('function groupCounterSummaryMarkup('));
 const start='2026-12-01',today='2026-12-05',counts={'2026-12-04':400};
 const ctx={Date,state:{profile:{createdAt:new Date(start+'T00:00:00Z')},groupDaysReady:true,groupMember:{total:400},historyLimit:31},window:{duroodSettleGroupDates:settle},groupReadingDay:d=>d?d.toISOString().slice(0,10):today,addDays:(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10),memberGroupDailyGoal:()=>100,ownGroupDay:d=>counts[d]??0,wzSync:{pending:()=>0},fmt:String,esc:String,displayRecordDate:String,spanDays:()=>5};
 const html=vm.runInNewContext(code+';groupHistoryMarkup({})',ctx);
 assert.match(html,/wz-day-due[^]*2026-12-05/);
 assert.equal((html.match(/wz-day-ok/g)||[]).length,4);
 assert.equal((html.match(/سابقہ بقایا مکمل/g)||[]).length,3);
 assert(html.includes('پچھلے بقایا میں شامل 300'));
});
test('the red goal editor is adjacent to the group title and the four figures remain alone',()=>{
 const header=cut('function tasbih()', 'function updateClock()');
 assert.match(header,/group-reader-title-row"><h2 data-reader-group-title>.*?<\/h2><button[^>]+data-group-daily-goal/);
 assert(!cut('function groupCounterBoxes()', 'function refreshGroupCounterBoxes()').includes('data-group-daily-goal'));
 assert(src.includes("document.querySelector('.group-reader-title-row [data-group-daily-goal]')"));
});

test('reader combines current target plus opening debt and previews each local tap',()=>{
 const figures=vm.runInNewContext(cut('function groupReaderLiveFigures(', '// Only the visible Durood reader')+';groupReaderLiveFigures');
 const start=figures(100,352,66,2260,0,0);
 assert.equal(start.combinedGoal,452);assert.equal(start.remaining,386);assert.equal(start.percent,14.6);assert.equal(start.previousOutstanding,352);
 const tap=figures(100,352,66,2260,1,1);
 assert.equal(tap.today,67);assert.equal(tap.total,2261);assert.equal(tap.remaining,385);assert.equal(tap.percent,14.8);
 const clearing=figures(100,352,66,2260,100,100);
 assert.equal(clearing.today,166);assert.equal(clearing.total,2360);assert.equal(clearing.previousOutstanding,286);assert.equal(clearing.remaining,286);
 const done=figures(100,352,66,2260,386,386);
 assert.equal(done.remaining,0);assert.equal(done.percent,100);assert.equal(done.previousOutstanding,0);
 const surplus=figures(100,352,66,2260,1000,1000);
 assert.equal(surplus.remaining,0);assert.equal(surplus.total,3260);
 assert.equal(figures(100,null,66,2260,1,1).remaining,null);
});
test('saving does not count the same taps twice when realtime totals arrive before journal acknowledgement',()=>{
 const figures=vm.runInNewContext(cut('function groupReaderLiveFigures(', '// Only the visible Durood reader')+';groupReaderLiveFigures');
 const held=figures(100,352,66,2260,20,20);
 assert.equal(held.today,86);assert.equal(held.total,2280);
 // Server already shows the committed batch; journal removal has not happened yet.
 const overlap=figures(100,352,86,2280,20,20,held);
 assert.equal(overlap.today,86);assert.equal(overlap.total,2280);assert.equal(overlap.remaining,366);
 const ack=figures(100,352,86,2280,0,0);
 assert.equal(ack.today,86);assert.equal(ack.total,2280);assert.equal(ack.remaining,366);
 const next=figures(100,352,86,2280,1,1);
 assert.equal(next.today,87);assert.equal(next.total,2281);
});
test('live reader updates totals, red remaining count and combined progress',()=>{
 const update=cut('function updateReader()', 'function savedReading(');
 assert(update.includes('summary.remaining,percent=summary.percent'));
 assert(update.includes('formatNumber(summary.combinedGoal)+" − "+formatNumber(summary.today)'));
 assert(update.includes('progress.value = percent??0'));
 const boxes=cut('function refreshGroupCounterBoxes()', 'function tasbih()');
 assert(boxes.includes('duroodGroupCounterSummary(true,true)'));
 assert(boxes.includes('["read-all",fmt(s.total)]'));
 assert(boxes.includes('["read-today",fmt(s.today)]'));
 assert(boxes.includes('["read-previous-outstanding",fmt(s.previousOutstanding)]'));
 assert(boxes.includes('["read-remaining",fmt(s.remaining)]'));
 assert(boxes.includes('["read-target-to-date",fmt(s.targetToDate)]'));
 assert(boxes.includes('["read-surplus-to-date",fmt(s.surplusToDate)]'));
 assert(boxes.includes('s.remaining===0?"#6effa0":"#ff777f"'));
 assert(!boxes.includes('read-previous-due'));
 assert(src.includes('readerAcknowledgedTotal=Math.max(readerAcknowledgedTotal??0,confirmed.total)'));
});
test('durable group transaction acknowledges exact lifetime and dated totals, and a receipt retry makes no writes',async()=>{
 const spark=fs.readFileSync('public/spark-data.js','utf8');
 const code=spark.slice(spark.indexOf('export async function readingsSpark('),spark.indexOf('export async function prayerSaveSpark(')).replace('export async function','async function');
 const day='2026-12-14',uid='member1',id='a'.repeat(32);
 const reader='genderStats/male/days/'+day+'/readers/'+uid,personal='memberCounts/'+uid,receipt='memberWazaif/'+uid+'/syncReceipts/'+id;
 const data=new Map([[personal,{total:2260}],[reader,{total:60,manualTotal:6}],['members/'+uid,{name:'Test',gender:'male'}],['genderStats/male',{totalRecitations:18064}]]);
 let writes=0;
 const ctx={db:{},globalClockVerified:()=>true,globalDay:()=>day,requireUser:()=>uid,doc:(root,...path)=>[...(typeof root==='string'?[root]:[]),...path].join('/'),memberRef:u=>'members/'+u,memberGender:p=>p.gender,serverTimestamp:()=>0,increment:n=>({increment:n}),addGroupCountsToTransaction:async()=>({beforeTotal:2260,afterTotal:2280}),
  runTransaction:async(_,callback)=>callback({get:async ref=>({exists:()=>data.has(ref),data:()=>data.get(ref)}),set:(ref,value,opts)=>{writes++;const base=opts?.merge?{...data.get(ref)}:{};for(const [k,v] of Object.entries(value))base[k]=v&&typeof v==='object'&&'increment'in v?(base[k]||0)+v.increment:v;data.set(ref,base);}})};
 const fn=vm.runInNewContext(code+';readingsSpark',ctx);
 const saved=await fn(20,day,true,true,id);
 assert.equal(saved.confirmed.total,2280);assert.equal(saved.confirmed.tasbih,80);assert.equal(saved.confirmed.manual,6);assert(data.has(receipt));
 const firstWrites=writes;
 const retry=await fn(20,day,true,true,id);
 assert.equal(retry.confirmed.total,2280);assert.equal(retry.confirmed.tasbih,80);assert.equal(writes,firstWrites);assert.equal(data.get(personal).total,2280);
});

test('reader summary shows daily target above, accrued target and total read below in RTL order',()=>{
 const html=vm.runInNewContext(cut('function groupCounterBoxes()', 'function refreshGroupCounterBoxes()')+';groupCounterBoxes()', {tr:(_,ur)=>ur});
 const ids=part=>Array.from(part.matchAll(/id="([^"]+)"/g),m=>m[1]);
 assert.deepEqual(ids(html.split('reader-totals-strip')[0]),['read-target','read-annual-goal','read-community-total']);
 assert.deepEqual(ids(html.split('reader-totals-strip')[1].split('reader-group-strip')[0]),['read-target-to-date','read-all','read-surplus-to-date']);
 assert.deepEqual(ids(html.split('reader-daily-strip')[1]),['read-previous-outstanding','read-today','read-remaining']);
 assert(html.includes('پچھلا بقایا'));
 assert(html.includes('آج تک ہدف سے زائد'));
 assert.match(src,/id="read-progress" dir="ltr"/);
 assert.match(src,/\.reader \.reader-progress progress\{direction:ltr;/);
 assert(!html.includes('read-previous-due'));
 assert(html.includes('آج تک میرا کل ہدف'));
});
test('accrued target respects dated changes; unused earlier surplus cannot hide later debts',()=>{
 const days=settle(rowsOf([1000,0,200,200],[100,100,200,200]));
 const person={uid:'member1',id:1};
 const ctx={Date,window:{},currentUser:()=>person,ownerViewingWomen:()=>false,globalDateKey:d=>d?'2026-12-11':'2026-12-14',registrationDate:()=>new Date('2026-12-11T00:00:00Z'),annualTargetPeriod:()=>null,dashboardGroupSettings:{},memberGroupDays:{},readerConfirmedTotal:()=>1400,hasMemberDailyGoal:()=>true,memberGroupTargets:()=>({dailyGoal:200}),dayCount:()=>200,groupKnownDayRead:()=>200,targetDateValid:()=>true,targetDayMs:86400000,memberSessionPlan:()=>({annual:5000}),memberReaderGoalRows:[{date:'2026-12-11',goal:100},{date:'2026-12-13',goal:200}],targetProjectionPeriod:()=>null,groupMemberDateLedger:()=>days,readerPendingTotals:{},readerSyncPreview:null,groupIdentity:()=>null,groupDirectoryReady:false,hasGroup:()=>false,joinDate:{format:()=>''},joinedGroupName:()=>'',ownedGroupName:()=>''};
 ctx.groupReaderLiveFigures=vm.runInNewContext(cut('function groupReaderLiveFigures(', '// Only the visible Durood reader')+';groupReaderLiveFigures',ctx);
 const summary=vm.runInNewContext(cut('window.duroodGroupCounterSummary=', 'function groupCounterBoxes()')+';window.duroodGroupCounterSummary',ctx);
 const before=summary(true,true);
 assert.equal(before.targetToDate,600);assert.equal(before.total,1400);assert.equal(before.surplusToDate,800);assert.equal(before.today,200);assert.equal(before.remaining,100);
 ctx.readerPendingTotals={'2026-12-14':1};
 const after=summary(true,true);
 assert.equal(after.targetToDate,600);assert.equal(after.total,1401);assert.equal(after.surplusToDate,801);assert.equal(after.today,201);assert.equal(after.remaining,99);
});

test('previous due tile counts down live after today is paid; combined remaining counts down on every tap',()=>{
 const figures=vm.runInNewContext(cut('function groupReaderLiveFigures(', '// Only the visible Durood reader')+';groupReaderLiveFigures');
 const ids=['read-joined','read-previous-outstanding','read-today','read-remaining'];
 const nodes=Object.fromEntries(ids.map(id=>[id,{textContent:'',style:{}}]));
 let s={};
 const ctx={window:{duroodGroupCounterSummary:()=>s},document:{getElementById:id=>nodes[id]||null,querySelector:()=>null},formatNumber:String,dashboardTotalText:()=>'—',tr:(_,ur)=>ur};
 const refresh=vm.runInNewContext(cut('function refreshGroupCounterBoxes()', 'function tasbih()')+';refreshGroupCounterBoxes',ctx);
 for(const [count,previous,remaining] of [[0,200,300],[50,200,250],[100,200,200],[101,199,199],[150,150,150],[299,1,1],[300,0,0],[456,0,0]]){
  s=figures(100,200,0,1000,count,count);
  refresh();
  assert.equal(nodes['read-previous-outstanding'].textContent,String(previous));
  assert.equal(nodes['read-remaining'].textContent,String(remaining));
  assert.equal(nodes['read-today'].textContent,String(count));
  assert.equal(nodes['read-previous-outstanding'].style.color,previous?'#ff777f':'#6effa0');
  assert.equal(nodes['read-remaining'].style.color,remaining?'#ff777f':'#6effa0');
 }
 s=figures(100,200,150,1150,0,0);refresh();
 assert.equal(nodes['read-previous-outstanding'].textContent,'150');
 assert.equal(nodes['read-remaining'].textContent,'150');
 s=figures(100,null,150,1150,0,0);refresh();
 assert.equal(nodes['read-previous-outstanding'].textContent,'—');
 assert.equal(nodes['read-remaining'].textContent,'—');
});
