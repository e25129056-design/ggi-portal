# Render Backend Configuration

Exact settings to deploy the Global Graduate Institute (GGI) Express + Mongoose backend as an independent **Render Web Service**.

---

## 1. Service & Build Settings

| Setting | Recommended Value (Standalone `server/`) | Alternative (Monorepo Root) |
| --- | --- | --- |
| **Service type** | Web Service | Web Service |
| **Runtime** | Node.js `22` | Node.js `22` |
| **Root directory** | `server` | `/` (empty) |
| **Build command** | `npm install && npm run build` | `npm install && npm run build -w server` |
| **Start command** | `npm start` *(runs `node --env-file-if-exists=../.env dist/index.js`)* | `npm run start -w server` |
| **Health check path** | `/api/health` | `/api/health` |
| **Port binding** | Automatic via `process.env.PORT` on host `0.0.0.0` | Automatic via `process.env.PORT` on host `0.0.0.0` |

> **Why `server/` standalone works now:** `server/package.json` now explicitly declares `multer`, `nodemailer`, `@types/multer`, and `@types/nodemailer`, and `server/src/app.ts` gracefully handles missing `client/dist/index.html` (backend-only mode).  
> **Lockfile note:** Use `npm install` (not `npm ci`) until a `package-lock.json` is committed.

---

## 2. Required Environment Variables (Render → Environment)

| Variable | Required | Value / Notes |
| --- | --- | --- |
| `NODE_ENV` | **Yes** | `production` (enforces fail-fast checks on MongoDB & `JWT_SECRET`) |
| `MONGODB_URI` | **Yes** | Your real MongoDB Atlas connection string (`mongodb+srv://...`). **Startup exits with code `1` if missing, placeholder, or unreachable.** |
| `JWT_SECRET` | **Yes** | Cryptographically random string, **32+ characters** (`openssl rand -hex 32`). **Startup exits with code `1` if missing or shorter than 32 characters.** |
| `SITE_URL` | **Yes** | Your live frontend origin (initially `https://ggi-portal.pages.dev`, later `https://yourdomain.org`). Used for QR verification links, password reset links, `/robots.txt`, and `/sitemap.xml`. |
| `FRONTEND_URL` | **Yes** | Same live frontend origin (e.g., `https://ggi-portal.pages.dev`). Also added to CORS allowlist. |
| `CORS_ORIGINS` | **Yes** | Comma-separated exact origins allowed to call the API (no trailing slashes, no wildcards), e.g. `https://ggi-portal.pages.dev` or `https://ggi-portal.pages.dev,https://yourdomain.org`. |
| `PORT` | Managed | Provided automatically by Render. |
| `SMTP_HOST` | Optional | SMTP server hostname for outbound email notifications. |
| `SMTP_PORT` | Optional | SMTP port (default `587`). |
| `SMTP_SECURE` | Optional | `true` for SMTPS (port 465), `false` otherwise. |
| `SMTP_USER` | Optional | SMTP username. |
| `SMTP_PASS` | Optional | SMTP password / app password (secret). |
| `SMTP_FROM` | Optional | Sender address (e.g., `globalgraduationinstitute@gmail.com`). |

---

## 3. Startup, Persistence & Shutdown Guarantees

- **Zero silent fallback in production:** When `NODE_ENV=production`, `server/src/index.ts` exits immediately with code `1` if `JWT_SECRET` is weak/missing or if MongoDB Atlas cannot be reached. It **never** falls back to local JSON or in-memory storage in production.
- **Placeholder URI protection:** `server/src/db.ts` skips placeholder hostnames (e.g., `your_cluster.mongodb.net`) and checks `MONGODB_URI`, `MONGO_URI`, `MONGO_URL`, `MONGODB_URL` in order.
- **File persistence without Render Paid Disk:** All uploaded files (up to 5 MB) are saved as `UploadAsset.dataBase64` inside MongoDB Atlas and automatically rehydrated on demand when Render restarts or replaces ephemeral disk.
- **Graceful shutdown:** Handles `SIGTERM` and `SIGINT` by closing the HTTP listener and disconnecting Mongoose cleanly (with a 10-second forced-exit safeguard).
- **Important note on Render free tier:** Free instances sleep after inactivity (~30–60s cold start on first request). Paid Starter tier avoids sleep for active student portals.

---

## 4. Independent Backend Verification Commands

After Render deploys (`https://<your-service>.onrender.com`):
- `GET /api/health` → `200 {"status":"ok","service":"ggi-api"}`
- `GET /` → `200 {"status":"ok","service":"ggi-api","health":"/api/health"}`
- `GET /api/public/overview` → `200` with `contactEmail: "globalgraduationinstitute@gmail.com"`, `phone: ""`
- `OPTIONS /api/login` with `Origin: https://ggi-portal.pages.dev` → `204` with `Access-Control-Allow-Origin: https://ggi-portal.pages.dev`
- `OPTIONS /api/login` with `Origin: https://evil.example` → `403`
