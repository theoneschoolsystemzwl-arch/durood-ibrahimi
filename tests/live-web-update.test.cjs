const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const pwa=fs.readFileSync('public/pwa.js','utf8').split('// Update the service worker without forcing a reload')[0];
const pull=fs.readFileSync('public/pull-refresh.js','utf8');
function fixture(){
 let now=100000,home=true,reader=false,dialog=false,focus=false,refreshes=0,fetches=0,buttons=0,removed=0;
 const timers=[],store=new Map(),events={},activity={};
 const location={href:'https://example.test/',origin:'https://example.test'};
 const nav={onLine:true};
 const dash={location,activeElement:{matches:()=>focus},addEventListener:(n,f)=>activity[n]=f,querySelector:s=>s.includes('aria-current')?(home?{}:null):dialog||reader?{}:null};
 const frame={hidden:false,contentDocument:dash};
 const document={hidden:false,activeElement:{matches:()=>false},addEventListener(){},getElementById:()=>frame,querySelector:()=>null,body:{classList:{contains:()=>true},appendChild(){buttons++}},createElement:()=>({style:{},remove(){removed++}})};
 const window={addEventListener:(n,f)=>events[n]=f,duroodRefreshPage:async()=>{refreshes++;events['durood:refresh-accepted']();return true;}};
 const ctx=vm.createContext({window,document,location,navigator:nav,history:{},sessionStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},Date:{now:()=>now},URL,AbortController,setTimeout:f=>{timers.push(f);return timers.length},clearTimeout(){},setInterval(){},fetch:async()=>{fetches++;return {ok:true,json:async()=>({version:'future-v62'})}},console});
 vm.runInContext(pwa+'\nthis.check=checkRelease;this.auto=canAutoRefresh;',ctx);
 return {ctx,nav,events,timers,activity,advance:n=>now+=n,setHome:v=>home=v,setReader:v=>reader=v,setDialog:v=>dialog=v,setFocus:v=>focus=v,counts:()=>({refreshes,fetches,buttons,removed})};
}
test('foreground automatically updates only idle dashboard and throttles stale release retries',async()=>{
 const f=fixture();await f.ctx.check();assert.equal(f.counts().refreshes,0);assert.equal(f.counts().buttons,1);
 f.advance(13000);await f.ctx.check();assert.equal(f.counts().refreshes,1);
 f.advance(15000);await f.ctx.check();assert.equal(f.counts().refreshes,1);
 f.advance(60000);await f.ctx.check();assert.equal(f.counts().refreshes,2);
});
test('active reader, dialog, focus, recent interaction, offline and hidden app never auto-refresh',async()=>{
 const f=fixture();await f.ctx.check();f.advance(13000);
 f.setHome(false);f.setReader(true);await f.ctx.check();assert.equal(f.counts().refreshes,0);
 f.setHome(true);f.setReader(false);f.setDialog(true);await f.ctx.check();assert.equal(f.counts().refreshes,0);
 f.setDialog(false);f.setFocus(true);await f.ctx.check();assert.equal(f.counts().refreshes,0);
 f.setFocus(false);f.activity.pointerdown();await f.ctx.check();assert.equal(f.counts().refreshes,0);
 f.advance(15000);f.nav.onLine=false;let n=f.counts().fetches;await f.ctx.check();assert.equal(f.counts().fetches,n);
 f.nav.onLine=true;await f.events.online();assert.equal(f.counts().refreshes,1);
});
test('expired update notice is offered again instead of permanently hidden',async()=>{
 const f=fixture();f.setHome(false);await f.ctx.check();assert.equal(f.counts().buttons,1);f.timers[1]();assert.equal(f.counts().removed,1);f.advance(61000);await f.ctx.check();assert.equal(f.counts().buttons,2);
});
test('refresh safety guard is checked again after asynchronous service worker update',async()=>{
 const code=pull.slice(pull.indexOf(' function refreshAllowed()'),pull.indexOf(' window.duroodRefreshPage=fetchLatest;'));
 let safe=true,guard=true,accepted=0,navigated=0,resolveWorker;const worker=new Promise(r=>resolveWorker=r);
 const loc={href:'https://example.test/',origin:'https://example.test',replace(){navigated++}};
 const document={dispatchEvent:()=>guard,getElementById:()=>null};const window={location:loc,document,duroodAutoRefreshAllowed:()=>safe,dispatchEvent:()=>accepted++};window.top=window;
 const ctx=vm.createContext({window,document,location:loc,navigator:{onLine:true,serviceWorker:{getRegistration:()=>Promise.resolve({update:()=>worker})}},CustomEvent:class{},Event:class{},URL,Date,Promise,console,refreshing:false,show(){},hide(){},setTimeout(){}});
 vm.runInContext(code+'\nthis.refresh=fetchLatest;',ctx);const pending=ctx.refresh({automatic:true});safe=false;resolveWorker();assert.equal(await pending,false);assert.equal(navigated,0);assert.equal(accepted,0);
 safe=true;guard=false;assert.equal(await ctx.refresh({automatic:true}),false);guard=true;assert.equal(await ctx.refresh({automatic:true}),true);assert.equal(navigated,1);assert.equal(accepted,1);
});
