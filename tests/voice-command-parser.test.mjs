import test from "node:test";
import assert from "node:assert/strict";
import {parseRecitationCommand} from "../public/voice-command-parser.mjs";

// Realistic Urdu, colloquial Punjabi, Roman Urdu, English and Hindi recognition transcripts.
const good=[
  [
    "وظیفہ نمبر ایک میں سو شامل کرو",
    {
      "scope": "personal",
      "wazifaNumber": 1,
      "amount": 100,
      "operation": "add",
      "targetSerial": null
    }
  ],
  [
    "گروپ درود میں ۵۰۰ شامل کرو",
    {
      "scope": "group",
      "amount": 500,
      "operation": "add"
    }
  ],
  [
    "M2 کے وظیفہ نمبر ۱ میں پانچ سو شامل کرو",
    {
      "scope": "personal",
      "amount": 500,
      "targetSerial": "M2"
    }
  ],
  [
    "add 100 to wazifa number one",
    {
      "scope": "personal",
      "amount": 100
    }
  ],
  [
    "وظیفہ نمبر ون سو پڑھ لیا",
    {
      "scope": "personal",
      "wazifaNumber": 1,
      "amount": 100
    }
  ],
  [
    "میں نے وظیفہ نمبر ایک میں 200 پڑھ لیے",
    {
      "scope": "personal",
      "amount": 200
    }
  ],
  [
    "wazifa number one main so add kardo",
    {
      "scope": "personal",
      "amount": 100
    }
  ],
  [
    "ग्रुप दुरूद में पांच सौ जोड़ दो",
    {
      "scope": "group",
      "amount": 500
    }
  ],
  [
    "वज़ीफ़ा नंबर एक में सौ पढ़ लिया",
    {
      "scope": "personal",
      "amount": 100
    }
  ],
  [
    "میرے وظیفے نمبر 2 وچ سو پاؤ",
    {
      "scope": "personal",
      "wazifaNumber": 2,
      "amount": 100
    }
  ],
  [
    "M 2 group darood five hundred add",
    {
      "scope": "group",
      "amount": 500,
      "targetSerial": "M2"
    }
  ],
  [
    "group tasbih 1000 add",
    {
      "scope": "group",
      "amount": 1000
    }
  ],
  [
    "گروپ درود میں پانچ سو کم کرو",
    {
      "scope": "group",
      "amount": 500,
      "operation": "subtract"
    }
  ],
  [
    "وظیفہ نمبر 2 میں 10 کم کرو",
    {
      "scope": "personal",
      "amount": 10,
      "operation": "subtract"
    }
  ],
  [
    "وظیفہ نمبر 1 میں ایک ہزار دو سو شامل کرو",
    {
      "scope": "personal",
      "amount": 1200
    }
  ],
  [
    "وظیفہ نمبر دو میں سو شامل کر دو",
    {
      "scope": "personal",
      "wazifaNumber": 2,
      "amount": 100
    }
  ],
  [
    "group darood sau add kar do",
    {
      "scope": "group",
      "amount": 100
    }
  ],
  [
    "वजीफा नंबर दो में सौ ऐड कर दो",
    {
      "scope": "personal",
      "amount": 100,
      "wazifaNumber": 2
    }
  ]
];
const reject=[
  [
    "وظیفہ نمبر ایک میں 0 شامل کرو",
    "amount-out-of-range"
  ],
  [
    "وظیفہ نمبر ایک میں 100 اور 200 شامل کرو",
    "missing-or-ambiguous-amount"
  ],
  [
    "گروپ درود میں 20000 شامل کرو",
    "amount-out-of-range"
  ],
  [
    "وظیفہ نمبر ایک",
    "missing-or-ambiguous-action"
  ],
  [
    "گروپ درود میں 100 شامل نہیں کرو",
    "negated-command"
  ],
  [
    "کچھ پڑھا",
    "missing-or-ambiguous-action"
  ],
  [
    "گروپ درود میں سو یا دو سو شامل کرو",
    "missing-or-ambiguous-amount"
  ],
  [
    "گروپ درود میں پانچ سو شامل بھی کرو کم بھی کرو",
    "missing-or-ambiguous-action"
  ],
  [
    "وظیفہ نمبر ایک میں 100 اور 100 شامل کرو",
    "missing-or-ambiguous-amount"
  ],
  [
    "وظیفہ نمبر 1 میں 1.5 شامل کرو",
    "missing-or-ambiguous-amount"
  ],
  [
    "وظیفہ نمبر 1 میں -5 شامل کرو",
    "amount-out-of-range"
  ],
  [
    "دوستوں کے گروپ میں سو ایڈ کرو",
    "missing-wazifa-number"
  ],
  [
    "گروپ وظیفہ نمبر ایک میں 100 شامل کرو",
    "ambiguous-scope"
  ],
  [
    "وظیفہ نمبر ایک میں سو شامل کرو مت",
    "negated-command"
  ]
];
for(const [phrase,expected] of good){
 test("voice accepted: "+phrase,()=>{
  const parsed=parseRecitationCommand(phrase);
  assert.equal(parsed.ok,true,JSON.stringify(parsed));
  for(const [key,value] of Object.entries(expected))assert.equal(parsed[key],value,`${key}: ${JSON.stringify(parsed)}`);
 });
}
for(const [phrase,reason] of reject){
 test("voice rejected: "+phrase,()=>{
  const parsed=parseRecitationCommand(phrase);
  assert.equal(parsed.ok,false,JSON.stringify(parsed));
  assert.equal(parsed.reason,reason);
 });
}
test("owner target is only parsed, never authorized",()=>{
 const output=parseRecitationCommand("M2 کے وظیفہ نمبر ۱ میں پانچ سو شامل کرو");
 assert.equal(output.targetSerial,"M2");
 assert.equal(Object.hasOwn(output,"authorized"),false);
});
