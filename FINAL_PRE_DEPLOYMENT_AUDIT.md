# Global Graduate Institute (GGI) — Final Pre-Deployment Audit

**Audit Date:** December 22, 2026  
**Target Architecture:** Cloudflare Pages (Frontend) + Render Web Service (Backend) + MongoDB Atlas (Database)  
**Overall Score:** **90 / 100**  
**Final Decision:** **CONDITIONAL GO** — Application code is ready for deployment to Cloudflare Pages, Render, and MongoDB Atlas after completing the external configuration steps listed in Section 5.

> **Independent Verification:** This audit did not rely on the earlier 91/100 or 16/16 claims. All configurations, imports, routes, dependencies, CORS rules, storage paths, and production startup paths were re-inspected directly, resulting in **8 critical split-deployment code fixes** that the earlier single-server audit had missed. All existing MongoDB Atlas records (`users: 2, schools: 4, programmes: 4, courses: 14, cmscontents: 11, audits: 3, academicyears: 1, semesterconfigs: 1`) were preserved untouched.

---

## 1. Evidence-Based Score (Requested Rubric)

| Category | Weight | Score | Evidence | Remaining Gaps |
| --- | ---: | ---: | --- | --- |
| **Functional correctness** | 20 | **18** | **17 / 17** automated tests pass (25.57s), covering auth, RBAC, admissions, LMS, exams, separation-of-duties grading, graduation, PDF/QR verification, 23+ students past legacy 20-item paging, historical edits, CORS, and uploads. | Manual desktop/tablet/mobile browser click-through on the deployed Cloudflare Pages + Render pair and a write/restart test on a dedicated staging Atlas DB remain. |
| **Security** | 25 | **23** | Exact-origin CORS allowlist (no wildcard with credentials), CSRF header check (`403`), production fail-fast `JWT_SECRET >= 32` chars, CMS mass-assignment blocked, magic-byte upload check (`400`), private upload authorization (`403`), public CMS-only unauthenticated images, BOLA lesson completion check (`403`), safe URL schemes, NoSQL operator rejection (`400`), security headers, `bun audit --prod` **0 vulnerabilities** (240 packages). | Live edge WAF/DDoS tuning, external penetration test on the live domain, and SMTP TLS verification once email creds are added. |
| **Database integrity** | 15 | **14** | Production startup **refuses to run** without live MongoDB Atlas (3 fail-fast tests exited `1`), unique constraints verified on all core identifiers, `UploadAsset.dataBase64` keeps uploaded files in MongoDB across ephemeral Render restarts, non-destructive seeding, `nextUniqueSequence` counter recovery, backup CLI verified. Live Atlas connected with 12 active TCP sockets. | Replace the placeholder `MONGODB_URI` secret with the working `MONGO_URI` value; enable/test Atlas snapshot restores; create a separate staging Atlas database for destructive QA. |
| **Deployment readiness** | 15 | **14** | Workspace deps declared directly inside `client/package.json` and `server/package.json`; `VITE_API_URL` wired across all API calls, PDFs, avatar fetches, and asset links; Cloudflare `_redirects` & `_headers` added; Render backend-only mode guarded; graceful `SIGTERM`/`SIGINT` shutdown; `FRONTEND_URL` supported in `getSiteUrl`. Split build verified (`VITE_API_URL=https://ggi-api.onrender.com/api`). | Provision Cloudflare Pages & Render services, set env vars, and note that `.github/workflows/ci.yml` uses `npm ci` while the repo currently has `bun.lock` (no `package-lock.json`). |
| **Performance and reliability** | 10 | **8** | Client production build in **612 ms** (`31.42 kB` CSS / `6.57 kB` gzip; `887.30 kB` JS / `202.29 kB` gzip); fast API health/overview responses; capped list queries; graceful shutdown. | Vite warns on main JS bundle > 500 kB (code splitting recommended later); Render cold starts and real Lighthouse Core Web Vitals unmeasured until live deployment. |
| **SEO** | 10 | **8** | Unique titles, meta descriptions, canonical URLs, Open Graph/Twitter cards, JSON-LD (`EducationalOrganization`, `WebSite`, `Course`, `FAQPage`) with `globalgraduationinstitute@gmail.com` and zero phone numbers, `_headers` `noindex` on private/auth/verify routes, dynamic `/robots.txt` & `/sitemap.xml` on backend. | For Cloudflare Pages static hosting, add a `sitemap.xml` with your final `https://` domain (or a Pages Function/redirect) once assigned, then submit to Google Search Console and Bing Webmaster Tools. **Not yet indexed.** |
| **Documentation** | 5 | **5** | All 8 deliverables completed, secret-free, and matched to actual source code. | None. |
| **TOTAL** | **100** | **90** | **CONDITIONAL GO — Code ready; external cloud setup required before launch.** | See Section 5. |

---

## 2. Critical Split-Deployment Issues Discovered & Fixed

1. **Missing dependencies in workspace `package.json` files:** `server/package.json` lacked `multer`, `nodemailer`, `@types/multer`, `@types/nodemailer`, and `client/package.json` lacked `@tailwindcss/vite`, `tailwindcss`, `lucide-react` (they were only in root `package.json`). Standalone Render (`server/`) and Cloudflare Pages (`client/`) builds would have failed. **Fixed** by declaring them explicitly in both workspace manifests.
2. **Hardcoded relative `/api/...` calls in frontend:** `client/src/lib/api.ts`, `Shell.tsx`, `LecturerPortal.tsx`, `StudentPortal.tsx`, and `PublicSite.tsx` assumed same-origin hosting. On Cloudflare Pages, every API call and uploaded file link would have hit `*.pages.dev` instead of Render. **Fixed** with `VITE_API_URL` (`apiUrl()`, `resolveAssetUrl()`) and authenticated download buttons (`downloadAuthenticatedPdf()`).
3. **Zero CORS middleware on backend:** Browsers would have blocked every request from `*.pages.dev` to `*.onrender.com`. **Fixed** in `server/src/app.ts` with exact-origin allowlist CORS (`CORS_ORIGINS`, `FRONTEND_URL`, `SITE_URL`), `OPTIONS` preflight handling (`204` allowed / `403` blocked), credentials support, `x-ggi` and `Authorization` headers, and zero wildcards.
4. **Silent local JSON fallback in production:** `server/src/index.ts` previously warned and kept running on ephemeral local disk if MongoDB failed or `JWT_SECRET` was missing. **Fixed** to fail fast (`process.exit(1)`) in `NODE_ENV=production` unless both strong `JWT_SECRET` (32+ chars) and live MongoDB Atlas connection succeed.
5. **Missing graceful shutdown on Render:** Added `SIGTERM`/`SIGINT` handlers closing HTTP server and disconnecting Mongoose cleanly (with 10s safety timeout).
6. **Backend crash on missing `client/dist/index.html`:** `server/src/app.ts` now checks `fs.existsSync(webIndex)` so Render backend-only deploys return clean JSON `200`/`404` responses without crashing.
7. **QR verification / reset / SEO URLs on split hosts:** `getSiteUrl()` in `server/src/awards.ts` now checks `FRONTEND_URL` as well as `SITE_URL` so links point to the Cloudflare Pages frontend, not the Render API host.
8. **Public CMS images behind login & missing Cloudflare config:** Super Admin CMS `imageUrl` uploads now mark `UploadAsset.visibility = 'public'` (all student/academic uploads stay strictly `private`), and `/client/public/_redirects` + `/client/public/_headers` were added for SPA routing, caching, security headers, and private-route `noindex`.

---

## 3. Project Structure & Verified Entry Points

- **Root:** `/package.json` (`workspaces: ["server", "client"]`, `bun.lock` present; no `package-lock.json`)
- **Frontend (`client/`):** Entry `/client/index.html` → `/client/src/main.tsx`, Vite config `/client/vite.config.ts`, build `npm run build` (`tsc && vite build`), output `client/dist/`.
- **Backend (`server/`):** Entry `/server/src/index.ts` → `/server/dist/index.js`, build `npm run build` (`tsc`), start `node --env-file-if-exists=../.env dist/index.js`, health check `GET /api/health`.
- **File Storage:** Uploaded files persist in MongoDB (`UploadAsset.dataBase64`, up to 5 MB raw / ~6.67 MB base64, safely under MongoDB's 16 MB document limit) and rehydrate lazily if Render's ephemeral disk resets.
- **Email:** Optional SMTP via `nodemailer` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`); gracefully skips outbound delivery if unconfigured. Official contact email across code & Atlas DB is `globalgraduationinstitute@gmail.com`.

---

## 4. Exact Go/No-Go Decision

**CONDITIONAL GO** — Do not deploy to production until the external configuration steps below are completed.

---

## 5. Required Actions Before You Deploy (Your Checklist)

1. **Secrets / MongoDB Atlas:** Copy the working Atlas URI from `MONGO_URI` into `MONGODB_URI` (removing the `your_cluster.mongodb.net` placeholder) and keep Atlas automated backups enabled.
2. **Lockfile choice for Render/CI:** The repo currently has `bun.lock` and no `package-lock.json`. Either commit a real `package-lock.json` (run `npm install` once locally) so `npm ci` in `.github/workflows/ci.yml` works, or use `npm install` / `bun install` on Render and Cloudflare Pages.
3. **Render Web Service:** Deploy with settings from `RENDER_BACKEND_CONFIGURATION.md` (set `NODE_ENV=production`, `MONGODB_URI`, strong `JWT_SECRET`, `SITE_URL`, `FRONTEND_URL`, `CORS_ORIGINS`, and optional SMTP vars).
4. **Cloudflare Pages:** Deploy with settings from `CLOUDFLARE_PAGES_CONFIGURATION.md` (set `VITE_API_URL=https://<your-render-service>.onrender.com/api`).
5. **Post-Deploy Smoke Test:** Open the live `*.pages.dev` URL on desktop and mobile; verify sign-in, student creation, certificate & transcript PDF download, QR verification link pointing to `*.pages.dev`, refresh, logout/login, and Render service restart persistence.
6. **Domain & Search Engines (when ready):** Add your custom domain to Cloudflare Pages, add it to `SITE_URL`, `FRONTEND_URL`, and `CORS_ORIGINS` on Render, update static `sitemap.xml` on Cloudflare Pages, and submit to Google Search Console & Bing Webmaster Tools.
