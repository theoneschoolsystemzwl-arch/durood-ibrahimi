const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('public/classic-app.html','utf8');
const cut=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
test('group daily balance includes prior debt, saved reading and existing credits',()=>{
 const fn=vm.runInNewContext(cut('function groupDailyBalance(', '// Group reader summary')+';groupDailyBalance');
 for(const [goal,priorGoal,priorRead,todayRead,due,left] of [[100,200,150,80,50,70],[100,200,200,226,0,0],[100,200,270,20,0,10],[0,200,150,10,50,40],[100,null,150,80,null,null],[100,200,null,80,null,null]]){
  const b=fn(goal,priorGoal,priorRead,todayRead);assert.equal(b.previousDue,due);assert.equal(b.remaining,left);
 }
});
test('daily history keeps actual target even with previous credits and shows saved total including manual',()=>{
 const day='2026-12-10',joined='2026-12-09',reads={[joined]:{taps:200,manual:0},[day]:{taps:200,manual:26}};
 const ctx={readingFor:()=>({days:{}}),registrationDate:()=>new Date(joined+'T00:00:00Z'),globalDateKey:d=>d.toISOString().slice(0,10),readerGoalFor:()=>100,verifiedDuroodTaps:(_,d)=>reads[d].taps,verifiedDuroodManual:(_,d)=>reads[d].manual,parseDay:d=>new Date(d+'T00:00:00Z'),dateKey:d=>d.toISOString().slice(0,10),readerHistoryLimit:31,displayNumber:String,tr:(_,ur)=>ur,joinDate:{format:d=>d.toISOString().slice(0,10)},durationLabel:()=>'-',esc:String};
 const html=vm.runInNewContext(cut('function historyRows(', 'function readingDialogs(')+';historyRows({id:1},"'+day+'")',ctx);
 const latest=html.split('</li>')[0];
 assert.equal([...latest.matchAll(/durood-ledger-cell /g)].length,4);
 for(const [label,n] of [['روزانہ ہدف',100],['پچھلا بقایا ہدف',0],['آج پڑھا گیا',226],['باقی',0]])assert(latest.includes('<small>'+label+'</small><strong>'+n+'</strong>'),label);
 assert(latest.includes('ہدف مکمل'));assert(latest.includes('دستی 26'));
});
test('the red goal editor is adjacent to the group title and the four figures remain alone',()=>{
 const header=cut('function tasbih()', 'function updateClock()');
 assert.match(header,/group-reader-title-row"><h2 data-reader-group-title>.*?<\/h2><button[^>]+data-group-daily-goal/);
 assert(!cut('function groupCounterBoxes()', 'function refreshGroupCounterBoxes()').includes('data-group-daily-goal'));
 assert(src.includes("document.querySelector('.group-reader-title-row [data-group-daily-goal]')"));
});
