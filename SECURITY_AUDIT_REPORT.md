# Global Graduate Institute (GGI) — Security Audit Report

**Audit Date:** December 22, 2026  
**Scope:** Full-stack split deployment audit (`client/src/*`, `server/src/*`, CORS, production startup guards, uploads, headers, dependencies).

---

## 1. Vulnerabilities & Deployment Security Issues Fixed

| Severity | Area | Finding | Fix Applied | Verification |
| --- | --- | --- | --- | --- |
| **High** | Production Secrets / Persistence | Silent fallback to ephemeral local storage and runtime-generated JWT secret in `NODE_ENV=production` if env vars were missing/invalid. | `server/src/index.ts` now exits `1` in production if `JWT_SECRET < 32` chars or MongoDB Atlas fails to connect. | Verified 3 live fail-fast runs (missing JWT, missing Mongo, placeholder Mongo — all exited `1`). |
| **High** | Cross-Origin Access (CORS) | No CORS middleware configured for split Cloudflare Pages + Render hosting. | Added exact-origin allowlist CORS middleware (`CORS_ORIGINS`, `FRONTEND_URL`, `SITE_URL`) with `Vary: Origin`, `OPTIONS` preflight handling, credentials support, allowed headers (`Content-Type, Authorization, x-ggi`), and no wildcard `*`. | Verified in Test 17 (`204` allowed origin, `403` blocked origin preflight, no allow header on blocked GET) and live server probe (`403`). |
| **High** | CMS Mass Assignment | `PATCH /api/cms/:id` previously accepted unvalidated body keys. | Restricted to strict Zod allowlist + `optionalSafeUrlSchema`. | Verified in Test 15. |
| **High** | Private File Downloads (`GET /api/uploads/:filename`) | Missing per-user ownership checks; also public CMS images were blocked behind auth. | Added `uploadedBy` & `visibility` (default `'private'`). Unauthenticated GET is permitted **only** when a Super Admin explicitly attaches an image to CMS content (`visibility: 'public'`); all private files strictly enforce auth + staff/owner/avatar/material authorization (`401`/`403`). | Verified in Test 15 (`403` cross-student) and Test 17 (`401` anonymous private vs `200` public CMS). |
| **Medium** | File Upload Spoofing | Checked MIME/extension only. | Added magic-byte content verification (`matchesMagicBytes`); spoofed files are unlinked immediately and return `400`. | Verified in Test 15 (`400`). |
| **Medium** | LMS Lesson Authorization | `POST /api/student/lessons/:id/complete` lacked enrollment check. | Enforces approved course enrollment (`403` otherwise). | Verified in Test 15 (`403`). |
| **Medium** | Unsafe URL Schemes | User URL fields lacked scheme checks. | Added `server/src/validation.ts` blocking `javascript:`, `vbscript:`, `data:`, and traversal across profile, CMS, admissions, LMS, and dissertations. | Verified in Test 15 (`400`). |
| **Medium** | Query Operator Filtering | Unvalidated query params on `GET /api/admissions`. | Rejects query keys containing `$`, `[`, or `]` and validates `status` against Zod enum. | Verified in Test 15 (`400`). |
| **Medium** | Exam Scoring Integrity | Answer `questionId`s not deduplicated/validated; `theoryScore` uncapped. | Added `sanitizeExamAnswers` and capped `theoryScore` to sum of theory question marks. | Verified by LMS Test 9. |
| **Low** | Security & Indexing Headers | Missing explicit `Referrer-Policy`, `Permissions-Policy`, and `X-Robots-Tag` headers on both backend and Cloudflare Pages. | Added headers in `server/src/app.ts` and `client/public/_headers` (covering `/api`, `/login`, `/set-password`, `/verify/*`, `/admin*`, `/portal*`, `/student*`, `/lecturer*`). | Verified in Tests 16–17 and live probes. |

---

## 2. Verified Controls

- **Authentication & Sessions:** `bcryptjs` hashing, JWT with `sessionVersion` revocation, `setup-admin` locked after initial Super Admin creation, public registration restricted exclusively to `Applicant`.
- **CSRF:** State-changing `/api` calls require `x-ggi: 1` (`403` otherwise). Confirmed compatible with CORS preflight.
- **Rate Limiting:** `express-rate-limit` (named `{ rateLimit }` import) active on login, admin setup, contact, and newsletter routes.
- **Path Traversal:** `path.basename` + resolved directory prefix guard on `GET /api/uploads/:filename` and PDF image loaders.
- **Dependencies:** `bun audit --prod` checked **240 production packages** → **0 vulnerabilities**.
- **Git Hygiene:** `.gitignore` excludes `.env`, `.env.*` (except `.env.example`), `uploads/`, `storage/`, `.data/`, `dist/`, and `node_modules/`.

---

## 3. Residual Production Recommendations

1. Restrict MongoDB Atlas Network Access to Render's outbound IPs (or approved VPC/NAT IPs) rather than `0.0.0.0/0` where feasible.
2. Enable Cloudflare WAF / Bot Fight Mode once custom domain is attached.
3. Run an external penetration test against staging after Cloudflare Pages + Render are live.
4. Keep `JWT_SECRET` rotated carefully (rotating invalidates existing sessions by design).
