import test from "node:test";
import assert from "node:assert/strict";
import {parseRecitationCommand} from "../public/voice-command-parser.mjs";
test("Urdu personal command",()=>{
 assert.deepEqual(parseRecitationCommand("وظیفہ نمبر ایک میں سو شامل کرو"),
 {ok:true,scope:"personal",wazifaNumber:1,amount:100,operation:"add",targetSerial:null});
});
test("Urdu digits and group",()=>{
 assert.deepEqual(parseRecitationCommand("گروپ درود میں ۵۰۰ شامل کرو"),
 {ok:true,scope:"group",wazifaNumber:null,amount:500,operation:"add",targetSerial:null});
});
test("Owner target is parsed but not trusted",()=>{
 assert.deepEqual(parseRecitationCommand("M2 کے وظیفہ نمبر ۱ میں پانچ سو شامل کرو"),
 {ok:true,scope:"personal",wazifaNumber:1,amount:500,operation:"add",targetSerial:"M2"});
});
test("English command",()=>{
 assert.equal(parseRecitationCommand("add 100 to wazifa number one").amount,100);
});
test("rejected ambiguous and unsafe input",()=>{
 for(const input of ["وظیفہ نمبر ایک","وظیفہ نمبر ایک میں 0 شامل کرو","وظیفہ نمبر ایک میں 100 اور 200 شامل کرو","گروپ درود میں 10000 سے زیادہ 20000 شامل کرو","کچھ پڑھا"]){
  assert.equal(parseRecitationCommand(input).ok,false,input);
 }
});
test("subtraction parsed, never executed",()=>{
 const out=parseRecitationCommand("وظیفہ نمبر 2 میں 10 کم کرو");
 assert.equal(out.ok,true);assert.equal(out.operation,"subtract");
});
