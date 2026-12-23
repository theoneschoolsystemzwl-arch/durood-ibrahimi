import { validatePersonalSave, applyPersonalSave } from "./personal-wazifa-core.js";

const FIREBASE_PROJECT_ID = "durood-e-ibrahimi-global-c74e0";
const FIREBASE_CERTS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let jwksCache = { keys: null, expiresAt: 0 };

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "access-control-allow-origin": "https://durood-ibrahimi.pages.dev",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "authorization, content-type",
      "vary": "Origin",
    },
  });
}
function decodePart(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function signingKey(kid) {
  const now = Date.now();
  if (!jwksCache.keys || jwksCache.expiresAt <= now) {
    const response = await fetch(FIREBASE_CERTS_URL, { headers: { accept: "application/json" } });
    if (!response.ok) throw new Error("Firebase signing keys unavailable");
    const body = await response.json();
    if (!Array.isArray(body.keys)) throw new Error("Invalid Firebase signing keys");
    jwksCache = { keys: body.keys, expiresAt: now + 50 * 60 * 1000 };
  }
  let jwk = jwksCache.keys.find((item) => item.kid === kid);
  // Firebase may rotate signing keys before the local cache expires.
  // Refresh once on an unknown kid rather than rejecting valid new tokens
  // for the remainder of the cache window.
  if (!jwk) {
    const response = await fetch(FIREBASE_CERTS_URL, { headers: { accept: "application/json" } });
    if (!response.ok) throw new Error("Firebase signing keys unavailable");
    const body = await response.json();
    if (!Array.isArray(body.keys)) throw new Error("Invalid Firebase signing keys");
    jwksCache = { keys: body.keys, expiresAt: Date.now() + 50 * 60 * 1000 };
    jwk = jwksCache.keys.find((item) => item.kid === kid);
  }
  if (!jwk) throw new Error("Unknown Firebase signing key");
  return crypto.subtle.importKey("jwk", jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
}
async function verifyFirebaseIdToken(request) {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+([A-Za-z0-9._~-]+)$/i);
  if (!match) throw new Response("Missing bearer token", { status: 401 });
  // Reject oversized credentials before decoding or fetching signing keys.
  if (match[1].length > 16_384) throw new Response("Token too large", { status: 401 });
  const parts = match[1].split(".");
  if (parts.length !== 3) throw new Response("Invalid token", { status: 401 });
  let header, claims;
  try { header = decodePart(parts[0]); claims = decodePart(parts[1]); }
  catch { throw new Response("Invalid token encoding", { status: 401 }); }
  if (header.alg !== "RS256" || typeof header.kid !== "string")
    throw new Response("Unsupported token", { status: 401 });
  const key = await signingKey(header.kid);
  const input = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const signaturePart = parts[2].replace(/-/g, "+").replace(/_/g, "/")
    .padEnd(Math.ceil(parts[2].length / 4) * 4, "=");
  const signatureBinary = atob(signaturePart);
  const signature = Uint8Array.from(signatureBinary, (c) => c.charCodeAt(0));
  const verified = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, input);
  if (!verified) throw new Response("Invalid token signature", { status: 401 });
  const now = Math.floor(Date.now() / 1000);
  const valid =
    claims.iss === "https://securetoken.google.com/" + FIREBASE_PROJECT_ID &&
    claims.aud === FIREBASE_PROJECT_ID &&
    typeof claims.sub === "string" && claims.sub.length > 0 && claims.sub.length <= 128 &&
    Number.isFinite(claims.exp) && claims.exp > now &&
    Number.isFinite(claims.iat) && claims.iat <= now + 60 &&
    Number.isFinite(claims.auth_time) && claims.auth_time <= now + 60;
  if (!valid) throw new Response("Token claims rejected", { status: 401 });
  return {
    uid: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    emailVerified: claims.email_verified === true,
    authTime: claims.auth_time,
  };
}
async function readJson(request, maxBytes = 65536) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > maxBytes) throw new Response("Request too large", { status: 413 });
  try { return JSON.parse(raw); } catch { throw new Response("Invalid JSON", { status: 400 }); }
}
function validTaskId(id) {
  return typeof id === "string" && /^[A-Za-z0-9]{10,30}$/.test(id);
}
async function personalList(env, uid) {
  const rows = await env.DB.prepare(
    "SELECT wazifa_id, data_json, revision FROM personal_wazifa_items WHERE member_uid = ? ORDER BY updated_at DESC"
  ).bind(uid).all();
  return (rows.results || []).map(row => ({ ...JSON.parse(row.data_json), id: row.wazifa_id, _revision: row.revision }));
}
async function savePersonal(env, uid, payload) {
  const today = new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const input = validatePersonalSave(payload, today);
  const prior = input.syncId ? await env.DB.prepare(
    "SELECT wazifa_id, reading_day, amount, delta, result_json FROM personal_wazifa_sync_receipts WHERE member_uid = ? AND sync_id = ?"
  ).bind(uid, input.syncId).first() : null;
  if (prior) {
    const saved = { taskId: prior.wazifa_id, day: prior.reading_day, amount: prior.amount, delta: prior.delta, ...JSON.parse(prior.result_json) };
    const replay = applyPersonalSave({ item: {}, input, existingReceipt: saved });
    return { ...replay, balances: { beforeDay: saved.beforeDay, afterDay: saved.afterDay, beforeTotal: saved.beforeTotal, afterTotal: saved.afterTotal, delta: input.amount } };
  }
  const row = await env.DB.prepare(
    "SELECT data_json, revision FROM personal_wazifa_items WHERE member_uid = ? AND wazifa_id = ?"
  ).bind(uid, input.id).first();
  if (!row) throw new Response("Wazifa not found", { status: 404 });
  const current = JSON.parse(row.data_json);
  const applied = applyPersonalSave({ item: current, input });
  const nextRevision = row.revision + 1;
  const statements = [env.DB.prepare(
    "UPDATE personal_wazifa_items SET data_json = ?, revision = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE member_uid = ? AND wazifa_id = ? AND revision = ?"
  ).bind(JSON.stringify(applied.item), nextRevision, uid, input.id, row.revision)];
  if (input.syncId && applied.receipt) {
    statements.push(env.DB.prepare(
      "INSERT INTO personal_wazifa_sync_receipts(member_uid, sync_id, wazifa_id, reading_day, amount, delta, result_json) SELECT ?, ?, ?, ?, ?, ?, json(?) WHERE changes() = 1"
    ).bind(uid, input.syncId, input.id, input.day, Math.abs(input.amount), input.amount, JSON.stringify(applied.balances)));
  }
  const results = await env.DB.batch(statements);
  if (!results[0]?.meta?.changes) throw new Response("Wazifa changed concurrently; retry this same save", { status: 409 });
  if (input.syncId && (!results[1] || results[1].meta.changes !== 1)) {
    throw new Response("Save receipt was not committed; retry this same save", { status: 409 });
  }
  return { duplicate: false, balances: applied.balances, item: { ...applied.item, id: input.id, _revision: nextRevision } };
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      return new Response(null, { status: 204, headers: {
        "access-control-allow-origin": "https://durood-ibrahimi.pages.dev",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "authorization, content-type",
        "access-control-max-age": "86400",
        "vary": "Origin"
      }});
    }
    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ ok: true, service: "durood-cloudflare-test",
          database: "connected", productionFirebaseChanged: false, dataMigrationEnabled: false });
      } catch {
        return json({ ok: false, service: "durood-cloudflare-test", database: "not-ready" }, 503);
      }
    }
    if (url.pathname === "/api/personal-wazaif" && (request.method === "GET" || request.method === "POST")) {
      try {
        const identity = await verifyFirebaseIdToken(request);
        if (request.method === "GET") {
          const items = await personalList(env, identity.uid);
          return json({ ok: true, items });
        }
        const payload = await readJson(request);
        if (!payload || typeof payload !== "object" || Array.isArray(payload) || !validTaskId(payload.id)) {
          return json({ error: "Invalid Wazifa payload" }, 400);
        }
        await env.DB.prepare("INSERT OR IGNORE INTO member_wazifa_sequences(member_uid) VALUES (?)").bind(identity.uid).run();
        const exists = await env.DB.prepare(
          "SELECT 1 AS found FROM personal_wazifa_items WHERE member_uid = ? AND wazifa_id = ?"
        ).bind(identity.uid, payload.id).first();
        if (exists) return json({ error: "Wazifa already exists" }, 409);
        const item = { ...payload };
        delete item._revision;
        await env.DB.prepare(
          "INSERT INTO personal_wazifa_items(member_uid, wazifa_id, data_json) VALUES (?, ?, json(?))"
        ).bind(identity.uid, payload.id, JSON.stringify(item)).run();
        return json({ ok: true, item: { ...item, _revision: 1 } }, 201);
      } catch (error) {
        if (error instanceof Response) return error;
        return json({ error: "Personal Wazifa request failed" }, 500);
      }
    }
    if (url.pathname === "/api/personal-wazaif/save" && request.method === "POST") {
      try {
        const identity = await verifyFirebaseIdToken(request);
        const payload = await readJson(request, 16384);
        return json({ ok: true, ...(await savePersonal(env, identity.uid, payload)) });
      } catch (error) {
        if (error instanceof Response) return error;
        return json({ error: "Personal Wazifa save failed" }, 500);
      }
    }
    if (url.pathname === "/api/me" && request.method === "GET") {
      try {
        const identity = await verifyFirebaseIdToken(request);
        return json({ ok: true, identity,
          note: "Firebase Authentication retained; no Firestore data is read or written." });
      } catch (error) {
        if (error instanceof Response) return error;
        return json({ error: "Authentication verification unavailable" }, 503);
      }
    }
    if (url.pathname.startsWith("/api/"))
      return json({ error: "Endpoint not enabled in this test stage" }, 404);
    return new Response("Durood Sharif Global — isolated Cloudflare backend test. Full app not enabled yet.", {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store",
        "x-content-type-options": "nosniff" },
    });
  },
};
