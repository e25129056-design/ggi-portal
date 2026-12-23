# Cloudflare Pages Frontend Configuration

Exact settings to deploy the Global Graduate Institute (GGI) React/Vite frontend to **Cloudflare Pages**.

---

## 1. Build & Directory Settings

| Setting | Recommended Value (Standalone `client/`) | Alternative (Monorepo Root) |
| --- | --- | --- |
| **Framework preset** | `Vite` (or `None`) | `None` |
| **Root directory** | `client` | `/` (empty) |
| **Build command** | `npm install && npm run build` | `npm install && npm run build -w client` |
| **Build output directory** | `dist` | `client/dist` |
| **Node.js version** | `22` (set `NODE_VERSION=22` if needed) | `22` |

> **Why `client/` standalone works now:** `client/package.json` now explicitly declares `lucide-react`, `@tailwindcss/vite`, and `tailwindcss` alongside `react`, `react-dom`, `vite`, and `typescript`.  
> **Lockfile note:** The repository currently uses `bun.lock` (no `package-lock.json`), so use `npm install` (not `npm ci`) unless you first generate and commit `package-lock.json`.

---

## 2. Environment Variables (Cloudflare Pages → Settings → Environment variables)

Only public build-time variables belong in Cloudflare Pages. **Never add `MONGODB_URI`, `JWT_SECRET`, or SMTP credentials here.**

| Variable | Example Value | Notes |
| --- | --- | --- |
| `VITE_API_URL` | `https://ggi-api.onrender.com/api` | Accepts either `https://ggi-api.onrender.com` or `https://ggi-api.onrender.com/api`; trailing slashes are normalized automatically. Re-deploy frontend whenever this value changes. |

---

## 3. SPA Routing & Security Headers (Already Committed in `client/public/`)

Both files are automatically copied into `client/dist/` during `vite build` (verified in build output):

- **`client/public/_redirects`:** `/* /index.html 200` — ensures direct URL refreshes on `/about`, `/programmes`, `/admissions`, `/login`, `/verify/<code>`, etc. load the React SPA cleanly instead of returning a static host 404.
- **`client/public/_headers`:** Applies `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Frame-Options: SAMEORIGIN`, immutable caching on `/assets/*`, and `X-Robots-Tag: noindex, nofollow, noarchive` on `/login`, `/set-password`, `/verify/*`, `/admin*`, `/portal*`, `/student*`, and `/lecturer*`.
- **`client/public/robots.txt`:** Disallows private/auth/verify/API paths.

> **SEO Note for `sitemap.xml`:** Because Cloudflare Pages serves static files directly, add a `client/public/sitemap.xml` containing your final `https://` public URLs (or proxy `/sitemap.xml` from your domain) once your `*.pages.dev` or custom domain is finalized.

---

## 4. Verified Asset Inclusion

All 5 referenced static images live in `client/public/assets/images/` and are copied into `client/dist/assets/images/`:
- `hero_campus_graduates_1797275953593.jpg`
- `programme_business_exec_1797275954838.jpg`
- `programme_computing_lab_1797275953912.jpg`
- `programme_education_seminar_1797275954758.jpg`
- `research_innovation_hall_1797275954906.jpg`

---

## 5. Moving Later From `*.pages.dev` to a Custom Domain

No code changes are required:
1. Add your custom domain in **Cloudflare Pages → Custom domains**.
2. Add the new domain origin (e.g., `https://yourdomain.org`) to `CORS_ORIGINS` on Render and update `SITE_URL` / `FRONTEND_URL` on Render.
3. Update `sitemap.xml` and submit it to Google Search Console and Bing Webmaster Tools.
