# ProTechT — Phase 1 (Foundation)

Corporate website and organisation management platform built with React, TypeScript, Tailwind CSS, Express, Cloud Firestore, and Firebase Authentication.

## What Is Included in Phase 1
- **Design system & tokens:** Military Green (`#26372D`), Charcoal Black (`#111614`), Muted Military Gold (`#B49A57`), Off-white (`#E7EAE5`), Gunmetal (`#202725`), Muted Silver (`#AAB2AD`); `Inter` and `Rajdhani` typography; Lucide icons.
- **Data blueprint & security rules:** `firebase-blueprint.json`, `firestore.rules` (deployed), `firestore.indexes.json`, and `security_spec.md`.
- **Authentication:** Google Sign-In and Email/Password login (no public self-signup), password reset, server-side Firebase ID token verification (`/api/auth/verify`), and immediate deactivation enforcement via live Firestore listener.
- **First Super Admin bootstrap:** Verified sign-in for the configured bootstrap email creates the initial `super_admin` record, system role definitions, organisation defaults, and initial audit log entry.
- **Invitations & RBAC:** Role-guarded routes (`/admin/*`, `/employee/dashboard`, `/workspace/:divisionId/*`), Super Admin account controls, invitation issuance with SHA-256 hashed tokens and copy-link onboarding, and immutable audit log viewer.
- **Organisation and delivery workflows:** Super Admin division creation and membership assignment; division admin project setup, project manager/team assignment, project progress, and task assignment; project managers manage delivery for their projects; employees see assigned work and update task status from their dashboard.

## Manual Setup Steps
1. **Firebase Console — Enable Email/Password:**
   - Open Firebase Console → Project `storied-yen-f1ttq` → **Authentication** → **Sign-in method**.
   - Google Sign-In is provisioned by AI Studio. Enable **Email/Password** manually if you want email/password logins alongside Google Sign-In.
2. **Authorised Domains:**
   - Under **Authentication → Settings → Authorized domains**, ensure your preview and deployed Cloud Run domains are listed.
3. **Environment Secrets (`.env.example`):**
   - Set `SUPER_ADMIN_EMAIL` in AI Studio **Secrets** to your verified Super Admin email address.
4. **Full Admin SDK IAM & Cloud Storage (Optional Upgrade):**
   - On the Google-hosted Starter Tier project, the Node.js server verifies ID tokens via `firebase-admin/auth` (`verifyIdToken`) without IAM.
   - Server-side Auth account creation, Auth-level session revocation, scheduled deadline jobs, and **Cloud Storage for Firebase** file uploads require upgrading to a user-owned Google Cloud / Firebase project with billing and IAM roles enabled. Until then, file uploads are marked **Setup required** and invitations provide a copyable one-time link.
5. **Composite Indexes:**
   - Deploy `firestore.indexes.json` in Firebase CLI (`firebase deploy --only firestore:indexes`) before scaling Phase 3/4 queries.

## Running Locally & Tests
- `npm run dev` — starts Express server with Vite middleware on port `3000`.
- `npm run build` — compiles the frontend bundle.
- `npx tsx --test src/lib/domain.test.ts` — runs pure RBAC, slug, naming, and invitation unit tests.
- `npm run lint:rules` — lints `firestore.rules` with `@firebase/eslint-plugin-security-rules`.
