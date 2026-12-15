// Free in-app voice/typed command entry. Never handles or exposes user passwords.
import {auth,db} from "./firebase-client.js";
import {parseRecitationCommand} from "./voice-command-parser.mjs";
import {recordPersonalWazifa,recordGroupWazifaOnly,readingDay,groupReadingDay} from "./wazaif-counter.js?v=group-rates-20261203-v1";
import {readingsSpark} from "./spark-data.js?release=royal-group-wazifa-rates-20261203-v12";
import {collection,doc,getDocFromServer,getDocsFromServer,query,limit}
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const verified=()=>{
  const uid=auth.currentUser?.uid;
  return uid&&typeof window.duroodVerifiedProfile==="function"
    ?window.duroodVerifiedProfile(uid):null;
};
const style=document.createElement("style");
style.textContent=String.raw`
#free-voice-open{position:fixed;bottom:calc(env(safe-area-inset-bottom,0px) + 70px);left:12px;z-index:2147483000;
 background:#075845;color:#fff;border:2px solid #d3ab51;border-radius:40px;padding:9px 15px;
 font:700 15px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px #0005;cursor:pointer}
#free-voice-open[hidden]{display:none!important}
#free-voice-dialog{box-sizing:border-box;width:min(94vw,480px);max-height:min(85vh,850px);overflow:auto;
 border:2px solid #d0a652;border-radius:18px;padding:18px;background:#0d4339;color:#fff;font:500 15px/1.7 system-ui,sans-serif}
#free-voice-dialog::backdrop{background:#0009}
#free-voice-dialog h2{font-size:1.15rem;margin:0 0 12px}
#free-voice-dialog textarea{box-sizing:border-box;width:100%;min-height:86px;resize:vertical;background:#fff;color:#111;
 border-radius:10px;padding:9px;font:inherit;direction:rtl}
#free-voice-dialog .voice-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
#free-voice-dialog button{background:#e8cf8a;color:#173b2f;border:0;border-radius:9px;padding:9px 12px;
 font:700 14px system-ui,sans-serif;cursor:pointer}
#free-voice-dialog button:disabled{opacity:.55}
#free-voice-dialog [data-status]{white-space:pre-wrap;margin:12px 0 4px;min-height:26px}
#free-voice-dialog [data-save][hidden]{display:none!important}
`;
document.head.append(style);
const open=document.createElement("button");
open.id="free-voice-open";open.type="button";open.hidden=true;
open.textContent="🎙 وظیفہ بولیں";open.setAttribute("aria-label","وظائف میں آواز یا لکھ کر گنتی شامل کریں");
const modal=document.createElement("dialog");modal.id="free-voice-dialog";modal.lang="ur";modal.dir="rtl";
modal.innerHTML='<h2>وظیفہ — آواز یا تحریر</h2>'+
 '<p>مثال: وظیفہ نمبر ایک میں سو شامل کرو۔ گروپ درود میں پانچ سو شامل کرو۔</p>'+
 '<textarea data-command aria-label="گنتی درج کرنے کا حکم" placeholder="یہاں بولیں یا کمانڈ لکھیں"></textarea>'+
 '<div class="voice-actions"><button type="button" data-mic>🎤 بولیں</button>'+
 '<button type="button" data-review>حساب چیک کریں</button>'+
 '<button type="button" data-save hidden>تصدیق اور محفوظ کریں</button>'+
 '<button type="button" data-close>بند کریں</button></div>'+
 '<p data-status role="status" aria-live="polite"></p>'+
 '<p style="font-size:12px;opacity:.85">ریکارڈ صرف کامیاب Firebase تصدیق کے بعد محفوظ سمجھا جائے گا۔ دوسری شناخت کے لیے محفوظ سرور لنک درکار ہے۔</p>';
document.body.append(open,modal);
const input=modal.querySelector("[data-command]"),status=modal.querySelector("[data-status]");
const save=modal.querySelector("[data-save]");
let pending=null,working=false,speechAmbiguous=false;
const say=message=>{status.textContent=message;};
function onVisible(){
 open.hidden=!verified()||document.getElementById("portal")?.hidden!==false;
 if(open.hidden&&modal.open)modal.close();
}
const portal=document.getElementById("portal");
if(portal)new MutationObserver(onVisible).observe(portal,{attributes:true,attributeFilter:["hidden"]});
onVisible();
open.addEventListener("click",()=>{
 if(!verified())return;
 if(typeof modal.showModal==="function")modal.showModal();else modal.setAttribute("open","");
 input.focus();
});
modal.querySelector("[data-close]").addEventListener("click",()=>{
 if(!working)modal.close();
});
modal.addEventListener("close",()=>{if(!working){say("");save.hidden=true;}});
const mic=modal.querySelector("[data-mic]");
mic.addEventListener("click",()=>{
 if(working)return;
 const API=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!API){say("اس موبائل یا براؤزر میں وائس ان پٹ دستیاب نہیں؛ آپ لکھ کر استعمال کر سکتے ہیں۔");return;}
 const recognition=new API();
 recognition.lang=(document.documentElement.lang==="en"?"en-US":"ur-PK");
 recognition.interimResults=false;recognition.maxAlternatives=4;
 recognition.onresult=event=>{
   const alternatives=Array.from(event.results?.[0]||[]);
   const transcript=alternatives[0]?.transcript;
   if(!transcript)return;
   input.value=transcript;save.hidden=true;pending=null;
   const valid=alternatives.map(a=>parseRecitationCommand(a.transcript)).filter(p=>p.ok);
   const signatures=new Set(valid.map(p=>[p.scope,p.wazifaNumber,p.amount,p.operation,p.targetSerial].join("|")));
   speechAmbiguous=signatures.size>1;
   const confidence=Number(alternatives[0]?.confidence||0);
   if(speechAmbiguous){
     say("⚠️ ایک ہی آواز کی مختلف پہچان میں تعداد یا وظیفہ بدل رہا ہے۔ متن خود درست کیے بغیر گنتی محفوظ نہیں ہو سکتی۔\nسنا گیا: "+transcript);
   }else if(confidence>0&&confidence<0.6){
     say("⚠️ آواز کی پہچان غیر یقینی ہے۔ درج شدہ الفاظ، وظیفہ نمبر اور تعداد احتیاط سے دیکھیں۔\nسنا گیا: "+transcript);
   }else{
     say("سنا گیا: "+transcript+"\nگنتی محفوظ کرنے سے پہلے 'حساب چیک کریں' دبائیں۔");
   }
 };
 recognition.onerror=event=>say("آواز سمجھ نہیں آئی ("+(event.error||"unknown")+"). کمانڈ لکھ کر بھی دے سکتے ہیں۔");
 try{recognition.start();say("بولیں، میں سن رہی ہوں…");}catch{say("مائیکروفون استعمال نہیں ہو سکا۔");}
});
input.addEventListener("input",()=>{if(!working){pending=null;save.hidden=true;speechAmbiguous=false;say("");}});
modal.querySelector("[data-review]").addEventListener("click",()=>{
 if(working||!verified())return;
 if(speechAmbiguous){say("آواز کی پہچان میں تضاد ہے؛ پہلے متن درست کریں، پھر حساب چیک کریں۔");return;}
 const parsed=parseRecitationCommand(input.value);
 if(!parsed.ok){say("کمانڈ واضح نہیں۔ وظیفہ نمبر اور مقدار دوبارہ لکھیں۔ ("+parsed.reason+")");save.hidden=true;return;}
 if(parsed.targetSerial){
  say("دوسرے ممبر کی گنتی تبدیل کرنے کے لیے اونر کا محفوظ سرور کنکشن ابھی درکار ہے۔ اس بٹن سے دوسرے ممبر کا ریکارڈ نہیں بدلے گا۔");
  save.hidden=true;return;
 }
 if(parsed.amount>1000){say("محفوظ وائس اندراج کی ایک درخواست میں زیادہ سے زیادہ 1000 مرتبہ شامل کریں۔");save.hidden=true;return;}
 if(parsed.scope==="group"&&parsed.operation==="subtract"){
   say("گروپ درود میں کمی کی اجازت اس وقت فعال نہیں۔");save.hidden=true;return;
 }
 const uid=auth.currentUser.uid,day=parsed.scope==="group"?groupReadingDay():readingDay();
 const receiptId=crypto.randomUUID().replace(/-/g,"");
 pending={...parsed,uid,day,receiptId,original:input.value};
 save.hidden=false;
 const verb=parsed.operation==="add"?"شامل":"کم";
 say("تصدیق: صرف اپنے اکاؤنٹ کے "+(parsed.scope==="group"?"گروپ وظیفے":"وظیفہ نمبر "+parsed.wazifaNumber)+
 " میں "+parsed.amount+" "+verb+" ہوں گے۔ محفوظ کرنے کے لیے دوبارہ دبائیں۔");
});
save.addEventListener("click",async()=>{
 if(!pending||working||!verified()||auth.currentUser.uid!==pending.uid||input.value!==pending.original)return;
 working=true;save.disabled=true;
 const p=pending;
 say("آپ کے اکاؤنٹ میں ریکارڈ محفوظ کیا جا رہا ہے…");
 try{
   let confirmation;
   if(p.scope==="personal"){
     const snap=await getDocsFromServer(query(collection(db,"memberWazaif",p.uid,"items"),limit(100)));
     const matches=snap.docs.filter(x=>Number(x.data().wNumber)===p.wazifaNumber);
     if(matches.length!==1)throw Error("اس نمبر کا صرف ایک درست وظیفہ نہیں ملا۔ ایپ میں وظائف کی فہرست چیک کریں۔");
     const task=matches[0];
     await recordPersonalWazifa(task.id,p.operation==="add"?p.amount:-p.amount,p.day,
       {source:"manual",inputMethod:"manual",syncId:p.receiptId});
     const fresh=await getDocFromServer(task.ref);
     confirmation="ذاتی وظیفہ W-"+p.wazifaNumber+" کا نیا مجموعہ: "+fresh.get("total");
   }else{
     const settings=await getDocFromServer(doc(db,"wazaifSettings","group"));
     if(!settings.exists()||settings.get("active")!==true)throw Error("گروپ وظیفہ اس وقت فعال نہیں۔");
     if(settings.get("countAsDurood")===true)await readingsSpark(p.amount,p.day,false,true,p.receiptId);
     else await recordGroupWazifaOnly(p.amount,p.day,p.receiptId);
     const totals=await getDocFromServer(doc(db,"wazaifGroupStats","main","members",p.uid));
     confirmation="گروپ وظیفے میں آپ کا نیا مجموعہ: "+totals.get("total");
   }
   if(!verified()||auth.currentUser.uid!==p.uid)throw Error("سیشن تبدیل ہو گیا۔ براہ کرم اپنے ریکارڈ میں تصدیق کریں۔");
   say("✅ "+p.amount+" محفوظ ہونے کی تصدیق ہوئی۔\n"+confirmation);
   save.hidden=true;pending=null;input.value="";
 }catch(e){
   // Intentionally retain the same receipt ID for retries: no double-add on a retry.
   say("ریکارڈ کی تصدیق نہیں ہو سکی: "+(e?.message||e?.code||"نامعلوم مسئلہ")+
    "\nاسی کمانڈ کے لیے دوبارہ 'تصدیق اور محفوظ کریں' دبانے سے وہی رسید استعمال ہو گی۔");
 }finally{working=false;save.disabled=false;}
});
