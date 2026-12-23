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
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ ok: true, service: "durood-cloudflare-test",
          database: "connected", productionFirebaseChanged: false, dataMigrationEnabled: false });
      } catch {
        return json({ ok: false, service: "durood-cloudflare-test", database: "not-ready" }, 503);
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
