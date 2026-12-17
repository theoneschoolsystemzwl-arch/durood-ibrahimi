// Explicit refresh and safe release updates only. Swiping never reloads the app.
(()=>{
 "use strict";
 // Explicit refresh works on any device, including Android WebViews.
 let refreshing=false, indicator=null, hideTimer=null;
 function show(message,offset=0){
  if(!indicator){
   indicator=document.createElement("div");
   indicator.id="durood-pull-indicator";
   indicator.setAttribute("role","status");
   indicator.setAttribute("aria-live","polite");
   indicator.style.cssText="position:fixed;z-index:2147483600;left:50%;top:max(8px,env(safe-area-inset-top));transform:translate(-50%,-125%);opacity:0;transition:transform .16s ease,opacity .16s ease;max-width:92%;min-width:160px;box-sizing:border-box;text-align:center;background:#064d39;color:#fff;border:1px solid #62d5a0;border-radius:999px;padding:9px 15px;box-shadow:0 4px 20px #00211766;font:700 14px/1.5 system-ui,sans-serif;pointer-events:none;direction:rtl";
   document.body.appendChild(indicator);
  }
  clearTimeout(hideTimer);
  indicator.textContent=message;
  indicator.style.opacity="1";
  indicator.style.transform="translate(-50%,"+Math.min(45,offset/4)+"px)";
 }
 function hide(delay=0){
  clearTimeout(hideTimer);
  hideTimer=setTimeout(()=>{
   if(!indicator)return;
   indicator.style.opacity="0";
   indicator.style.transform="translate(-50%,-125%)";
  },delay);
 }
 function refreshAllowed(){
  const before=new CustomEvent("durood:before-refresh",{cancelable:true});
  try{
   let allowed=document.dispatchEvent(before);
   if(window.top!==window&&window.top.location.origin===location.origin)
    allowed=window.top.document.dispatchEvent(new window.top.CustomEvent("durood:before-refresh",{cancelable:true}))&&allowed;
   else {const frame=document.getElementById("classic-frame");if(frame&&!frame.hidden&&frame.contentDocument&&frame.contentWindow)
    allowed=frame.contentDocument.dispatchEvent(new frame.contentWindow.CustomEvent("durood:before-refresh",{cancelable:true}))&&allowed;}
   return allowed;
  }catch(error){console.debug("Refresh guard unavailable",error);return false;}
 }
 async function fetchLatest(options={}){
  const automatic=options.automatic===true;
  if(refreshing)return false;
  const safe=()=>!automatic||window.duroodAutoRefreshAllowed?.()===true;
  if(!safe()||!refreshAllowed()){
   if(!automatic){show("گنتی محفوظ ہو رہی ہے، دوبارہ کوشش کریں");hide(1800);}return false;
  }
  if(navigator.onLine===false){if(!automatic){show("انٹرنیٹ دستیاب نہیں، دوبارہ کوشش کریں");hide(1800);}return false;}
  refreshing=true;
  if(!automatic)show("اپ ڈیٹ چیک ہو رہی ہے…",90);
  if("serviceWorker" in navigator){
   try{await Promise.race([
     navigator.serviceWorker.getRegistration().then(reg=>reg?.update()).catch(()=>{}),
     new Promise(resolve=>setTimeout(resolve,1200))
   ]);}catch(error){console.debug("Refresh SW update skipped",error);}
  }
  // A tap or form edit may have started during the worker update. Recheck before navigating.
  if(!safe()||!refreshAllowed()||navigator.onLine===false){refreshing=false;hide();return false;}
  try{window.top.dispatchEvent(new window.top.Event("durood:refresh-accepted"));}catch{window.dispatchEvent(new Event("durood:refresh-accepted"));}
  show("نئی اپ ڈیٹ لوڈ ہو رہی ہے…",90);
  try{
   const topWindow=window.top;
   if(topWindow!==window&&topWindow.location.origin===location.origin){
    const latest=new URL(topWindow.location.href);latest.searchParams.set("_refresh",String(Date.now()));topWindow.location.replace(latest.href);return true;
   }
  }catch(error){console.debug("Parent refresh unavailable",error);}
  const latest=new URL(location.href);latest.searchParams.set("_refresh",String(Date.now()));location.replace(latest.href);return true;
 }
 window.duroodRefreshPage=fetchLatest;
 document.addEventListener("click",event=>{
  if(event.target?.closest?.("[data-durood-refresh]")){event.preventDefault();event.stopImmediatePropagation();void fetchLatest();}
 },true);
})();
