// Billing-free Urdu/Punjabi/Roman Urdu/Hindi transcript/English command parser.
// Parses, but NEVER authorizes or writes to Firebase. Account checks are server-enforced.
export function parseRecitationCommand(input) {
 const fail=reason=>({ok:false,reason});
 if(typeof input!=="string"||input.length<4||input.length>300)return fail("invalid-input");
 const digits="۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩०१२३४५६७८९";
 const t=input.normalize("NFKC").replace(/[۰-۹٠-٩०-९]/g,ch=>String(digits.indexOf(ch)%10))
 .replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[يى]/g,"ی").replace(/ك/g,"ک").toLowerCase();
 if(/(?:^|[^\p{L}\p{N}])[-\u2212]\s*\d/u.test(t))return fail("amount-out-of-range");
 const tokens=t.match(/[\p{L}\p{M}\p{N}]+/gu)||[];
 const makeMap=rows=>{
   const map=new Map();
   for(const [value,words] of rows)for(const w of words.split(" "))map.set(w,value);
   return map;
 };
 const canonical=makeMap([
  ["wazifa","وظیفہ وظیفے wazifa wazeefa wazifah wazifay wazeefah वजीफा वज़ीफ़ा वज़ीफा वजीफ़ा"],
  ["group","گروپ group groop ग्रुप गुरुप"],
  ["durood","درود durood darood daroood durud दुरूद दरूद दुरुद"],
  ["tasbih","تسبیح tasbih tasbeeh तस्बीह"],
  ["number","نمبر number num nambar no नंबर नम्बर"]
 ]);
 const tok=tokens.map(x=>canonical.get(x)||x);
 const nums=makeMap([
  [1,"ایک اک ون one won ek ik पहला पहली एक वन first پہلا پہلی pehla pehli"],
  [2,"دو ٹو two do دوسرا دوسری second दूजा दो टू"],
  [3,"تین تھری three teen तीन थ्री third تیسرا"],
  [4,"چار فور four char chaar चार फोर"],
  [5,"پانچ پنج فائیو five panch paanch panj पांच पाँच फाइव"],
  [6,"چھ چھے سکس six chhe cheh छह छे"],
  [7,"سات سیون seven saat सात"],
  [8,"آٹھ اٹھ ایٹ eight aath आठ"],
  [9,"نو نائن nine nau नौ"],
  [10,"دس ٹین ten das दस"],
  [11,"گیارہ eleven ग्यारह"],
  [12,"بارہ twelve बारह"],
  [15,"پندرہ fifteen पंद्रह"],
  [20,"بیس twenty bees बीस"],
  [25,"پچیس पच्चीस"],
  [30,"تیس thirty तीस"],
  [40,"چالیس forty चालीस"],
  [50,"پچاس fifty pachas पचास"],
  [60,"ساٹھ sixty साठ"],
  [70,"ستر seventy सत्तर"],
  [80,"اسی eighty अस्सी"],
  [90,"نوے ninety नब्बे"],
  [100,"سو سوو sau soo so hundred सौ"],
  [1000,"ہزار hazar hazaar thousand हजार हज़ार"]
 ]);
 const group=tok.includes("group")&&(tok.includes("durood")||tok.includes("wazifa")||tok.includes("tasbih"));
 const wi=tok.indexOf("wazifa");
 const ordinalStart=wi<0?-1:wi+1+(tok[wi+1]==="number"?1:0);
 const commandVerbs=new Set("کر کرلو کرنا کروا کرودو kar karo kardo add ایڈ شامل ڈال ڈالو جمع جوڑ जोड़ जोड डाल डाले डालो jodo jor jorr कर".split(" "));
 const numbers=[];
 for(let i=0;i<tok.length;){
   // 'کر دو' / 'जोड़ दो' / 'kar do' is an imperative, not the quantity two.
   if(["دو","दो","do"].includes(tok[i])&&commandVerbs.has(tok[i-1])){i++;continue;}
   if(/^\d+$/.test(tok[i])){numbers.push({start:i,end:i,value:Number(tok[i])});i++;continue;}
   if(!nums.has(tok[i])){i++;continue;}
   const first=i;
   if(i===ordinalStart){numbers.push({start:i,end:i,value:nums.get(tok[i])});i++;continue;}
   let sum=0,segment=0;
   while(i<tok.length&&nums.has(tok[i])&&i!==ordinalStart){
     const value=nums.get(tok[i]);
     if(value===100)segment=Math.max(1,segment)*100;
     else if(value===1000){sum+=Math.max(1,segment)*1000;segment=0;}
     else segment+=value;
     i++;
   }
   numbers.push({start:first,end:i-1,value:sum+segment});
 }
 let ordinal=null;
 if(!group&&wi>=0)ordinal=numbers.find(n=>n.start===ordinalStart)||numbers.find(n=>n.end===wi-1)||null;
 const target=t.match(/(?:^|[^\p{L}\p{N}])([mf])\s*-?\s*0*([1-9]\d*)(?=$|[^\p{L}\p{N}])/iu);
 const isSerialValue=n=>n.start===n.end&&["m","f"].includes(tok[n.start-1]);
 const quantities=numbers.filter(n=>n!==ordinal&&!isSerialValue(n));
 const addition=new Set("شامل ایڈ add added plus جمع جوڑ جوڑو ڈال ڈالو ڈالیں پاؤ ڈالدو pa pao paado dalo daal jodo जोड़ जोड़ो डालो ऐड पढ़ा recited read done".split(" "));
 const subtraction=new Set("کم منفی گھٹا ہٹاؤ minus subtract subtracted remove ghata घटा घटाओ कम हटाओ".split(" "));
 const readDone=/(پڑھ\s*(?:لیا|لی|لیے|چکا|چکی|چکے|دیا)|پڑھے\s*(?:ہیں|تھے)|parh\s*(?:liya|lia|li)|padh\s*(?:liya|lia|li)|पढ़\s*(?:लिया|ली|लिए))/u.test(t);
 const add=readDone||tok.some(x=>addition.has(x)),minus=tok.some(x=>subtraction.has(x));
 if(tok.some(x=>["نہیں","مت","nahin","nahi","not","नहीं","मत","dont","don't"].includes(x)))return fail("negated-command");
 if(add===minus)return fail("missing-or-ambiguous-action");
 if(!group&&!ordinal)return fail("missing-wazifa-number");
 if(!group&&tok.includes("group"))return fail("ambiguous-scope");
 if(group&&wi>=0&&tok[wi+1]==="number")return fail("ambiguous-scope");
 if(quantities.length!==1)return fail("missing-or-ambiguous-amount");
 const amount=quantities[0].value;
 if(!Number.isSafeInteger(amount)||amount<=0||amount>10000)return fail("amount-out-of-range");
 if(ordinal&&(!Number.isSafeInteger(ordinal.value)||ordinal.value<1||ordinal.value>1000))return fail("invalid-wazifa-number");
 return {ok:true,scope:group?"group":"personal",wazifaNumber:group?null:ordinal.value,
   amount,operation:add?"add":"subtract",targetSerial:target?target[1].toUpperCase()+Number(target[2]):null};
}
