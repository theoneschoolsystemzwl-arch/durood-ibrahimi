import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function envWithDatabase() {
  return {
    DB: {
      prepare(sql) {
        assert.equal(sql, "SELECT 1 AS ok");
        return { first: async () => ({ ok: 1 }) };
      },
    },
  };
}

test("health endpoint confirms only the isolated D1 binding", async () => {
  const response = await worker.fetch(
    new Request("https://test.invalid/api/health"),
    envWithDatabase(),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.database, "connected");
  assert.equal(body.productionFirebaseChanged, false);
  assert.equal(body.dataMigrationEnabled, false);
});

test("identity endpoint rejects missing Firebase credentials", async () => {
  const response = await worker.fetch(
    new Request("https://test.invalid/api/me"),
    envWithDatabase(),
  );
  assert.equal(response.status, 401);
});

test("identity endpoint rejects oversized bearer tokens before parsing", async () => {
  const response = await worker.fetch(
    new Request("https://test.invalid/api/me", {
      headers: { authorization: "Bearer " + "a".repeat(16_385) },
    }),
    envWithDatabase(),
  );
  assert.equal(response.status, 401);
});

test("unimplemented data endpoints fail closed", async () => {
  const response = await worker.fetch(
    new Request("https://test.invalid/api/member/profile"),
    envWithDatabase(),
  );
  assert.equal(response.status, 404);
});
