# Cloudflare migration — Firestore inventory (preliminary)

Status: source-code inventory only. No production data was read, exported, copied, or modified.

## Safety boundary
- Firebase Hosting, Firebase Authentication, Firestore, Storage, and production rules remain the live system.
- The Cloudflare test branch is isolated. It must not be merged into `main` or deployed against production data as part of this audit.
- Existing Firebase Authentication is the proposed identity provider during the first migration stage. Passwords/password hashes are not to be exported. A verified Firebase ID token identifies the existing UID; it does not by itself reproduce Firestore profile/role permissions.
- No generic client-controlled collection/document proxy is acceptable. Every Worker route must be collection-specific, validate the caller UID and role server-side, and enforce the equivalent of the current Firestore Rules.

## Source inventory snapshot
Inspected `main` source files and Firestore rules:
- `firestore.rules`: 136,709 characters and 64 `match` blocks. Many blocks are nested/subcollection rules and several repeated roots are intentional; this is not a count of 64 independent collections.
- `public/classic-app.html`: approximately 595 KB; 26 `onSnapshot` call sites, 34 direct getDoc/getDocs/onSnapshot call sites, and 10 write/transaction call sites detected by source scan.
- `public/wazaif.js`: approximately 218 KB; 7 listener call sites, 7 read call sites, 10 write/transaction call sites.
- `public/member-auth.js`: member login/session/presence and profile interactions; one listener and multiple reads/writes.
- `public/spark-data.js`: registration, invitation codes, username aliases, member profiles, group/community data, stats and personal data paths.
- `public/wazaif-counter.js`: transactional personal/group recitation accounting, daily/year rollups, sync receipts and rate accounting.
- `public/tasbih-durable-sync.js` and `public/offline-session.js`: offline journal/cache and deferred synchronization behavior. Their browser-local persistence and reconciliation semantics must be preserved, not replaced by a simple API write.
- `public/royal-wallet.js` and `public/royal-history.js`: wallet, inventory, rewards, marketplace, achievements and history paths; these are separate high-risk transactional domains.

The static scan is a first-pass source inventory, not a runtime trace. Listener counts are syntactic call-site counts, not proof of how many listeners are active at runtime.

## Firestore path families observed
Core identity/access: `members`, `system`, `usernames`, `invitations`, `activeLogins`, `memberPresence`, `memberLastLogins`, `memberRecoveryRequests`, `genderMembers`, `ownerProfiles`.

Personal/private and member-facing data: `memberPrivate` (including nested prayer/reading data), `memberContacts`, `memberPhotos`, `memberSessions`, `memberCounts`, `publicStats`, `genderStats`, `globalClock`.

Wazaif and group activity: `memberWazaif` (including nested items and sync receipts), `wazaifSettings`, `wazaifGroupStats` (days, members, years), `wazifaInbox`, `wazifaPdfPrivate`, `wazifaPdfGroup`, `groupChats`, `familyDailyReaders`, `familyReaderPresence`, `dashboardAggregates`, `appSettings`.

Royal economy and rewards: `royalPrices`, `royalMarketListings`, `royalMarketSales`, `royalInventory`, `royalProfiles`, `royalSettings`, `royalGroupRates`, `royalGifts`, `royalGenerationCredits`, `royalMemberRewards`, `royalManualGroupCredits`, `royalAchievementPeriods`, `royalAchievementEntitlements`, `royalAchievementClaims`, `royalWallets`, plus nested `days`.

## Migration requirements before implementing data endpoints
1. Build a complete path-by-path matrix from all source modules and all 64 rules: operation (get/list/query/listen/create/update/delete/transaction), caller role, ownership rule, gender/active-member rule, field validation, query limits, and transaction coupling.
2. Preserve Firebase UID as the immutable identity key. Keep current Firebase Auth for sign-in initially; Worker verifies ID tokens and loads the matching member record/permissions from the isolated test database only after a controlled synthetic fixture import.
3. Model nested subcollections and transaction invariants explicitly. Do not flatten or loosely copy paths where atomic operations currently protect counters, wallet balances, receipts, or marketplace state.
4. Reproduce listener behavior with scoped polling/SSE/WebSocket or another measured approach only after defining freshness and read-cost targets. Never replace all snapshots with aggressive polling.
5. Preserve offline journals, idempotency receipts, conflict handling, and replay ordering. Test duplicate replay, interrupted sync, offline sign-out/sign-in, and multi-device reconciliation.
6. Keep W2 behavior unchanged: same controls, actions, Save/Reset/settings/history/timer/sound/vibration and offline sync semantics. Any future visual-only redesign must be isolated from behavior.
7. Use synthetic test accounts/data first. Compare counts and canonical record hashes before any separately approved production export. No production migration or cutover without explicit owner approval.

## Current Cloudflare test scaffold
The branch currently contains only the Worker health route and Firebase ID-token verification route. All data routes intentionally fail closed. D1 has only an empty initial schema and no production data. An isolated D1 database has been provisioned and its ID is configured in wrangler.toml.
The initial schema migration is present but must still be applied. The Worker and
full browser application have not been deployed, so there is no live test URL yet.

## CI status observed for PR #111
- Cloudflare test backend checks: success.
- Existing application verification workflow: failure in the existing application-contract check (`isWazifaTwo is not defined`). This must be investigated separately; a passing Worker scaffold test does not mean the existing app or migration is complete.
