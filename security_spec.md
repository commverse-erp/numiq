# Security Specification — Sales Intelligence Dashboard

## 1. Data Invariants
1. Every document lives under `/users/{userId}` and carries an immutable `ownerId` strictly equal to `{userId}` and `request.auth.uid`.
2. Standard read/write operations require an authenticated user with `request.auth.token.email_verified == true`.
3. Every subcollection document (`months`, `chunks`, `anomalyReviews`, `savedViews`) verifies parent ownership and strict ID format (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
4. `MonthUpload` `monthKey` must match `^[0-9]{4}-[0-9]{2}$`.
5. `TransactionChunk` `rows` array is strictly bounded (`<= 250` items) and validates `kind` in `['sales', 'returns']` and `stage` in `['normalized', 'raw']`.
6. Raw transaction data (`stage == 'raw'`) is stored separately from cleaned/normalized data (`stage == 'normalized'`).
7. Timestamps (`createdAt`, `updatedAt`) strictly match `request.time`.
8. Every `allow update` validates `isValid[Entity](incoming())`, uses `affectedKeys().hasOnly(...)`, and protects immutable fields (`ownerId`, `createdAt`, `monthKey`).
9. Every `allow list` enforces `resource.data.ownerId == request.auth.uid && request.auth.uid == userId`.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read on `/users/uidA/months/2025-04` -> DENIED.
2. Cross-user read by `uidB` on `/users/uidA/months/2025-04` -> DENIED.
3. Unverified email user writing to `/users/uidA` -> DENIED.
4. Identity spoofing: `uidA` creating `/users/uidA/months/2025-04` with `ownerId: "uidB"` -> DENIED.
5. Shadow field injection: adding `isAdmin: true` on `UserProfile` create -> DENIED.
6. ID poisoning: creating `/users/uidA/months/../../bad$id` -> DENIED.
7. Mutating immutable `ownerId` or `createdAt` on `MonthUpload` update -> DENIED.
8. Oversized chunk: creating `TransactionChunk` with `rows.size() == 251` -> DENIED.
9. Client timestamp forgery: setting `createdAt` to a past Date on create -> DENIED.
10. Invalid enum: `AnomalyReview` with `status: "ignored"` -> DENIED.
11. Unbounded list query without matching owner -> DENIED.
12. Invalid `monthKey` format `"April-2025"` on `MonthUpload` -> DENIED.
