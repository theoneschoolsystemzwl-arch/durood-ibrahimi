// Browser-like UI interactions run with synthetic accounts and isolated
// localStorage. They never access live Firebase Auth or production records.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {JSDOM,VirtualConsole}=require("jsdom");
// jsdom does not fetch external scripts by default. Inline only the local
// UI helpers that the browser loads before the classic script; never use network.
const catalogText=fs.readFileSync("public/royal-catalog.js","utf8");
const catalog={MISSIONS:JSON.parse(catalogText.match(/export const MISSIONS=([\s\S]*?);\s*export const SHOP=/)[1]),SHOP:JSON.parse(catalogText.match(/export const SHOP=([\s\S]*?);\s*export const LEVELS_PER_MISSION/)[1])};
const html=fs.readFileSync("public/classic-app.html","utf8").replace(/<script src="\.\/(hijri-session|ui-locale|static-locale|app-theme|royal-showcase)\.js\?[^"]*"><\/script>/g,(_,name)=>{
 let code=fs.readFileSync("public/"+name+".js","utf8");
 if(name==="royal-showcase")code=code.replace(/import\("\.\/royal-(catalog|wallet)\.js\?[^"]+"\)/g,(_,kind)=>"Promise.resolve(window.__testRoyal."+kind+")");
 return "<script>"+code.replace(/<\/script/gi,"<\\/script")+"</script>";
});

function build(storage={}){
 const errors=[],virtualConsole=new VirtualConsole();
 virtualConsole.on("jsdomError",error=>errors.push(error));
 const dom=new JSDOM(html,{
   url:"https://ui-test.example/classic-app.html",
   runScripts:"dangerously",pretendToBeVisual:true,virtualConsole,
   beforeParse(window){
     window.scrollTo=()=>{};
     window.alert=()=>{};
     window.structuredClone=global.structuredClone;
     let firstRate=50,groupRate={count:1000,rupees:100},listings={},publishClock=0;const effective=(p,d)=>Math.max(1,Math.floor(p*(100-d)/100)),baseItem=x=>x.price*({WD:1,GS:250000,RR:500000}[x.unit]),baseGem=u=>u==="rr"?1000000:0;window.__testRoyal={catalog,wallet:{readGenerationRate:async()=>firstRate,saveGenerationRate:async(uid,n)=>{firstRate=n;},generationRate:(depth,first=50)=>Math.max(10,first-10*(depth-1)),giftSettings:async()=>({ownerEnabled:true,memberEnabled:true,crossGender:false}),readWallet:async()=>({wd:123,gs:2,rr:1,claimed:0}),watchWallet:(uid,cb)=>{cb({wd:123,gs:2,rr:1,claimed:0,rsSpent:3,rsBonusCents:525});return ()=>{};},watchGenerationEarnings:()=>()=>{},readRecordedTotal:async()=>100,readRecordedEarnings:async()=>10000,readGroupRate:async()=>groupRate,readGroupRateSettings:async()=>[{id:"G1",title:"Durood",...groupRate},{id:"G2",title:"Second group",count:500,rupees:25}],saveGroupRate:async(uid,id,count,rupees)=>{if(id==="G1")groupRate={count,rupees};},readEquipped:async()=>null,readCollection:async()=>[],readPrices:async()=>({}),readShopListings:async()=>({...listings}),defaultItemPrice:baseItem,defaultGemPrice:baseGem,discountedPrice:effective,listingCurrency:(id,p={})=>p[id]?.currency??(String(id).startsWith("gem-")?"rs":"wd"),saveShopListing:async(uid,id,listPrice,discount,active,currency,promote)=>(listings[id]={listPrice,discount,active,currency,price:effective(listPrice,discount),publishedAt:active&&promote?++publishClock:listings[id]?.publishedAt??0}),itemPrice:(x,p={})=>p[x.id]?.active===false?0:p[x.id]?.price??baseItem(x),gemPrice:(u,p={})=>p["gem-"+u]?.active===false?0:p["gem-"+u]?.price??baseGem(u)}};
     window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
     window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
     for(const [key,value] of Object.entries(storage))window.localStorage.setItem(key,value);
   }
 });
 dom.window.addEventListener("error",event=>errors.push(event.error||event.message));
 return {dom,errors,window:dom.window,document:dom.window.document};
}
function enter(app,uid="test-owner",num=1,role="owner",gender="male"){
 const name=role==="owner"?"Test Owner":"Test Member";
 const profile={uid,memberNumber:num,role,name,username:"test",gender};
 const rows=[{uid,memberNumber:num,role,name,username:"test",gender,joined:new Date("2026-01-01"),disabled:false}];
 app.window.duroodClassicBridge.enter(profile,rows,{memberCounts:{}});
}
function click(app,selector){
 const el=app.document.querySelector(selector);
 assert(el,`Button not found: ${selector}`);
 el.dispatchEvent(new app.window.MouseEvent("click",{bubbles:true,cancelable:true}));
 return el;
}
async function achievementEntry(app,owner=false){
 nav(app,"overview");
 assert.equal(app.document.querySelectorAll("[data-royal-entry]").length,0);
 nav(app,"settings");
 assert(app.document.querySelector("#profile-form"));
 assert.equal(app.document.querySelectorAll("#main-content [data-royal-entry]").length,1);
 const profile=app.document.querySelector(".app-head .profile-card");
 assert(profile.querySelector(".profile-card-foot .royal-rs-label"),"Earning must be in the prior section-switch position");
 assert.equal(!!profile.querySelector(".top-corners > [data-action=\"switch-side\"]"),owner);
 assert(!profile.querySelector(".profile-card-foot [data-action=\"switch-side\"]"));
 click(app,"#main-content [data-royal-entry]");
 const board=app.document.querySelector(".royal-dashboard");
 assert(board,"Achievement dashboard did not open");
 assert.equal(app.document.querySelector(".app-head .profile-card"),profile,"Original profile header must stay in place");
 assert.equal(app.window.getComputedStyle(app.document.querySelector("#main-content")).display,"none");
 assert.equal(app.window.getComputedStyle(app.document.querySelector(".bottom-nav")).display,"none");
 assert(board.querySelector('.royal-dock [data-royal-tab="records"][aria-pressed="true"]'));
 assert.equal(!!board.querySelector('[data-royal-tab="settings"]'),owner);
 if(owner){
   click(app,'.royal-dock [data-royal-tab="settings"]');
   await new Promise(resolve=>setTimeout(resolve,0));
   const rate=board.querySelector("[data-royal-first-rate]");assert(rate,"Generation setting missing");
   assert.equal(rate.value,"50");
   rate.value="75";rate.dispatchEvent(new app.window.Event("input",{bubbles:true}));
   assert.equal(board.querySelector('[data-royal-rate="1"] input').value,"75");
   assert.equal(board.querySelectorAll(".royal-generation-row > [data-royal-rate]").length,10);
   assert.equal(board.querySelector('[data-royal-rate="7"] strong').textContent,"15%");
   assert.equal(board.querySelector('[data-royal-rate="8"] strong').textContent,"10%");
   assert.equal(board.querySelector('[data-royal-rate="9"] strong').textContent,"10%");
   assert.equal(board.querySelector('[data-royal-rate="10"] strong').textContent,"10%");
   click(app,"[data-royal-save-rate]");await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal(await app.window.__testRoyal.wallet.readGenerationRate(),75);
   assert.equal(rate.readOnly,true);
   assert.equal(board.querySelector("[data-royal-save-rate]").textContent,"Unfreeze");
   click(app,"[data-royal-save-rate]");assert.equal(rate.readOnly,false);
   await new Promise(resolve=>setTimeout(resolve,0));
   const group=board.querySelector('[data-royal-group-rate="G1"]');assert(group,"Group rate settings missing");
   assert(board.querySelector('[data-royal-group-rate="G2"]'),"New group should get a rate row");
   const count=group.querySelector("[data-royal-group-count]"),rs=group.querySelector("[data-royal-group-rupees]");
   assert.equal(count.value,"1000");assert.equal(rs.value,"100");rs.value="200";rs.dispatchEvent(new app.window.Event("input",{bubbles:true}));
   click(app,'[data-royal-group-rate="G1"] [data-royal-group-save]');await new Promise(resolve=>setTimeout(resolve,0));
   assert.deepEqual(await app.window.__testRoyal.wallet.readGroupRate(),{count:1000,rupees:200});assert(rs.readOnly);
   click(app,'[data-royal-group-rate="G1"] [data-royal-group-save]');assert(!rs.readOnly);
   click(app,"[data-royal-shop-manager]");await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal(board.querySelectorAll("[data-royal-manage-item]").length,103);
   click(app,'[data-royal-manage-item="1"]');
   const price=board.querySelector("[data-royal-listing-price]"),discount=board.querySelector("[data-royal-listing-discount]");
   price.value="1000";discount.value="20";discount.dispatchEvent(new app.window.Event("input",{bubbles:true}));
   assert(board.querySelector(".royal-manager-editor").textContent.includes("800 WD"));
   click(app,"[data-royal-listing-publish]");await new Promise(resolve=>setTimeout(resolve,0));
   assert.deepEqual((await app.window.__testRoyal.wallet.readShopListings())["1"],{listPrice:1000,discount:20,active:true,price:800,currency:"wd",publishedAt:1});
   assert.equal(board.querySelectorAll("[data-royal-listing-currency]").length,4);
   assert.equal(board.querySelector(".royal-manager-overlay").hidden,false);
   click(app,'[data-royal-listing-currency="rr"]');
   board.querySelector("[data-royal-listing-price]").value="5";
   click(app,"[data-royal-listing-withdraw]");await new Promise(resolve=>setTimeout(resolve,0));
   let saved=(await app.window.__testRoyal.wallet.readShopListings())["1"];assert.equal(saved.active,false);assert.equal(saved.listPrice,5);assert.equal(saved.currency,"rr");assert.equal(saved.price,4);
   board.querySelector("[data-royal-listing-price]").value="10";
   click(app,"[data-royal-listing-save]");await new Promise(resolve=>setTimeout(resolve,0));
   saved=(await app.window.__testRoyal.wallet.readShopListings())["1"];assert.equal(saved.active,false);assert.equal(saved.listPrice,10);assert.equal(saved.currency,"rr");
   click(app,'.royal-dock [data-royal-tab="shop"]');await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal(board.querySelectorAll(".royal-shop-grid .royal-tile").length,100);
   click(app,'.royal-dock [data-royal-tab="settings"]');await new Promise(resolve=>setTimeout(resolve,0));
   click(app,"[data-royal-shop-manager]");await new Promise(resolve=>setTimeout(resolve,0));click(app,'[data-royal-manage-item="1"]');
   assert.equal(board.querySelector("[data-royal-listing-price]").value,"10");assert.equal(board.querySelector('[data-royal-listing-currency="rr"]').getAttribute("aria-pressed"),"true");
   click(app,"[data-royal-listing-publish]");await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal(board.querySelector("[data-royal-manage-item]").dataset.royalManageItem,"1");
   click(app,'.royal-dock [data-royal-tab="records"]');
 }

 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(board.querySelector('[data-royal-balance="wd"]').textContent,"123");
 assert(board.querySelector(".royal-compact-mission progress"));
 click(app,'.royal-dock [data-royal-tab="shop"]');
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(board.querySelectorAll(".royal-shop-grid .royal-tile").length,101);
 assert.equal(board.querySelectorAll(".royal-shop-grid svg").length,101);
 assert([...board.querySelectorAll(".royal-shop-grid .royal-tile")].some(x=>x.textContent.includes("1,000,000 RS")));assert(board.querySelector(".royal-shop-grid .royal-tile:first-child").textContent.includes("8 RR"));
 assert.equal(board.querySelector("[data-royal-rs]").textContent,"14.95");
 assert.equal(profile.querySelector(".royal-rs-label").textContent,"My Earning: 14.95 RS");
 app.window.duroodRoyalSavedGroup(app.document.querySelector(".app-head [data-avatar-uid]").dataset.avatarUid,103);
 assert.equal(board.querySelector("[data-royal-rs]").textContent,"15.25");
 assert.equal(profile.querySelector(".royal-rs-label").textContent,"My Earning: 15.25 RS");
 assert.equal(app.window.getComputedStyle(board.querySelector(".royal-shop-grid")).gridTemplateColumns,"repeat(4,minmax(0,1fr))");
 click(app,".royal-close");
 assert(!app.document.querySelector(".royal-dashboard"));
 assert.notEqual(app.window.getComputedStyle(app.document.querySelector("#main-content")).display,"none");
 nav(app,"overview");
 assert(!app.document.querySelector("[data-royal-entry]"));
}
function submit(app,selector){
 const form=app.document.querySelector(selector);
 assert(form,`Form not found: ${selector}`);
 form.dispatchEvent(new app.window.Event("submit",{bubbles:true,cancelable:true}));
}
function nav(app,section){
 click(app,`button[data-action="nav"][data-value="${section}"]`);
 assert(app.document.querySelector("#main-content"),"Main content disappeared on "+section);
}

(async()=>{
 const app=build();
 try {
   enter(app);
   await achievementEntry(app,true);
   for(const tab of ["overview","tasbih","namaz","tree","settings","ranking","messages","directory","groups"]){
     nav(app,tab);
   }
   nav(app,"namaz");
   for(const view of ["attendance","timing","qaza"]){
     click(app,`button[data-action="prayer-view"][data-value="${view}"]`);
     assert(app.document.querySelector("#main-content"),"Prayer view crash: "+view);
   }
   const dateInput=app.document.querySelector("#qaza-start");
   assert(dateInput,"Qaza start date missing");
   dateInput.value="2010-05-15";
   submit(app,"#qaza-date-form");
   assert.equal(app.document.querySelector("#qaza-start").value,"2010-05-15");
   const target=app.document.querySelector("#qaza-target");
   target.value="15";
   submit(app,"#qaza-target-form");
   assert.equal(app.document.querySelector("#qaza-target").value,"15");
   const todayQaza=app.document.querySelector('button[data-action="qaza-record"]');
   let paidDay=null,paidPrayer=null;
   if(todayQaza){
     paidDay=todayQaza.dataset.day;paidPrayer=todayQaza.dataset.value;
     click(app,'button[data-action="qaza-record"]');
     assert(app.document.querySelector("#qaza-title"),"Qaza screen did not survive paid button tap");
   }
   const ownerPrivateKey="durood-private-prayer-v3-test-owner";
   const ownerSaved=app.window.localStorage.getItem(ownerPrivateKey);
   assert(ownerSaved,"Owner per-UID prayer backup missing");
   const ownerData=JSON.parse(ownerSaved);
   assert.equal(ownerData.qaza.start,"2010-05-15");
   assert.equal(ownerData.qaza.target,15);
   if(paidDay)assert.equal(ownerData.qaza.done?.[paidPrayer]?.[paidDay],true,
     "Paid Qaza did not persist on device");
   nav(app,"settings");
   const themeInput=app.document.querySelector('input[name="ui-theme"][value="blue"]');
   assert(themeInput,"Profile theme radio button missing");
   themeInput.checked=true;
   themeInput.dispatchEvent(new app.window.Event("change",{bubbles:true}));
   assert.equal(app.document.documentElement.dataset.theme,"blue",
     "Changing profile theme did not apply");


   // Same browser, different member: no Owner date should leak.
   enter(app,"test-member",2,"member");
   await achievementEntry(app);
   nav(app,"namaz");
   click(app,'button[data-action="prayer-view"][data-value="qaza"]');
   assert.notEqual(app.document.querySelector("#qaza-start").value,"2010-05-15");
   enter(app,"test-female",3,"member","female");
   await achievementEntry(app);
   await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal(app.errors.length,0,app.errors.map(String).join("\n"));
   // Re-create the app from the original locally saved browser state.
   const state=Object.fromEntries(Object.keys(app.window.localStorage).map(key=>
     [key,app.window.localStorage.getItem(key)]));
   const restored=build(state);
   try{
     enter(restored);
     nav(restored,"namaz");
     click(restored,'button[data-action="prayer-view"][data-value="qaza"]');
     assert.equal(restored.document.querySelector("#qaza-start").value,"2010-05-15");
     assert.equal(restored.document.querySelector("#qaza-target").value,"15");
     if(paidDay)assert.equal(JSON.parse(restored.window.localStorage.getItem(ownerPrivateKey))
       .qaza.done?.[paidPrayer]?.[paidDay],true,"Paid Qaza was lost after reload");
     assert.equal(restored.document.documentElement.dataset.theme,"blue",
       "Owner theme was lost after reload");
     assert.equal(restored.errors.length,0,restored.errors.map(String).join("\n"));
   }finally{await new Promise(resolve=>setTimeout(resolve,0));restored.dom.window.close();}
   console.log("UI smoke test passed: owner/male/female achievement entry, 9 dashboard tabs, 3 prayer views, Qaza forms/paid taps, member isolation and owner theme reload.");
 }finally{await new Promise(resolve=>setTimeout(resolve,0));app.dom.window.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
