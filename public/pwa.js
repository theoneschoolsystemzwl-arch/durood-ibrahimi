const RELEASE="auto-prayer-widget-20261207-v51";
const seenKey="durood-update-refresh-attempt";
function attemptedRelease(){try{return sessionStorage.getItem(seenKey);}catch{return null;}}
function markAttempt(version){try{sessionStorage.setItem(seenKey,version);}catch{}}
let checking=false,prompted=false,updateButton=null,offeredVersion=null,hideTimer=null;
function hideUpdate(){clearTimeout(hideTimer);updateButton?.remove();updateButton=null;}
function acceptRefresh(){
 if(offeredVersion){markAttempt(offeredVersion);hideUpdate();}
}
window.addEventListener("durood:refresh-accepted",acceptRefresh);
// A cache-busted navigation came from an explicit refresh. If a stale shell
// survived it, do not block the dashboard with the same notice again.
let refreshed=new URL(location.href).searchParams.has("_refresh");
if(refreshed){
 try{const clean=new URL(location.href);clean.searchParams.delete("_refresh");history.replaceState(history.state,"",clean.href);}catch{}
}
async function checkRelease(){
 if(checking||navigator.onLine===false)return;
 checking=true;
 try{
  const res=await fetch("/release.json?t="+Date.now(),{cache:"no-store"});
  if(!res.ok)return;
  const data=await res.json();
  if(typeof data.version!=="string"||!data.version)return;
  if(data.version===RELEASE){refreshed=false;hideUpdate();offeredVersion=null;prompted=false;return;}
  if(attemptedRelease()===data.version||prompted)return;
  if(refreshed){refreshed=false;markAttempt(data.version);return;}
  prompted=true;offeredVersion=data.version;
  const button=document.createElement("button");updateButton=button;
  button.type="button";button.textContent="نئی اپڈیٹ دستیاب ہے — ریفریش کریں";
  button.style.cssText="position:fixed;z-index:2147483647;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);padding:8px 12px;border:1px solid #8de1ac;border-radius:10px;background:#064d39;color:white;font-size:12px;font-weight:bold;max-width:90%;cursor:pointer";
  button.onclick=async()=>{
   const frame=document.getElementById("classic-frame");
   try{
    if(typeof window.duroodRefreshPage==="function"){await window.duroodRefreshPage();return;}
    if(frame?.contentDocument&&!frame.contentDocument.dispatchEvent(new frame.contentWindow.CustomEvent("durood:before-refresh",{cancelable:true})))return;
    if(!document.dispatchEvent(new CustomEvent("durood:before-refresh",{cancelable:true})))return;
    acceptRefresh();
    if("serviceWorker" in navigator)await navigator.serviceWorker.getRegistration().then(r=>r?.update()).catch(()=>{});
   }catch(e){console.debug("Update refresh",e);}
   const url=new URL(location.href);url.searchParams.set("_refresh",String(Date.now()));location.replace(url.href);
  };
  document.body.appendChild(button);
  // A notice must never remain over the bottom navigation indefinitely.
  hideTimer=setTimeout(hideUpdate,12000);
 }catch(e){console.debug("Release check unavailable",e);}
 finally{checking=false;}
}
window.addEventListener("load",checkRelease);
window.addEventListener("focus",checkRelease);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)void checkRelease();});
setInterval(()=>{if(!document.hidden)void checkRelease();},60000);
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
  if(area)area.hidden=isInstalledPwa()||Number(window.DuroodAndroid?.homeWidgetVersion?.()||0)>=3;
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
  button.addEventListener("click",async()=>{
   if(isInstalledPwa()||Number(window.DuroodAndroid?.homeWidgetVersion?.()||0)>=3){syncInstallButton();return;}
   if(/Android/i.test(navigator.userAgent)){
    window.location.href="https://github.com/theoneschoolsystemzwl-arch/durood-ibrahimi/releases/download/widget-v3/Durood-Sharif-Widget.apk";return;
   }
   if(pendingInstallPrompt){
    const prompt=pendingInstallPrompt;pendingInstallPrompt=null;
    try{
     await prompt.prompt();
     const choice=await prompt.userChoice;
     if(choice?.outcome==="accepted"){help.hidden=true;return;}
    }catch(error){console.debug("Install prompt unavailable",error);}
   }
   help.textContent=/iPhone|iPad|iPod/i.test(navigator.userAgent)
    ?"Safari میں Share دبائیں، پھر Add to Home Screen منتخب کریں۔"
    :"Chrome میں ⋮ دبائیں، پھر Install app یا Add to Home screen منتخب کریں۔ اگر کسی دوسری ایپ میں ہیں تو یہ ویب سائٹ Chrome میں کھولیں۔";
   help.hidden=false;
  });
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bindInstallButton,{once:true});else bindInstallButton();

// Android browsers and older wrappers can offer the native APK, but Android must approve installation.
function offerNativeWidget(){
 if(!/Android/i.test(navigator.userAgent)||Number(window.DuroodAndroid?.homeWidgetVersion?.()||0)>=3)return;
 try{if(sessionStorage.getItem("durood-widget-v3-offer-dismissed")==="1")return;}catch{}
 if(document.getElementById("native-widget-migration"))return;
 const bar=document.createElement("div");bar.id="native-widget-migration";
 bar.style.cssText="position:fixed;z-index:2147483646;bottom:max(54px,env(safe-area-inset-bottom));left:10px;right:10px;max-width:420px;margin:auto;padding:8px 12px;background:#064d39;color:white;border:1px solid #e6c979;border-radius:12px;display:flex;align-items:center;justify-content:space-between;gap:10px;font:600 12px system-ui;";
 const link=document.createElement("a");link.href="https://github.com/theoneschoolsystemzwl-arch/durood-ibrahimi/releases/download/widget-v3/Durood-Sharif-Widget.apk";link.target="_blank";link.rel="noopener";link.style.cssText="color:#ffe69a;text-decoration:underline;flex:1";link.textContent="درود شریف 3.0 — نئی Android APK";
 const dismiss=document.createElement("button");dismiss.type="button";dismiss.textContent="×";dismiss.setAttribute("aria-label","بند کریں");dismiss.style.cssText="background:transparent;color:white;border:0;font-size:20px";dismiss.onclick=()=>{try{sessionStorage.setItem("durood-widget-v3-offer-dismissed","1");}catch{}bar.remove();};
 bar.append(link,dismiss);document.body.append(bar);
}
window.addEventListener("load",offerNativeWidget);
