const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('public/classic-app.html','utf8');
const cut=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
test('group daily remaining depends only on readings of that date, never older debt or credit',()=>{
 const fn=vm.runInNewContext(cut('function groupDailyBalance(', '// Group reader summary')+';groupDailyBalance');
 for(const [goal,priorDue,read,left] of [[100,50,80,20],[100,0,226,0],[100,0,0,100],[100,300,1000,0],[100,null,0,100],[100,50,100,0],[null,50,80,null],[100,50,null,null]]){
  const b=fn(goal,priorDue,read);assert.equal(b.previousDue,priorDue);assert.equal(b.remaining,left);
 }
});
test('group history does not let 500 or 1000 readings fulfil any other date, and preserves actual totals',()=>{
 const joined='2026-12-09',today='2026-12-14';
 const reads={'2026-12-09':{taps:200,manual:0},'2026-12-10':{taps:200,manual:26},'2026-12-11':{taps:120,manual:0},'2026-12-12':{taps:0,manual:0},'2026-12-13':{taps:0,manual:0},'2026-12-14':{taps:0,manual:0}};
 const count=d=>reads[d].taps+reads[d].manual;
 const ctx={readingFor:()=>({days:{}}),registrationDate:()=>new Date(joined+'T00:00:00Z'),globalDateKey:d=>d.toISOString().slice(0,10),readerGoalFor:()=>100,verifiedDuroodTaps:(_,d)=>reads[d].taps,verifiedDuroodManual:(_,d)=>reads[d].manual,groupKnownDayRead:(_,d)=>count(d),parseDay:d=>new Date(d+'T00:00:00Z'),dateKey:d=>d.toISOString().slice(0,10),readerHistoryLimit:31,displayNumber:String,tr:(_,ur)=>ur,joinDate:{format:d=>d.toISOString().slice(0,10)},durationLabel:()=>'-',esc:String};
 const balance=vm.runInNewContext(cut('function groupDailyBalance(', '// Prefer the authenticated')+';groupDailyBalance');
 ctx.groupDailyBalance=balance;
 const history=vm.runInNewContext(cut('function historyRows(', 'function readingDialogs(')+';historyRows',ctx);
 const rows=()=>history({id:1},today).split('</li>');
 const check=(row,label,n)=>assert(row.includes('<small>'+label+'</small><strong>'+n+'</strong>'),label);
 const result=rows();
 for(let i=0;i<3;i++){assert.match(result[i],/is-pending/);check(result[i],'روزانہ ہدف',100);check(result[i],'آج پڑھا گیا',0);check(result[i],'باقی',100);}
 assert.match(result[3],/is-complete/);check(result[3],'آج پڑھا گیا',120);check(result[3],'باقی',0);check(result[4],'آج پڑھا گیا',226);assert(result[4].includes('دستی 26'));assert(result[4].includes('آج کی اضافی تلاوت 126'));
 check(result[0],'پچھلا بقایا ہدف',200);
 reads[today]={taps:1000,manual:0};
 const later=rows();assert.match(later[0],/is-complete/);check(later[0],'آج پڑھا گیا',1000);check(later[0],'پچھلا بقایا ہدف',200);check(later[0],'باقی',0);for(let i=1;i<3;i++){assert.match(later[i],/is-pending/);check(later[i],'باقی',100);}
 reads['2026-12-11']={taps:500,manual:0};const excess=rows();check(excess[1],'باقی',100);check(excess[2],'باقی',100);
});
test('group previous debt uses dated deficits, not the difference between cumulative totals',()=>{
 const context={targetDateValid:d=>typeof d==='string',memberReaderGoalRows:[{}],readingFor:()=>({}),targetAddDays:d=>new Date(Date.parse(d+'T00:00:00Z')+86400000).toISOString().slice(0,10),readerGoalFor:()=>100,groupKnownDayRead:(_,d)=>({'2026-12-11':500,'2026-12-12':0,'2026-12-13':40})[d]??null};
 const fn=vm.runInNewContext(cut('function groupPreviousDue(', '// Group reader summary')+';groupPreviousDue',context);
 assert.equal(fn({id:1},'2026-12-11','2026-12-14',true),160);
 assert.equal(fn({id:1},'2026-12-10','2026-12-14',true),null);
});
test('the red goal editor is adjacent to the group title and the four figures remain alone',()=>{
 const header=cut('function tasbih()', 'function updateClock()');
 assert.match(header,/group-reader-title-row"><h2 data-reader-group-title>.*?<\/h2><button[^>]+data-group-daily-goal/);
 assert(!cut('function groupCounterBoxes()', 'function refreshGroupCounterBoxes()').includes('data-group-daily-goal'));
 assert(src.includes("document.querySelector('.group-reader-title-row [data-group-daily-goal]')"));
});
