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
     window.alert=()=>{};window.confirm=()=>true;
     window.structuredClone=global.structuredClone;
     let marketOwn={},marketBought=new Set(),sacredDecor=new Map();const memberClaimed=new Map(),historyClaimed=new Set();let achievementLayout=null,achievementRevision=0,achievementRewards=Array(102).fill(0),firstRate=50,firstSaved=false,groupSaved=false,groupRate={count:1000,rupees:100},listings={},publishClock=0;const effective=(p,d)=>Math.max(1,Math.floor(p*(100-d)/100)),baseItem=x=>x.price*({WD:1,GS:250000,RR:500000}[x.unit]),baseGem=u=>u==="rr"?1000000:0;window.__testRoyal={catalog,wallet:{SHOP_CURRENCIES:["rs","wd","gs","rr"],readExchangeRates:async()=>({wdPerYd:250000,ydPerRr:2}),exchangeRate:(from,r)=>from==="wd"?r.wdPerYd:r.ydPerRr,watchMemberMarket:(uid,cb)=>{window.__marketUpdate=cb;return ()=>{window.__marketUpdate=null;};},watchMemberSales:(uid,cb)=>{window.__saleUpdate=cb;cb([]);return ()=>{window.__saleUpdate=null;};},readOwnMemberListings:async(uid)=>Object.values(marketOwn).filter(x=>x.seller===uid),readMemberMarket:async(uid)=>({own:Object.values(marketOwn).filter(x=>x.seller===uid),available:marketBought.has(uid)?[]:[{id:"other~gem-wd",seller:"other",item:"gem-wd",price:1,currency:"wd",active:true}]}),saveMemberListing:async(uid,item,price,currency,active,quantity=1)=>(marketOwn[uid+"~"+item]={id:uid+"~"+item,seller:uid,item,price,currency,active,quantity}),buyMemberListing:async(uid)=>{marketBought.add(uid);return "test";},syncHistoricalAchievementsAsOwner:async()=>({checked:6,created:3,issues:0,groupRead:2400}),MILESTONES:[100,1000,10000,100000,1000000,10000000].map(target=>({target})),readHistoricalAchievements:async uid=>{const period=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());const item={id:"mission:11:"+period,rowId:"11",category:"Daily",period,count:2400,target:100,amount:200,collected:historyClaimed.has(uid)};return {total:2400,history:[item],pending:historyClaimed.has(uid)?[]:[item]};},claimHistoricalAchievement:async uid=>{historyClaimed.add(uid);return true;},readMemberRewardProgress:async uid=>{const claimed=memberClaimed.get(uid)||0;return {rate:1000,total:6,claimed,pending:Array.from({length:6-claimed},(_,i)=>"ref"+(claimed+i)),earned:claimed*1000};},claimInvitedMember:async uid=>{memberClaimed.set(uid,(memberClaimed.get(uid)||0)+1);return true;},readAchievementRewards:async()=>[...achievementRewards],readAchievementEditor:async()=>({rewards:[...achievementRewards],layout:achievementLayout?JSON.parse(JSON.stringify(achievementLayout)):null,revision:achievementRevision}),saveAchievementEditor:async(uid,layout,revision)=>{if(revision!==achievementRevision)throw Error("conflict");achievementLayout=JSON.parse(JSON.stringify(layout));achievementRevision++;achievementRewards=Array(102).fill(0);for(const c of layout)for(const m of c.rows)if(typeof m.id==="number")achievementRewards[m.id-1]=m.reward;return {rewards:[...achievementRewards],layout:JSON.parse(JSON.stringify(achievementLayout)),revision:achievementRevision};},nextConfiguredMilestone:(rates,claimed)=>[0,1,2,3,4,5].find(i=>i>=claimed&&rates[50+i]>0)??-1,saveAchievementRewards:async(uid,updates)=>{for(const [id,n] of Object.entries(updates))achievementRewards[Number(id)-1]=n;return [...achievementRewards];},legacyRewardReversible:()=>false,readGenerationRate:async()=>firstRate,readGenerationRateStatus:async()=>({firstPercent:firstRate,saved:firstSaved}),saveGenerationRate:async(uid,n)=>{firstRate=n;firstSaved=true;return {firstPercent:n,saved:true};},generationRate:(depth,first=50)=>Math.max(10,first-10*(depth-1)),giftSettings:async()=>({ownerEnabled:true,memberEnabled:true,crossGender:false}),readWallet:async()=>({wd:123,gs:2,rr:1,claimed:0}),watchWallet:(uid,cb)=>{cb({wd:123,gs:2,rr:1,claimed:0,rsSpent:3,rsBonusCents:525});return ()=>{};},watchGenerationEarnings:(uid,err,ready)=>{ready();return ()=>{};},readRecordedTotal:async()=>100,readRecordedEarnings:async()=>10000,readGroupRate:async()=>groupRate,readGroupRateSettings:async()=>[{id:"G1",title:"Durood",...groupRate,saved:groupSaved,active:groupRate.rupees>0,supported:true},{id:"G2",title:"Second group",count:500,rupees:25,saved:false,active:false,supported:false}],saveGroupRate:async(uid,id,count,rupees)=>{if(id==="G1"){groupRate={count,rupees};groupSaved=true;}return {count,rupees,saved:true,active:id==="G1"&&rupees>0,supported:id==="G1"};},readEquipped:async()=>null,readProfileDecorations:async(uid)=>({...sacredDecor.get(uid)??{item:null,left:"",right:""}}),equipSacred:async(uid,side,unit)=>{sacredDecor.set(uid,{...sacredDecor.get(uid)??{item:null,left:"",right:""},[side]:unit});},readCollection:async()=>[],readPrices:async()=>({}),readShopListings:async()=>({...listings}),saveGemRate:async(uid,unit,listPrice,currency)=>{const key="gem-"+unit,old=listings[key],discount=old?.discount??0;return listings[key]={listPrice,discount,active:old?.active??(baseGem(unit)>0),currency,price:effective(listPrice,discount),publishedAt:old?.publishedAt??0};},defaultItemPrice:baseItem,defaultGemPrice:baseGem,redemptionRate:(u,p={})=>p["gem-"+u]?.price??baseGem(u),redeemCollectible:async(uid,u,n,rate)=>({wd:123,gs:2,rr:1,claimed:0,[u]:({wd:123,gs:2,rr:1})[u]-n,rsBonusCents:525,rsBonusMilli:n*rate*1000}),discountedPrice:effective,listingCurrency:(id,p={})=>p[id]?.currency??(String(id).startsWith("gem-")?"rs":"wd"),saveShopListing:async(uid,id,listPrice,discount,active,currency,promote)=>(listings[id]={listPrice,discount,active,currency,price:effective(listPrice,discount),publishedAt:active&&promote?++publishClock:listings[id]?.publishedAt??0}),itemPrice:(x,p={})=>p[x.id]?.active===false?0:p[x.id]?.price??baseItem(x),gemPrice:(u,p={})=>p["gem-"+u]?.active===false?0:p["gem-"+u]?.price??baseGem(u)}};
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
   const generationLight=board.querySelector('[data-royal-earning-light="generation"]');
   assert.equal(generationLight.dataset.displayState,"active");assert(!generationLight.querySelector(".royal-earning-tick"));
   rate.value="75";rate.dispatchEvent(new app.window.Event("input",{bubbles:true}));
   assert.equal(board.querySelector('[data-royal-rate="1"] input').value,"75");
   assert.equal(generationLight.dataset.displayState,"dirty");assert(!generationLight.querySelector(".royal-earning-tick"));
   assert.equal(board.querySelectorAll(".royal-generation-row > [data-royal-rate]").length,10);
   assert.equal(board.querySelector('[data-royal-rate="7"] strong').textContent,"15%");
   assert.equal(board.querySelector('[data-royal-rate="8"] strong').textContent,"10%");
   assert.equal(board.querySelector('[data-royal-rate="9"] strong').textContent,"10%");
   assert.equal(board.querySelector('[data-royal-rate="10"] strong').textContent,"10%");
   click(app,"[data-royal-save-rate]");await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal(await app.window.__testRoyal.wallet.readGenerationRate(),75);
   assert.equal(rate.readOnly,true);assert.equal(generationLight.dataset.displayState,"active");assert(generationLight.querySelector(".royal-earning-tick"));
   assert.equal(board.querySelector("[data-royal-save-rate]").textContent,"Unfreeze");
   click(app,"[data-royal-save-rate]");assert.equal(rate.readOnly,false);
   await new Promise(resolve=>setTimeout(resolve,0));
   const group=board.querySelector('[data-royal-group-rate="G1"]');assert(group,"Group rate settings missing");
   assert(board.querySelector('[data-royal-group-rate="G2"]'),"New group should get a rate row");
   const count=group.querySelector("[data-royal-group-count]"),rs=group.querySelector("[data-royal-group-rupees]");
   const groupLight=group.querySelector('[data-royal-earning-light="group"]');
   assert.equal(groupLight.dataset.displayState,"active");assert(!groupLight.querySelector(".royal-earning-tick"));
   assert.equal(board.querySelector('[data-royal-group-rate="G2"] [data-royal-earning-light]').dataset.displayState,"unsupported");
   assert.equal(count.value,"1000");assert.equal(rs.value,"100");rs.value="200";rs.dispatchEvent(new app.window.Event("input",{bubbles:true}));
   click(app,'[data-royal-group-rate="G1"] [data-royal-group-save]');await new Promise(resolve=>setTimeout(resolve,0));
   assert.deepEqual(await app.window.__testRoyal.wallet.readGroupRate(),{count:1000,rupees:200});assert(rs.readOnly);assert.equal(groupLight.dataset.displayState,"active");assert(groupLight.querySelector(".royal-earning-tick"));
   click(app,'[data-royal-group-rate="G1"] [data-royal-group-save]');assert(!rs.readOnly);
   const achievement=board.querySelector("[data-royal-achievement-settings]");
   assert(achievement);assert.equal(achievement.querySelectorAll("[data-royal-mission-category]").length,8);
   assert(!achievement.querySelector("select"));
   for(let i=1;i<=5;i++)assert.equal(achievement.querySelector('[data-royal-achievement-reward="row-prayer-'+i+'"]').value,String(i*100));
   const daily=achievement.querySelector('[data-royal-achievement-reward="11"]');assert.equal(daily.value,"0");daily.value="35";daily.dispatchEvent(new app.window.Event("input",{bubbles:true}));
   click(app,"[data-royal-achievement-save]");await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal((await app.window.__testRoyal.wallet.readAchievementRewards())[10],35);
   click(app,'[data-royal-achievement-settings] [data-royal-mission-category="Group"]');assert.equal(achievement.querySelectorAll("[data-royal-achievement-reward]").length,40);
   click(app,'[data-royal-achievement-settings] [data-royal-mission-category="Members"]');assert.equal(achievement.querySelectorAll("[data-royal-achievement-reward]").length,1);
   click(app,'[data-royal-achievement-settings] [data-royal-mission-category="Daily"]');assert.equal(achievement.querySelector('[data-royal-achievement-reward="11"]').value,"35");
   const dailyRow=achievement.querySelector('[data-royal-achievement-row="11"]');
   const title=dailyRow.querySelector("[data-royal-achievement-title]");title.value="Edited Daily";title.dispatchEvent(new app.window.Event("input",{bubbles:true}));
   click(app,'[data-royal-achievement-row="11"] [data-royal-achievement-add-row]');
   const copied=achievement.querySelector('[data-royal-achievement-row="11"]').nextElementSibling;
   assert.equal(copied.querySelector("[data-royal-achievement-title]").value,"Edited Daily");assert.equal(copied.querySelector("[data-royal-achievement-reward]").value,"35");
   copied.querySelector("[data-royal-achievement-delete-row]").click();assert.equal(achievement.querySelectorAll("[data-royal-achievement-row]").length,15);
   click(app,"[data-royal-achievement-add-category]");const name=achievement.querySelector("[data-royal-category-name]");name.value="Special";name.dispatchEvent(new app.window.Event("input",{bubbles:true}));
   click(app,"[data-royal-achievement-add-row]");assert.equal(achievement.querySelectorAll("[data-royal-achievement-row]").length,1);
   click(app,"[data-royal-achievement-save]");await new Promise(resolve=>setTimeout(resolve,0));
   const config=await app.window.__testRoyal.wallet.readAchievementEditor();assert.equal(config.layout.at(-1).name,"Special");assert.equal(config.layout.at(-1).rows.length,1);
   assert.equal(board.querySelectorAll("[data-royal-gem-rate]").length,3);
   const white=board.querySelector('[data-royal-gem-rate="wd"]');
   assert.equal(white.querySelector("[data-royal-gem-price]").value,"");
   white.querySelector("[data-royal-gem-price]").value="250";
   white.querySelector("[data-royal-gem-price]").dispatchEvent(new app.window.Event("input",{bubbles:true}));
   click(app,'[data-royal-gem-rate="wd"] [data-royal-gem-rate-save]');await new Promise(resolve=>setTimeout(resolve,0));
   assert(white.textContent.includes("✓"));assert.equal((await app.window.__testRoyal.wallet.readShopListings())["gem-wd"].listPrice,250);
   assert.equal((await app.window.__testRoyal.wallet.readShopListings())["gem-wd"].active,false);
   click(app,"[data-royal-shop-manager]");await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal(board.querySelectorAll("[data-royal-manage-item]").length,103);
   click(app,'[data-royal-manage-item="gem-wd"]');assert.equal(board.querySelector("[data-royal-listing-price]").value,"250");
   click(app,".royal-manager-heading button");
   click(app,'[data-royal-manage-item="1"]');
   const price=board.querySelector("[data-royal-listing-price]"),discount=board.querySelector("[data-royal-listing-discount]");
   price.value="1000";discount.value="20";discount.dispatchEvent(new app.window.Event("input",{bubbles:true}));
   assert(board.querySelector(".royal-manager-editor").textContent.includes("800 TS"));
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
   assert(board.querySelector('[data-royal-earning-light="generation"] .royal-earning-tick'));
   assert([...board.querySelectorAll("[data-royal-achievement-settings] [data-royal-mission-category]")].some(b=>b.textContent==="Special"));
   assert(board.querySelector('[data-royal-group-rate="G1"] .royal-earning-tick'));
   assert.equal(board.querySelector('[data-royal-gem-rate="wd"] input').value,"250");
   const yd=board.querySelector('[data-royal-gem-rate="gs"]');
   assert(/Kaaba Sharif|خانہ کعبہ شریف/.test(yd.textContent));assert(yd.querySelector('svg[data-sacred-art="gs"] .royal-sacred-spark'));
   const yellowStrip=board.querySelector(".royal-wallet-unit.gs");
   assert(/Kaaba Sharif|خانہ کعبہ شریف/.test(yellowStrip.textContent));assert(!yellowStrip.textContent.includes("GS"));
   assert(yellowStrip.querySelector('svg[data-sacred-art="gs"] .royal-sacred-spark'));
   assert(board.querySelector('[data-royal-gem-rate="wd"]').textContent.includes("✓"));
   click(app,"[data-royal-shop-manager]");await new Promise(resolve=>setTimeout(resolve,0));click(app,'[data-royal-manage-item="1"]');
   assert.equal(board.querySelector("[data-royal-listing-price]").value,"10");assert.equal(board.querySelector('[data-royal-listing-currency="rr"]').getAttribute("aria-pressed"),"true");
   click(app,"[data-royal-listing-publish]");await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal(board.querySelector("[data-royal-manage-item]").dataset.royalManageItem,"1");
   click(app,'.royal-dock [data-royal-tab="selling"]');await new Promise(resolve=>setTimeout(resolve,0));
   assert(!board.querySelector(".royal-gem-selling-panel"));
   assert(!board.querySelector(".royal-gem-inventory"));
   assert.equal(board.querySelector('[data-royal-wallet-rate="wd"]').textContent,"250 RS");
   // The configured rate stays visible even if its official listing is not on sale.
   assert.equal((await app.window.__testRoyal.wallet.readShopListings())["gem-wd"].listPrice,250);
   click(app,'.royal-dock [data-royal-tab="collection"]');await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal(board.querySelectorAll(".royal-gem-inventory [data-royal-inventory-gem]").length,3);
   assert(/Kaaba Sharif|خانہ کعبہ شریف/.test(board.querySelector('[data-royal-inventory-gem="gs"]').textContent));
   click(app,'.royal-dock [data-royal-tab="records"]');
 }

 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(board.querySelector('[data-royal-balance="wd"]').textContent,"123");
 const golden=board.querySelector(".royal-wallet-unit.wd");assert(/Tasbeeh|تسبیح/.test(golden.textContent));assert(/Tasbeeh|تسبیح/.test(golden.title));for(const k of ["wd","gs","rr"]){const art=board.querySelector('.royal-wallet-unit.'+k+' svg[data-sacred-art="'+k+'"]');assert(art);if(k==="wd"){assert.equal(art.querySelectorAll("circle").length,33);assert(!art.querySelector("circle[stroke]"));assert(!art.querySelector("circle[r=\"47\"]"));assert.equal(art.querySelectorAll(".royal-sacred-firework,.royal-sacred-spark").length,0);}else{assert(art.querySelectorAll(".royal-sacred-firework").length>=5);assert(art.querySelectorAll(".royal-sacred-spark").length>=12);}}

 // Gift selection starts blank, and each confirmed gift goes to the selected recipient.
 const giftApi=app.window.__testRoyal.wallet;
 giftApi.giftRecipients=async()=>[{uid:"gift-receiver",label:owner?"F1":"M1 A1",owner:!owner}];
 giftApi.giftHistory=async()=>[];
 giftApi.CURRENCIES=[{code:"wd",name:"Tasbeeh",symbol:"📿"}];
 let sentGift=null;giftApi.sendGift=async(...args)=>{sentGift=args;return "gift-test";};
 click(app,'.royal-dock [data-royal-tab="gifts"]');await new Promise(resolve=>setTimeout(resolve,0));
 let giftBody=board.querySelector(".royal-body"),giftReceiver=giftBody.querySelector("select"),giftSend=giftBody.querySelector("button");
 assert.equal(giftReceiver.value,"");assert(giftSend.disabled);
 giftReceiver.value="gift-receiver";giftReceiver.dispatchEvent(new app.window.Event("change",{bubbles:true}));
 assert(!giftSend.disabled);giftSend.click();await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(sentGift[1],"gift-receiver");assert.equal(sentGift[2],"wd");assert.equal(sentGift[3],1);
 assert.equal(board.querySelector(".royal-body select").value,"");

 // Direct system conversion, no peer-market listing or member-selected rate.
 click(app,'.royal-dock [data-royal-tab="wallet"]');await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(board.querySelectorAll("[data-royal-wallet-exchange]").length,0);
 assert.equal(board.querySelectorAll("[data-royal-wallet-sale]").length,3);
 assert(!board.querySelector(".royal-gem-inventory"));
 const walletSale=board.querySelector('[data-royal-wallet-sale="rr"]'),walletPrice=walletSale.querySelector("[data-royal-wallet-sale-price]"),walletQty=walletSale.querySelector("[data-royal-wallet-sale-quantity]");
 assert(walletPrice.textContent.includes("1,000,000 RS"));assert.notEqual(walletPrice.tagName,"INPUT");
 walletQty.value="2";walletQty.dispatchEvent(new app.window.Event("input",{bubbles:true}));assert(walletSale.querySelector("[data-royal-wallet-redeem]").disabled);
 walletQty.value="1";walletQty.dispatchEvent(new app.window.Event("input",{bubbles:true}));assert(!walletSale.querySelector("[data-royal-wallet-redeem]").disabled);
 click(app,'[data-royal-wallet-sale="rr"] [data-royal-wallet-redeem]');await new Promise(resolve=>setTimeout(resolve,0));
 assert(board.querySelector(".royal-redemption-success").textContent.includes("1,000,000 RS"));
 assert.equal(board.querySelector('[data-royal-balance="rr"]').textContent,"0");
 const walletUid=app.document.querySelector(".app-head [data-avatar-uid]").dataset.avatarUid;
 assert(!(await app.window.__testRoyal.wallet.readOwnMemberListings(walletUid)).find(x=>x.item==="gem-rr"&&x.active));
 click(app,'.royal-dock [data-royal-tab="records"]');await new Promise(resolve=>setTimeout(resolve,0));

 assert(board.querySelector(".royal-compact-mission progress"));assert.equal(board.querySelector('[data-royal-mission-category="All"]').getAttribute("aria-pressed"),"true");assert(board.querySelector(".royal-progress-line strong").textContent.endsWith("%"));
 const missionCards=[...board.querySelectorAll(".royal-compact-mission")];
 assert(missionCards.some(card=>Number(card.dataset.royalProgress)<100));
 assert(missionCards.some(card=>Number(card.dataset.royalProgress)===100));
 for(const card of missionCards){const percent=Number(card.dataset.royalProgress);assert.equal(card.querySelector("progress").value,percent);assert.equal(card.classList.contains("royal-mission-complete"),percent===100);if(percent===100&&!card.querySelector("button").disabled)assert(card.querySelector("button").textContent.includes("✓"));}

 const founder=board.querySelector("[data-royal-member-achievement]");assert(founder);assert(founder.textContent.includes("6,000"));
 click(app,"[data-royal-member-collect]");await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal((await app.window.__testRoyal.wallet.readMemberRewardProgress(app.document.querySelector(".app-head [data-avatar-uid]").dataset.avatarUid)).claimed,6);
 assert(!board.querySelector("[data-royal-member-achievement]"));
 assert(board.querySelector("[data-royal-historical-achievement]").textContent.includes("2,400"));
 click(app,"[data-royal-history-collect]");await new Promise(resolve=>setTimeout(resolve,0));assert(!board.querySelector("[data-royal-historical-achievement]"));assert.equal(board.querySelector("[data-royal-mission-category=All]").getAttribute("aria-pressed"),"true");const progressCards=[...board.querySelectorAll(".royal-compact-mission")];const unfinished=progressCards.filter(x=>!x.classList.contains("royal-mission-collected"));assert(unfinished.every((x,i)=>!i||Number(unfinished[i-1].dataset.royalProgress)>=Number(x.dataset.royalProgress)));assert(progressCards.at(-1).classList.contains("royal-mission-collected"));
 click(app,'.royal-dock [data-royal-tab="shop"]');
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(board.querySelectorAll(".royal-shop-grid .royal-tile").length,101);
 assert(board.querySelector('[data-royal-member-market="shop"]'));
 assert(board.querySelector("[data-royal-market-buy]"));app.window.__marketUpdate([]);assert(!board.querySelector("[data-royal-market-buy]"));app.window.__marketUpdate([{id:"other~gem-rr",seller:"other",item:"gem-rr",price:1,currency:"wd",active:true,quantity:100}]);assert(board.querySelector('[data-royal-market-buy="other~gem-rr"]').textContent.includes("100"));app.window.__saleUpdate([{id:"sale-"+app.document.querySelector(".app-head [data-avatar-uid]").dataset.avatarUid,price:100,currency:"wd",at:{toMillis:()=>Date.now()}}]);assert(app.document.querySelector(".royal-sale-toast").textContent.includes("100 TS"));
 click(app,'.royal-dock [data-royal-tab="dressing"]');await new Promise(resolve=>setTimeout(resolve,0));
 assert(board.querySelector('[data-sacred-equip="left-gs"] svg[data-sacred-art="gs"]'));assert(board.querySelector('[data-sacred-equip="right-rr"] svg[data-sacred-art="rr"]'));
 click(app,'[data-sacred-equip="left-gs"]');await new Promise(resolve=>setTimeout(resolve,0));assert(board.querySelector('.royal-portrait [data-royal-sacred-slot="left"] svg[data-sacred-art="gs"]'));
 click(app,'[data-sacred-equip="right-rr"]');await new Promise(resolve=>setTimeout(resolve,0));assert(board.querySelector('.royal-portrait [data-royal-sacred-slot="right"] svg[data-sacred-art="rr"]'));
 click(app,'.royal-dock [data-royal-tab="wallet"]');await new Promise(resolve=>setTimeout(resolve,0));assert(board.querySelector('[data-royal-wallet-sale="rr"] [data-royal-wallet-redeem]').disabled);
 click(app,'.royal-dock [data-royal-tab="selling"]');await new Promise(resolve=>setTimeout(resolve,0));assert(board.querySelector('[data-royal-member-listing="gem-rr"] [data-royal-member-publish]').disabled);
 const peer=board.querySelector('[data-royal-member-listing="gem-wd"]');assert(peer);
 const quantity=peer.querySelector("[data-royal-market-quantity]"),price=peer.querySelector("[data-royal-market-price]");assert(quantity&&price);quantity.value="124";quantity.dispatchEvent(new app.window.Event("input",{bubbles:true}));assert(peer.querySelector("[data-royal-member-publish]").disabled);click(app,'[data-royal-member-listing="gem-wd"] [data-royal-market-all]');assert.equal(quantity.value,"123");quantity.value="100";quantity.dispatchEvent(new app.window.Event("input",{bubbles:true}));price.value="33";price.dispatchEvent(new app.window.Event("input",{bubbles:true}));
 const currencySelect=peer.querySelector("[data-royal-market-currency-select]");currencySelect.value="gs";currencySelect.dispatchEvent(new app.window.Event("change",{bubbles:true}));
 click(app,'[data-royal-member-listing="gem-wd"] [data-royal-member-publish]');await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal((await app.window.__testRoyal.wallet.readMemberMarket(app.document.querySelector(".app-head [data-avatar-uid]").dataset.avatarUid)).own.find(x=>x.item==="gem-wd").price,33);
 assert.equal((await app.window.__testRoyal.wallet.readMemberMarket(app.document.querySelector(".app-head [data-avatar-uid]").dataset.avatarUid)).own.find(x=>x.item==="gem-wd").quantity,100);
 assert.equal((await app.window.__testRoyal.wallet.readMemberMarket(app.document.querySelector(".app-head [data-avatar-uid]").dataset.avatarUid)).own.find(x=>x.item==="gem-wd").currency,"gs");
 click(app,'[data-royal-member-listing="gem-wd"] [data-royal-member-withdraw]');await new Promise(resolve=>setTimeout(resolve,0));assert.equal((await app.window.__testRoyal.wallet.readMemberMarket(app.document.querySelector(".app-head [data-avatar-uid]").dataset.avatarUid)).own.find(x=>x.item==="gem-wd").active,false);
 click(app,'.royal-dock [data-royal-tab="shop"]');await new Promise(resolve=>setTimeout(resolve,0));
 app.window.confirm=()=>{throw Error("Purchase must not ask for confirmation");};click(app,'[data-royal-market-buy] button');await new Promise(resolve=>setTimeout(resolve,0));assert(!board.querySelector("[data-royal-market-buy]"));app.window.confirm=()=>true;

 assert.equal(board.querySelectorAll(".royal-shop-grid svg").length,101);
 assert([...board.querySelectorAll(".royal-shop-grid .royal-tile")].some(x=>x.textContent.includes("1,000,000 RS")));assert(board.querySelector(".royal-shop-grid .royal-tile:first-child").textContent.includes("8 RZ"));
 assert.equal(board.querySelector("[data-royal-rs]").textContent,"1,000,014.95");
 assert.equal(profile.querySelector(".royal-rs-label").textContent,"My Earning: 1,000,014.95 RS");
 app.window.duroodRoyalSavedGroup(app.document.querySelector(".app-head [data-avatar-uid]").dataset.avatarUid,103);
 assert.equal(board.querySelector("[data-royal-rs]").textContent,"1,000,015.25");
 assert.equal(profile.querySelector(".royal-rs-label").textContent,"My Earning: 1,000,015.25 RS");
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
   const themeInput=app.document.querySelector('[data-theme-choice="royal-mosaic"]');
   assert(themeInput,"Master theme card missing");
   assert.equal(app.document.querySelectorAll('[data-theme-choice]').length,12);
   assert.equal(app.document.querySelectorAll('.adv-theme-demo .adv-theme-swatches i').length,144);
   themeInput.click();
   assert.equal(app.document.documentElement.dataset.theme,"royal-mosaic");
   app.document.querySelector('[data-theme-cancel]').click();
   assert.notEqual(app.document.documentElement.dataset.theme,"royal-mosaic");
   app.document.querySelector('[data-theme-choice="royal-mosaic"]').click();
   app.document.querySelector('[data-theme-save]').click();
   assert.equal(app.document.documentElement.dataset.theme,"royal-mosaic",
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
     assert.equal(restored.document.documentElement.dataset.theme,"royal-mosaic",
       "Owner theme was lost after reload");
     assert.equal(restored.errors.length,0,restored.errors.map(String).join("\n"));
   }finally{await new Promise(resolve=>setTimeout(resolve,0));restored.dom.window.close();}
   console.log("UI smoke test passed: owner/male/female achievement entry, 9 dashboard tabs, 3 prayer views, Qaza forms/paid taps, member isolation and owner theme reload.");
 }finally{await new Promise(resolve=>setTimeout(resolve,0));app.dom.window.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
