# Durood Sharif Global 2.1 — legacy application audit

Audit basis: read-only inspection of the production `main` branch at base commit `88fca10d00a4ff9f035c8c493f6c2192fac6b500`. This document records verified code contracts, not a claim that every one of the repository's 154 files has been exhaustively reviewed. Continue the inventory before implementing feature parity.

## Safety boundary

- Production `main`, the current live app, Firebase Authentication, Firestore documents, and security rules are read-only during this rebuild.
- V2 work stays on `durood-sharif-global-2.0` and under `public/v2/` until feature and compatibility tests pass.
- Keep existing UIDs, member numbers/side serials, aliases, membership dates, and Firestore paths compatible. Do not create test accounts in production.
- Do not migrate, reset, rename, delete, or bulk-write live data.
- W2 is a strict preservation zone: retain every existing control and behavior (top bars, counter, Save, Reset, settings, timing/feedback, history, and data handling). Only presentation/layout may change. No new or removed W2 controls.
- No cutover or production redirect before explicit owner approval. Keep the existing app available for rollback.

## Verified application entry points and modules

| Area | Production source | Verified responsibility |
|---|---|---|
| Public portal | `public/index.html`, `public/app.js` | Login/register UI, session recovery, profile loading, iframe handoff to classic dashboard, fallback Durood counter |
| Classic member application | `public/classic-app.html` | Main authenticated dashboard, member directory/tree, group identity, group ledger/targets, reader bridge, owner tools and feature navigation |
| Wazaif engine | `public/wazaif.js` | Group and personal Wazaif setup, list/reader, daily/fixed plans, count queue, save/history, continuation, pause, share/inbox and W2 |
| Durable count journal | `public/tasbih-durable-sync.js` | Local per-tap immutable journal, local draft/lease, manual/automatic save modes, reconnect/retry and idempotent receipts |
| Offline session | `public/offline-session.js` | Offline task selection, locally queued group/personal counts and prayer-day changes |
| Authentication/profile | `public/member-auth.js`, `public/spark-data.js` | Existing login identity, profile lookup, device session and Spark callable access |
| Wazaif presentation | `public/wazaif.css`, `public/wazaif-rollover.css` | Reader, card, W2 and rollover styling |
| Wazaif support | `public/wazaif-counter.js`, `public/wazifa-sharing.js`, `public/wazifa-pdf.js` | Counter helpers, sharing and PDF output |
| Locale/theme | `public/ui-locale.js`, `public/static-locale.js`, `public/app-theme.js`, `public/theme-contrast.css` | Language and theme behavior |
| Prayer/Qaza | `public/qaza-model.js`, `public/qaza-firebase.js`, `public/prayer-calendar-fix.css`, `public/hijri-session.js` | Prayer records, Qaza model/persistence, calendar and Hijri session helpers |
| Profile/photo/PWA | `public/profile-contacts.js`, `public/pwa.js`, `public/service-worker.js`, `public/manifest.webmanifest` | Contact/profile helpers, install/update behavior and offline shell |
| Community/other feature families | `public/community-pages.js`, `public/royal-catalog.js`, `public/royal-history.js`, `public/royal-showcase.js`, `public/royal-wallet.js` | Community pages and separate Royal catalogue/history/showcase/wallet experiences |

The repository also contains native Android wrapper projects and server-side Firebase Functions. Their behavior and release relationship to the web app remain part of the next audit pass.

## Group system — verified contracts

1. Group identity is computed separately by gender/side. The owner/founding spouse are treated as founders; member positions and group letters are derived from invitation relationships. Group membership and owned-group identity are distinct.
2. A member's group-Wird display is based on direct group members and avoids counting the same person's own recitation twice. Owner totals and member-scoped totals use different verified data paths.
3. Group daily ledgers retain actual dated counts and goals. Extra reading can settle earlier missed targets in order; it must not prepay future targets. Missing/unknown history is not fabricated.
4. Personal group readers, shared group Wazaif, and the dashboard's aggregate targets are separate views of related records; dashboard-only aggregates must not be reused as personal reader totals.
5. The owner can inspect per-member target breakdowns. The view distinguishes unavailable values from confirmed zero, shows effective-dated daily goals and verified membership dates, and avoids inventing a join date.
6. Annual group target periods are Hijri-session based: each period ends on 12 Rabi al-Awwal; the next begins on 13 Rabi al-Awwal. The member's effective annual target begins on the later of the session start and verified membership date. The code explicitly states that unknown membership dates are not guessed.
7. Group settings include active state, title, count-as-Durood behavior and dated/member target configuration. If the group counts as Durood, its reader hands off to the classic Durood reader; otherwise it uses the Wazaif group-reader path.

Relevant production code includes `buildGroupIdentity`, `groupWirdPeople`, `groupWirdText`, `groupMemberDateLedger`, `groupDailyLedger`, `annualTargetPeriod`, `memberSessionPlan`, `aggregateGroupTargets`, `groupDashboardProgress`, and `openMemberDailyTarget` in `public/classic-app.html`, plus group setup/reader/history functions in `public/wazaif.js`.

## Classic dashboard navigation inventory — verified

The authenticated classic dashboard currently exposes these top-level destinations (availability is role/side dependent):

- Dashboard/overview.
- Tasbih and Wazaif landing/reader.
- Wazaif activity log.
- Prayer/namaz.
- Member tree and branch navigation.
- Profile/settings.
- Member groups and rankings.
- Messages.
- Owner-only registered-user directory and member profile management.
- Groups and group settings.
- About/founder information and the owner recovery-notice surface are also rendered through dashboard routes/components.

The owner can switch the visible community side; female-side navigation intentionally omits the personal tabs listed by the current code. This is a behavior constraint, not just a visual menu choice. The V2 screen inventory must retain role/side visibility and route behavior.

## W2 — preservation contract

- W2 is identified by permanent `wNumber`/serial metadata and the existing fixed-layout version marker, not only by a display title.
- Its current fixed-plan calculation includes original period dates, elapsed/remaining days, total goal, lifetime total, daily target, continuation state, remaining count, progress, and estimated completion date.
- The reader and dashboard have different W2 summary markup to avoid duplicate totals/progress.
- Existing tap feedback, immersive/fullscreen behavior, timer/pace, Save queue, manual corrections/history, reset and settings must be traced through the complete reader event handlers before integration.
- The V2 implementation must reuse or port the verified existing W2 behavior without changing its semantics. A visual mock is not a functional W2 implementation.

### W2 reader interaction inventory — traced from production handlers

The existing reader markup and delegated click handler confirm these controls/behaviors are already part of the W2 experience and must not be simplified away:

- Reader back/navigation and the Arabic passage/instructions/purpose content.
- W2 fixed-plan summary: total days, elapsed days, remaining days, start/end/estimated dates, daily target, total goal, remaining goal, lifetime read total and progress.
- Existing three progress bars/group, reader timer and pace calculations, count dial, queued unsaved count and explicit Save button.
- Tap throttling/sequence guard, local durable queue, selected-day rules, date rollover and restoration of a locally saved draft.
- Existing history display and the existing manual history correction flow (with its current safeguards).
- Existing sound on/off and sound-level controls; vibration on/off and vibration-strength controls.
- Existing immersive/fullscreen toggle, including Android WebView bridge and browser fallback.
- Existing Arabic ticker pause/speed/font controls and Arabic passage scrolling controls where rendered by the reader.
- Existing status/feedback updates and pending-save disabling/enabling.

This is a code-path inventory, not authorization to change or add any of these controls. The V2 presentation must map each current control to its existing handler/behavior; no control should be hidden or dropped just to simplify the new screen.

### Group and personal Wazaif record paths — verified from source

- Group settings document: `wazaifSettings/group`.
- Group aggregate/statistics: `wazaifGroupStats/main`, its `years/{year}` document and `days` subcollection.
- Personal Wazaif items: `memberWazaif/{uid}/items`.
- Shared/inbox Wazaif: inbox collection queried for the authenticated member (full schema and write path still to be mapped).
- Group reader durable task IDs: `_group_` for Wazaif group counts; `_durood_` for the Durood group reader.
- Personal reader durable task ID: the existing personal Wazifa document ID.
- Local draft key pattern: `durood-wazifa-draft-v2-{uid}-{taskId}`.

The group settings and member/day/year aggregates are distinct from personal Wazaif item documents. Preserve this separation and the current group `countAsDurood` routing behavior.

## Offline and Firestore behavior — verified contracts

- `createDurableTasbihSync` journals each accepted tap locally before updating the UI. Immutable operation IDs and Firebase receipts protect against duplicate delivery.
- The journal supports local-only/offline operation, explicit Save/manual-only operation, reconnect recovery, retry/backoff, and account-scoped records. Do not replace this with a Firestore write per tap.
- Session changes must invalidate old in-flight work and stop all subscriptions.
- Existing code uses both one-time reads and real-time listeners. V2 must give every listener one lifecycle owner and unsubscribe it on account/side/feature exit. Static/reference data and historical pages should be fetched on demand where that preserves existing behavior.
- A zero-read goal is not realistic. Establish measured read/listener budgets without silently hiding records or imposing arbitrary caps.

## Existing regression coverage found

- `tests/founder-group-code.test.cjs`: group identity, invitation positions, direct group membership, tree visibility and privacy scope.
- `tests/group-daily-ledger.test.cjs`: backward-only settlement, missed targets, historical goals and group history presentation.
- `tests/group-side-rollup.test.mjs`: side-separated rollups and legacy/inconsistent date safeguards.
- `tests/wazaif-five-row.test.cjs`: Wazaif reader figures, time/pace and five-row layout contracts.
- `tests/wazaif-regressions.test.mjs`, `tests/wazaif-rules.cjs`: Wazaif plan/date/count regressions and rules contracts.
- `tests/tasbih-durable-sync.test.cjs`: durable journal and sync behavior.
- `tests/prayer-regressions.test.mjs`, `tests/ui-interaction.test.cjs`, `tests/ui-locale.test.cjs`: prayer, interaction and localization regression coverage.

## CI finding and repair

The V2 pull-request validation run failed in `tests/wazaif-five-row.test.cjs`: its isolated VM slice called the production `isWazifaTwo` helper without loading that helper into the test context. The production helper exists earlier in `public/wazaif.js`. The V2 branch now loads that exact helper into the test sandbox before evaluating the isolated slice. This is a test-harness repair only; it does not change production W2 behavior.

## Remaining audit work before feature implementation/design lock

- Trace every W2 reader action end-to-end: tap queue, Save acknowledgement, reset confirmation/semantics, timer, sound/haptics, fullscreen, settings, date/history editing and recovery.
- Map all group configuration fields, Firestore collection/document paths, security-rule predicates and callable-function boundaries.
- Trace group member date/target creation, edits, leave/disabled states, yearly rollover, 12 Rabi al-Awwal boundary/timezone handling and legacy records.
- Inventory every classic-app screen/action and all remaining feature families (Qaza/prayer, profile/photos, achievements, Royal modules, community/messages, owner setup/recovery, locale/themes and PWA updates).
- Review all imports and module loading order; record exact schema/version assumptions.
- Run all existing regression tests on the V2 branch, add behavior-parity tests before wiring the new UI.
- Only after the above is complete, finalize the new navigation and visual system against the verified screen/function inventory.

## Current status

- This audit file is an initial verified inventory, not final sign-off.
- The current V2 URL remains a static design preview, not a live account-connected application.
- The old app and live Firebase data have not been changed by this audit.
