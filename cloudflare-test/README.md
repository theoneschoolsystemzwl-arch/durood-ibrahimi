# Durood Sharif Global — isolated Cloudflare test

## Safety boundary

- This is a separate Cloudflare test backend.
- The production Firebase app, Firebase Authentication users, Firestore records,
  Firestore rules, production hosting and production branches are not changed.
- No production data is copied by these files.
- The Worker exposes only a health check and Firebase ID-token verification.
- Member, group, W2, history, profile, photo, recovery, wallet, Qaza, sharing and
  other application data routes are not implemented yet.
- Do not point the live application at this Worker.

## Authentication strategy

Keep the existing Firebase Authentication project and existing UIDs. A signed-in
client sends its Firebase ID token as a Bearer token. The Worker verifies the RS256
signature using Google's published Secure Token JWKs and checks issuer, audience,
expiry, issue time and authentication time.

This avoids moving password hashes or asking users to create replacement accounts.
Firestore profile/session rules still need to be ported before the complete login
workflow can be considered migrated.

## D1 setup

1. Create a NEW D1 database named durood-cloudflare-test.
2. Put its database ID into wrangler.toml.
3. From this directory, apply the migrations with Wrangler.
4. Deploy this Worker as a separate test service.
5. Check GET /api/health.
6. After sign-in with the existing Firebase Auth client, request GET /api/me
   with Authorization: Bearer followed by the Firebase ID token.

Never put an API token, service-account key, password, or production secret in Git.

## Not yet implemented

The existing Firebase application has multiple direct Firestore consumers and
many security-rule paths. A full migration requires a collection-by-collection
access matrix and parity tests before enabling reads or writes. The W2 counter
and its durable offline journal are strict preservation areas: do not change
their controls, save workflow, IDs, retry behavior, or data semantics.

Before importing real records, verify Firebase UID to profile ownership mapping,
owner/member/admin permissions, document-path and query compatibility, idempotent
write/delete semantics, offline replay and conflict handling, group aggregates,
historic target settlement, W2 regression tests, export, rollback and reconciliation.

Only synthetic test records may be used until these checks pass.
