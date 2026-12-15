// Free, offline command parser for the Durood app's future in-app voice UI.
// It NEVER authenticates users or writes to Firebase. Authorization must be server-side.
export function parseRecitationCommand(input) {
  if (typeof input !== "string" || input.length > 300) return {ok:false, reason:"invalid-input"};
  const digits = {"۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9",
                  "٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9"};
  const s=input.normalize("NFKC").replace(/[۰-۹٠-٩]/g,c=>digits[c]).replace(/[\u064B-\u065F\u0670]/g,"")
    .replace(/[يى]/g,"ی").replace(/ك/g,"ک").toLowerCase().trim();
  const words={
    "ایک":1,"دو":2,"تین":3,"چار":4,"پانچ":5,"چھ":6,"سات":7,"آٹھ":8,"اٹھ":8,"نو":9,"دس":10,
    "گیارہ":11,"بارہ":12,"بیس":20,"تیس":30,"چالیس":40,"پچاس":50,"ساٹھ":60,"ستر":70,
    "اسی":80,"نوے":90,"سو":100,"ہزار":1000,
    "one":1,"two":2,"three":3,"four":4,"five":5,"six":6,"seven":7,"eight":8,
    "nine":9,"ten":10,"twenty":20,"fifty":50,"hundred":100,"thousand":1000
  };
  const tokens=s.match(/[\p{L}\p{N}]+/gu)||[];
  const numeric=[];
  for(let i=0;i<tokens.length;){
    if(/^\d+$/.test(tokens[i])){
      numeric.push({start:i,end:i,value:Number(tokens[i])});i++;continue;
    }
    if(words[tokens[i]]===undefined){i++;continue;}
    const start=i;let total=0,partial=0;
    while(i<tokens.length && words[tokens[i]]!==undefined){
      const value=words[tokens[i]];
      if(value===100){partial=Math.max(1,partial)*100;}
      else if(value===1000){total+=Math.max(1,partial)*1000;partial=0;}
      else {partial+=value;}
      i++;
    }
    numeric.push({start,end:i-1,value:total+partial});
  }
  const group=tokens.some(t=>["گروپ","group"].includes(t))&&
    tokens.some(t=>["درود","durood","وظیفہ","wazifa"].includes(t));
  const wazifaIndex=tokens.findIndex(t=>["وظیفہ","wazifa","wazeefa"].includes(t));
  let ordinalCandidate=null;
  if(!group&&wazifaIndex>=0) {
    const start=tokens[wazifaIndex+1]==="نمبر" || tokens[wazifaIndex+1]==="number" ? wazifaIndex+2 : wazifaIndex+1;
    ordinalCandidate=numeric.find(n=>n.start===start);
  }
  const add=/(شامل|ایڈ|پڑھ\s*(?:لیا|لی|چکا|چکی)|\badd\b|\bread\s+\d+\b)/u.test(s);
  const subtract=/(کم\s*(?:کرو|کریں|کر\s*دو)?|منفی|\bsubtract\b|\bminus\b)/u.test(s);
  if(add===subtract)return {ok:false,reason:"missing-or-ambiguous-action"};
  if(!group&&!ordinalCandidate)return {ok:false,reason:"missing-wazifa-number"};
  const after=numeric.filter(n=>group || n!==ordinalCandidate);
  if(after.length!==1)return {ok:false,reason:"missing-or-ambiguous-amount"};
  const amount=after[0].value;
  if(!Number.isSafeInteger(amount)||amount<=0||amount>10000)
    return {ok:false,reason:"amount-out-of-range"};
  if(ordinalCandidate && (!Number.isSafeInteger(ordinalCandidate.value) || ordinalCandidate.value<1 || ordinalCandidate.value>1000))
    return {ok:false,reason:"invalid-wazifa-number"};
  const serialMatch=s.match(/(?:^|\s)([mf])\s*0*([1-9]\d*)(?=\s|$)/i);
  // Serial is only an untrusted *requested* target. Never infer owner rights from it.
  return {ok:true,scope:group?"group":"personal",wazifaNumber:group?null:ordinalCandidate.value,
    amount,operation:add?"add":"subtract",targetSerial:serialMatch?serialMatch[1].toUpperCase()+serialMatch[2]:null};
}
