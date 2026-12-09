# Security Specification: Voz & Acento

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections belongs exclusively to `request.auth.uid == userId` with `request.auth.token.email_verified == true`.
2. `userId` in every document payload must strictly match `request.auth.uid` and the `{userId}` path wildcard.
3. Document IDs (`userId`, `lessonId`, `wordId`, `attemptId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. Temporal integrity: `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on updates.
5. `lessonProgress.status` cannot revert from `'completed'` back to `'in_progress'`.
6. `accentAttempts` and `customLessons` are immutable after creation (no client-side updates allowed).
7. Every string field is bounded by `.size()` limits; arrays (`customLessons.items`) are bounded to `<= 8` map items.
8. Listing `/users` at root is forbidden; listing subcollections enforces both `isVerifiedOwner(userId)` and `resource.data.userId == request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Profile Write**: `request.auth == null` writing `/users/u1` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `request.auth.token.email_verified == false` writing `/users/u1` -> `PERMISSION_DENIED`.
3. **Cross-User Profile Hijack**: Authenticated `u2` reading or writing `/users/u1` -> `PERMISSION_DENIED`.
4. **Shadow Ghost Field Injection**: Creating `UserProfile` with extra `isAdmin: true` -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
5. **Owner ID Spoofing**: Creating `LessonProgress` under `/users/u1/lessonProgress/it-day-1` with `userId: "u2"` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating `vocabProgress` with 500-char ID or invalid characters `../admin` -> `PERMISSION_DENIED` (`isValidId`).
7. **Timestamp Forgery**: Creating `AccentAttempt` with client-supplied `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
8. **Immutable Field Mutation**: Updating `UserProfile` attempting to alter `createdAt` or `userId` -> `PERMISSION_DENIED`.
9. **Terminal State Regression**: Updating `LessonProgress` from `status: "completed"` back to `status: "in_progress"` -> `PERMISSION_DENIED`.
10. **Score Range Poisoning**: Submitting `overallScore: 999` or negative `totalXp: -50` -> `PERMISSION_DENIED`.
11. **Unbounded Array Resource Exhaustion**: Creating `CustomLesson` with 50 items or >120-char `title` -> `PERMISSION_DENIED`.
12. **Blanket Collection Scraping**: Listing `/users` or listing `/users/u1/accentAttempts` as `u2` -> `PERMISSION_DENIED`.
