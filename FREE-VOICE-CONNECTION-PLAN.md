# Zero-billing voice-count integration — implementation notes (draft)

## Binding constraint
The owner requires **zero paid tiers, zero billing accounts, and no card-based upgrades**. Keep Firebase on Spark. Do not deploy Firebase Cloud Functions, enable Blaze, connect a billing account, or migrate existing member counters. Keep all existing counts intact.

## Scope
All men and women, current and future members, each with their own ChatGPT account/phone if their ChatGPT plan supports the plugin. Every member may add/correct **only their own** counts. The real owner (authenticated Firebase UID + trusted server role, never a client-provided M1/DI-1 string) may adjust others' counts. Any owner-initiated change creates a permanent audit entry and in-app notification for the target member. Duplicate requests must be idempotent using a unique receipt per request.

## Technical observations
Existing Spark-compatible **web client transactions** save personal Wazaif at memberWazaif/{uid}/items/{id} and group counts at wazaifGroupStats/main, /members/{uid}, /days/{day} and /years/{year}. Group Durood updates also affect memberCounts, genderStats, publicStats and reader documents. **Do not** update any one of these in isolation or alter historic records. The existing public/wazaif-counter.js and public/spark-data.js are the ledger reference implementations. Owner membership must be resolved from members/{uid}, not claimed by a spoken member serial. Personal task number is UI order, not a Firestore task document ID; resolve order against the authenticated member's real items.

## Proposed free architecture (NOT YET DEPLOYED)
1. Free in-app voice mode using browser speech recognition where available, plus typed fallback. The command parser in public/voice-command-parser.mjs is pure and has no data-write capability.
2. Optionally use a Cloudflare Worker **Free** remote HTTPS endpoint as a gateway. Never put Firebase Admin service-account credentials in the browser, GitHub repo, or ChatGPT prompts. Check Cloudflare Free quotas and runtime fit before deployment.
3. Authenticated user-specific OAuth (with refresh/revoke where applicable) is required before exposing protected count tools to ChatGPT. The worker must validate every token, membership, permissions and request id. The MCP interface cannot safely accept an anonymous number or shared owner password.
4. Read the real ledger, perform authorized atomic updates, write audit receipts and notifications. Existing offline behavior and single-device login restrictions must be respected, or explicitly redesigned and tested.
5. Validate self vs owner, male vs female, account revocation, repeated commands, quota exhaustion, date boundaries, notifications, transaction retries, and no cross-gender visibility; do not publish or use real counters for tests.

## ChatGPT availability limitation
Per OpenAI Help Center (Dec 2026), custom MCP creation/connection is explicitly supported for eligible Business/Enterprise/Edu users **on web**, with availability and workspace rules; other personal/Free accounts and mobile cannot be assumed to connect custom apps. The in-app microphone/typed command path is the no-extra-subscription fallback for **all** members. Do not claim universal ChatGPT integration until a connection has been tested on each intended tier/device.

## Status
Only the parser and automated unit tests on this **feature branch** are prepared. No Firebase member counters, security rules, deployment or billing configuration have been changed. Full server-side OAuth, idempotent transactions, notifications and ChatGPT connection are **not implemented**.
