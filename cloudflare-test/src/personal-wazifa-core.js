// Pure reference implementation for the existing Firebase personal-Wazifa save rules.
// This module is test-only groundwork: it is not wired to a Worker route or UI.
export function isCalendarDay(value) {
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validatePersonalSave(input, today) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid save payload");
  const { id, amount, day, durationMs = 0, intervals = 0, source = "tasbih", syncId = null } = input;
  if (typeof id !== "string" || !/^[A-Za-z0-9]{10,30}$/.test(id) ||
      !Number.isSafeInteger(amount) || amount === 0 || amount < -1000 || amount > 1000 ||
      !["tasbih", "manual"].includes(source) || (amount < 0 && source !== "manual") ||
      !Number.isSafeInteger(durationMs) || durationMs < 0 || durationMs > 86400000 ||
      (amount < 0 && durationMs !== 0) ||
      !Number.isSafeInteger(intervals) || intervals < 0 || intervals > Math.max(0, amount) ||
      !isCalendarDay(day) || !isCalendarDay(today) || day > today ||
      (syncId !== null && (typeof syncId !== "string" || !/^[a-f0-9]{32}$/.test(syncId)))) {
    throw new Error("Invalid personal Wazifa save values");
  }
  return { id, amount, day, durationMs, intervals, source, syncId };
}

export function applyPersonalSave({ item, input, existingReceipt = null }) {
  const { id, amount, day, durationMs, intervals, source, syncId } = input;
  if (existingReceipt) {
    const delta = existingReceipt.delta ?? existingReceipt.amount;
    if (existingReceipt.taskId !== id || existingReceipt.day !== day ||
        existingReceipt.amount !== Math.abs(amount) || delta !== amount) {
      throw new Error("Sync receipt payload mismatch");
    }
    return {
      duplicate: true,
      beforeDay: existingReceipt.beforeDay,
      afterDay: existingReceipt.afterDay,
      beforeTotal: existingReceipt.beforeTotal,
      afterTotal: existingReceipt.afterTotal,
      delta: amount,
    };
  }
  if (!item || typeof item !== "object") throw new Error("Wazifa not found");
  if (Array.isArray(item.pausePeriods) && item.pausePeriods.some(p =>
      p && typeof p.startDate === "string" && day >= p.startDate &&
      (!p.endDate || day < p.endDate))) throw new Error("Wazifa paused on selected date");

  const legacyContinuation = item.kind === "fixed" &&
    typeof item.continueStartDate === "string" &&
    Number.isSafeInteger(item.continueDailyGoal) && item.continueDailyGoal > 0 &&
    day >= item.continueStartDate && item.continueStartDate > item.endDate;
  const plannedContinuation = item.kind === "fixed" && Array.isArray(item.continuePeriods) &&
    item.continuePeriods.some(p => p && typeof p.startDate === "string" && day >= p.startDate &&
      (p.mode === "daily" || (p.mode === "fixed" && typeof p.endDate === "string" && day <= p.endDate)));
  if (typeof item.startDate !== "string" || day < item.startDate ||
      (item.kind === "fixed" && day > item.endDate && !legacyContinuation && !plannedContinuation)) {
    throw new Error("Selected date outside Wazifa period");
  }

  const previous = Number(item.total || 0);
  if (!Number.isSafeInteger(previous) || previous < 0 || previous + amount < 0) {
    throw new Error("Invalid previous total");
  }
  const ledger = item.dailyLedger && typeof item.dailyLedger === "object" && !Array.isArray(item.dailyLedger)
    ? item.dailyLedger : {};
  const old = ledger[day] || { count: 0, durationMs: 0, intervals: 0 };
  const prevCount = Number(old.count || 0);
  const prevManual = Number(old.manualCount || 0);
  const prevTasbih = Number(old.tasbihCount || 0);
  const newCount = prevCount + amount;
  if (![prevCount, prevManual, prevTasbih].every(n => Number.isSafeInteger(n) && n >= 0) || newCount < 0) {
    throw new Error("Invalid daily count");
  }
  const newManual = amount < 0 ? Math.max(0, prevManual + amount) :
    prevManual + (source === "manual" ? amount : 0);
  const newTasbih = amount < 0 ? Math.min(prevTasbih, newCount) :
    prevTasbih + (source === "tasbih" ? amount : 0);
  const nextEntry = {
    count: newCount,
    durationMs: Number(old.durationMs || 0) + durationMs,
    intervals: amount < 0 ? Math.min(Number(old.intervals || 0), newCount) :
      Number(old.intervals || 0) + intervals,
    tasbihCount: newTasbih,
    manualCount: newManual,
  };
  if (!Number.isSafeInteger(nextEntry.durationMs) || nextEntry.durationMs < 0 ||
      !Number.isSafeInteger(nextEntry.intervals) || nextEntry.intervals < 0) {
    throw new Error("Invalid daily duration or intervals");
  }
  const dailyLedger = { ...ledger, [day]: nextEntry };
  if (Object.keys(dailyLedger).length > 3660) throw new Error("Daily ledger limit exceeded");
  const latestDay = item.day > day ? item.day : day;
  const today = latestDay === item.day ? Number(item.today || 0) + (day === latestDay ? amount : 0) : amount;
  if (!Number.isSafeInteger(today) || today < 0) throw new Error("Invalid latest-day count");

  const balances = {
    beforeDay: prevCount, afterDay: newCount,
    beforeTotal: previous, afterTotal: previous + amount, delta: amount,
  };
  const receipt = syncId ? {
    taskId: id, day, amount: Math.abs(amount), delta: amount,
    beforeDay: prevCount, afterDay: newCount,
    beforeTotal: previous, afterTotal: previous + amount,
    source,
  } : null;
  return {
    duplicate: false,
    item: {
      ...item, total: previous + amount, day: latestDay, today,
      dailyLedger, lastReadingDay: day, lastReadingSource: source,
    },
    receipt,
    balances,
  };
}
