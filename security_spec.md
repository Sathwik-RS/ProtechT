# ProTechT Security Specification (Phase 1 Foundation)

## 1. Core Data Invariants
1. **Zero-Trust Default Deny**: Every unmatched path is denied read and write.
2. **No Self-Signup**: A verified Firebase Auth user without an active `users/{uid}` document cannot read or write any private collection, regardless of sign-in method (Google or Email/Password).
3. **Email Verification Required**: Every identity/email-based check enforces `request.auth.token.email_verified == true`.
4. **Immediate Deactivation Gate**: Active-user access checks verify `users/{uid}.isActive == true`. Setting `isActive: false` cuts off Firestore access synchronously.
5. **Immutable Audit Trail**: `auditLogs` can never be updated or deleted from client SDKs.
6. **Draft / Public Isolation**: Unpublished Mission, Vision, About, and Legal drafts live exclusively in `contentDrafts` (Super Admin only). Only explicitly published documents live in `websiteContent` (`isPublished == true`).
7. **Invitation-Bound Onboarding**: Non-bootstrap users can only create their own `users/{uid}` record with `systemRole == 'member'` when atomically consuming a valid, pending, unexpired `invitations/{inviteId}` record matching their verified email.
8. **Server Timestamps & Strict Keys**: Every `create` enforces `hasAll` + `hasOnly` and `createdAt == request.time`; every `update` uses action-based `affectedKeys().hasOnly(...)` and `updatedAt == request.time`.
9. **Division-Scoped Work**: Division admins and project managers can read project and task records in their assigned division. Employees can read projects assigned to their team or shared to their division, and can update only their assigned task status and deliverables.
10. **Project Assignment Integrity**: A project's manager must be an active division admin or project manager in the project's division. Tasks must reference that project and assign a project manager or team member from its assignment.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Signup Escalation**: Uninvited verified user sends `PUT /users/{uid}` with `systemRole: "super_admin", isActive: true`. Expected: `PERMISSION_DENIED`.
2. **Unverified Bootstrap Spoof**: Account with `email: "rssathwik5@gmail.com"` and `email_verified: false` tries to create `users/{uid}` or read `auditLogs`. Expected: `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Employee updates own `users/{uid}` with `displayName: "Jane", isActive: true, systemRole: "super_admin"`. Expected: `PERMISSION_DENIED`.
4. **Deactivated User Access**: User with `users/{uid}.isActive == false` tries to read `projects`, `invitations`, or `users/{uid}` updates. Expected: `PERMISSION_DENIED`.
5. **Public Draft Leak**: Logged-out visitor requests `GET /contentDrafts/mission` or `LIST /contentDrafts`. Expected: `PERMISSION_DENIED`.
6. **PII Harvesting**: Authenticated employee requests `LIST /users` or `GET /users/{otherUid}`. Expected: `PERMISSION_DENIED`.
7. **Audit Log Tampering**: Super Admin or employee sends `UPDATE` or `DELETE /auditLogs/{logId}`. Expected: `PERMISSION_DENIED`.
8. **Forged Invitation Acceptance**: Attacker with `email: "other@example.com"` attempts to claim invite issued to `"alice@example.com"`. Expected: `PERMISSION_DENIED`.
9. **Expired Invitation Acceptance**: Invited user tries to claim an invite where `expiresAt <= request.time`. Expected: `PERMISSION_DENIED`.
10. **ID Poisoning**: Attacker targets `/invitations/` with a 1,500-char ID or invalid characters (`../admin`). Expected: `PERMISSION_DENIED`.
11. **Value Poisoning on Timestamp**: Client sends `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
12. **Blanket Query Scraping**: Employee issues `LIST /invitations` or `LIST /contactSubmissions` or `LIST /auditLogs`. Expected: `PERMISSION_DENIED`.
