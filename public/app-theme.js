/* Shared palette for the portal and every classic dashboard page. No account or reading data is modified. */
(function(){
"use strict";
const key="durood-app-theme";
// Exact TOSS Master theme names and coordinated colors (light to dark).
const presets=[{"id":"prism-ocean","name":"Aurora Blue","ur":"اورورا بلو","mode":"dark","font":"Segoe UI","family":"'Segoe UI',Roboto,Arial,sans-serif","style":"luminous","angle":145,"colors":["#f7f9fc","#abedfa","#dac3fb","#1ab4f0","#4d81f4","#a03bf2","#2c4494","#223f72","#282986","#1e2a64","#142044","#100d2d"],"paper":"#100d2d","surface":"#142044","raised":"#1e2a64","edge":"#4d81f4","accent":"#abedfa","ink":"#f7f9fc","onAccent":"#100d2d","header":"#1e2a64","detail":"#1ab4f0","nav":"#223f72","ribbon":"#282986","field":"#2c4494","muted":"#f7f9fc","headerInk":"#f7f9fc","secondary":"#dac3fb","glow":"#a03bf2"},{"id":"royal-mosaic","name":"Violet Pulse","ur":"وائلٹ پلس","mode":"dark","font":"Georgia","family":"Georgia,'Times New Roman',serif","style":"luminous","angle":115,"colors":["#fbf9fd","#f7d9fd","#80d9f7","#f77ece","#976cf6","#0f6cee","#602e9b","#3c2e99","#531f68","#3c1e65","#25184f","#1b0b26"],"paper":"#1b0b26","surface":"#25184f","raised":"#3c1e65","edge":"#976cf6","accent":"#f7d9fd","ink":"#fbf9fd","onAccent":"#1b0b26","header":"#3c1e65","detail":"#f77ece","nav":"#3c2e99","ribbon":"#531f68","field":"#602e9b","muted":"#fbf9fd","headerInk":"#fbf9fd","secondary":"#80d9f7","glow":"#0f6cee"},{"id":"garden-studio","name":"Arctic Cyan","ur":"آرکٹک سیان","mode":"dark","font":"Verdana","family":"Verdana,Arial,sans-serif","style":"luminous","angle":165,"colors":["#f6fbfb","#7af7e0","#acd1fa","#0db8d2","#0c90bd","#7357f4","#234b76","#1a4558","#20346d","#143143","#11223a","#0a1222"],"paper":"#0a1222","surface":"#11223a","raised":"#143143","edge":"#0c90bd","accent":"#7af7e0","ink":"#f6fbfb","onAccent":"#0a1222","header":"#143143","detail":"#0db8d2","nav":"#1a4558","ribbon":"#20346d","field":"#234b76","muted":"#f6fbfb","headerInk":"#f6fbfb","secondary":"#acd1fa","glow":"#7357f4"},{"id":"sunset-gallery","name":"Ruby Cosmos","ur":"روبی کازموس","mode":"dark","font":"Trebuchet MS","family":"'Trebuchet MS',Arial,sans-serif","style":"luminous","angle":120,"colors":["#fdf9fb","#fdd9e8","#f7c57e","#c990f8","#f23b90","#5c5ff5","#81265b","#6d2163","#651e24","#52193d","#351341","#210a1a"],"paper":"#210a1a","surface":"#351341","raised":"#52193d","edge":"#f23b90","accent":"#fdd9e8","ink":"#fdf9fb","onAccent":"#210a1a","header":"#52193d","detail":"#c990f8","nav":"#6d2163","ribbon":"#651e24","field":"#81265b","muted":"#fdf9fb","headerInk":"#fdf9fb","secondary":"#f7c57e","glow":"#5c5ff5"},{"id":"nordic-canvas","name":"Amber Orbit","ur":"ایمبر آربٹ","mode":"dark","font":"Tahoma","family":"Tahoma,'Segoe UI',sans-serif","style":"luminous","angle":90,"colors":["#fbf9f5","#f9e0a4","#0fe7ca","#f38e4b","#ce6d0d","#9147f3","#5d461c","#2c3594","#4f2f18","#1e2965","#1e1954","#0e0e2e"],"paper":"#0e0e2e","surface":"#1e1954","raised":"#1e2965","edge":"#ce6d0d","accent":"#f9e0a4","ink":"#fbf9f5","onAccent":"#0e0e2e","header":"#1e2965","detail":"#f38e4b","nav":"#2c3594","ribbon":"#4f2f18","field":"#5d461c","muted":"#fbf9f5","headerInk":"#fbf9f5","secondary":"#0fe7ca","glow":"#9147f3"},{"id":"candy-boutique","name":"Indigo Prism","ur":"انڈیگو پرزم","mode":"dark","font":"Arial","family":"Arial,Helvetica,sans-serif","style":"luminous","angle":150,"colors":["#faf9fd","#d4e3fc","#e9bdfb","#0cbe8f","#677df5","#d00db3","#3537b3","#482b92","#1c385e","#21266d","#27174e","#100d2d"],"paper":"#100d2d","surface":"#27174e","raised":"#21266d","edge":"#677df5","accent":"#d4e3fc","ink":"#faf9fd","onAccent":"#100d2d","header":"#21266d","detail":"#0cbe8f","nav":"#482b92","ribbon":"#1c385e","field":"#3537b3","muted":"#faf9fd","headerInk":"#faf9fd","secondary":"#e9bdfb","glow":"#d00db3"},{"id":"desert-atlas","name":"Emerald Gold","ur":"ایمرلڈ گولڈ","mode":"dark","font":"Palatino","family":"'Palatino Linotype','Book Antiqua',Georgia,serif","style":"glass","angle":105,"colors":["#f3fbf8","#7ff7d7","#f3c848","#0cbcad","#0a9a4d","#a4640a","#235241","#1f4742","#1a3e31","#16342e","#10261d","#091411"],"paper":"#091411","surface":"#10261d","raised":"#16342e","edge":"#0a9a4d","accent":"#7ff7d7","ink":"#f3fbf8","onAccent":"#091411","header":"#16342e","detail":"#0cbcad","nav":"#1f4742","ribbon":"#1a3e31","field":"#235241","muted":"#f3fbf8","headerInk":"#f3fbf8","secondary":"#f3c848","glow":"#a4640a"},{"id":"alpine-paper","name":"Jade Copper","ur":"جیڈ کاپر","mode":"dark","font":"Inter","family":"Inter,system-ui,Arial,sans-serif","style":"glass","angle":135,"colors":["#f3fbf9","#8bf8b5","#f9c29f","#0cbabf","#0a9962","#d03e0d","#235240","#1e4745","#1a3e28","#16342e","#10261f","#091410"],"paper":"#091410","surface":"#10261f","raised":"#16342e","edge":"#0a9962","accent":"#8bf8b5","ink":"#f3fbf9","onAccent":"#091410","header":"#16342e","detail":"#0cbabf","nav":"#1e4745","ribbon":"#1a3e28","field":"#235240","muted":"#f3fbf9","headerInk":"#f3fbf9","secondary":"#f9c29f","glow":"#d03e0d"},{"id":"midnight-jewel","name":"Teal Pearl","ur":"ٹیل پرل","mode":"dark","font":"Roboto","family":"Roboto,'Segoe UI',Arial,sans-serif","style":"glass","angle":125,"colors":["#f6fafc","#6ff6f6","#f0ca10","#76a9f6","#0a94a4","#d10db1","#245154","#224650","#203a4a","#173235","#122429","#0a1417"],"paper":"#0a1417","surface":"#122429","raised":"#173235","edge":"#0a94a4","accent":"#6ff6f6","ink":"#f6fafc","onAccent":"#0a1417","header":"#173235","detail":"#76a9f6","nav":"#224650","ribbon":"#203a4a","field":"#245154","muted":"#f6fafc","headerInk":"#f6fafc","secondary":"#f0ca10","glow":"#d10db1"},{"id":"noir-aurora","name":"Plum Brass","ur":"پلم براس","mode":"dark","font":"Century Gothic","family":"'Century Gothic',Futura,Arial,sans-serif","style":"glass","angle":155,"colors":["#fdf8fc","#fcd8f6","#f3c848","#0cbe92","#e12af1","#bb550c","#71316f","#672c4f","#4a285d","#4a2040","#351735","#1d0d18"],"paper":"#1d0d18","surface":"#351735","raised":"#4a2040","edge":"#e12af1","accent":"#fcd8f6","ink":"#fdf8fc","onAccent":"#1d0d18","header":"#4a2040","detail":"#0cbe92","nav":"#672c4f","ribbon":"#4a285d","field":"#71316f","muted":"#fdf8fc","headerInk":"#fdf8fc","secondary":"#f3c848","glow":"#bb550c"},{"id":"velvet-lounge","name":"Ocean Amber","ur":"اوشن ایمبر","mode":"dark","font":"Cambria","family":"Cambria,Georgia,serif","style":"glass","angle":105,"colors":["#f6fafc","#bae9fb","#f6c66c","#0cbe92","#3386f2","#bd530c","#2d4c68","#21464d","#253756","#1b3140","#12242a","#0b121b"],"paper":"#0b121b","surface":"#12242a","raised":"#1b3140","edge":"#3386f2","accent":"#bae9fb","ink":"#f6fafc","onAccent":"#0b121b","header":"#1b3140","detail":"#0cbe92","nav":"#21464d","ribbon":"#253756","field":"#2d4c68","muted":"#f6fafc","headerInk":"#f6fafc","secondary":"#f6c66c","glow":"#bd530c"},{"id":"cosmic-onyx","name":"Olive Ruby","ur":"آلیو روبی","mode":"dark","font":"Gill Sans","family":"'Gill Sans','Gill Sans MT',Calibri,Arial,sans-serif","style":"glass","angle":170,"colors":["#f8faf3","#bbf459","#fbbcc7","#d2a00d","#4e980a","#de260e","#434f22","#2d471f","#363a19","#263316","#192510","#101408"],"paper":"#101408","surface":"#192510","raised":"#263316","edge":"#4e980a","accent":"#bbf459","ink":"#f8faf3","onAccent":"#101408","header":"#263316","detail":"#d2a00d","nav":"#2d471f","ribbon":"#363a19","field":"#434f22","muted":"#f8faf3","headerInk":"#f8faf3","secondary":"#fbbcc7","glow":"#de260e"}];
const palettes=Object.fromEntries(presets.map(p=>{const [h,s]=toHsl(...hexRgb(p.edge));return [p.id,{...p,h,s,light:false,bar:p.paper,names:[p.name,p.ur,p.name]}];}));
// Retired Durood palette IDs are no longer selectable. Invalid historical preferences use the Master default.
function normalize(v){return Object.hasOwn(palettes,v)?v:"prism-ocean";}
function stored(){try{return normalize(localStorage.getItem(key));}catch{return "prism-ocean";}}
const root=document.documentElement, originals=new Map();
let applied="",ready=false;
const status=/\bwz-(?:red|green|yellow|ledger-pending|ledger-green|ledger-yellow|today-due)\b|period-(?:short|complete)|(?:^|[-_.])(?:pending|complete|completed|missed|success|error|danger|manual|offline|jamat|solo|made|qaza-ada|short|extra|fireworks|status-green|status-red)(?:[-_.:\s,\[]|$)/i;
const colorProperties=/^(?:--|color$|background|border|outline|box-shadow|text-shadow|fill$|stroke$|accent-color|caret-color|scrollbar-color|-webkit-text-fill-color)/;
function hexRgb(token){
 let v=token.slice(1);if(v.length===3||v.length===4)v=[...v].map(x=>x+x).join("");
 if(v.length!==6&&v.length!==8)return null;
 return [parseInt(v.slice(0,2),16),parseInt(v.slice(2,4),16),parseInt(v.slice(4,6),16),v.length===8?parseInt(v.slice(6),16)/255:1];
}
function toHsl(r,g,b){
 r/=255;g/=255;b/=255;const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,l=(hi+lo)/2;
 let h=0;if(d)h=hi===r?((g-b)/d+6)%6:hi===g?(b-r)/d+2:(r-g)/d+4;
 return [h*60,d?d/(1-Math.abs(2*l-1)):0,l];
}
function rgbToken(token,p,prop,semantic){
 let a=token.startsWith("#")?hexRgb(token):null;
 if(!a){const nums=token.match(/-?\d+(?:\.\d+)?%?/g);if(!nums||nums.length<3||nums.some(x=>x.includes("%")))return token;a=[+nums[0],+nums[1],+nums[2],nums[3]===undefined?1:+nums[3]];}
 if(!a||a.some(x=>!Number.isFinite(x)))return token;
 let [h,s,l]=toHsl(...a);const alpha=a[3];
 if(semantic)return token;
 const cool=s>.10&&h>=85&&h<=255, neutral=s<=.10, gold=s>.15&&h>=28&&h<=68;
 if(!cool&&!neutral&&!gold)return token;
 if(cool){h=p.h;s=Math.min(1,s*p.s);}
 if(p.light){
  const foreground=/^(?:color|fill|stroke|caret-color|-webkit-text-fill-color)$/.test(prop);
  if(alpha<.35)return token;
  if(cool||neutral){
   if(foreground){l=.14+Math.min(.15,l*.12);h=p.h;s=p.h===331?.34:.21;}
   else {l=.89+Math.min(.09,l*.08);h=p.h;s=p.h===331?.45:.14;}
  }else if(gold&&foreground)l=.30;
 }
 if(!p.light&&!cool)return token;
 return "hsl("+h.toFixed(1)+" "+(s*100).toFixed(1)+"% "+(l*100).toFixed(1)+"% / "+alpha.toFixed(3)+")";
}
function convert(value,p,prop,semantic){
 if(semantic)return value;
 // Relative colors retain the existing variable-based palettes, but invert
 // lightness in light mode. Literal legacy colors are also covered.
 let result=value.replace(/#[0-9a-f]{8}\b|#[0-9a-f]{6}\b|#[0-9a-f]{4}\b|#[0-9a-f]{3}\b|rgba?\(\s*[\d.,\s/%]+\)|\b(?:white|black)\b/gi,(token)=>{
  if(token.toLowerCase()==="white")token="#ffffff";else if(token.toLowerCase()==="black")token="#000000";
  return rgbToken(token,p,prop,false);
 });
 // Never depend on relative-color CSS support or blindly invert text and backgrounds.
 return result;
}
function visit(rules,fn){
 for(const r of Array.from(rules||[])){
  if(r.style&&r.selectorText)fn(r);
  if(r.cssRules)visit(r.cssRules,fn);
 }
}
function repaint(theme){
 const p=palettes[theme];
 for(const sheet of Array.from(document.styleSheets)){
  if(sheet.href){const url=new URL(sheet.href,location.href);if(url.origin!==location.origin||url.pathname.endsWith("/theme-contrast.css"))continue;}
  try{visit(sheet.cssRules,r=>{
   if(!originals.has(r)){
    const values=[];for(const prop of Array.from(r.style)){if(colorProperties.test(prop))values.push([prop,r.style.getPropertyValue(prop),r.style.getPropertyPriority(prop)]);}
    originals.set(r,values);
   }
   for(const [prop,value,priority] of originals.get(r)){
    if(/--(?:theme|base|accent)-(?:h|s|hue|saturation)/.test(prop))continue;
    const next=convert(value,p,prop,status.test(r.selectorText));
    if(r.style.getPropertyValue(prop)!==next)r.style.setProperty(prop,next,priority);
   }
  });}catch{}
 }
}
function apply(value,save=true){
 const theme=normalize(value),p=palettes[theme];root.dataset.theme=theme;root.dataset.themeFamily=p.style;
 if(save)try{localStorage.setItem(key,theme);}catch{}
 root.style.setProperty("--theme-hue",String(p.h));root.style.setProperty("--theme-saturation",String(p.s));root.style.setProperty("--theme-accent",String(toHsl(...hexRgb(p.accent))[0]));
 root.style.setProperty("--base-h",String(p.h));root.style.setProperty("--base-s",String(p.s));root.style.colorScheme=p.light?"light":"dark";
 const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=p.bar;
 if(ready&&applied!==theme){repaint(theme);applied=theme;}
 
 return theme;
}
function langText(en,ur,id){return root.lang==="ur"?ur:root.lang==="id"?(id||en):en;}
function memberOptions(){return Object.fromEntries(presets.map(p=>[p.id,{...p,name:langText(p.name,p.ur,p.name)}]));}
function themePanel(saved,selected,scope="member"){
 saved=normalize(saved);selected=normalize(selected);
 const label=langText;
 const tiles=style=>presets.filter(p=>p.style===style).map(p=>'<button type="button" class="adv-theme-demo" data-theme-choice="'+p.id+'" aria-pressed="'+(p.id===selected)+'"><span class="adv-theme-visual" aria-hidden="true"><i></i><span><b></b><b></b><b></b></span><em><i></i><i></i><i></i><i></i><i></i></em></span><span class="adv-theme-swatches" aria-hidden="true">'+p.colors.map(c=>'<i style="--swatch:'+c+'"></i>').join('')+'</span><span class="adv-theme-name">'+label(p.name,p.ur)+'</span><span class="adv-theme-font">'+p.font+' · '+p.style+'</span>'+(p.id===saved?'<span class="adv-theme-current">'+label("Saved","محفوظ","Tersimpan")+'</span>':'')+'</button>').join('');
 return '<section class="durood-theme-panel" data-theme-scope="'+scope+'" data-no-translate><h2>'+label("Appearance & Themes","ڈیزائن اور تھیمز","Tampilan & Tema")+'</h2><p>'+label("Preview a theme on every tab. Save to use it in the app. 12 glass designs, each with twelve coordinated colors.","تمام ٹیبز پر تھیم دیکھیں۔ پسند کی تھیم محفوظ کریں۔ بارہ گلاس ڈیزائن، ہر تھیم کے بارہ مختلف رنگ۔","Pratinjau tema di setiap tab. Simpan untuk menggunakannya. 12 desain kaca dengan masing-masing 12 warna.")+'</p><h3>'+label("Luminous Glass · 6 Themes","چمکدار گلاس · 6 تھیمز","Luminous Glass · 6 Tema")+'</h3><div class="adv-theme-grid">'+tiles("luminous")+'</div><h3>'+label("Crystal Glass · 6 Themes","کرسٹل گلاس · 6 تھیمز","Crystal Glass · 6 Tema")+'</h3><div class="adv-theme-grid">'+tiles("glass")+'</div><div class="adv-theme-actions"><button type="button" data-theme-cancel>'+label("Cancel preview","پری ویو بند کریں","Batal pratinjau")+'</button><button type="button" class="primary" data-theme-save '+(saved===selected?'disabled':'')+'>'+label("Save Theme","تھیم محفوظ کریں","Simpan tema")+'</button></div></section>';
}
let portalDraft=null;
function renderPortal(){
 const host=document.getElementById("portal-theme-content");
 if(!host)return;
 document.getElementById("portal-theme-title").textContent=langText("Appearance & Themes","ڈیزائن اور تھیمز","Tampilan & Tema");
 host.innerHTML=themePanel(stored(),portalDraft||stored(),"portal");
}
window.duroodTheme={normalize,stored,apply,memberOptions,presets,themePanel};
apply(stored(),false);
document.addEventListener("DOMContentLoaded",()=>{
 ready=true;applied="";apply(root.dataset.theme,false);renderPortal();
 const host=document.getElementById("portal-theme-content");
 if(host)host.addEventListener("click",e=>{
  const b=e.target.closest("button");if(!b||b.disabled)return;
  if(b.hasAttribute("data-theme-choice")){portalDraft=normalize(b.dataset.themeChoice);apply(portalDraft,false);}
  else if(b.hasAttribute("data-theme-cancel")){portalDraft=null;apply(stored(),false);}
  else if(b.hasAttribute("data-theme-save")){apply(portalDraft||stored(),true);portalDraft=null;}
  else return;
  renderPortal();
 });
 const box=document.getElementById("portal-theme");if(box)box.addEventListener("toggle",()=>{if(!box.open&&portalDraft){portalDraft=null;apply(stored(),false);renderPortal();}});
 new MutationObserver(renderPortal).observe(root,{attributes:true,attributeFilter:["lang"]});
});
window.addEventListener("load",()=>{if(ready)repaint(normalize(root.dataset.theme));});
window.addEventListener("storage",e=>{if(e.key===key&&document.getElementById("portal-theme-content")){portalDraft=null;apply(e.newValue,false);renderPortal();}});
})();
