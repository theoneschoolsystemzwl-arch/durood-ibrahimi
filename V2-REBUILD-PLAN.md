# Durood Sharif Global 2.0 — rebuild plan

## Safety contract
- The existing production app remains unchanged and available throughout development.
- V2 is developed on the isolated branch `durood-sharif-global-2.0` and under `public/v2/`.
- V2 initially connects to the same Firebase project only after the authentication and data-access audit is complete.
- Existing Firebase Authentication UIDs, login aliases/passwords, member serials, and Firestore document paths are immutable compatibility requirements.
- No production document is copied, renamed, deleted, reset, or migrated during development.
- V2 must be tested with designated test accounts and read-only inspection before any write-path testing.
- Migration is a later, explicit phase; prefer in-place compatibility over moving documents. A cutover must have backup, reconciliation, rollback, and user approval.

## Architecture direction
- Small feature modules with explicit lifecycle ownership.
- One authenticated session controller; account changes invalidate all in-flight reads and subscriptions.
- A centralized Firestore data layer; UI modules do not create ad-hoc listeners.
- One-time server reads for static/reference data; real-time listeners only for data that truly needs live updates.
- Lazy loading for tabs and historical pages; pagination for unbounded lists.
- No arbitrary limits that hide records. Query limits must be paired with visible pagination or a documented bounded dataset.
- No persistent Firestore cache until cross-account privacy and logout clearing have been proven on shared devices.
- Counter taps are journaled locally and synced idempotently in batches/transactions; no Firestore write per tap.
- Every listener has one owner, an unsubscribe handle, and deterministic cleanup.
- Performance budgets are measured using Firestore usage/diagnostics; zero reads is not a realistic target.

## Compatibility inventory to complete
- Authentication, profile/roles, invitations, device sessions and owner controls.
- Durood counter, offline journal, manual save/reconnect and history.
- Personal fixed/daily/open Wazaif, W2, goals, schedules, pauses, sharing and PDFs.
- Shared group Wazifa, member/day/year statistics and reader views.
- Prayer/Qaza records and calendar.
- Royal wallet, achievements, claims, shop, inventory, market and certificates.
- Notifications, language/localization, themes, profile/photos and PWA/mobile behavior.

## Delivery gates
1. Read-only audit of current schemas, security rules, feature entry points and tests.
2. V2 shell and isolated test route.
3. Auth compatibility tests proving existing UID/profile resolution without creating accounts.
4. Feature-by-feature implementation with regression tests and read/write/listener budgets.
5. Test deployment separate from production.
6. Owner testing and explicit acceptance.
7. Backup + data reconciliation + approved cutover plan.
8. Keep old app available as rollback until V2 has passed the agreed live observation period.

## Current status
- GitHub repository access: confirmed for reading and creating an isolated branch.
- Isolated branch: created from `main`.
- Firebase client configuration in the repository points to project `durood-e-ibrahimi-global-c74e0`.
- Firebase administrative access from this session: not established. Repository workflow files show a deployment path, but that does not prove this session can deploy or inspect live Firestore data.
- Production: untouched.
- V2 implementation: initial shell only; no authentication or Firestore reads/writes yet.
