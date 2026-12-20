const RELEASE="iphone-download-20261220-v91";
const seenKey="durood-update-refresh-v2";
const IDLE_MS=12000, RETRY_MS=60000, NOTICE_MS=10000;
let checking=false,updateButton=null,offeredVersion=null,hideTimer=null,lastNotice=0,lastActivity=Date.now();
let memoryAttempt=null;
const observedDocuments=new WeakSet();
function trackActivity(doc){
 if(!doc||observedDocuments.has(doc))return;
 observedDocuments.add(doc);lastActivity=Date.now();
 for(const name of ["pointerdown","touchstart","keydown","input","change","submit","scroll"]){
  doc.addEventListener(name,()=>{lastActivity=Date.now();},{capture:true,passive:true});
 }
}
trackActivity(document);
function dashboardDoc(){
 try{const frame=document.getElementById("classic-frame");if(!frame||frame.hidden||!document.body.classList.contains("classic-active"))return null;
  const doc=frame.contentDocument;if(!doc||doc.location.origin!==location.origin)return null;trackActivity(doc);return doc;
 }catch{return null;}
}
function hasEditingFocus(doc){return !!doc?.activeElement?.matches?.("input,textarea,select,[contenteditable=true]");}
function canAutoRefresh(){
 if(document.hidden||navigator.onLine===false||Date.now()-lastActivity<IDLE_MS||document.querySelector("dialog[open]")||hasEditingFocus(document))return false;
 const doc=dashboardDoc();
 // Never reload an active counter, form, unready iframe, or open dialog automatically.
 return !!doc&&Date.now()-lastActivity>=IDLE_MS&&!!doc.querySelector('.nav[data-value="overview"][aria-current="page"]')&&!doc.querySelector("dialog[open],.wz-hero-reader")&&!hasEditingFocus(doc);
}
window.duroodAutoRefreshAllowed=canAutoRefresh;
function lastAttempt(){try{return JSON.parse(sessionStorage.getItem(seenKey)||"null")||memoryAttempt;}catch{return memoryAttempt;}}
function markAttempt(version){memoryAttempt={version,at:Date.now()};try{sessionStorage.setItem(seenKey,JSON.stringify(memoryAttempt));}catch{}}
function mayAttempt(version){const a=lastAttempt();return !a||a.version!==version||Date.now()-a.at>=RETRY_MS;}
function hideUpdate(){clearTimeout(hideTimer);updateButton?.remove();updateButton=null;}
window.addEventListener("durood:refresh-accepted",()=>{if(offeredVersion)markAttempt(offeredVersion);hideUpdate();});
window.duroodWebRelease=RELEASE;
try{const url=new URL(location.href);if(url.searchParams.has("_refresh")){url.searchParams.delete("_refresh");history.replaceState(history.state,"",url.href);}}catch{}
// Do not permanently suppress an update after a notice expires or a stale offline shell reloads.
function offerUpdate(version){
 if(updateButton||Date.now()-lastNotice<RETRY_MS)return;
 lastNotice=Date.now();offeredVersion=version;
 const button=document.createElement("button");updateButton=button;
 button.type="button";button.textContent="نئی اپڈیٹ دستیاب ہے — ریفریش کریں";
 button.style.cssText="position:fixed;z-index:2147483647;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);padding:8px 12px;border:1px solid #8de1ac;border-radius:10px;background:#064d39;color:white;font-size:12px;font-weight:bold;max-width:90%;cursor:pointer";
 button.onclick=()=>{if(typeof window.duroodRefreshPage==="function")void window.duroodRefreshPage();};
 document.body.appendChild(button);hideTimer=setTimeout(hideUpdate,NOTICE_MS);
}
async function checkRelease(){
 if(checking||document.hidden||navigator.onLine===false)return;
 checking=true;dashboardDoc();
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
 try{
  const res=await fetch("/release.json?t="+Date.now(),{cache:"no-store",signal:controller.signal});
  if(!res.ok)return;
  const data=await res.json();if(typeof data.version!=="string"||!data.version)return;
  if(data.version===RELEASE){hideUpdate();offeredVersion=null;return;}
  if(offeredVersion!==data.version){hideUpdate();lastNotice=0;}offeredVersion=data.version;
  if(mayAttempt(data.version)&&canAutoRefresh()&&typeof window.duroodRefreshPage==="function"){
   const started=await window.duroodRefreshPage({automatic:true});if(started)return;
  }
  offerUpdate(data.version);
 }catch(error){console.debug("Release check unavailable",error);}
 finally{clearTimeout(timer);checking=false;}
}
window.addEventListener("load",checkRelease);
window.addEventListener("focus",checkRelease);
window.addEventListener("pageshow",checkRelease);
window.addEventListener("online",checkRelease);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)void checkRelease();});
setInterval(()=>{if(!document.hidden)void checkRelease();},15000);
// Update the service worker without forcing a reload in the middle of a
// Firebase session, a form submission, or a recitation count.
if("serviceWorker" in navigator && location.protocol==="https:"){
  async function checkWorker(){
    try{const reg=await navigator.serviceWorker.getRegistration();if(reg)await reg.update();}catch(error){console.debug("PWA update check skipped",error?.message);}
  }
  function warmOfflineShell(){try{const urls=[location.origin+"/",location.origin+"/index.html",...performance.getEntriesByType("resource").map(e=>e.name)];const frame=document.getElementById("classic-frame");if(frame?.contentWindow)urls.push(frame.contentWindow.location.href,...frame.contentWindow.performance.getEntriesByType("resource").map(e=>e.name));navigator.serviceWorker.controller?.postMessage({type:"durood-warm-shell",urls});}catch{}}
  navigator.serviceWorker.addEventListener("controllerchange",warmOfflineShell);window.addEventListener("focus",warmOfflineShell);setInterval(()=>{if(navigator.onLine!==false)warmOfflineShell();},15000);
  window.addEventListener("focus",checkWorker);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)void checkWorker();});
  window.addEventListener("load",async()=>{
    try{
      const reg=await navigator.serviceWorker.register("/service-worker.js",{updateViaCache:"none"});
      // Next normal navigation picks up the updated version. In particular,
      // controllerchange must NOT reload an active Android WebView.
      reg.update().catch(error=>console.debug("PWA update unavailable:",error?.message));
    }catch(error){console.debug("PWA update check skipped:",error?.message);}
  });
}

 // Install the current website as a standalone PWA; never download an obsolete APK.
 let pendingInstallPrompt=null;
 const standaloneQuery=window.matchMedia("(display-mode: standalone)");
 function isInstalledPwa(){return standaloneQuery.matches||window.navigator.standalone===true;}
 function syncInstallButton(){
  const area=document.getElementById("pwa-install-area");
  if(area)area.hidden=/Android/i.test(navigator.userAgent)||isInstalledPwa()||Number(window.DuroodAndroid?.homeWidgetVersion?.()||0)>=6;
 }
 window.addEventListener("beforeinstallprompt",event=>{
  event.preventDefault();pendingInstallPrompt=event;
  syncInstallButton();
 });
 window.addEventListener("appinstalled",()=>{
  pendingInstallPrompt=null;
  const area=document.getElementById("pwa-install-area");if(area)area.hidden=true;
 });
 standaloneQuery.addEventListener?.("change",syncInstallButton);
 function bindInstallButton(){
  const button=document.getElementById("pwa-install-button");
  const help=document.getElementById("pwa-install-help");
  if(!button||!help)return;
  syncInstallButton();
  const appleMobile=/iPhone|iPad|iPod/i.test(navigator.userAgent)||
    (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
  if(appleMobile){
   button.textContent="Install for iPhone";
   button.dir="ltr";
   button.setAttribute("aria-haspopup","dialog");
   button.addEventListener("click",showIphoneGuide);
   return;
  }
  button.addEventListener("click",async()=>{
   if(isInstalledPwa()||Number(window.DuroodAndroid?.homeWidgetVersion?.()||0)>=3){syncInstallButton();return;}
   if(/Android/i.test(navigator.userAgent)){
    window.location.href="https://github.com/theoneschoolsystemzwl-arch/durood-ibrahimi/releases/download/widget-v6/Durood-Sharif-Widget.apk";return;
   }
   if(pendingInstallPrompt){
    const prompt=pendingInstallPrompt;pendingInstallPrompt=null;
    try{
     await prompt.prompt();
     const choice=await prompt.userChoice;
     if(choice?.outcome==="accepted"){help.hidden=true;return;}
    }catch(error){console.debug("Install prompt unavailable",error);}
   }
   help.textContent="Chrome میں ⋮ دبائیں، پھر Install app یا Add to Home screen منتخب کریں۔ اگر کسی دوسری ایپ میں ہیں تو یہ ویب سائٹ Chrome میں کھولیں۔";
   help.hidden=false;
  });
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bindInstallButton,{once:true});else bindInstallButton();

// Old Android installations always receive a compact upgrade panel above the app.
// The OS must confirm package installation / removal. Removal is requested by the new APK before login.
const APK_VERSION=6;
const APK_URL="https://github.com/theoneschoolsystemzwl-arch/durood-ibrahimi/releases/download/widget-v6/Durood-Sharif-Widget.apk";
function oldAndroidInstallation(){
 return /Android/i.test(navigator.userAgent)&&Number(window.DuroodAndroid?.homeWidgetVersion?.()||0)<APK_VERSION;
}
function showIphoneGuide(){
 const dialog=document.getElementById("iphone-guide");
 const url=location.origin+"/";
 if(!dialog?.showModal){
  window.prompt("یہ لنک آئی فون پر Safari میں کھولیں، پھر Share اور Add to Home Screen دبائیں۔",url);
  return;
 }
 const field=dialog.querySelector("input"),status=dialog.querySelector("[role=status]");
 const android=/Android/i.test(navigator.userAgent);
 const apk=dialog.querySelector("[data-apk]");
 apk.href=APK_URL;
 apk.hidden=!android;
 dialog.querySelector("[data-device]").textContent=android
  ?"اس فون کے لیے اوپر Android APK دبائیں۔ آئی فون کے لیے لنک شیئر کریں اور وہاں Safari میں کھولیں۔"
  :"آئی فون پر Safari میں نیچے والا بٹن دبائیں اور ڈاؤن لوڈ کی اجازت دیں۔";
 if(document.documentElement.lang.startsWith("en")){
  dialog.lang="en";
  dialog.dir="ltr";
  dialog.style.textAlign="left";
  dialog.querySelector("h2").textContent="Durood Sharif for iPhone";
  const notes=dialog.querySelectorAll("p");
  notes[0].textContent=android?"Use the APK above for Android. Share this link with your iPhone and open it in Safari.":"In Safari, tap the download button below and allow the profile download.";
  notes[1].textContent="This unsigned profile adds a web app icon. Open Settings → Profile Downloaded. Check that it contains only one Durood Sharif Web Clip before tapping Install.";
  notes[2].textContent="Without a profile, choose Share → Add to Home Screen → Add in Safari.";
  dialog.querySelector("[data-share]").textContent="Share";
  dialog.querySelector("[data-copy]").textContent="Copy link";
  dialog.querySelector("[data-close]").textContent="Close";
 }
 field.value=url;
 field.onclick=()=>field.select();
 status.textContent="";
 const share=dialog.querySelector("[data-share]");
 share.hidden=!navigator.share;
 share.onclick=async()=>{
  try{await navigator.share({title:"درود شریف گلوبل",text:"آئی فون پر Safari میں کھولیں",url});}
  catch(e){if(e.name!=="AbortError")status.textContent="لنک کاپی کرکے بھیجیں۔";}
 };
 dialog.querySelector("[data-copy]").onclick=async()=>{
  try{await navigator.clipboard.writeText(url);status.textContent="لنک کاپی ہو گیا۔";}
  catch{field.focus();field.select();status.textContent="منتخب لنک کو دبا کر رکھیں اور Copy دبائیں۔";}
 };
 dialog.querySelector("[data-close]").onclick=()=>dialog.close();
 dialog.showModal();
}
function offerNativeWidget(){
 if(!oldAndroidInstallation()){
  document.getElementById("native-widget-migration")?.remove();
  document.body.classList.remove("native-widget-update");
  document.documentElement.style.removeProperty("--native-update-height");
  return;
 }
 if(document.getElementById("native-widget-migration"))return;
 const style=document.createElement("style");style.id="native-widget-update-style";
 style.textContent=`
 body.native-widget-update{padding-top:var(--native-update-height,56px)!important}
 body.native-widget-update .classic-frame{top:var(--native-update-height,56px)!important;bottom:0!important;height:calc(100% - var(--native-update-height,56px))!important}
 #native-widget-migration{position:fixed;z-index:2147483646;top:0;left:0;right:0;box-sizing:border-box;padding:6px 10px;background:linear-gradient(110deg,#043d30,#12664a);color:#fff;border-bottom:2px solid #f1cf76;box-shadow:0 2px 6px #0003;font:600 12px/1.35 system-ui,sans-serif;display:flex;gap:8px;align-items:center;direction:ltr}
 #native-widget-migration img{width:35px;height:35px;flex:none;border-radius:8px}
 #native-widget-migration .upgrade-copy{flex:1;min-width:0;color:#fff;direction:rtl;text-align:right}
 #native-widget-migration .upgrade-copy strong{display:block;font-size:13px;color:#fff3ca}
 #native-widget-migration .upgrade-copy small{display:block;font-size:10px;color:#d8f4e6}
 #native-widget-migration .upgrade-link{flex:none;max-width:142px;box-sizing:border-box;background:#f4d67e;color:#073b2f;font-weight:800;border-radius:8px;text-decoration:none;padding:8px 10px;text-align:center;font-size:12px;white-space:nowrap}
 #native-widget-migration .install-actions{display:grid;gap:5px;flex:none}
 #native-widget-migration .install-actions .upgrade-link{display:grid;place-items:center;min-height:40px;border:0;font-family:system-ui;line-height:1.2;cursor:pointer}
 #native-widget-migration .install-actions button.upgrade-link{background:#f1fff9;color:#064634}
 @media(max-width:360px){#native-widget-migration{gap:5px;padding:5px 7px}#native-widget-migration img{width:28px;height:28px}#native-widget-migration .upgrade-link{padding:7px;font-size:11px}}
 `;
 if(!document.getElementById(style.id))document.head.append(style);
 const bar=document.createElement("aside");bar.id="native-widget-migration";bar.setAttribute("aria-label","درود شریف Android اور iPhone");
 const icon=document.createElement("img");icon.src="/durood-launcher.webp";icon.alt="درود شریف";
 const copy=document.createElement("div");copy.className="upgrade-copy";
 const heading=document.createElement("strong");heading.textContent="درود شریف 6.0 — نئی APK";
 const detail=document.createElement("small");
 detail.textContent="Install کریں، پھر Open دبائیں۔ پرانی Google ایپ اور APK ہٹانے کی Android تصدیق فوراً آئے گی۔";
 copy.append(heading,detail);
 const link=document.createElement("a");link.className="upgrade-link";link.href=APK_URL;link.textContent="⬇ Install APK";link.setAttribute("aria-label","درود شریف 6.0 APK ڈاؤن لوڈ کریں");
 // Chrome can reopen the installed package using an explicit package intent;
 // if it is not installed, use the same APK download. Native WebViews retain
 // the direct HTTPS download link instead.
 if(!window.DuroodAndroid && /Chrome\//i.test(navigator.userAgent)){
  const open=document.createElement("a");open.textContent="نئی ایپ کھولیں";open.style.cssText="display:block;color:#fff3ca;text-decoration:underline;font-size:11px";
  open.href="intent://migration#Intent;scheme=duroodsharif;package=app.duroodibrahimi.global;S.browser_fallback_url="+encodeURIComponent(APK_URL)+";end";
  copy.append(open);
 }
 // A direct, user-initiated navigation also works in the existing native WebView.
 const actions=document.createElement("div");
 actions.className="install-actions";
 const iphone=document.createElement("button");
 iphone.type="button";
 iphone.className="upgrade-link";
 iphone.textContent="Install for iPhone";
 iphone.setAttribute("aria-haspopup","dialog");
 iphone.addEventListener("click",showIphoneGuide);
 actions.append(link,iphone);
 bar.append(icon,copy,actions);
 document.body.prepend(bar);document.body.classList.add("native-widget-update");
 const measure=()=>document.documentElement.style.setProperty("--native-update-height",Math.ceil(bar.getBoundingClientRect().height)+"px");
 measure();if(typeof ResizeObserver==="function")new ResizeObserver(measure).observe(bar);else window.addEventListener("resize",measure);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",offerNativeWidget,{once:true});else offerNativeWidget();
window.addEventListener("pageshow",offerNativeWidget);
window.addEventListener("focus",offerNativeWidget);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)offerNativeWidget();});
