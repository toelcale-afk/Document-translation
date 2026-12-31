# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `handouts`, `handouts/{handoutId}/revisions`, and `personalVoices` has an immutable `ownerId` matching `request.auth.uid`. Non-owners can never `get`, `list`, `create`, `update`, or `delete` another user's records.
2. **Verified Email Gate**: All mutating operations (`create`, `update`, `delete`) require `request.auth != null && request.auth.token.email_verified == true`.
3. **Master Gate Relational Sync**: A revision under `handouts/{handoutId}/revisions/{revisionId}` can only be read, created, or deleted if the parent `handouts/{handoutId}` document exists and its `ownerId == request.auth.uid`.
4. **Immutability & Temporal Integrity**: `ownerId` and `createdAt` are immutable after creation; `createdAt` must equal `request.time` on `create`, and `updatedAt` must equal `request.time` on `create` and `update`. Revisions are immutable (`allow update: if false`).
5. **Bounded Payloads & Strict Allowlists**: Every document ID matches `^[a-zA-Z0-9_-]+$` (<= 128 chars), every string enforces `.size()`, every list enforces `.size()` and first-element type checks, and every write enforces exact key allowlists (`hasAll`/`hasOnly` on create, `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Create**: `POST /handouts/h1` with `ownerId: "victim_uid"` while signed in as `"attacker_uid"`.
2. **Ghost / Shadow Field Injection**: `POST /handouts/h1` containing all valid fields plus `"isAdmin": true`.
3. **Unverified Email Write**: `POST /handouts/h1` with `request.auth.token.email_verified == false`.
4. **Cross-User Read (`get`)**: `GET /handouts/victim_doc` signed in as `"attacker_uid"`.
5. **Unscoped Collection Scraping (`list`)**: `LIST /handouts` without filtering `where("ownerId", "==", request.auth.uid)`.
6. **ID Poisoning**: `POST /handouts/../../../evil!id` or a 200-char document ID.
7. **Owner Reassignment on Update**: `PATCH /handouts/h1` modifying `ownerId` to another UID.
8. **Immutable Timestamp Tampering**: `PATCH /handouts/h1` modifying `createdAt` or setting `updatedAt` to a spoofed client timestamp != `request.time`.
9. **Value Poisoning on Update**: `PATCH /handouts/h1` setting `title` to a number `12345` or a 10,000-character string.
10. **Array Exhaustion**: `POST /handouts/h1` with `pages` array containing 51+ elements or non-string first element.
11. **Orphaned Revision Creation**: `POST /handouts/nonexistent_parent/revisions/rev1` or under another user's handout ID.
12. **Revision Mutation**: `PATCH /handouts/h1/revisions/rev1` attempting to alter historical revision `pages`.
