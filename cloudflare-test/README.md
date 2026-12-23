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

1. The isolated D1 database has already been created:
   - Name: durood-sharif-cloudflare-test
   - ID: 9281c1ef-3860-417d-b229-b87c69290ff3
2. Its ID is configured in wrangler.toml.
3. Apply the migrations from this directory with Wrangler.
4. Deploy this Worker as a separate test service.
5. Check GET /api/health.
6. After sign-in with the existing Firebase Auth client, request GET /api/me
   with Authorization: Bearer followed by the Firebase ID token.

Deployment is not yet complete, so there is no verified test URL. The current
worker is API-only and does not host the full browser application.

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

## Personal Wazifa D1 foundation (migration 0002)

Migration `0002_personal_wazifa.sql` adds isolated tables for:
- `member_wazifa_sequences`: per-member monotonic sequence counter.
- `personal_wazifa_items`: member-owned Wazifa JSON documents, keyed by member UID and Wazifa ID.
- `personal_wazifa_sync_receipts`: immutable idempotency receipts, unique per member UID and 32-character lowercase hexadecimal sync ID.

The schema enforces member/Wazifa ID bounds, JSON validity, nonzero amount bounds,
receipt uniqueness, and foreign-key ownership. It is only a storage foundation:
there is no public save/read endpoint yet. A future transaction must compare a
replayed receipt's Wazifa ID, day, amount and delta before returning its stored
result; a mismatch must be rejected. Synthetic fixtures only.

The CI migration check applies every SQL migration in filename order and checks
the expected tables, foreign keys and duplicate-receipt rejection.
