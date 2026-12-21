import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html=fs.readFileSync(new URL("../public/classic-app.html",import.meta.url),"utf8");
const match=html.match(/function groupReaderLiveFigures\([\s\S]*?\n\}/);
assert.ok(match,"groupReaderLiveFigures must remain present in the reader");

const calculate=vm.runInNewContext("("+match[0]+")");

test("reader calculations preserve exact daily and previous-target arithmetic",()=>{
  const x=calculate(100,50,25,25,0,0);
  assert.equal(x.combinedGoal,150);
  assert.equal(x.remaining,125);
  assert.equal(x.dailyRemaining,75);
  assert.equal(x.previousOutstanding,50);
  assert.equal(x.percent,16.7);
});

test("zero target and zero reading never produce NaN or Infinity",()=>{
  const x=calculate(0,0,0,0,0,0);
  assert.equal(x.remaining,0);
  assert.equal(x.percent,100);
  for(const value of Object.values(x))if(typeof value==="number")assert.ok(Number.isFinite(value));
});

test("missing and unsafe values stay unavailable instead of leaking NaN",()=>{
  const missing=calculate(100,null,null,null,0,0);
  assert.equal(missing.combinedGoal,null);
  assert.equal(missing.remaining,null);
  assert.equal(missing.percent,null);
  const overflow=calculate(Number.MAX_SAFE_INTEGER,1,1,1,0,0);
  assert.equal(overflow.combinedGoal,null);
  assert.equal(overflow.percent,null);
  const pendingOverflow=calculate(10,0,10,10,1,Number.MAX_SAFE_INTEGER);
  assert.equal(pendingOverflow.total,null);
});

test("each reader keeps its own layout rules; no global mobile override leaks into Wazaif types",()=>{
  assert.doesNotMatch(html,/id="rtl-tasbeeh-dashboard-safety"/);
  assert.ok(!html.includes(".reader .group-counter-grid{display:grid;grid-template-columns:minmax(0,1fr)"));
  assert.ok(html.includes(":root[data-theme] .group-reader-compact .reader-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))"));
  assert.ok(html.includes(":root[data-theme] .group-reader-compact .pace-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))"));
  assert.ok(html.includes(":root[data-theme] .group-reader-compact .reader-blue-strip{grid-template-columns:repeat(2,minmax(0,1fr))"));
  assert.doesNotMatch(html,/\.reader \.pace-grid>\*\{grid-column:auto!important/);
});

test("Wazifa reader metrics use responsive minimum widths and separate progress blocks",()=>{
  assert.ok(html.includes("repeat(auto-fit,minmax(min(100%,140px),1fr))"));
  assert.ok(html.includes('id="read-goal-percent"'));
  assert.ok(html.includes('id="read-goal-note"'));
  assert.ok(html.includes("grid-template-columns:minmax(0,1fr) auto"));
  assert.ok(html.includes("font-variant-numeric:tabular-nums"));
});
