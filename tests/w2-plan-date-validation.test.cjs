const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync(require.resolve("../functions/index.js"), "utf8");
const match = source.match(/function strictWzDate\(value\)\s*\{[\s\S]*?\n\}/);
assert.ok(match, "W2 date validator must exist");
const strictWzDate = new Function(match[0] + "; return strictWzDate;")();
assert.equal(strictWzDate("2026-11-12"), true);
assert.equal(strictWzDate("2026-12-27"), true);
assert.equal(strictWzDate("2026-02-30"), false);
assert.equal(strictWzDate("27-12-2026"), false);
assert.equal(strictWzDate("2026/12/27"), false);
const start = "2026-11-12";
const end46 = new Date(Date.parse(start + "T00:00:00.000Z") + 45 * 86400000)
  .toISOString().slice(0, 10);
assert.equal(end46, "2026-12-27");
console.log("W2 plan date validation passed: 44 -> 46 days ends 2026-12-27.");
