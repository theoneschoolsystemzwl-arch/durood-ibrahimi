# W2 preservation boundary and first Cloudflare API contract

Status: design/inventory only. No production data was read, exported, copied, or modified. No app behavior or W2 controls were changed.

## Non-negotiable W2 boundary

W2 means the member's personal fixed Wazifa with `wNumber === 2` / the existing version-2 fixed layout. It is a preservation zone. The Cloudflare migration must not add, remove, rename, reorder, or change any W2 control, action, workflow, validation, counter behavior, Save/Reset behavior, history, timer, sound, vibration, offline journal, or sync behavior. A migration adapter may change only the transport behind the existing calls after parity tests prove the same externally observable behavior.

The existing source also applies `fixedLayoutVersion: 2` to qualifying fixed Wazaif. Do not infer W2 from a display title or Arabic text; use the permanent `wNumber` identity and existing app logic.

## Observed personal Wazifa storage and accounting

Source inspected on `main`: `public/wazaif.js`, `public/wazaif-counter.js`, `public/tasbih-durable-sync.js`, and relevant sections of `firestore.rules`.

| Firestore path | Current purpose / operations observed | Required Cloudflare parity |
|---|---|---|
| `memberWazaif/{uid}/items/{wazifaId}` | Private Wazifa definition and mutable totals; own-member get/list (list capped at 100); create/update/delete rules are heavily validated. Personal counter Save updates total, latest-day summary and dailyLedger atomically. | Caller UID must equal path UID. Enforce current membership and exact field/identity validation. Preserve transaction semantics and the 3,660-day ledger ceiling. Never expose another member's personal item. |
| `memberWazaif/{uid}/syncReceipts/{receiptId}` | Immutable exactly-once save receipts; receipt ID is 32 lowercase hex; own-member get/list (list capped at 100); create only; no update/delete. | Atomic unique receipt insertion and counter mutation in one D1 transaction. A replay with identical payload returns duplicate success; same ID with different task/day/delta must reject. No update/delete API. |
| `memberWazaif/{uid}/meta/sequence` | Personal Wazifa serial allocation metadata; create/update tied to allocation rules. | Do not allow client-selected serial reuse. Implement the sequence and item creation as one transaction only after full rule matrix is translated. |
| `wazaifSettings/group` | Shared group configuration; current members can get; owner-only validated create/update; delete denied. | Member role must be loaded from isolated D1 member fixture, not trusted from token claims or request body. Owner-only writes; member read only. |
| `wazaifGroupStats/main`, `.../years/{year}`, `.../members/{uid}`, `.../members/{uid}/days/{day}`, `.../days/{day}` | Shared group aggregates and dated per-member rollups. Personal Wazifa counting is separate from group counting. | Keep atomic aggregate updates, date validation, per-member ownership, and exact separation of personal vs group totals. Do not expose broad list endpoints. |
| `royalGroupRates/G1` | Read inside group-count transaction to calculate only new saved increment earnings. | If this dependent domain is not migrated, disable the dependent group transaction rather than approximating or silently omitting its invariant. |

## Personal counter transaction invariants

Observed in `recordPersonalWazifa`:

- Signed-in Firebase UID is the identity; request path must be scoped to that UID.
- Wazifa ID format is 10–30 ASCII letters/digits.
- Amount is a non-zero safe integer from -1,000 to 1,000. Negative corrections are manual-only.
- Day must be a valid past-or-current local reading day and within the Wazifa's active/continuation periods; paused dates are rejected.
- Duration is 0–86,400,000 ms. Intervals are non-negative and cannot exceed positive amount.
- A sync receipt ID, when present, is 32 lowercase hexadecimal characters. It is checked before mutation.
- Existing receipt must match task ID, day, absolute amount, and signed delta; otherwise reject.
- Counter total and per-day count must remain non-negative safe integers.
- Daily ledger stores count, durationMs, intervals, tasbihCount, and manualCount; corrections reduce manual first, then legacy unclassified, then Tasbih counts. Do not change this order.
- Daily ledger is capped at 3,660 keys.
- Latest-day summary must not rewind when an earlier date is corrected.
- Receipt and counter update are one atomic operation.

These rules are not an invitation to implement a generic document CRUD route. They define a future narrow endpoint such as `POST /api/wazaif/personal/save`, with a strict schema and one D1 transaction. That endpoint must not be enabled until membership/profile authorization, Wazifa definition validation, and all dependent invariants have been translated and tested.

## Offline journal parity

`public/tasbih-durable-sync.js` persists each accepted tap as an immutable local journal record before the UI increments. Stable 128-bit hex operation IDs prevent duplicate sync. It preserves journal records across failures, sorts replay by createdAt then ID, and uses Web Locks where available to coordinate drafts. Cloudflare transport must accept the same stable operation ID and provide exactly-once receipt behavior. Never clear a local journal record until the server confirms the matching operation. Preserve current offline sign-in restrictions and UID binding.

## Test plan required before W2 transport switch

1. Synthetic member fixture only; no production account/data.
2. Same W2 task definition and same inputs run against the existing Firebase reference path and isolated D1 implementation.
3. Compare before/after totals, dailyLedger, latest-day summary, receipt contents, and returned duplicate result.
4. Replay the same operation twice; verify exactly one count increment.
5. Reuse an operation ID with a changed task/day/amount; verify rejection and no mutation.
6. Test negative manual correction, paused date, out-of-range date, invalid duration/intervals, and 3,660-day cap.
7. Simulate network interruption before and after server commit; verify local journal replay is safe and never loses a tap.
8. Multi-tab / Web Lock and two-device reconciliation tests.
9. Confirm W2 controls, layout, text, order, and interactions are unchanged.
10. Keep Firebase as the live reference until owner approval after full parity evidence. No production cutover in this phase.

## Explicitly not implemented

- No W2 save/read API is enabled.
- No production Firestore data has been copied.
- No Firebase Auth or Firestore production configuration/rules have been changed.
- No Cloudflare Worker or Pages deployment has occurred.
- No new live test URL exists.
