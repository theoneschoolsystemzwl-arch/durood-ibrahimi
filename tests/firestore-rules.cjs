// Firebase Firestore emulator security tests: no cloud credentials or billing.
const fs=require("node:fs");
const assert=require("node:assert/strict");
const {initializeTestEnvironment,assertSucceeds,assertFails}=require("@firebase/rules-unit-testing");
const {doc,getDoc,getDocs,collection,query,where,limit,setDoc,updateDoc,deleteDoc,runTransaction,serverTimestamp,increment,writeBatch}=require("firebase/firestore");
(async()=>{
 const env=await initializeTestEnvironment({
   projectId:"demo-durood",
   firestore:{rules:fs.readFileSync("firestore.rules","utf8")}
 });
 const ownerId="owner-uid", newId="member-two";
 try{
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(doc(db,"system","membership"),{lastNumber:1,ownerUid:ownerId,updatedAt:new Date()});
    await setDoc(doc(db,"members",ownerId),{
      uid:ownerId,username:"owner",role:"owner",name:"Original owner",
      serial:"DI-1",memberNumber:1,disabled:false,inviterUid:null
    });
    await setDoc(doc(db,"usernames","owner"),{uid:ownerId});
    await setDoc(doc(db,"genderMembers","male"),{
      gender:"male",totalMembers:1,updatedAt:new Date()
    });
    await setDoc(doc(db,"invitations","abc123"),{
      byUid:ownerId,used:false,revoked:false,createdAt:new Date()
    });
  });
  const guestDb=env.unauthenticatedContext().firestore();
  const ownerDb=env.authenticatedContext(ownerId,{owner:true}).firestore();
  const newDb=env.authenticatedContext(newId,{auth_time:1700000000}).firestore();
  await assertFails(getDoc(doc(guestDb,"system","membership")));
  await assertSucceeds(getDoc(doc(newDb,"system","membership")));
  await assertSucceeds(getDoc(doc(newDb,"invitations","abc123")));
  await assertFails(setDoc(doc(newDb,"members",newId),{
    uid:newId,username:"hacker",role:"owner",name:"Hacker",serial:"DI-1",
    memberNumber:1,disabled:false
  }));
  // Reading one's own profile must work without a custom owner claim.
  // This does not grant administrative access or enable creating an owner.
  const unclaimedOwnerDb=env.authenticatedContext(ownerId).firestore();
  await assertSucceeds(getDoc(doc(unclaimedOwnerDb,"members",ownerId)));
  await assertSucceeds(getDoc(doc(ownerDb,"members",ownerId)));
  const ownerImage="data:image/jpeg;base64,"+"A".repeat(120000);
  const photoRef=doc(ownerDb,"memberPhotos",ownerId);
  await assertSucceeds(runTransaction(ownerDb,async tx=>{
    tx.update(doc(ownerDb,"members",ownerId),{name:"Original owner",updatedAt:serverTimestamp()});
    tx.set(photoRef,{image:ownerImage});
  }));
  if((await getDoc(photoRef)).get("image")!==ownerImage)throw Error("Saved owner photo did not persist");
  await assertFails(getDoc(doc(newDb,"memberPhotos",ownerId)));
  await assertFails(updateDoc(doc(newDb,"members",ownerId),{role:"owner"}));
  await assertSucceeds(runTransaction(newDb,async tx=>{
    const seqRef=doc(newDb,"system","membership");
    const invitation=doc(newDb,"invitations","abc123");
    const usernameRef=doc(newDb,"usernames","member2");
    const memberRef=doc(newDb,"members",newId);
    const maleCountRef=doc(newDb,"genderMembers","male");
    const seq=await tx.get(seqRef);
    const invite=await tx.get(invitation);
    const existing=await tx.get(usernameRef);
    const own=await tx.get(memberRef);
    if(!seq.exists()||!invite.exists()||existing.exists()||own.exists())
      throw Error("Invalid seeded signup state");
    tx.update(seqRef,{lastNumber:2,lastMemberUid:newId,updatedAt:serverTimestamp()});
    tx.update(invitation,{used:true,usedByUid:newId,usedAt:serverTimestamp()});
    tx.set(usernameRef,{uid:newId,createdAt:serverTimestamp()});
    tx.set(maleCountRef,{
      gender:"male",totalMembers:increment(1),updatedAt:serverTimestamp()
    },{merge:true});
    tx.set(memberRef,{
      uid:newId,username:"member2",name:"New Member",role:"member",gender:"male",memberNumber:2,
      serial:"DI-2",inviterUid:ownerId,inviteCode:"abc123",disabled:false,
      pledgeAcceptedAt:serverTimestamp(),createdAt:serverTimestamp()
    });
  }));
  await assertSucceeds(setDoc(doc(newDb,"activeLogins",newId),{
    authTime:1700000000,sessionId:"test-device-member-two",claimedAt:serverTimestamp()
  }));
  // Wallet starts at zero, is private, and cannot mint value via exchanges.
  const w=doc(newDb,"royalWallets",newId);
  await assertFails(setDoc(w,{wd:1,gs:0,rr:0}));
  await assertSucceeds(setDoc(w,{wd:0,gs:0,rr:0}));
  await assertFails(updateDoc(w,{wd:1}));
  await assertFails(getDoc(doc(ownerDb,"royalWallets",newId)));
  await assertFails(getDoc(doc(guestDb,"royalWallets",newId)));
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"royalWallets",newId),{wd:250000,gs:1,rr:0});});
  await assertFails(updateDoc(w,{wd:1,gs:2}));
  await assertSucceeds(updateDoc(w,{wd:0,gs:2}));
  await assertFails(updateDoc(w,{gs:1,rr:1}));
  await assertSucceeds(updateDoc(w,{gs:0,rr:1}));
  await assertFails(updateDoc(w,{rr:2}));
  const exchanges=doc(ownerDb,"royalSettings","exchangeRates");
  await assertFails(setDoc(doc(newDb,"royalSettings","exchangeRates"),{wdPerYd:25000,ydPerRr:40}));
  await assertFails(setDoc(exchanges,{wdPerYd:0,ydPerRr:40}));
  await assertFails(setDoc(exchanges,{wdPerYd:25000,ydPerRr:1.5}));
  await assertSucceeds(setDoc(exchanges,{wdPerYd:25000,ydPerRr:40}));
  await assertSucceeds(getDoc(doc(newDb,"royalSettings","exchangeRates")));
  await assertFails(getDoc(doc(guestDb,"royalSettings","exchangeRates")));
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"royalWallets",newId),{wd:250000,gs:39,rr:0});});
  await assertFails(updateDoc(w,{wd:0,gs:40})); // old WD rate
  await assertSucceeds(updateDoc(w,{wd:225000,gs:40}));
  await assertFails(updateDoc(w,{gs:38,rr:1})); // old YD rate
  await assertSucceeds(updateDoc(w,{gs:0,rr:1}));
  await assertFails(deleteDoc(exchanges));
  await assertSucceeds(setDoc(exchanges,{wdPerYd:250000,ydPerRr:2}));
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"royalWallets",newId),{wd:0,gs:0,rr:1});});
  // Rewards must use only the next unclaimed milestone and saved group Wazaif contribution.
  await assertFails(updateDoc(w,{wd:100,claimed:1}));
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"memberCounts",newId),{total:1000});});
  await assertFails(updateDoc(w,{wd:100,claimed:1})); // private/member count is not eligible
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"wazaifGroupStats","main","members",newId),{uid:newId,total:1000});});
  await assertFails(updateDoc(w,{wd:100,claimed:1,achievementConfigured:true})); // no owner rates yet
  const achievementRewards=Array(102).fill(0);achievementRewards[50]=125;achievementRewards[51]=475;
  await assertFails(setDoc(doc(newDb,"royalSettings","achievementRewards"),{rewards:achievementRewards}));
  await assertSucceeds(setDoc(doc(ownerDb,"royalSettings","achievementRewards"),{rewards:achievementRewards}));
  await assertSucceeds(getDoc(doc(newDb,"royalSettings","achievementRewards")));
  await assertFails(updateDoc(w,{wd:500,claimed:2}));
  await assertFails(updateDoc(w,{wd:100,claimed:1,achievementConfigured:true}));
  await assertSucceeds(updateDoc(w,{wd:125,claimed:1,achievementConfigured:true}));
  await assertFails(updateDoc(w,{wd:200,claimed:1}));
  await assertSucceeds(updateDoc(w,{wd:600,claimed:2,achievementConfigured:true}));
  await assertFails(updateDoc(w,{wd:1600,claimed:3}));
  await assertFails(updateDoc(w,{wd:0,claimed:0}));
  const reversalWallet=doc(ownerDb,"royalWallets",ownerId);
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"royalWallets",ownerId),{wd:150,gs:2,rr:3,claimed:1});});
  await assertFails(updateDoc(reversalWallet,{wd:49,claimed:0,firstRewardReversed:true}));
  await assertSucceeds(updateDoc(reversalWallet,{wd:50,claimed:0,firstRewardReversed:true}));
  await assertFails(updateDoc(reversalWallet,{wd:0,claimed:0,firstRewardReversed:true}));
  await assertFails(updateDoc(w,{wd:500,claimed:0,firstRewardReversed:true}));
  // Editable layout: owners can save it but stale clients cannot remove it.
  const editorRef=doc(ownerDb,"royalSettings","achievementRewards");
  const layout=[{id:"cat-custom",name:"Custom",nameUr:"Custom",rows:[{id:"row-test",title:"Copied",target:100,reward:10}]}];
  await assertFails(setDoc(doc(newDb,"royalSettings","achievementRewards"),{rewards:achievementRewards,layout,revision:1}));
  await assertSucceeds(setDoc(editorRef,{rewards:achievementRewards,layout,revision:1}));
  await assertFails(setDoc(editorRef,{rewards:achievementRewards}));
  await assertFails(setDoc(editorRef,{rewards:achievementRewards,layout,revision:1}));
  // Removing a disabled earlier milestone does not block the next configured award.
  const skipRewards=[...achievementRewards];skipRewards[50]=0;
  await assertSucceeds(setDoc(editorRef,{rewards:skipRewards,layout,revision:2}));
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();await setDoc(doc(db,"royalWallets",ownerId),{wd:0,gs:2,rr:3,claimed:0});await setDoc(doc(db,"wazaifGroupStats","main","members",ownerId),{total:1000,uid:ownerId});
  });
  await assertFails(updateDoc(reversalWallet,{wd:475,claimed:3,achievementConfigured:true}));
  await assertSucceeds(updateDoc(reversalWallet,{wd:475,claimed:2,achievementConfigured:true}));
  await assertSucceeds(setDoc(editorRef,{rewards:achievementRewards,layout,revision:3}));
  await env.withSecurityRulesDisabled(async ctx=>{await deleteDoc(doc(ctx.firestore(),"wazaifGroupStats","main","members",ownerId));});

  // Historical referral payout: immutable direct member, atomic one-time receipt.
  const rewardProof=(db,uid,source)=>doc(db,"royalMemberRewards",uid,"members",source);
  const rewardClaim=(db,uid,source,amount=1000)=>{
    const batch=writeBatch(db);
    batch.update(doc(db,"royalWallets",uid),{wd:increment(amount),memberRewardSource:source,memberRewardAt:serverTimestamp()});
    batch.set(rewardProof(db,uid,source),{amount,at:serverTimestamp()});
    return batch.commit();
  };
  await assertFails(setDoc(rewardProof(ownerDb,ownerId,newId),{amount:1000,at:serverTimestamp()}));
  await assertFails(updateDoc(reversalWallet,{wd:1475,memberRewardSource:newId,memberRewardAt:serverTimestamp()}));
  await assertFails(rewardClaim(ownerDb,ownerId,newId,1001));
  await assertFails(rewardClaim(ownerDb,ownerId,ownerId));
  await assertFails(rewardClaim(newDb,newId,ownerId));
  await assertSucceeds(rewardClaim(ownerDb,ownerId,newId));
  if((await getDoc(reversalWallet)).data().wd!==1475)throw Error("wrong member payout");
  await assertFails(rewardClaim(ownerDb,ownerId,newId));
  const historyId="mission:11:2026-11-22";
  const historyCert=(db,uid,id)=>doc(db,"royalAchievementEntitlements",uid,"items",id);
  const historyReceipt=(db,uid,id)=>doc(db,"royalAchievementClaims",uid,"items",id);
  const certData={rowId:"11",category:"Daily",period:"2026-11-22",target:100,count:2400,amount:200};
  await assertFails(setDoc(historyCert(newDb,newId,historyId),certData));
  await assertFails(setDoc(historyCert(ownerDb,ownerId,historyId),certData)); // count greater than verified total
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"wazaifGroupStats","main","members",ownerId),{total:2400,uid:ownerId});});
  await assertSucceeds(setDoc(historyCert(ownerDb,ownerId,historyId),certData));
  await assertFails(setDoc(historyCert(ownerDb,ownerId,historyId),certData)); // immutable
  await assertFails(getDoc(historyCert(newDb,ownerId,historyId)));
  await assertSucceeds(getDocs(query(collection(ownerDb,"royalAchievementEntitlements",ownerId,"items"),limit(200))));
  const historyClaim=(db,uid,id,amount)=>{
    const batch=writeBatch(db);
    batch.update(doc(db,"royalWallets",uid),{wd:increment(amount),memberRewardSource:id,memberRewardAt:serverTimestamp()});
    batch.set(historyReceipt(db,uid,id),{amount,at:serverTimestamp()});
    return batch.commit();
  };
  await assertFails(historyClaim(ownerDb,ownerId,"mission:11:2026-11-23",200));
  await assertFails(historyClaim(ownerDb,ownerId,historyId,201));
  await assertFails(historyClaim(newDb,newId,historyId,200));
  await assertFails(setDoc(historyReceipt(ownerDb,ownerId,historyId),{amount:200,at:serverTimestamp()}));
  await assertSucceeds(historyClaim(ownerDb,ownerId,historyId,200));
  if((await getDoc(reversalWallet)).data().wd!==1675)throw Error("wrong historical payout");
  await assertFails(historyClaim(ownerDb,ownerId,historyId,200));
  await assertFails(deleteDoc(historyReceipt(ownerDb,ownerId,historyId)));
  // Prayer tiers pay only the incremental amount per day and are private.
  const prayerDay="2026-12-05", prayerId=i=>"mission:row-prayer-"+i+":"+prayerDay;
  const prayerProof=(i,amount,count=2)=>({rowId:"row-prayer-"+i,category:"Prayer",period:prayerDay,count,target:i,amount});
  await assertFails(setDoc(historyCert(ownerDb,ownerId,prayerId(1)),prayerProof(1,100)));
  await assertSucceeds(setDoc(doc(ownerDb,"memberPrivate",ownerId,"prayers",prayerDay),{date:prayerDay,statuses:{fajr:"jamat",dhuhr:"solo",asr:"missed"},updatedAt:serverTimestamp()}));
  await assertFails(setDoc(historyCert(ownerDb,ownerId,prayerId(3)),prayerProof(3,100,3)));
  await assertFails(setDoc(historyCert(ownerDb,ownerId,prayerId(2)),prayerProof(2,200)));
  await assertFails(setDoc(historyCert(newDb,ownerId,prayerId(1)),prayerProof(1,100)));
  await assertSucceeds(setDoc(historyCert(ownerDb,ownerId,prayerId(1)),prayerProof(1,100)));
  await assertSucceeds(setDoc(historyCert(ownerDb,ownerId,prayerId(2)),prayerProof(2,100)));
  await assertSucceeds(historyClaim(ownerDb,ownerId,prayerId(1),100));
  await assertSucceeds(historyClaim(ownerDb,ownerId,prayerId(2),100));
  await assertFails(historyClaim(ownerDb,ownerId,prayerId(2),100));
  assert.equal((await getDoc(reversalWallet)).data().wd,1875);

  await env.withSecurityRulesDisabled(async ctx=>{await deleteDoc(doc(ctx.firestore(),"wazaifGroupStats","main","members",ownerId));});
  await assertFails(deleteDoc(rewardProof(ownerDb,ownerId,newId)));
  await assertFails(getDoc(rewardProof(newDb,ownerId,newId)));
  await assertSucceeds(getDocs(query(collection(ownerDb,"royalMemberRewards",ownerId,"members"),limit(200))));
  await env.withSecurityRulesDisabled(async ctx=>{await deleteDoc(doc(ctx.firestore(),"royalWallets",ownerId));});
  // RS is denominated in tenths, earned only from saved group recitations.
  const whitePrice=doc(ownerDb,"royalPrices","gem-wd");
  await assertFails(setDoc(doc(newDb,"royalPrices","gem-wd"),{price:10}));
  await assertFails(setDoc(whitePrice,{price:0}));
  await assertSucceeds(setDoc(whitePrice,{price:10}));
  await assertFails(updateDoc(w,{rsSpent:1,wd:601}));
  await assertFails(updateDoc(w,{rsSpent:100,wd:602}));
  await assertSucceeds(updateDoc(w,{rsSpent:100,wd:601}));
  await assertFails(updateDoc(w,{rsSpent:0}));
  await assertFails(updateDoc(w,{rsSpent:10000000,rr:2})); // insufficient saved group total
  await assertFails(updateDoc(w,{rsSpent:200,gs:1})); // yellow price not configured
  await assertSucceeds(updateDoc(w,{rsSpent:200,wd:602}));
  await env.withSecurityRulesDisabled(async ctx=>{await updateDoc(doc(ctx.firestore(),"wazaifGroupStats","main","members",newId),{total:10000200});});
  await assertSucceeds(updateDoc(w,{rsSpent:10000200,rr:2}));
  await assertFails(updateDoc(w,{rsSpent:20000200,rr:3}));
  await env.withSecurityRulesDisabled(async ctx=>{await updateDoc(doc(ctx.firestore(),"wazaifGroupStats","main","members",newId),{total:1000});});
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"royalWallets",newId),{wd:0,gs:0,rr:0,claimed:2});});
  const bulkTasbeeh=(wd,rsSpent)=>updateDoc(w,{wd,rsSpent,gemItem:"wd",gemAt:serverTimestamp()});
  await assertFails(bulkTasbeeh(5,100));
  await assertFails(bulkTasbeeh(11,1100));
  await assertSucceeds(bulkTasbeeh(5,500));
    // Official shop and profile: atomic payment, exact refund, no forged ownership.
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"royalWallets",newId),{wd:2000,gs:0,rr:0,claimed:2});});
  const item=doc(newDb,"royalInventory",newId,"items","1"),dress=doc(newDb,"royalProfiles",newId);
  await assertFails(setDoc(item,{owned:true,at:serverTimestamp()}));
  await assertFails(setDoc(dress,{equipped:"1"}));
  const purchase=(price)=>runTransaction(newDb,async tx=>{tx.update(w,{wd:price,shopItem:"1",shopAction:"buy",shopAt:serverTimestamp()});tx.set(item,{owned:true,at:serverTimestamp(),paidWd:1000});});
  await assertFails(purchase(1999));
  await assertSucceeds(purchase(1000));
  await assertFails(purchase(0));
  await assertSucceeds(setDoc(dress,{equipped:"1"}));
  await assertFails(setDoc(doc(newDb,"royalPrices","1"),{price:1}));
  await assertSucceeds(setDoc(doc(ownerDb,"royalPrices","1"),{price:2000}));
  // The owner can edit current prices; a prior purchase still refunds its paid price.
  const sell=(balance)=>runTransaction(newDb,async tx=>{tx.update(w,{wd:balance,shopItem:"1",shopAction:"sell",shopAt:serverTimestamp()});tx.set(item,{owned:false,at:serverTimestamp(),paidWd:1000});});
  await assertFails(sell(1500));
  await assertSucceeds(setDoc(dress,{equipped:""}));
  await assertFails(sell(1500));
  await assertSucceeds(sell(2000));
  await assertFails(sell(3000));
  await assertFails(setDoc(dress,{equipped:"1"}));
  // Published listings apply the exact discount at payment time; withdrawn items cannot be bought.
  const listing=doc(ownerDb,"royalPrices","1");
  const offer=(active)=>({price:1200,listPrice:1500,discount:20,active});
  await assertFails(setDoc(doc(newDb,"royalPrices","1"),offer(true)));
  await assertFails(setDoc(listing,{...offer(true),price:1199}));
  await assertFails(setDoc(listing,{...offer(true),discount:100}));
  await assertSucceeds(setDoc(listing,offer(false)));
  const buyOffer=(paid,remaining)=>runTransaction(newDb,async tx=>{tx.update(w,{wd:remaining,shopItem:"1",shopAction:"buy",shopAt:serverTimestamp()});tx.set(item,{owned:true,at:serverTimestamp(),paidWd:paid});});
  await assertFails(buyOffer(1200,300));await assertFails(buyOffer(0,1500));
  await assertSucceeds(setDoc(listing,offer(true)));
  await assertFails(buyOffer(1000,500));await assertFails(buyOffer(1500,0));
  await assertSucceeds(buyOffer(1200,800));
  await assertSucceeds(setDoc(listing,{price:2000,listPrice:2500,discount:20,active:false}));
  const refundOffer=(balance)=>runTransaction(newDb,async tx=>{tx.update(w,{wd:balance,shopItem:"1",shopAction:"sell",shopAt:serverTimestamp()});tx.set(item,{owned:false,at:serverTimestamp(),paidWd:1200});});
  await assertFails(refundOffer(1400));await assertSucceeds(refundOffer(2000));
  await assertSucceeds(setDoc(whitePrice,{price:5,listPrice:10,discount:50,active:false}));
  await assertFails(updateDoc(w,{rsSpent:50,wd:2001}));
  await assertSucceeds(setDoc(whitePrice,{price:5,listPrice:10,discount:50,active:true}));
  await assertFails(updateDoc(w,{rsSpent:100,wd:2001}));await assertSucceeds(updateDoc(w,{rsSpent:50,wd:2001}));
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"royalWallets",newId),{wd:1500,gs:0,rr:0,claimed:2});});
  await assertSucceeds(setDoc(whitePrice,{price:10}));
  await assertSucceeds(setDoc(listing,{price:2000}));
  // Four payment currencies use the saved currency, never a client-selected payment.
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"royalWallets",newId),{wd:5000,gs:5,rr:5,claimed:2});});
  const offerCurrency=(unit,price,active=true)=>({price,listPrice:price,discount:0,active,currency:unit,publishedAt:serverTimestamp()});
  await assertFails(setDoc(listing,offerCurrency("bad",10)));
  await assertFails(setDoc(doc(newDb,"royalPrices","1"),offerCurrency("rs",10)));
  await assertSucceeds(setDoc(listing,offerCurrency("rs",10,false)));
  await assertSucceeds(setDoc(listing,offerCurrency("rs",10,true)));
  const buyCurrency=(unit,price,wallet)=>runTransaction(newDb,async tx=>{tx.update(w,{...wallet,shopItem:"1",shopAction:"buy",shopAt:serverTimestamp()});tx.set(item,{owned:true,at:serverTimestamp(),paidUnit:unit,paidPrice:price});});
  const sellCurrency=(unit,price,wallet)=>runTransaction(newDb,async tx=>{tx.update(w,{...wallet,shopItem:"1",shopAction:"sell",shopAt:serverTimestamp()});tx.set(item,{owned:false,at:serverTimestamp(),paidUnit:unit,paidPrice:price});});
  await assertFails(buyCurrency("gs",10,{gs:0}));await assertFails(buyCurrency("rs",10,{rsSpent:90}));
  await assertSucceeds(buyCurrency("rs",10,{rsSpent:100}));
  await assertSucceeds(setDoc(listing,offerCurrency("rr",2,false)));
  await assertFails(sellCurrency("rs",10,{rsSpent:50}));await assertSucceeds(sellCurrency("rs",10,{rsSpent:0}));
  await assertFails(buyCurrency("rr",2,{rr:3}));
  await assertSucceeds(setDoc(listing,offerCurrency("rr",2,true)));
  await assertFails(buyCurrency("rr",2,{rr:4}));await assertSucceeds(buyCurrency("rr",2,{rr:3}));
  await assertFails(sellCurrency("rr",2,{rr:4}));await assertSucceeds(sellCurrency("rr",2,{rr:5}));
  await assertSucceeds(setDoc(listing,offerCurrency("gs",3)));
  await assertSucceeds(buyCurrency("gs",3,{gs:2}));
  await assertFails(sellCurrency("gs",3,{gs:3,wd:130000}));await assertSucceeds(sellCurrency("gs",3,{gs:5}));
  await assertSucceeds(setDoc(whitePrice,offerCurrency("rr",2)));
  await assertFails(updateDoc(w,{wd:5001,rsSpent:70}));
  await assertFails(updateDoc(w,{wd:5001,rr:4,gemItem:"wd",gemAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(w,{wd:5001,rr:3,gemItem:"wd",gemAt:serverTimestamp()}));
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"royalWallets",newId),{wd:1500,gs:0,rr:0,claimed:2});});
  await assertSucceeds(setDoc(whitePrice,{price:10}));await assertSucceeds(setDoc(listing,{price:2000}));
  const ow=doc(ownerDb,"royalWallets",ownerId);
  await assertSucceeds(setDoc(ow,{wd:0,gs:0,rr:0}));
  // Member market: full price, original cost basis, immutable atomic receipt.
  const mp=(db,seller,key)=>doc(db,"royalMarketListings",seller+"~"+key);
  await assertSucceeds(getDoc(mp(newDb,newId,"1")));
  const marketListing=(seller,key,price,currency,active=true)=>({seller,item:key,gender:"male",price,currency,active,updatedAt:serverTimestamp()});
  const ownerItem=doc(ownerDb,"royalInventory",ownerId,"items","1");
  const marketReceipt=(db,id)=>doc(db,"royalMarketSales",id);
  await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,"royalWallets",ownerId),{wd:0,gs:2,rr:1});await setDoc(doc(db,"royalInventory",ownerId,"items","1"),{owned:true,paidWd:700,at:new Date()});});
  await assertFails(setDoc(mp(newDb,ownerId,"1"),marketListing(ownerId,"1",300,"wd")));
  await assertFails(setDoc(mp(newDb,newId,"2"),marketListing(newId,"2",300,"wd")));
  await assertSucceeds(setDoc(mp(ownerDb,ownerId,"1"),marketListing(ownerId,"1",300,"wd")));
  await assertSucceeds(getDocs(query(collection(newDb,"royalMarketListings"),where("active","==",true),limit(200))));
  const marketBuy=(db,buyer,seller,key,price,currency,tag,opts={})=>{
    const id="marketTest"+tag.padStart(10,"0"),b=writeBatch(db),gem=key.startsWith("gem-")?key.slice(4):"",meta={giftId:"market:"+id,giftAt:serverTimestamp()},bp={...meta},sp={...meta};
    for(const unit of ["wd","gs","rr"]){const delta=(gem===unit?1:0)-(currency===unit?price:0);if(delta){bp[unit]=increment(delta);sp[unit]=increment(-delta);}}
    if(currency==="rs"){bp.rsSpent=increment(price*10);sp.rsBonusMilli=increment(price*1000);}
    Object.assign(sp,opts.sellerPatch??{});b.update(doc(db,"royalWallets",buyer),bp);if(!opts.noSeller)b.update(doc(db,"royalWallets",seller),sp);
    if(!gem&&!opts.noInventory){b.set(doc(db,"royalInventory",seller,"items",key),{owned:false,paidWd:700,at:serverTimestamp()});b.set(doc(db,"royalInventory",buyer,"items",key),{owned:true,paidWd:opts.basis??700,at:serverTimestamp()});}
    b.set(marketReceipt(db,id),{seller,buyer,item:key,listing:seller+"~"+key,price,currency,at:serverTimestamp()});
    b.update(mp(db,seller,key),{active:false,saleId:id,updatedAt:serverTimestamp(),...(opts.listingPatch??{})});return b.commit();
  };
  await assertFails(marketBuy(newDb,newId,ownerId,"1",301,"wd","1"));
  await assertFails(marketBuy(newDb,newId,ownerId,"1",300,"wd","2",{sellerPatch:{wd:increment(299)}}));
  await assertFails(marketBuy(newDb,newId,ownerId,"1",300,"wd","3",{noInventory:true}));
  await assertFails(marketBuy(newDb,newId,ownerId,"1",300,"wd","4",{basis:99999}));
  await assertFails(marketBuy(newDb,newId,ownerId,"1",300,"wd","5",{noSeller:true}));
  await assertSucceeds(marketBuy(newDb,newId,ownerId,"1",300,"wd","6"));
  if((await getDoc(w)).data().wd!==1200||(await getDoc(ow)).data().wd!==300||(await getDoc(item)).data().paidWd!==700)throw Error("market fee or ownership basis incorrect");
  await assertFails(marketBuy(newDb,newId,ownerId,"1",300,"wd","7"));
  await assertSucceeds(setDoc(mp(newDb,newId,"1"),marketListing(newId,"1",250,"wd")));
  await assertSucceeds(setDoc(mp(newDb,newId,"1"),marketListing(newId,"1",250,"wd",false)));
  await assertFails(marketBuy(ownerDb,ownerId,newId,"1",250,"wd","8"));
  await assertSucceeds(setDoc(mp(newDb,newId,"1"),marketListing(newId,"1",250,"wd")));
  await assertSucceeds(marketBuy(ownerDb,ownerId,newId,"1",250,"wd","9"));
  await assertSucceeds(setDoc(mp(ownerDb,ownerId,"gem-gs"),marketListing(ownerId,"gem-gs",12,"rs")));
  await assertSucceeds(marketBuy(newDb,newId,ownerId,"gem-gs",12,"rs","10"));
  if((await getDoc(ow)).data().rsBonusMilli!==12000||(await getDoc(w)).data().rsSpent!==120||(await getDoc(w)).data().gs!==1)throw Error("market RS/gem fee or asset transfer incorrect");
  await assertSucceeds(setDoc(mp(newDb,newId,"gem-gs"),marketListing(newId,"gem-gs",1,"rr")));
  await assertSucceeds(marketBuy(ownerDb,ownerId,newId,"gem-gs",1,"rr","11"));
  if((await getDoc(w)).data().rr!==1||(await getDoc(ow)).data().gs!==2)throw Error("gem-for-gem sale lost value");
  await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,"royalWallets",ownerId),{wd:0,gs:0,rr:0});await setDoc(doc(db,"royalWallets",newId),{wd:1500,gs:0,rr:0,claimed:2});await deleteDoc(doc(db,"royalInventory",ownerId,"items","1"));await deleteDoc(doc(db,"royalInventory",newId,"items","1"));});
  // Multiple gems in one listing. Each atomic purchase decrements exactly one,
  // with legacy single-unit listings still supported.
  await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,"royalWallets",ownerId),{wd:0,gs:0,rr:3});await setDoc(doc(db,"royalWallets",newId),{wd:1500,gs:0,rr:0,claimed:2});});
  const rubies=mp(ownerDb,ownerId,"gem-rr");
  await assertFails(setDoc(rubies,{...marketListing(ownerId,"gem-rr",10,"wd"),quantity:4}));
  await assertFails(setDoc(rubies,{...marketListing(ownerId,"gem-rr",10,"wd"),quantity:0}));
  await assertFails(setDoc(rubies,{...marketListing(ownerId,"gem-rr",10,"wd"),quantity:1.5}));
  await assertSucceeds(setDoc(rubies,{...marketListing(ownerId,"gem-rr",10,"wd"),quantity:3}));
  await assertFails(marketBuy(newDb,newId,ownerId,"gem-rr",10,"wd","21",{listingPatch:{quantity:1,active:true}}));
  await assertFails(marketBuy(newDb,newId,ownerId,"gem-rr",10,"wd","22")); // old client must not close multi-stock listing
  await assertSucceeds(marketBuy(newDb,newId,ownerId,"gem-rr",10,"wd","23",{listingPatch:{quantity:2,active:true}}));
  if((await getDoc(rubies)).data().quantity!==2||(await getDoc(w)).data().rr!==1||(await getDoc(ow)).data().wd!==10)throw Error("first sale incorrect");
  // Exercise the actual client transaction with two simultaneous buyers' clicks
  // on the same stock. Firestore retries against the newest listing quantity.
  globalThis.__marketQuantityTest={...require("firebase/firestore"),auth:{currentUser:{uid:newId}},db:newDb};
  const walletSource=fs.readFileSync("public/royal-wallet.js","utf8").replace(/^import .*;$/gm,"");
  const walletApi=await import("data:text/javascript;base64,"+Buffer.from("const {auth,db,doc,collection,query,limit,getDocsFromServer,getDocFromServer,runTransaction,serverTimestamp,setDoc,writeBatch,increment,where,startAfter,onSnapshot}=globalThis.__marketQuantityTest;\n"+walletSource).toString("base64"));
  const buyListing={id:ownerId+"~gem-rr",seller:ownerId,item:"gem-rr",price:10,currency:"wd",quantity:2,active:true};
  const bought=await Promise.all([walletApi.buyMemberListing(newId,buyListing),walletApi.buyMemberListing(newId,buyListing)]);
  if(bought[0]===bought[1])throw Error("duplicate sale receipt");
  if((await getDoc(rubies)).data().active||(await getDoc(rubies)).data().quantity!==0||(await getDoc(w)).data().rr!==3||(await getDoc(ow)).data().wd!==30)throw Error("sold-out quantity or tax incorrect");
  await assertFails(marketBuy(newDb,newId,ownerId,"gem-rr",10,"wd","26",{listingPatch:{quantity:0}}));
  // Sacred decorations retain legacy balances and cannot reserve or sell unowned stock.
  await assertFails(setDoc(doc(ownerDb,"royalProfiles",ownerId),{equipped:"",sacredLeft:"rr"}));
  const sacred=doc(newDb,"royalProfiles",newId);
  await assertSucceeds(setDoc(sacred,{equipped:"",sacredLeft:"rr",sacredRight:"rr"}));
  await assertFails(setDoc(mp(newDb,newId,"gem-rr"),{...marketListing(newId,"gem-rr",10,"wd"),quantity:2}));
  await assertSucceeds(setDoc(mp(newDb,newId,"gem-rr"),{...marketListing(newId,"gem-rr",10,"wd"),quantity:1}));
  await assertSucceeds(marketBuy(ownerDb,ownerId,newId,"gem-rr",10,"wd","27",{listingPatch:{quantity:0}}));
  if((await getDoc(w)).data().rr!==2||(await getDoc(ow)).data().rr!==1)throw Error("Reserved decorations affected market sale");
  await assertFails(setDoc(mp(newDb,newId,"gem-rr"),{...marketListing(newId,"gem-rr",10,"wd"),quantity:1}));
  await assertSucceeds(setDoc(sacred,{equipped:"",sacredLeft:"rr",sacredRight:""}));
  await assertFails(setDoc(sacred,{equipped:"",sacredLeft:"gs"}));
  await assertSucceeds(setDoc(mp(newDb,newId,"gem-rr"),{...marketListing(newId,"gem-rr",10,"wd",false),quantity:1}));
  await assertSucceeds(setDoc(sacred,{equipped:""}));
  // Actual system conversion: quantity * owner rate credits virtual RS,
  // without requiring another buyer or any market receipt.
  await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,"royalWallets",newId),{wd:6008,gs:0,rr:0,claimed:2});});
  await assertSucceeds(setDoc(whitePrice,{price:10,listPrice:10,discount:0,active:false,currency:"rs"}));
  await assertSucceeds(setDoc(mp(newDb,newId,"gem-wd"),{...marketListing(newId,"gem-wd",10,"rs"),quantity:1}));
  await assertFails(updateDoc(w,{wd:6007,rsBonusMilli:100000000,redeemUnit:"wd",redeemQuantity:1,redeemRate:10,redeemAt:serverTimestamp()}));
  await assert.rejects(walletApi.redeemCollectible(newId,"wd",6009,10));
  await assert.rejects(walletApi.redeemCollectible(newId,"wd",1,11));
  const redeemed=await walletApi.redeemCollectible(newId,"wd",6008,10);
  if(redeemed.wd!==0||redeemed.rsBonusMilli!==60080000||(await getDoc(mp(newDb,newId,"gem-wd"))).data().active)throw Error("Direct conversion failed or stale listing stayed active");
  if((await getDoc(w)).data().rsBonusMilli!==60080000)throw Error("Conversion not persisted");
  await assert.rejects(walletApi.redeemCollectible(newId,"wd",1,10));
  await assertSucceeds(setDoc(whitePrice,{price:10}));


  await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,"royalWallets",ownerId),{wd:0,gs:0,rr:0});await setDoc(doc(db,"royalWallets",newId),{wd:1500,gs:0,rr:0,claimed:2});});
  // Cross-gender public market: active listings and only explicitly listed items
  // are readable. Private inventory, inactive listings and wallets remain private.
  const marketWoman="market-woman",womanMarketDb=env.authenticatedContext(marketWoman,{auth_time:1700000000}).firestore();
  await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,"members",marketWoman),{uid:marketWoman,role:"member",gender:"female",disabled:false});await setDoc(doc(db,"activeLogins",marketWoman),{authTime:1700000000});await setDoc(doc(db,"royalWallets",marketWoman),{wd:0,gs:0,rr:1});await setDoc(doc(db,"royalWallets",newId),{wd:1500,gs:0,rr:0,claimed:2});});
  await assertSucceeds(setDoc(mp(womanMarketDb,marketWoman,"gem-rr"),{...marketListing(marketWoman,"gem-rr",100,"wd"),gender:"female"}));
  await assertSucceeds(getDocs(query(collection(newDb,"royalMarketListings"),where("active","==",true),limit(200))));
  await assertSucceeds(getDoc(mp(newDb,marketWoman,"gem-rr")));
  await assertFails(getDoc(doc(newDb,"royalWallets",marketWoman)));
  await assertFails(getDocs(query(collection(newDb,"royalInventory",marketWoman,"items"),limit(100))));
  await assertSucceeds(marketBuy(newDb,newId,marketWoman,"gem-rr",100,"wd","12"));
  await assertFails(getDoc(mp(newDb,marketWoman,"gem-rr")));
  await assertSucceeds(getDocs(query(collection(womanMarketDb,"royalMarketSales"),where("seller","==",marketWoman),limit(200))));
  await assertFails(getDocs(query(collection(newDb,"royalMarketSales"),where("seller","==",marketWoman),limit(200))));
  await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await deleteDoc(doc(db,"members",marketWoman));await deleteDoc(doc(db,"activeLogins",marketWoman));await deleteDoc(doc(db,"royalWallets",marketWoman));await deleteDoc(mp(db,marketWoman,"gem-rr"));await deleteDoc(marketReceipt(db,"marketTest"+"12".padStart(10,"0")));await setDoc(doc(db,"royalWallets",newId),{wd:1500,gs:0,rr:0,claimed:2});});
  // Verified generation credit: a direct inviter proof and each subsequent
  // immutable edge, with the rate capped at 10% after the fifth generation.
  const chain=[newId,"gen-child-2","gen-child-3","gen-child-4","gen-child-5","gen-child-6","gen-child-7","gen-child-8","gen-child-9","gen-child-10","gen-child-11"];
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    for(let i=1;i<chain.length;i++){
      await setDoc(doc(db,"members",chain[i]),{uid:chain[i],role:"member",gender:"male",memberNumber:100+i,inviterUid:chain[i-1],disabled:false});
      await setDoc(doc(db,"wazaifGroupStats","main","members",chain[i]),{uid:chain[i],total:1000});
    }
    await setDoc(doc(db,"members","unrelated-generation"),{uid:"unrelated-generation",role:"member",gender:"male",memberNumber:199,inviterUid:null,disabled:false});
  });
  const cert=(db,ancestor,source)=>doc(db,"royalGenerationCredits",ancestor,"members",source);
  const certify=(source,depth)=>setDoc(cert(ownerDb,ownerId,source),{depth,count:0,version:2,at:serverTimestamp()});
  await assertFails(certify("unrelated-generation",1));
  await assertFails(certify(ownerId,1));
  await assertFails(certify(chain[1],2)); // parent certificate absent
  await assertFails(certify(chain[0],2)); // wrong direct generation
  await assertFails(updateDoc(ow,{rsBonusMilli:50000,rsCreditSource:chain[0],rsCreditAt:serverTimestamp()}));
  let cumulative=0;
  const grantCredit=(source,count,bonus)=>{const batch=writeBatch(ownerDb);batch.update(cert(ownerDb,ownerId,source),{count,at:serverTimestamp()});batch.update(ow,{rsBonusMilli:bonus,rsCreditSource:source,rsCreditAt:serverTimestamp()});return batch.commit();};
  for(let i=0;i<chain.length;i++){
    const depth=Math.min(10,i+1),delta=Math.max(10,50-10*(depth-1))*1000;
    await assertSucceeds(certify(chain[i],depth));
    await assertFails(grantCredit(chain[i],1000,cumulative+delta+1));
    await assertFails(grantCredit(chain[i],1001,cumulative+delta));
    await assertSucceeds(grantCredit(chain[i],1000,cumulative+delta));
    cumulative+=delta;
    await assertFails(grantCredit(chain[i],1000,cumulative+delta));
  }
  if((await getDoc(ow)).get("rsBonusMilli")!==210000)throw Error("Deep generation rate mismatch");
  await assertFails(getDoc(cert(newDb,ownerId,chain[0])));
  await assertFails(updateDoc(cert(ownerDb,ownerId,chain[0]),{count:1001,at:serverTimestamp()}));
  await env.withSecurityRulesDisabled(async ctx=>{await updateDoc(doc(ctx.firestore(),"wazaifGroupStats","main","members",chain[0]),{total:1001});});
  await assertSucceeds(grantCredit(chain[0],1001,210050)); // fractional cent denomination
  await assertSucceeds(updateDoc(ow,{wd:1,rsSpent:100})); // spend verified group bonus without own recitations
  await assertFails(updateDoc(ow,{wd:2,rsSpent:2101})); // cannot overspend or alter price
  // Migrate a legacy capped certificate without changing the recorded count
  // or previously earned cents, even when the owner changes the percentages.
  const rateSetting=doc(ownerDb,"royalSettings","generation");
  await assertFails(setDoc(doc(newDb,"royalSettings","generation"),{firstPercent:75}));
  await assertFails(setDoc(rateSetting,{firstPercent:101}));
  await assertFails(setDoc(rateSetting,{firstPercent:9}));
  await assertFails(setDoc(rateSetting,{firstPercent:50.5}));
  await assertFails(setDoc(rateSetting,{firstPercent:75,secondPercent:99}));
  await assertSucceeds(setDoc(rateSetting,{firstPercent:75}));
  await assertSucceeds(getDoc(doc(newDb,"royalSettings","generation")));
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(cert(db,ownerId,chain[5]),{depth:5,count:1000,at:new Date()});
    await updateDoc(doc(db,"royalWallets",ownerId),{rsBonusCents:123});
    await updateDoc(doc(db,"wazaifGroupStats","main","members",chain[5]),{total:1001});
  });
  await assertFails(grantCredit(chain[5],1001,210075)); // old proof cannot mint
  await assertFails(updateDoc(cert(ownerDb,ownerId,chain[5]),{depth:5,version:2,at:serverTimestamp()}));
  await assertFails(updateDoc(cert(ownerDb,ownerId,chain[5]),{depth:6,version:2,count:0,at:serverTimestamp()}));
  await assertSucceeds(updateDoc(cert(ownerDb,ownerId,chain[5]),{depth:6,version:2,at:serverTimestamp()}));
  await assertFails(grantCredit(chain[5],1001,210100)); // wrong percentage
  await assertSucceeds(grantCredit(chain[5],1001,210075)); // 25%, one recitation
  await env.withSecurityRulesDisabled(async ctx=>{await updateDoc(doc(ctx.firestore(),"wazaifGroupStats","main","members",chain[0]),{total:1002});});
  await assertSucceeds(grantCredit(chain[0],1002,210150)); // 75%
  if((await getDoc(ow)).get("rsBonusCents")!==123)throw Error("Legacy balance overwritten");
  await assertFails(updateDoc(ow,{rsBonusCents:124}));
  await assertSucceeds(setDoc(rateSetting,{firstPercent:50}));
  // Custom G1 rate only affects newly saved group counts; old earnings stay intact.
  const groupRate=doc(ownerDb,"royalGroupRates","G1");
  await assertFails(setDoc(doc(newDb,"royalGroupRates","G1"),{count:1000,rupees:200}));
  await assertFails(setDoc(groupRate,{count:0,rupees:100}));
  await assertFails(setDoc(groupRate,{count:1000,rupees:-1}));
  await assertFails(setDoc(groupRate,{count:1000,rupees:200,extra:true}));
  await assertSucceeds(setDoc(groupRate,{count:1000,rupees:200}));
  await assertSucceeds(getDoc(doc(newDb,"royalGroupRates","G1")));
  const day="2026-12-03",year="2026";
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(doc(db,"wazaifSettings","group"),{active:true,kind:"group",title:"G1"});
    await setDoc(doc(db,"wazaifGroupStats","main"),{total:1002,day,year,today:1002,lastUid:newId,lastAmount:1,updatedAt:new Date()});
    await setDoc(doc(db,"wazaifGroupStats","main","years",year),{year,total:1002,lastUid:newId,lastAmount:1,updatedAt:new Date()});
    await setDoc(doc(db,"wazaifGroupStats","main","members",newId),{uid:newId,total:1002,day,today:1002,lastAmount:1,updatedAt:new Date()});
  });
  const saveGroupCount=(previous,amount,earnings)=>{const batch=writeBatch(newDb),total=previous+amount;
    batch.set(doc(newDb,"wazaifGroupStats","main"),{total,day,year,today:total,lastUid:newId,lastAmount:amount,updatedAt:serverTimestamp()});
    batch.set(doc(newDb,"wazaifGroupStats","main","members",newId),{uid:newId,total,day,today:total,lastAmount:amount,updatedAt:serverTimestamp(),...earnings});
    batch.set(doc(newDb,"wazaifGroupStats","main","years",year),{year,total,lastUid:newId,lastAmount:amount,updatedAt:serverTimestamp()});
    return batch.commit();
  };
  await assertFails(saveGroupCount(1002,10,{}));
  await assertFails(saveGroupCount(1002,10,{rsEarnedMilli:999999,rsRateCount:1000,rsRateRupees:200,rsRateRemainder:0}));
  await assertSucceeds(saveGroupCount(1002,10,{rsEarnedMilli:102200,rsRateCount:1000,rsRateRupees:200,rsRateRemainder:0}));
  const customCredit=(count,baseMilli,remainder,bonus)=>{const batch=writeBatch(ownerDb);batch.update(cert(ownerDb,ownerId,newId),{count,baseMilli,remainder,at:serverTimestamp()});batch.update(ow,{rsBonusMilli:bonus,rsCreditSource:newId,rsCreditAt:serverTimestamp()});return batch.commit();};
  await assertFails(grantCredit(newId,1012,210650)); // old rate is no longer the correct base
  await assertFails(customCredit(1012,102201,50,211150));
  await assertSucceeds(customCredit(1012,102200,0,211150)); // 50% of 2 RS
  await assertSucceeds(setDoc(groupRate,{count:3,rupees:1}));
  await assertSucceeds(saveGroupCount(1012,1,{rsEarnedMilli:102533,rsRateCount:3,rsRateRupees:1,rsRateRemainder:1}));
  await assertSucceeds(saveGroupCount(1013,1,{rsEarnedMilli:102866,rsRateCount:3,rsRateRupees:1,rsRateRemainder:2}));
  await assertSucceeds(saveGroupCount(1014,1,{rsEarnedMilli:103200,rsRateCount:3,rsRateRupees:1,rsRateRemainder:0}));
  await assertSucceeds(customCredit(1015,103200,0,211650));
  await assertSucceeds(setDoc(groupRate,{count:1000,rupees:0}));
  await assertSucceeds(saveGroupCount(1015,10,{rsEarnedMilli:103200,rsRateCount:1000,rsRateRupees:0,rsRateRemainder:0}));
  await assertSucceeds(customCredit(1025,103200,0,211650));
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore(),batch=writeBatch(db);
    batch.delete(doc(db,"royalGroupRates","G1"));batch.delete(doc(db,"wazaifSettings","group"));batch.delete(doc(db,"wazaifGroupStats","main"));batch.delete(doc(db,"wazaifGroupStats","main","years",year));
    batch.set(doc(db,"wazaifGroupStats","main","members",newId),{uid:newId,total:1000});
    await batch.commit();
  });
  // The same rules work for a female inviter; a non-owner may not certify an
  // unrelated or opposite-gender source even if it has a group count.
  const femaleAncestor="gen-female-root",femaleSource="gen-female-child";
  const generationFemaleDb=env.authenticatedContext(femaleAncestor,{auth_time:1700000000}).firestore();
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(doc(db,"members",femaleAncestor),{uid:femaleAncestor,role:"member",gender:"female",memberNumber:201,inviterUid:ownerId,disabled:false});
    await setDoc(doc(db,"members",femaleSource),{uid:femaleSource,role:"member",gender:"female",memberNumber:202,inviterUid:femaleAncestor,disabled:false});
    await setDoc(doc(db,"activeLogins",femaleAncestor),{authTime:1700000000});
    await setDoc(doc(db,"wazaifGroupStats","main","members",femaleSource),{uid:femaleSource,total:1000});
  });
  const femaleWallet=doc(generationFemaleDb,"royalWallets",femaleAncestor);
  await assertSucceeds(setDoc(femaleWallet,{wd:0,gs:0,rr:0}));
  await assertFails(setDoc(cert(generationFemaleDb,femaleAncestor,chain[0]),{depth:1,count:0,version:2,at:serverTimestamp()}));
  await assertSucceeds(setDoc(cert(generationFemaleDb,femaleAncestor,femaleSource),{depth:1,count:0,version:2,at:serverTimestamp()}));
  const femaleCredit=writeBatch(generationFemaleDb);
  femaleCredit.update(cert(generationFemaleDb,femaleAncestor,femaleSource),{count:1000,at:serverTimestamp()});
  femaleCredit.update(femaleWallet,{rsBonusMilli:50000,rsCreditSource:femaleSource,rsCreditAt:serverTimestamp()});
  await assertSucceeds(femaleCredit.commit());
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore(),batch=writeBatch(db);
    for(const member of [...chain.slice(1),"unrelated-generation",femaleAncestor,femaleSource]){
      batch.delete(doc(db,"members",member));batch.delete(doc(db,"wazaifGroupStats","main","members",member));
    }
    for(const source of chain)batch.delete(cert(db,ownerId,source));
    batch.delete(cert(db,femaleAncestor,femaleSource));batch.delete(doc(db,"royalWallets",femaleAncestor));batch.delete(doc(db,"activeLogins",femaleAncestor));
    batch.update(doc(db,"wazaifGroupStats","main","members",newId),{total:1000});
    batch.set(doc(db,"royalWallets",ownerId),{wd:0,gs:0,rr:0});
    batch.delete(doc(db,"royalSettings","generation"));
    await batch.commit();
  });
  const gift=(db,from,to,mode,amount,delta,tag)=>{const id="giftTest"+tag.padStart(12,"0"),batch=writeBatch(db);const p={giftId:id,giftAt:serverTimestamp()};batch.set(doc(db,"royalGifts",id),{from,to,mode,unit:"wd",amount,at:serverTimestamp()});if(mode==="transfer")batch.update(doc(db,"royalWallets",from),{...p,wd:increment(-amount)});batch.set(doc(db,"royalWallets",to),{...p,wd:increment(delta),gs:increment(0),rr:increment(0)},{merge:true});return batch.commit();};
  await assertFails(gift(newDb,newId,ownerId,"grant",100,100,"1"));
  await assertFails(gift(newDb,newId,ownerId,"transfer",100,101,"2"));
  await assertFails(gift(newDb,newId,ownerId,"transfer",1501,1501,"3"));
  await assertSucceeds(gift(newDb,newId,ownerId,"transfer",100,100,"4"));
  await assertFails(gift(newDb,newId,ownerId,"transfer",100,100,"4"));
  await assertSucceeds(gift(ownerDb,ownerId,newId,"grant",10,10,"5"));
  // Owner can reach both sides, ordinary members only their own side or Owner;
  // a gift initializes a recipient's wallet without exposing its balance.
  const giftFemale="gift-female",giftFemale2="gift-female2",giftMale="gift-male";
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    for(const [uid,gender] of [[giftFemale,"female"],[giftFemale2,"female"],[giftMale,"male"]]){
      await setDoc(doc(db,"members",uid),{uid,role:"member",gender,disabled:false});
      await setDoc(doc(db,"activeLogins",uid),{authTime:1700000000});
    }
  });
  const gf=env.authenticatedContext(giftFemale,{auth_time:1700000000}).firestore();
  await assertSucceeds(gift(ownerDb,ownerId,giftFemale,"grant",10,10,"7"));
  await assertSucceeds(gift(gf,giftFemale,ownerId,"transfer",2,2,"8"));
  await assertSucceeds(gift(gf,giftFemale,giftFemale2,"transfer",2,2,"9"));
  await assertFails(gift(gf,giftFemale,newId,"transfer",1,1,"10"));
  await assertFails(gift(newDb,newId,giftFemale,"transfer",1,1,"11"));
  await assertSucceeds(gift(newDb,newId,giftMale,"transfer",1,1,"12"));
  await assertSucceeds(gift(ownerDb,ownerId,giftFemale,"transfer",1,1,"13"));
  await assertFails(setDoc(doc(ownerDb,"royalSettings","gifts"),{ownerEnabled:true,memberEnabled:true,crossGender:true}));
  await assertFails(getDoc(doc(gf,"royalWallets",ownerId)));
  await assertFails(setDoc(doc(gf,"royalWallets","fake-wallet"),{wd:999,gs:0,rr:0}));
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    for(const uid of [giftFemale,giftFemale2,giftMale]){
      await deleteDoc(doc(db,"members",uid));await deleteDoc(doc(db,"activeLogins",uid));await deleteDoc(doc(db,"royalWallets",uid));
    }
  });
  await assertSucceeds(setDoc(doc(ownerDb,"royalSettings","gifts"),{ownerEnabled:true,memberEnabled:false,crossGender:false}));
  await assertFails(gift(newDb,newId,ownerId,"transfer",100,100,"6"));
  await assertFails(setDoc(doc(newDb,"royalSettings","gifts"),{ownerEnabled:true,memberEnabled:true,crossGender:true}));


  await env.withSecurityRulesDisabled(async ctx=>{const {deleteDoc}=require("firebase/firestore");await deleteDoc(doc(ctx.firestore(),"memberCounts",newId));});

  const requestDb=db=>doc(db,"memberRecoveryRequests","member2");
  const pending={status:"pending",requestedAt:serverTimestamp()};
  await assertFails(setDoc(doc(guestDb,"memberRecoveryRequests","owner"),pending));
  await assertFails(setDoc(doc(guestDb,"memberRecoveryRequests","missing"),pending));
  await assertFails(setDoc(requestDb(guestDb),{...pending,code:"untrusted"}));
  await assertSucceeds(setDoc(requestDb(guestDb),pending));
  await assertFails(getDoc(requestDb(guestDb)));
  await assertFails(setDoc(requestDb(guestDb),pending));
  const approval={status:"approved",approvedAt:serverTimestamp()};
  await assertFails(updateDoc(requestDb(newDb),approval));
  await assertSucceeds(getDoc(requestDb(ownerDb)));
  await assertFails(updateDoc(requestDb(ownerDb),approval));
  await assertSucceeds(updateDoc(requestDb(ownerDb),{status:"issuing",attempt:"00000000-0000-4000-8000-000000000000",approvedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(requestDb(ownerDb),approval));
  await assertFails(setDoc(requestDb(guestDb),pending));
  // Signed-in same-side members can see profile portraits, not edit them.
  await assertSucceeds(getDoc(doc(newDb,"memberPhotos",ownerId)));
  await assertFails(getDoc(doc(guestDb,"memberPhotos",ownerId)));
  await assertFails(setDoc(doc(newDb,"memberPhotos",ownerId),{image:ownerImage}));

  // DI-3: Owner invite must work on the female side, and the first woman
  // is an ordinary member with ZERO direct invitations of her own.
  await assertSucceeds(setDoc(doc(ownerDb,"invitations","wife01"),{
    byUid:ownerId,gender:"any",used:false,revoked:false,createdAt:serverTimestamp()
  }));
  const wifeId="woman-uid";
  const wifeDb=env.authenticatedContext(wifeId,{auth_time:1700000030}).firestore();
  await assertSucceeds(runTransaction(wifeDb,async tx=>{
    const seqRef=doc(wifeDb,"system","membership");
    const invRef=doc(wifeDb,"invitations","wife01");
    const usernameRef=doc(wifeDb,"usernames","woman");
    const memberRef=doc(wifeDb,"members",wifeId);
    const genderRef=doc(wifeDb,"genderMembers","female");
    const [seq,inv,username,member]=await Promise.all([
      tx.get(seqRef),tx.get(invRef),tx.get(usernameRef),tx.get(memberRef)
    ]);
    if(seq.get("lastNumber")!==2||!inv.exists()||username.exists()||member.exists())
      throw Error("Expected DI-3 pre-registration state");
    tx.update(seqRef,{lastNumber:3,lastMemberUid:wifeId,updatedAt:serverTimestamp()});
    tx.update(invRef,{used:true,usedByUid:wifeId,usedAt:serverTimestamp()});
    tx.set(usernameRef,{uid:wifeId,createdAt:serverTimestamp()});
    tx.set(genderRef,{
      gender:"female",totalMembers:increment(1),updatedAt:serverTimestamp()
    },{merge:true});
    tx.set(memberRef,{
      uid:wifeId,username:"woman",name:"Female Member",role:"member",gender:"female",
      memberNumber:3,serial:"DI-3",inviterUid:ownerId,inviteCode:"wife01",
      disabled:false,pledgeAcceptedAt:serverTimestamp(),createdAt:serverTimestamp()
    });
  }));
  await assertSucceeds(setDoc(doc(wifeDb,"activeLogins",wifeId),{
    authTime:1700000030,sessionId:"woman-original-session",claimedAt:serverTimestamp()
  }));
  const wife=await getDoc(doc(wifeDb,"members",wifeId));
  if(wife.get("serial")!=="DI-3"||wife.get("gender")!=="female"||
     wife.get("inviterUid")!==ownerId||wife.get("role")!=="member")
    throw Error("Owner-invited first female member had incorrect DI identity");
  const wifeReferrals=await getDocs(query(collection(wifeDb,"members"),
    where("inviterUid","==",wifeId),where("gender","==","female"),limit(200)));
  if(wifeReferrals.size!==0)throw Error("New wife should start with zero referrals");
  await assertSucceeds(getDoc(doc(wifeDb,"genderMembers","female")));
  await assertFails(getDoc(doc(newDb,"members",wifeId)));
  await assertSucceeds(setDoc(doc(wifeDb,"memberPhotos",wifeId),{image:ownerImage}));
  await assertFails(getDoc(doc(newDb,"memberPhotos",wifeId)));
  await assertFails(getDoc(doc(wifeDb,"memberPhotos",ownerId)));
  await assertSucceeds(getDoc(doc(ownerDb,"memberPhotos",wifeId)));
  // Shared targets are readable within the same gender only, never writable by peers.
  const goalDate="2026-11-26";
  const goalRef=(db,uid)=>doc(db,"memberPrivate",uid,"duroodGoals",goalDate);
  await assertSucceeds(setDoc(goalRef(ownerDb,ownerId),{date:goalDate,goal:100,updatedAt:serverTimestamp()}));
  await assertSucceeds(setDoc(goalRef(newDb,newId),{date:goalDate,goal:101,updatedAt:serverTimestamp()}));
  await assertSucceeds(setDoc(goalRef(wifeDb,wifeId),{date:goalDate,goal:80,updatedAt:serverTimestamp()}));
  await assertSucceeds(getDocs(collection(newDb,"memberPrivate",ownerId,"duroodGoals")));
  await assertSucceeds(getDoc(goalRef(newDb,ownerId)));
  await assertSucceeds(getDocs(collection(ownerDb,"memberPrivate",wifeId,"duroodGoals")));
  await assertFails(getDocs(collection(newDb,"memberPrivate",wifeId,"duroodGoals")));
  await assertFails(getDocs(collection(wifeDb,"memberPrivate",newId,"duroodGoals")));
  await assertFails(getDocs(collection(guestDb,"memberPrivate",newId,"duroodGoals")));
  await assertFails(updateDoc(goalRef(newDb,ownerId),{goal:200,updatedAt:serverTimestamp()}));
  await assertFails(getDocs(collection(newDb,"memberPrivate",ownerId,"prayers")));

  console.log("Owner female first member signup passed: DI-3, role=member, own referrals=0.");
  await assertFails(updateDoc(doc(newDb,"members",newId),{role:"owner"}));
  // Fresh password authentication replaces an older lease, never the reverse.
  const newPhone=env.authenticatedContext(newId,{auth_time:1700000001}).firestore();
  const sameSecond=env.authenticatedContext(newId,{auth_time:1700000000}).firestore();
  const lease=db=>doc(db,"activeLogins",newId);
  await assertFails(getDoc(doc(newPhone,"memberPrivate",newId,"prayers","2026-11-22")));
  await assertFails(setDoc(lease(sameSecond),{authTime:1700000000,sessionId:"same-second-phone",claimedAt:serverTimestamp()}));
  await assertSucceeds(setDoc(doc(newDb,"memberLastLogins",newId),{authTime:1700000000}));
  await assertSucceeds(getDocs(collection(ownerDb,"activeLogins")));
  await assertSucceeds(getDocs(collection(ownerDb,"memberLastLogins")));
  await assertFails(getDocs(collection(newDb,"activeLogins")));
  await assertFails(getDocs(collection(newDb,"memberLastLogins")));
  await assertFails(getDoc(doc(wifeDb,"memberLastLogins",newId)));
  await assertFails(setDoc(doc(newDb,"memberLastLogins",newId),{authTime:1700000001}));
  await assertFails(setDoc(doc(newPhone,"memberLastLogins",newId),{authTime:1700000001}));
  await assertSucceeds(setDoc(lease(newPhone),{authTime:1700000001,sessionId:"different-browser-session",claimedAt:serverTimestamp()}));
  await assertFails(getDoc(doc(newDb,"memberPrivate",newId,"prayers","2026-11-22")));
  await assertSucceeds(getDoc(doc(newPhone,"memberPrivate",newId,"prayers","2026-11-22")));
  await assertFails(setDoc(lease(newDb),{authTime:1700000000,sessionId:"test-device-member-two",claimedAt:serverTimestamp()}));
  const {deleteDoc:deleteLease}=require("firebase/firestore");
  await assertFails(deleteLease(lease(newDb)));
  await assertSucceeds(setDoc(doc(newPhone,"memberLastLogins",newId),{authTime:1700000001}));
  const lastLogin=await assertSucceeds(getDoc(doc(ownerDb,"memberLastLogins",newId)));
  if(lastLogin.data().authTime!==1700000001)throw Error("Last login timestamp was lost or rolled back");
  await assertSucceeds(deleteLease(lease(newPhone)));
  await assertFails(setDoc(lease(newDb),{authTime:1700000000,sessionId:"test-device-member-two",claimedAt:serverTimestamp()}));
  // Reset only the emulator fixture for unrelated historical tests.
  await env.withSecurityRulesDisabled(async ctx=>{
    const admin=ctx.firestore();
    await deleteLease(doc(admin,"memberLastLogins",newId));
    await setDoc(doc(admin,"activeLogins",newId),{authTime:1700000000,sessionId:"test-device-member-two",claimedAt:new Date()});
  });
  await assertFails(updateDoc(doc(newDb,"system","membership"),{lastNumber:999}));
  await assertFails(updateDoc(doc(newDb,"invitations","abc123"),{used:false}));
  await assertSucceeds(setDoc(doc(newDb,"memberPrivate",newId,"prayers","2026-11-22"),{
    date:"2026-11-22",
    statuses:{fajr:"jamat",dhuhr:"solo",asr:"clear",maghrib:"made",isha:"missed"},
    updatedAt:serverTimestamp()
  }));
  await assertFails(setDoc(doc(newDb,"memberPrivate",ownerId,"prayers","2026-11-22"),{
    date:"2026-11-22",statuses:{fajr:"jamat"},updatedAt:serverTimestamp()
  }));
  await assertSucceeds(runTransaction(newDb,async tx=>{
    const countRef=doc(newDb,"memberCounts",newId);
    const globalRef=doc(newDb,"publicStats","global");
    const sideRef=doc(newDb,"genderStats","male");
    const personal=await tx.get(countRef);
    const side=await tx.get(sideRef);
    const amount=10;
    tx.set(countRef,{memberUid:newId,gender:"male",total:(personal.exists()?personal.data().total:0)+amount,
      lastEntryAmount:amount,updatedAt:serverTimestamp()});
    tx.set(globalRef,{totalRecitations:increment(amount),
      lastEntryUid:newId,lastEntryAmount:amount,updatedAt:serverTimestamp()},{merge:true});
    tx.set(sideRef,{gender:"male",
      totalRecitations:(side.exists()?side.data().totalRecitations:0)+amount,
      lastEntryUid:newId,lastEntryAmount:amount,updatedAt:serverTimestamp()});
  }));
  await assertFails(updateDoc(doc(newDb,"memberCounts",newId),{total:1000000}));
  await assertFails(updateDoc(doc(newDb,"publicStats","global"),{totalRecitations:1000000}));
  // A woman cannot read male private data or use a male member's invite.
  await env.withSecurityRulesDisabled(async ctx=>{
    const admin=ctx.firestore();
    await setDoc(doc(admin,"members","woman-uid"),{
      uid:"woman-uid",username:"woman",name:"Female Member",role:"member",
      gender:"female",serial:"DI-3",memberNumber:3,disabled:false,inviterUid:ownerId
    });
    await setDoc(doc(admin,"activeLogins","woman-uid"),{
      authTime:1700000030,sessionId:"device-for-woman-01",claimedAt:new Date()
    });
    await setDoc(doc(admin,"invitations","male01"),{
      byUid:newId,gender:"male",used:false,revoked:false,createdAt:new Date()
    });
  });
  const femaleDb=env.authenticatedContext("woman-uid",{auth_time:1700000030}).firestore();
  await assertSucceeds(getDoc(doc(femaleDb,"members","woman-uid")));
  await assertFails(getDoc(doc(femaleDb,"members",newId)));
  await assertFails(getDoc(doc(newDb,"members","woman-uid")));
  await assertFails(getDoc(doc(femaleDb,"memberCounts",newId)));
  await assertFails(getDoc(doc(femaleDb,"genderStats","male")));
  // Family checkbox shares only selected saved daily Wazifa rows in both directions.
  const familyReader=(db,gender,uid)=>doc(db,"genderStats",gender,"days","2026-12-05","readers",uid);
  const familyFlag=(db,uid)=>doc(db,"familyDailyReaders",uid);
  await env.withSecurityRulesDisabled(async ctx=>{
    const admin=ctx.firestore();
    await setDoc(familyReader(admin,"male",newId),{name:"New Member",total:120,manualTotal:10});
    await setDoc(familyReader(admin,"female","woman-uid"),{name:"Female Member",total:40,manualTotal:5});
  });
  await assertFails(getDoc(familyReader(femaleDb,"male",newId)));
  await assertFails(getDoc(familyReader(newDb,"female","woman-uid")));
  await assertFails(setDoc(familyFlag(newDb,newId),{gender:"male"}));
  await assertFails(setDoc(familyFlag(ownerDb,newId),{gender:"female"}));
  await assertFails(setDoc(familyFlag(ownerDb,newId),{gender:"male",name:"Private"}));
  await assertSucceeds(setDoc(familyFlag(ownerDb,newId),{gender:"male",label:"M2 A2",level:0}));
  await assertFails(setDoc(familyFlag(ownerDb,newId),{gender:"male",label:"M2",level:-1}));
  await assertSucceeds(getDoc(familyFlag(newDb,newId)));
  await assertSucceeds(setDoc(doc(newDb,"familyReaderPresence",newId),{seen:serverTimestamp()}));
  await assertSucceeds(getDoc(doc(femaleDb,"familyReaderPresence",newId)));
  await assertFails(setDoc(doc(femaleDb,"familyReaderPresence",newId),{seen:serverTimestamp()}));
  await assertSucceeds(getDoc(doc(femaleDb,"memberPhotos",newId)));
  await assertFails(getDocs(collection(femaleDb,"memberPhotos")));
  await assertSucceeds(setDoc(familyFlag(ownerDb,"woman-uid"),{gender:"female"}));
  await assertSucceeds(getDocs(query(collection(femaleDb,"familyDailyReaders"),where("gender","==","male"))));
  await assertSucceeds(getDocs(query(collection(newDb,"familyDailyReaders"),where("gender","==","female"))));
  await assertSucceeds(getDoc(familyReader(femaleDb,"male",newId)));
  await assertSucceeds(getDoc(familyReader(newDb,"female","woman-uid")));
  await assertFails(getDocs(collection(femaleDb,"genderStats","male","days","2026-12-05","readers")));
  await assertFails(getDoc(doc(femaleDb,"members",newId)));
  await assertFails(updateDoc(familyReader(femaleDb,"male",newId),{total:999}));
  await assertFails(deleteDoc(familyFlag(newDb,newId)));
  await assertSucceeds(deleteDoc(familyFlag(ownerDb,newId)));
  await assertSucceeds(deleteDoc(familyFlag(ownerDb,"woman-uid")));
  await assertFails(getDoc(familyReader(femaleDb,"male",newId)));
  await assertFails(getDoc(familyReader(newDb,"female","woman-uid")));
  await assertFails(getDoc(doc(femaleDb,"memberPhotos",newId)));
  await assertFails(getDoc(doc(femaleDb,"familyReaderPresence",newId)));
  await assertFails(setDoc(doc(newDb,"familyReaderPresence",newId),{seen:serverTimestamp()}));
  // Same achievement milestones for women; no cross-gender reading of group member totals, photos or wallets.
  const fw=doc(femaleDb,"royalWallets","woman-uid");
  await assertSucceeds(setDoc(fw,{wd:0,gs:0,rr:0,claimed:0}));
  await assertFails(updateDoc(fw,{wd:100,claimed:1}));
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(doc(db,"wazaifGroupStats","main","members","woman-uid"),{uid:"woman-uid",total:100});
    await setDoc(doc(db,"royalProfiles",newId),{equipped:"1"});
    await setDoc(doc(db,"royalProfiles","woman-uid"),{equipped:"2"});
  });
  await assertSucceeds(updateDoc(fw,{wd:125,claimed:1,achievementConfigured:true}));
  await assertFails(getDoc(doc(femaleDb,"wazaifGroupStats","main","members",newId)));
  await assertFails(getDoc(doc(newDb,"wazaifGroupStats","main","members","woman-uid")));
  await assertFails(getDoc(doc(femaleDb,"memberPhotos",ownerId)));
  await assertFails(getDoc(doc(femaleDb,"royalWallets",newId)));
  await assertFails(getDocs(query(collection(femaleDb,"royalInventory",newId,"items"),limit(100))));
  await assertFails(getDoc(doc(femaleDb,"royalProfiles",newId)));
  const avatarQuery=db=>query(collection(db,"royalProfiles"),where("equipped",">",""),limit(100));
  for(const db of [femaleDb,newDb]){
    const avatars=await assertSucceeds(getDocs(avatarQuery(db)));
    if(avatars.size!==2||avatars.docs.some(d=>Object.keys(d.data()).join()!=="equipped"))throw Error("Avatar gallery leaked data or omitted a gender");
  }
  await assertFails(getDocs(avatarQuery(guestDb)));
  await assertFails(getDocs(collection(femaleDb,"royalProfiles")));
  await assertFails(setDoc(doc(femaleDb,"royalProfiles","woman-uid"),{equipped:"",name:"Private"}));
  await assertFails(getDoc(doc(femaleDb,"genderMembers","male")));
  console.log("GENDER_TEST_STEP_1");
  await assertSucceeds(getDoc(doc(newDb,"genderStats","male")));
  console.log("GENDER_TEST_STEP_2");
  await assertSucceeds(getDoc(doc(ownerDb,"genderStats","male")));
  console.log("GENDER_TEST_STEP_3");
  await assertSucceeds(getDoc(doc(ownerDb,"genderMembers","male")));
  console.log("GENDER_TEST_STEP_4");
  await assertSucceeds(setDoc(doc(femaleDb,"groupChats","female","messages","f1"),{
    gender:"female",senderUid:"woman-uid",senderName:"Female Member",
    body:"Female group message",createdAt:serverTimestamp()
  }));
  await assertFails(getDoc(doc(newDb,"groupChats","female","messages","f1")));
  await assertFails(getDoc(doc(femaleDb,"groupChats","male","messages","m1")));
  await assertSucceeds(getDoc(doc(ownerDb,"groupChats","female","messages","f1")));
  await assertFails(setDoc(doc(femaleDb,"groupChats","male","messages","attack"),{
    gender:"male",senderUid:"woman-uid",senderName:"Female Member",
    body:"Wrong side",createdAt:serverTimestamp()
  }));
  await assertFails(setDoc(doc(femaleDb,"groupChats","female","messages","spoof"),{
    gender:"female",senderUid:"woman-uid",senderName:"Owner",
    body:"Spoof",createdAt:serverTimestamp()
  }));
  console.log("GENDER_TEST_STEP_5");
  await assertSucceeds(updateDoc(doc(ownerDb,"members",newId),{
    disabled:true,deleted:true,updatedAt:serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(ownerDb,"members",newId),{
    disabled:false,deleted:false,updatedAt:serverTimestamp()
  }));
  await assertFails(updateDoc(doc(newDb,"members",newId),{gender:"female"}));
  await assertSucceeds(setDoc(doc(femaleDb,"invitations","fem123"),{
    byUid:"woman-uid",gender:"female",used:false,revoked:false,createdAt:serverTimestamp()
  }));
  await assertFails(setDoc(doc(femaleDb,"invitations","wrong1"),{
    byUid:"woman-uid",gender:"male",used:false,revoked:false,createdAt:serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(ownerDb,"members",newId),{disabled:true,updatedAt:serverTimestamp()}));
  await assertFails(getDoc(doc(newDb,"memberCounts",newId)));
  // Owner may also clear an inactive member's lease.
  await assertSucceeds((async()=>{
    const {deleteDoc}=require("firebase/firestore");
    return deleteDoc(doc(ownerDb,"activeLogins",newId));
  })());
  await assertSucceeds(updateDoc(doc(ownerDb,"members",newId),{
    disabled:false,updatedAt:serverTimestamp()
  }));
  await assertFails(getDoc(doc(newDb,"memberPrivate",newId,"prayers","2026-11-22")));
  await assertSucceeds(setDoc(doc(newPhone,"activeLogins",newId),{
    authTime:1700000001,sessionId:"recovered-phone-session",claimedAt:serverTimestamp()
  }));
  await assertSucceeds(getDoc(doc(newPhone,"memberPrivate",newId,"prayers","2026-11-22")));
  // Authorized owner self-repair: DI-1 is profile data, never a login ID.
  // A guessed email alone cannot grant owner rights; trusted UID or an Admin
  // custom claim is required in the published Firestore security rules.
  await env.clearFirestore();
  const legacyId="vt06NK7DcmgPpUKD4R7EgwzAxIH3";
  const deletedOwnerId="ecrykLlmTAbV90llOdQVRSX4OyE3";
  const legacyDb=env.authenticatedContext(legacyId).firestore();
  const maliciousDb=env.authenticatedContext("random-email-user").firestore();
  const profile=uid=>({
    uid,username:"owner",name:"Original owner",role:"owner",
    serial:"DI-1",memberNumber:1,disabled:false,inviterUid:null,
    createdAt:serverTimestamp()
  });
  await assertFails(setDoc(doc(maliciousDb,"members","random-email-user"),
    profile("random-email-user")));
  await assertFails(setDoc(doc(maliciousDb,"system","membership"),
    {ownerUid:"random-email-user",lastNumber:1,updatedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(legacyDb,"members",legacyId),profile(legacyId)));
  await assertFails(setDoc(doc(legacyDb,"system","membership"),
    {ownerUid:legacyId,lastNumber:1,updatedAt:serverTimestamp()}));
  await assertSucceeds(runTransaction(legacyDb,async tx=>{
    const seqRef=doc(legacyDb,"system","membership");
    const ownerRef=doc(legacyDb,"members",legacyId);
    const seq=await tx.get(seqRef),owner=await tx.get(ownerRef);
    if(seq.exists()||owner.exists())throw Error("expected empty owner records");
    tx.set(seqRef,{ownerUid:legacyId,lastNumber:1,updatedAt:serverTimestamp()});
    tx.set(ownerRef,profile(legacyId));
  }));
  const first=await getDoc(doc(legacyDb,"members",legacyId));
  if(!first.exists()||first.data().serial!=="DI-1")throw Error("missing DI-1 profile");
  await assertFails(updateDoc(doc(legacyDb,"system","membership"),{lastNumber:1}));
  // Restoring a missing owner profile must preserve an existing sequence.
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),"system","membership"),
      {ownerUid:legacyId,lastNumber:17,updatedAt:new Date()});
  });
  await assertSucceeds(setDoc(doc(legacyDb,"members",legacyId),profile(legacyId)));
  const preserved=await getDoc(doc(legacyDb,"system","membership"));
  if(preserved.data().lastNumber!==17)throw Error("member counter was reset");
  // Repair a deleted TEST Owner: transfer only the abandoned sequence to the
  // new verified Auth UID and keep the last issued serial intact.
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),"system","membership"),{
      ownerUid:deletedOwnerId,lastNumber:17,updatedAt:new Date()
    });
  });
  await assertSucceeds(runTransaction(legacyDb,async tx=>{
    const seqRef=doc(legacyDb,"system","membership");
    const ownRef=doc(legacyDb,"members",legacyId);
    const [seq,own]=await Promise.all([tx.get(seqRef),tx.get(ownRef)]);
    if(!seq.exists()||own.exists()||seq.get("ownerUid")!==deletedOwnerId)
      throw Error("bad test-owner migration seed");
    tx.update(seqRef,{ownerUid:legacyId,updatedAt:serverTimestamp()});
    tx.set(ownRef,profile(legacyId));
  }));
  const transferred=await getDoc(doc(legacyDb,"system","membership"));
  if(transferred.get("ownerUid")!==legacyId||transferred.get("lastNumber")!==17)
    throw Error("test owner transfer failed or reused serial numbers");
  const removedAccountDb=env.authenticatedContext(deletedOwnerId).firestore();
  await assertFails(setDoc(doc(removedAccountDb,"members",deletedOwnerId),profile(deletedOwnerId)));
  await assertFails(updateDoc(doc(removedAccountDb,"system","membership"),{lastNumber:1}));
  console.log("Spark security tests passed: gender counters, invitation, session, private prayer, side totals, chat isolation, safe removal and restoration.");
 }finally{await env.cleanup();}
})().catch(err=>{console.error(err);process.exitCode=1;});
