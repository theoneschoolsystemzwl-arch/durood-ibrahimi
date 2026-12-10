/* Shared palette for the portal and every classic dashboard page. No account or reading data is modified. */
(function(){
"use strict";
const key="durood-app-theme";
// Exact TOSS Master theme names and coordinated colors (light to dark).
const presets=[{"id":"prism-ocean","name":"Aurora Blue","ur":"اورورا بلو","colors":["#f7f9fc","#abedfa","#dac3fb","#1ab4f0","#4d81f4","#a03bf2","#2c4494","#223f72","#282986","#1e2a64","#142044","#100d2d"],"style":"luminous","paper":"#100d2d","surface":"#142044","raised":"#1e2a64","edge":"#4d81f4","accent":"#abedfa","glow":"#a03bf2","angle":145},{"id":"royal-mosaic","name":"Violet Pulse","ur":"وائلٹ پلس","colors":["#fbf9fd","#f7d9fd","#80d9f7","#f77ece","#976cf6","#0f6cee","#602e9b","#3c2e99","#531f68","#3c1e65","#25184f","#1b0b26"],"style":"luminous","paper":"#1b0b26","surface":"#25184f","raised":"#3c1e65","edge":"#976cf6","accent":"#f7d9fd","glow":"#0f6cee","angle":115},{"id":"garden-studio","name":"Arctic Cyan","ur":"آرکٹک سیان","colors":["#f6fbfb","#7af7e0","#acd1fa","#0db8d2","#0c90bd","#7357f4","#234b76","#1a4558","#20346d","#143143","#11223a","#0a1222"],"style":"luminous","paper":"#0a1222","surface":"#11223a","raised":"#143143","edge":"#0c90bd","accent":"#7af7e0","glow":"#7357f4","angle":165},{"id":"sunset-gallery","name":"Ruby Cosmos","ur":"روبی کازموس","colors":["#fdf9fb","#fdd9e8","#f7c57e","#c990f8","#f23b90","#5c5ff5","#81265b","#6d2163","#651e24","#52193d","#351341","#210a1a"],"style":"luminous","paper":"#210a1a","surface":"#351341","raised":"#52193d","edge":"#f23b90","accent":"#fdd9e8","glow":"#5c5ff5","angle":120},{"id":"nordic-canvas","name":"Amber Orbit","ur":"ایمبر آربٹ","colors":["#fbf9f5","#f9e0a4","#0fe7ca","#f38e4b","#ce6d0d","#9147f3","#5d461c","#2c3594","#4f2f18","#1e2965","#1e1954","#0e0e2e"],"style":"luminous","paper":"#0e0e2e","surface":"#1e1954","raised":"#1e2965","edge":"#ce6d0d","accent":"#f9e0a4","glow":"#9147f3","angle":90},{"id":"candy-boutique","name":"Indigo Prism","ur":"انڈیگو پرزم","colors":["#faf9fd","#d4e3fc","#e9bdfb","#0cbe8f","#677df5","#d00db3","#3537b3","#482b92","#1c385e","#21266d","#27174e","#100d2d"],"style":"luminous","paper":"#100d2d","surface":"#27174e","raised":"#21266d","edge":"#677df5","accent":"#d4e3fc","glow":"#d00db3","angle":150},{"id":"desert-atlas","name":"Emerald Gold","ur":"ایمرلڈ گولڈ","colors":["#f3fbf8","#7ff7d7","#f3c848","#0cbcad","#0a9a4d","#a4640a","#235241","#1f4742","#1a3e31","#16342e","#10261d","#091411"],"style":"glass","paper":"#091411","surface":"#10261d","raised":"#16342e","edge":"#0a9a4d","accent":"#7ff7d7","glow":"#a4640a","angle":105},{"id":"alpine-paper","name":"Jade Copper","ur":"جیڈ کاپر","colors":["#f3fbf9","#8bf8b5","#f9c29f","#0cbabf","#0a9962","#d03e0d","#235240","#1e4745","#1a3e28","#16342e","#10261f","#091410"],"style":"glass","paper":"#091410","surface":"#10261f","raised":"#16342e","edge":"#0a9962","accent":"#8bf8b5","glow":"#d03e0d","angle":135},{"id":"midnight-jewel","name":"Teal Pearl","ur":"ٹیل پرل","colors":["#f6fafc","#6ff6f6","#f0ca10","#76a9f6","#0a94a4","#d10db1","#245154","#224650","#203a4a","#173235","#122429","#0a1417"],"style":"glass","paper":"#0a1417","surface":"#122429","raised":"#173235","edge":"#0a94a4","accent":"#6ff6f6","glow":"#d10db1","angle":125},{"id":"noir-aurora","name":"Plum Brass","ur":"پلم براس","colors":["#fdf8fc","#fcd8f6","#f3c848","#0cbe92","#e12af1","#bb550c","#71316f","#672c4f","#4a285d","#4a2040","#351735","#1d0d18"],"style":"glass","paper":"#1d0d18","surface":"#351735","raised":"#4a2040","edge":"#e12af1","accent":"#fcd8f6","glow":"#bb550c","angle":155},{"id":"velvet-lounge","name":"Ocean Amber","ur":"اوشن ایمبر","colors":["#f6fafc","#bae9fb","#f6c66c","#0cbe92","#3386f2","#bd530c","#2d4c68","#21464d","#253756","#1b3140","#12242a","#0b121b"],"style":"glass","paper":"#0b121b","surface":"#12242a","raised":"#1b3140","edge":"#3386f2","accent":"#bae9fb","glow":"#bd530c","angle":105},{"id":"cosmic-onyx","name":"Olive Ruby","ur":"آلیو روبی","colors":["#f8faf3","#bbf459","#fbbcc7","#d2a00d","#4e980a","#de260e","#434f22","#2d471f","#363a19","#263316","#192510","#101408"],"style":"glass","paper":"#101408","surface":"#192510","raised":"#263316","edge":"#4e980a","accent":"#bbf459","glow":"#de260e","angle":170}];
const palettes=Object.fromEntries(presets.map(p=>{const [h,s]=toHsl(...hexRgb(p.edge));return [p.id,{...p,h,s,light:false,bar:p.paper,names:[p.name,p.ur,p.name]}];}));
const aliases={"white":"prism-ocean","blue":"prism-ocean","pink":"royal-mosaic","red":"sunset-gallery","emerald":"desert-atlas","green-gold":"desert-atlas","navy-silver":"prism-ocean","maroon-gold":"sunset-gallery","plum-lavender":"royal-mosaic","teal-copper":"alpine-paper","charcoal-amber":"nordic-canvas"};
function normalize(v){return Object.hasOwn(palettes,v)?v:Object.hasOwn(aliases,v)?aliases[v]:"desert-atlas";}
function stored(){try{return normalize(localStorage.getItem(key));}catch{return "desert-atlas";}}
const root=document.documentElement, originals=new Map();
let applied="",ready=false;
const status=/period-(?:short|complete)|(?:^|[-_.])(?:pending|complete|completed|missed|success|error|danger|manual|offline|jamat|solo|made|qaza-ada|short|extra|fireworks|status-green|status-red)(?:[-_.:\s,\[]|$)/i;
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
 const theme=normalize(value),p=palettes[theme];root.dataset.theme=theme;
 if(save)try{localStorage.setItem(key,theme);}catch{}
 root.style.setProperty("--theme-hue",String(p.h));root.style.setProperty("--theme-saturation",String(p.s));root.style.setProperty("--theme-accent",String(toHsl(...hexRgb(p.accent))[0]));
 root.style.setProperty("--base-h",String(p.h));root.style.setProperty("--base-s",String(p.s));root.style.colorScheme=p.light?"light":"dark";
 const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=p.bar;
 if(ready&&applied!==theme){repaint(theme);applied=theme;}
 const select=document.getElementById("portal-theme-select");if(select){select.value=theme;renderPortalSwatches(theme);}
 return theme;
}
function renderPortalSwatches(theme){
 const select=document.getElementById("portal-theme-select");if(!select)return;
 let row=document.getElementById("portal-theme-swatches");
 if(!row){row=document.createElement("span");row.id="portal-theme-swatches";row.className="toss-theme-swatches";row.setAttribute("aria-hidden","true");select.after(row);}
 row.replaceChildren(...palettes[normalize(theme)].colors.map(c=>{const swatch=document.createElement("i");swatch.style.backgroundColor=c;return swatch;}));
}
function memberOptions(){
 const i=root.lang==="ur"?1:root.lang==="id"?2:0;
 return Object.fromEntries(presets.map(p=>[p.id,{name:palettes[p.id].names[i],primary:p.surface,accent:p.accent,edge:p.edge,glow:p.glow,angle:p.angle,colors:p.colors,style:p.style}]));
}
function portalLabels(){
 const select=document.getElementById("portal-theme-select");if(!select)return;
 const i=root.lang==="ur"?1:root.lang==="id"?2:0;
 select.replaceChildren(...Object.entries(palettes).map(([v,p])=>{const o=document.createElement("option");o.value=v;o.textContent=p.names[i];return o;}));
 select.value=normalize(root.dataset.theme);renderPortalSwatches(select.value);
 const label=select.previousElementSibling;if(label)label.textContent=["Theme","تھیم","Tema"][i];
}
window.duroodTheme={normalize,stored,apply,memberOptions,presets};
apply(stored(),false);
document.addEventListener("DOMContentLoaded",()=>{
 ready=true;applied="";apply(root.dataset.theme,false);portalLabels();
 document.getElementById("portal-theme-select")?.addEventListener("change",e=>apply(e.target.value,true));
 new MutationObserver(portalLabels).observe(root,{attributes:true,attributeFilter:["lang"]});
});
window.addEventListener("load",()=>{if(ready){repaint(normalize(root.dataset.theme));}});
window.addEventListener("storage",e=>{if(e.key===key&&document.getElementById("portal-theme-select"))apply(e.newValue,false);});
})();
