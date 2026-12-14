# Global Graduate Institute (GGI) Portal

A work-in-progress web application for academic administration and student records at the proposed Global Graduate Institute.

**Motto:** Knowledge, Leadership and Excellence.

> **Important institutional notice:** This repository contains software under development. It does not establish that GGI is licensed, accredited, recognised, or authorised to award degrees. Do not advertise or issue regulated qualifications until all required approvals have been obtained from the relevant authorities. Demo records and sample credentials must never be represented as real awards.

## Current project status

This is an early-stage foundation, not a complete university platform.

### Present in the codebase
- Cookie-based sign-in and sign-out.
- Role checks and Super Administrator account creation.
- Account and login audit records.
- Schools and programme records, programme approval gate, student enrolment and student IDs.
- Draft semester history and academic results workflows.
- Grade scale, weighted score and credit-weighted GPA calculations.
- Graduation workflow and credential records.
- PDF certificate/transcript generation, QR verification and credential revocation.
- Student view for personal results and documents.

### Not yet complete
- Full admissions and application processing.
- Full lecturer and teaching portals.
- Course/LMS delivery, assignments and attendance.
- Examination scheduling, delivery and marking.
- Dissertation/research supervision.
- Finance, invoices, scholarships and payment-provider integration.
- Email delivery, password reset delivery, MFA and full account lifecycle tools.
- Full result correction workflow, PDF digital signatures and transfer-credit processing.
- Complete reporting, accessibility, localisation and production operations.

See [PROGRESS.md](./PROGRESS.md). A feature is not production-ready merely because a screen or route exists; verify it with tests and an end-to-end workflow.

## Technology and requirements

- Node.js 22.12 or newer (Node 22 LTS recommended)
- npm workspaces
- React + Vite + TypeScript client
- Express + TypeScript server
- MongoDB with Mongoose

Install Node.js, Git and obtain a MongoDB database (for example MongoDB Atlas).

## Local setup (Windows PowerShell)

Open a terminal in the repository root — the folder containing the root `package.json`.

### 1. Configure environment

```powershell
Copy-Item .env.example .env
```

Edit `.env` and set `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`. Generate a JWT secret with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Use a unique administrator password of at least 12 characters. Never commit `.env`, share it in screenshots, or put secrets in source code. Rotate any secret that is exposed.

### 2. Install dependencies

```powershell
npm install
```

### 3. Create the first administrator

```powershell
npm run create-admin
```

This creates a Super Administrator only if one does not already exist. It does not reset an existing administrator's password.

### 4. Build and start

```powershell
npm run build
npm start
```

Open http://localhost:4000.

### Development mode

Run these in two separate terminals from the repository root:

Terminal 1: `npm run dev:server`

Terminal 2: `npm run dev:client`

Open the local URL printed by Vite (normally http://localhost:5173). Vite proxies `/api` to port 4000.

## Tests and build checks

```powershell
npm test
npm run build
```

Current automated tests cover selected authentication, access-control, input-validation and grading behaviours. They are not a complete security audit or full end-to-end acceptance suite.

## Repository layout

```text
.
├── client/                 # React + Vite frontend
├── server/                 # Express + Mongoose backend
├── docs/                   # Project, security and deployment notes
├── .env.example            # Safe environment-variable template
├── .gitignore
├── package.json            # npm workspace scripts
├── package-lock.json
└── PROGRESS.md
```

## Deployment preparation

Deployment is not configured or verified yet. Before public launch:

1. Choose hosting for the Node server and a managed MongoDB service.
2. Configure environment variables in the hosting provider's secret manager; never upload `.env`.
3. Set `NODE_ENV=production`, a strong unique `JWT_SECRET`, production `MONGODB_URI`, and correct public `SITE_URL`.
4. Use HTTPS, restrict database network access, enable backups, and test restoration.
5. Review cookie, proxy, CSRF, rate-limit, logging and file-storage settings for the actual hosting topology.
6. Run build, automated tests, role-permission tests and end-to-end tests against a staging database.
7. Do not load real student data until privacy, security, legal and operational reviews are complete.

The server currently serves the built client from `client/dist`; the simplest initial deployment is a single Node service that builds both workspaces and starts the server. Confirm this against the selected host before deployment.

## Security and privacy

Read [SECURITY.md](./SECURITY.md) before deploying. Use synthetic data during development. Do not commit passwords, tokens, database dumps, real student records, identity documents, or private certificates.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Keep changes focused, add tests, and update `PROGRESS.md` when feature status changes.
