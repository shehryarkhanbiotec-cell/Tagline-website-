# Tagline Security Specification (Phase 0 TDD)

## 1. Data Invariants
- **PII Isolation**: User records in `/users/{userId}` contain `email` and `role` and are strictly readable only by `userId == request.auth.uid` or an `ADMIN`.
- **No Self-Assigned Admin**: Users may create `/users/{userId}` only with `role == 'VIEWER'`, and may only upgrade `role` from `'VIEWER'` to `'CREATOR'` when a matching `/creators/{userId}` document exists (`existsAfter`).
- **Creator Gate**: A video in `/videos/{videoId}` cannot be created unless `/creators/{request.auth.uid}` exists and `incoming().creatorId == request.auth.uid` with `status == 'PENDING'`.
- **Public Catalog Isolation**: Unauthenticated or non-admin list queries on `/videos` only return documents where `resource.data.status == 'APPROVED'`, or documents owned by `request.auth.uid`.
- **Moderation Authority**: Only verified admins (`isAdmin()`) can transition `videos.status` to `APPROVED` or `REJECTED` and write immutable audit entries to `/admin_actions/{actionId}`.
- **Master Gate on Renditions**: Subcollection `/videos/{videoId}/files/{fileId}` enforces parent video existence (`get()`) and owner/admin write checks, and inherits visibility from the parent video's approval status.
- **Atomic Video Likes**: Users may only create/delete `/videos/{videoId}/likes/{uid}` where `uid == request.auth.uid` on `APPROVED` videos and must atomically update `videos/{videoId}.likeCount` by exactly `+1` or `-1`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation on User Create**: `POST /users/{uid}` with `{ role: 'ADMIN', ... }`.
2. **Role Tampering on User Update**: `PATCH /users/{uid}` changing `role` to `'ADMIN'` or updating `email`.
3. **Cross-User PII Read**: Non-admin user reading `/users/{otherUid}` (`get` or `list`).
4. **Shadow Field Injection**: Creating `/creators/{uid}` with extra key `{ verifiedBadge: true }`.
5. **Creator Spoofing**: Creating `/creators/{otherUid}` while signed in as `uid`.
6. **Orphan Video Creation**: Creating `/videos/{vid}` before registering a `/creators/{uid}` profile.
7. **Auto-Approval Bypass**: Creator creating `/videos/{vid}` with `status: 'APPROVED'`.
8. **Creator Self-Approval Update**: Creator updating `/videos/{vid}` with `status: 'APPROVED'`.
9. **Unapproved Video Scraping**: Anonymous or non-owner `list` query on `/videos` where `status == 'PENDING'`.
10. **Immortal Timestamp Tampering**: Updating `/videos/{vid}` while altering `createdAt` or `creatorId`.
11. **Oversized String DoS**: Writing a `title` > 140 chars or document ID > 128 chars (`isValidId` violation).
12. **Admin Action Forgery / Deletion**: Non-admin writing to `/admin_actions/{id}`, or anyone deleting/updating an existing `/admin_actions/{id}`.
