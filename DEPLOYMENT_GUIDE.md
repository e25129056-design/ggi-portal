# Global Graduate Institute (GGI) — Deployment Guide

Step-by-step guide for deploying GGI on **Cloudflare Pages** (frontend), **Render Web Service** (backend), and **MongoDB Atlas** (database).

> **No credentials are stored here.** See `.env.example` for the complete variable list, `CLOUDFLARE_PAGES_CONFIGURATION.md` for Pages settings, and `RENDER_BACKEND_CONFIGURATION.md` for Render settings.

---

## Step 1: MongoDB Atlas

1. Confirm your Atlas cluster has your `ggi` database intact (`users`, `schools`, `programmes`, `courses`, `cmscontents`, etc.).
2. In **Network Access**, restrict allowed IPs to your Render service's outbound IPs (recommended for production).
3. Enable **automated cloud backups** (daily snapshots or continuous backup).
4. In AI Studio / Render secrets, store your real Atlas URI in **`MONGODB_URI`** (replacing any `your_cluster.mongodb.net` placeholder).
5. Take a safety snapshot anytime with:
   ```bash
   node server/dist/backup.js export backups/ggi-$(date +%Y%m%d).json
   node server/dist/backup.js inspect backups/ggi-20261222.json
   ```

---

## Step 2: Render Web Service (Backend)

1. Connect your GitHub repository to Render and create a **Web Service**.
2. Configure:
   - **Root directory:** `server`
   - **Build command:** `npm install && npm run build`
   - **Start command:** `npm start`
   - **Health check path:** `/api/health`
3. Set environment variables (`NODE_ENV=production`, `MONGODB_URI`, 32+ char `JWT_SECRET`, `SITE_URL`, `FRONTEND_URL`, `CORS_ORIGINS`, plus optional `SMTP_*`).
   - Start with `SITE_URL`, `FRONTEND_URL`, and `CORS_ORIGINS` set to your `https://<project>.pages.dev` URL (no trailing slash).
4. Deploy and confirm `https://<service>.onrender.com/api/health` returns `200 {"status":"ok","service":"ggi-api"}`.

---

## Step 3: Cloudflare Pages (Frontend)

1. Connect the same GitHub repository to **Cloudflare Pages**.
2. Configure:
   - **Root directory:** `client`
   - **Build command:** `npm install && npm run build`
   - **Build output directory:** `dist`
3. Add build-time environment variable:
   - `VITE_API_URL=https://<your-render-service>.onrender.com/api`
4. Deploy and confirm `https://<project>.pages.dev` loads cleanly, refreshes directly on `/about`, `/programmes`, and `/login`, and talks to Render without CORS errors.

---

## Step 4: Post-Deployment Verification Checklist

- [ ] Homepage loads with images, styling, and zero browser console errors on desktop, tablet, and mobile.
- [ ] Official contact email shows `globalgraduationinstitute@gmail.com` (`mailto:` clickable); no public phone numbers appear.
- [ ] Admin sign-in works; existing accounts, schools, programmes, and courses load cleanly.
- [ ] Create/update a real test or pilot student, issue a transcript and certificate, download both PDFs, scan/open the QR verification URL (confirm it opens `https://<project>.pages.dev/verify/<code>`).
- [ ] Refresh browser, log out and log back in, and restart the Render service — confirm student, transcript, and certificate remain present.
- [ ] Confirm private uploads reject unauthenticated access (`401`) and cross-student access (`403`).
- [ ] Confirm `npm run backup` export works against Atlas.

---

## Step 5: Custom Domain & Search Engines (Later)

1. Attach your custom domain in **Cloudflare Pages → Custom domains**.
2. Update `SITE_URL` and `FRONTEND_URL` on Render to `https://yourdomain.org`, and update `CORS_ORIGINS` to `https://yourdomain.org,https://<project>.pages.dev` (or just `https://yourdomain.org` after transition).
3. Commit a `client/public/sitemap.xml` listing your 9 public URLs on `https://yourdomain.org`, redeploy Pages, and submit it to **Google Search Console** and **Bing Webmaster Tools**.
4. Verify in Search Console that `/login`, `/admin`, `/portal`, and `/verify/*` are **not** indexed.
