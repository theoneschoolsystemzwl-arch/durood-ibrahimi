import test from "node:test";
import assert from "node:assert/strict";
import { applyPersonalSave, isCalendarDay, validatePersonalSave } from "../src/personal-wazifa-core.js";

const day = "2026-12-23";
const id = "ABCDEFGHIJ";
const syncId = "a".repeat(32);
const baseItem = () => ({
  kind: "fixed", startDate: "2026-01-01", endDate: "2026-12-31",
  total: 10, day, today: 4,
  dailyLedger: { [day]: { count: 4, durationMs: 1000, intervals: 2, tasbihCount: 2, manualCount: 2 } },
});

test("validates real calendar dates and rejects impossible dates", () => {
  assert.equal(isCalendarDay(day), true);
  assert.equal(isCalendarDay("2026-02-30"), false);
  assert.equal(isCalendarDay("2026-2-03"), false);
});

test("validates personal Wazifa save payload bounds", () => {
  assert.deepEqual(validatePersonalSave({ id, amount: 1, day, syncId }, day), {
    id, amount: 1, day, durationMs: 0, intervals: 0, source: "tasbih", syncId,
  });
  for (const bad of [
    { id, amount: 0, day }, { id, amount: -1, day, source: "tasbih" },
    { id, amount: 1001, day }, { id, amount: 1, day: "2026-02-30" },
    { id, amount: 1, day: "2026-12-24" }, { id, amount: 1, day, syncId: "bad" },
    { id, amount: 1, day, durationMs: 86400001 }, { id, amount: 1, day, intervals: 2 },
  ]) assert.throws(() => validatePersonalSave(bad, day));
});

test("saves one tasbih increment and records a matching immutable receipt", () => {
  const input = validatePersonalSave({ id, amount: 1, day, durationMs: 250, intervals: 1, syncId }, day);
  const result = applyPersonalSave({ item: baseItem(), input });
  assert.equal(result.duplicate, false);
  assert.equal(result.item.total, 11);
  assert.equal(result.item.today, 5);
  assert.deepEqual(result.item.dailyLedger[day], {
    count: 5, durationMs: 1250, intervals: 3, tasbihCount: 3, manualCount: 2,
  });
  assert.equal(result.receipt.taskId, id);
  assert.equal(result.receipt.delta, 1);
});

test("replay returns duplicate without changing the saved result; mismatch is rejected", () => {
  const input = validatePersonalSave({ id, amount: 1, day, syncId }, day);
  const receipt = { taskId: id, day, amount: 1, delta: 1, beforeDay: 4, afterDay: 5, beforeTotal: 10, afterTotal: 11 };
  const replay = applyPersonalSave({ item: baseItem(), input, existingReceipt: receipt });
  assert.equal(replay.duplicate, true);
  assert.equal(replay.afterTotal, 11);
  assert.throws(() => applyPersonalSave({
    item: baseItem(), input: { ...input, amount: 2 }, existingReceipt: receipt,
  }), /mismatch/);
});

test("negative manual correction removes manual, then legacy, then tasbih counts", () => {
  const input = validatePersonalSave({ id, amount: -4, day, source: "manual", syncId }, day);
  const item = baseItem();
  item.dailyLedger[day] = { count: 8, durationMs: 0, intervals: 3, manualCount: 2, tasbihCount: 3 };
  item.total = 8;
  const result = applyPersonalSave({ item, input });
  assert.equal(result.item.dailyLedger[day].count, 4);
  assert.equal(result.item.dailyLedger[day].manualCount, 0);
  assert.equal(result.item.dailyLedger[day].tasbihCount, 3);
  assert.equal(result.item.dailyLedger[day].intervals, 3);
});

test("earlier-day correction does not rewind latest-day summary", () => {
  const earlier = "2026-12-20";
  const item = baseItem();
  item.dailyLedger[earlier] = { count: 3, durationMs: 0, intervals: 0 };
  const input = validatePersonalSave({ id, amount: -1, day: earlier, source: "manual" }, day);
  const result = applyPersonalSave({ item, input });
  assert.equal(result.item.day, day);
  assert.equal(result.item.today, 4);
  assert.equal(result.item.total, 9);
});

test("paused dates and the 3660-day ledger cap are rejected", () => {
  const paused = baseItem();
  paused.pausePeriods = [{ startDate: day, endDate: "2026-12-24" }];
  const input = validatePersonalSave({ id, amount: 1, day }, day);
  assert.throws(() => applyPersonalSave({ item: paused, input }), /paused/);
  const crowded = baseItem();
  crowded.dailyLedger = Object.fromEntries(Array.from({ length: 3660 }, (_, i) =>
    [new Date(Date.UTC(2016, 0, 1 + i)).toISOString().slice(0, 10), { count: 0 }]));
  assert.throws(() => applyPersonalSave({ item: crowded, input }), /limit/);
});

test("supports legacy and planned fixed-Wazifa continuation windows", () => {
  const legacy = {
    kind: "fixed", startDate: "2026-01-01", endDate: "2026-12-01",
    continueStartDate: "2026-12-10", continueDailyGoal: 100,
    total: 0, day: "2026-12-10", today: 0, dailyLedger: {},
  };
  const legacyInput = validatePersonalSave({ id, amount: 1, day: "2026-12-10" }, day);
  assert.equal(applyPersonalSave({ item: legacy, input: legacyInput }).item.total, 1);

  const planned = {
    kind: "fixed", startDate: "2026-01-01", endDate: "2026-12-01",
    continuePeriods: [{ startDate: "2026-12-10", mode: "fixed", endDate: "2026-12-20" }],
    total: 0, day: "2026-12-10", today: 0, dailyLedger: {},
  };
  const plannedInput = validatePersonalSave({ id, amount: 1, day: "2026-12-20" }, day);
  assert.equal(applyPersonalSave({ item: planned, input: plannedInput }).item.total, 1);
  const outsideInput = validatePersonalSave({ id, amount: 1, day: "2026-12-21" }, day);
  assert.throws(() => applyPersonalSave({ item: planned, input: outsideInput }), /period/);
});

test("pause period end is exclusive and prior-day saves preserve the latest summary", () => {
  const item = baseItem();
  item.pausePeriods = [{ startDate: "2026-12-20", endDate: "2026-12-22" }];
  const pausedInput = validatePersonalSave({ id, amount: 1, day: "2026-12-21" }, day);
  assert.throws(() => applyPersonalSave({ item, input: pausedInput }), /paused/);
  const resumedInput = validatePersonalSave({ id, amount: 1, day: "2026-12-22" }, day);
  const resumed = applyPersonalSave({ item, input: resumedInput });
  assert.equal(resumed.item.day, day);
  assert.equal(resumed.item.today, 4);
  assert.equal(resumed.item.total, 11);
});

