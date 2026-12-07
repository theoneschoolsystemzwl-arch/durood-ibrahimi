const RELEASE="tasbih-progress-font-5percent-20261207-v59";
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
   help.textContent=/iPhone|iPad|iPod/i.test(navigator.userAgent)
    ?"Safari میں Share دبائیں، پھر Add to Home Screen منتخب کریں۔"
    :"Chrome میں ⋮ دبائیں، پھر Install app یا Add to Home screen منتخب کریں۔ اگر کسی دوسری ایپ میں ہیں تو یہ ویب سائٹ Chrome میں کھولیں۔";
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
 @media(max-width:360px){#native-widget-migration{gap:5px;padding:5px 7px}#native-widget-migration img{width:28px;height:28px}#native-widget-migration .upgrade-link{padding:7px;font-size:11px}}
 `;
 if(!document.getElementById(style.id))document.head.append(style);
 const bar=document.createElement("aside");bar.id="native-widget-migration";bar.setAttribute("aria-label","درود شریف APK اپڈیٹ");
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
 bar.append(icon,copy,link);
 document.body.prepend(bar);document.body.classList.add("native-widget-update");
 const measure=()=>document.documentElement.style.setProperty("--native-update-height",Math.ceil(bar.getBoundingClientRect().height)+"px");
 measure();if(typeof ResizeObserver==="function")new ResizeObserver(measure).observe(bar);else window.addEventListener("resize",measure);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",offerNativeWidget,{once:true});else offerNativeWidget();
window.addEventListener("pageshow",offerNativeWidget);
window.addEventListener("focus",offerNativeWidget);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)offerNativeWidget();});
