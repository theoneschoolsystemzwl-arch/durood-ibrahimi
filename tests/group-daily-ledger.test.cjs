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
 const ctx={readingFor:()=>({days:{}}),registrationDate:()=>new Date(joined+'T00:00:00Z'),globalDateKey:d=>d.toISOString().slice(0,10),readerGoalFor:()=>100,verifiedDuroodTaps:(_,d)=>reads[d].taps,verifiedDuroodManual:(_,d)=>reads[d].manual,groupKnownDayRead:(_,d)=>count(d),targetDateValid:d=>typeof d==='string',targetAddDays:(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10),groupDailyLedger:settle,parseDay:d=>new Date(d+'T00:00:00Z'),readerHistoryLimit:31,displayNumber:String,tr:(_,ur)=>ur,joinDate:{format:d=>d.toISOString().slice(0,10)},durationLabel:()=>'-',esc:String};
 ctx.groupMemberDateLedger=vm.runInNewContext(cut('function groupMemberDateLedger(', '// Group reader summary')+';groupMemberDateLedger',ctx);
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
