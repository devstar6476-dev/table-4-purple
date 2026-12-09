# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Dossier Ownership**: Every document in `/dossiers/{dossierId}` must have `ownerId == request.auth.uid`, an `isValidId(dossierId)` document ID, and verified email authentication (`request.auth.token.email_verified == true`) on writes.
2. **Search Guide Ownership**: Every document in `/guides/{guideId}` must have `ownerId == request.auth.uid`, an `isValidId(guideId)` document ID, and verified email authentication on writes.
3. **Immutable Audit Fields**: `ownerId` and `createdAt` cannot change after creation; `createdAt` and `updatedAt` must strictly equal `request.time`.
4. **Terminal Status Locking**: Once a dossier's `status` transitions to `'archived'`, further client updates are blocked (must delete or create a new dossier).
5. **Bounded Types & Sizes**: All strings enforce `.size()` bounds matching `firebase-blueprint.json`; `sourceUrls` and `focusAreas` arrays are strictly capped at `<= 8` elements with first-element string checks when non-empty.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated read or list on `/dossiers` or `/guides`.
2. Creating a dossier with `ownerId` set to another user's UID (Identity Spoofing).
3. Creating a dossier with an unverified email token (`email_verified: false`).
4. Creating a dossier with a shadow field (`isVerifiedAdmin: true`) via missing `hasOnly` check.
5. Creating a dossier with an oversized `dossierId` (> 128 chars or invalid characters like `../`).
6. Creating a dossier with a forged client-supplied `createdAt` timestamp not equal to `request.time`.
7. Listing `/dossiers` without scoping `where('ownerId', '==', auth.uid)` (Query Trust Test).
8. Reading another user's dossier via `get(/dossiers/{otherId})`.
9. Updating an `'archived'` dossier to change its `title` or reactivate it (Terminal State Bypass).
10. Updating a dossier to mutate `ownerId` or `createdAt` (Immortal Field Violation).
11. Updating a dossier with `abstract` exceeding 4,000 characters or `title` set to a boolean (Value Poisoning).
12. Creating a guide with `focusAreas` containing 25 elements (> 8 array bound) or `minYear` as a string.
