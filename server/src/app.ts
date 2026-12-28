import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { User, Audit, Programme, ROLES, Role } from './models.js';
import { academic } from './academic.js';
import { awards } from './awards.js';
import { portal } from './portal.js';
import { admissions } from './admissions.js';
import { lms } from './lms.js';
import { finance } from './finance.js';
import { adminCms } from './admin_cms.js';
import { uploads } from './uploads.js';
import { getSiteUrl } from './awards.js';
import { optionalSafeUrlSchema } from './validation.js';
import { buildProgrammeSsrMeta, escapeHtml, injectOriginAndSeo, loadRouteTemplate, readBaseTemplate } from './seo_html.js';

export const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, xFrameOptions: false }), express.json({ limit: '100kb' }), cookieParser());

// Baseline security headers compatible with embedded preview iframes
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

// Prevent search engines from indexing APIs, auth flows, and private portal/verification records
app.use((req, res, next) => {
  if (/^\/(api|login|set-password|verify|admin|portal|lecturer)(\/|$)|^\/student(\/|$)/.test(req.path)) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  next();
});

// Strict allowlist CORS for split Cloudflare Pages frontend + Render backend deployments
function normalizeOrigin(raw: string | undefined): string {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.origin;
  } catch {
    return '';
  }
}

export function getAllowedCorsOrigins(): Set<string> {
  const origins = new Set<string>();
  const addCsv = (val: string | undefined) => {
    for (const part of String(val || '').split(',')) {
      const n = normalizeOrigin(part);
      if (n) origins.add(n);
    }
  };
  addCsv(process.env.CORS_ORIGINS);
  addCsv(process.env.FRONTEND_URL);
  addCsv(process.env.SITE_URL);
  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:3000');
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://127.0.0.1:5173');
  }
  return origins;
}

function isAllowedOrigin(req: Request, reqOrigin: string): boolean {
  const allowed = getAllowedCorsOrigins();
  if (allowed.has(reqOrigin)) return true;

  // Same-origin check resilient to TLS-terminating reverse proxies (Cloud Run / Render / Cloudflare)
  try {
    const reqUrl = new URL(reqOrigin);
    const forwardedHost = String(req.get('x-forwarded-host') || '').split(',')[0].trim().toLowerCase();
    const rawHost = String(req.get('host') || '').trim().toLowerCase();
    if ((forwardedHost && reqUrl.host.toLowerCase() === forwardedHost) || (rawHost && reqUrl.host.toLowerCase() === rawHost)) {
      return true;
    }
  } catch {
    return false;
  }

  // Browsers forbid JavaScript from spoofing Sec-Fetch-Site on cross-site requests
  if (req.get('sec-fetch-site') === 'same-origin') return true;

  // Allow AI Studio preview origins in development/preview only
  if (process.env.NODE_ENV !== 'production' && /^https:\/\/ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(reqOrigin)) {
    return true;
  }

  return false;
}

app.use('/api', (req, res, next) => {
  const reqOrigin = normalizeOrigin(req.get('origin'));
  if (reqOrigin) {
    if (isAllowedOrigin(req, reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-ggi');
      res.setHeader('Access-Control-Expose-Headers', 'X-Total-Count, Content-Disposition');
      res.setHeader('Access-Control-Max-Age', '600');
    } else if (req.method === 'OPTIONS') {
      return void res.status(403).json({ error: 'Origin not allowed' });
    }
  }
  if (req.method === 'OPTIONS') {
    return void res.status(204).end();
  }
  next();
});

// CSRF defence: state-changing requests need a header other sites cannot send
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS' && req.get('x-ggi') !== '1') {
    return void res.status(403).json({ error: 'Request blocked' });
  }
  next();
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'ggi-api' }));

const runtimeFallbackSecret = randomBytes(32).toString('hex');
const secret = () => (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16 ? process.env.JWT_SECRET : runtimeFallbackSecret);

const cookieOpts = (req: Request) => {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  if (isHttps) {
    return { httpOnly: true, sameSite: 'none' as const, secure: true, partitioned: true };
  }
  return { httpOnly: true, sameSite: 'strict' as const, secure: false };
};

const publicUser = (u: any) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  active: u.active,
  mustChangePassword: Boolean(u.mustChangePassword),
  phone: u.phone || '',
  bio: u.bio || '',
  avatarUrl: u.avatarUrl || '',
  department: u.department || '',
  qualifications: u.qualifications || '',
  officeHours: u.officeHours || '',
});

function allow(...roles: Role[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const bearer = req.get('authorization')?.startsWith('Bearer ') ? req.get('authorization')!.slice(7) : undefined;
    const token = bearer || req.cookies?.token;
    if (!token) return void res.status(401).json({ error: 'Please sign in' });
    let id: string, v: number;
    try {
      ({ id, v } = jwt.verify(token, secret()) as { id: string; v: number });
    } catch {
      return void res.status(401).json({ error: 'Please sign in' });
    }
    const user: any = await User.findById(id);
    if (!user?.active || user.sessionVersion !== v) return void res.status(401).json({ error: 'Please sign in' });
    if (roles.length && !roles.includes(user.role as Role)) return void res.status(403).json({ error: 'You do not have permission' });
    res.locals.user = user;
    next();
  };
}

// First-run Super Administrator setup when ADMIN_EMAIL/ADMIN_PASSWORD env vars are not configured
app.get('/api/auth/setup-status', async (_req, res) => {
  const hasSuperAdmin = Boolean(await User.exists({ role: 'Super Administrator' }));
  res.json({ needsAdminSetup: !hasSuperAdmin });
});

app.post('/api/auth/setup-admin', rateLimit({ windowMs: 15 * 60_000, limit: 5 }), async (req, res) => {
  if (await User.exists({ role: 'Super Administrator' })) {
    return void res.status(403).json({ error: 'Initial Super Administrator setup has already been completed.' });
  }
  const b = z
    .object({
      name: z.string().trim().min(2).max(150),
      email: z.string().email(),
      password: z.string().min(12).max(72),
    })
    .safeParse(req.body);
  if (!b.success) return void res.status(400).json({ error: 'Enter full name, valid email, and a password of 12+ characters.' });
  const user: any = await User.create({
    name: b.data.name,
    email: b.data.email.toLowerCase(),
    passwordHash: await bcrypt.hash(b.data.password, 12),
    role: 'Super Administrator',
    active: true,
  });
  const token = jwt.sign({ id: user.id, v: user.sessionVersion }, secret(), { expiresIn: '4h' });
  res.cookie('token', token, { ...cookieOpts(req), maxAge: 4 * 3600_000 });
  await Audit.create({ actor: user.id, actorName: user.name, actorRole: user.role, action: 'initial-admin-setup', target: user.id });
  res.status(201).json({ ...publicUser(user), token });
});

const Login = z.object({ email: z.string().trim().email(), password: z.string().min(1).max(72) });
app.post('/api/login', rateLimit({ windowMs: 15 * 60_000, limit: 20 }), async (req, res) => {
  const body = Login.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Enter a valid email and password' });
  const user: any = await User.findOne({ email: body.data.email.toLowerCase() });
  if (!user?.active || !(await bcrypt.compare(body.data.password, user.passwordHash)))
    return void res.status(401).json({ error: 'Email or password is incorrect' });
  const token = jwt.sign({ id: user.id, v: user.sessionVersion }, secret(), { expiresIn: '4h' });
  res.cookie('token', token, { ...cookieOpts(req), maxAge: 4 * 3600_000 });
  await Audit.create({ actor: user.id, actorName: user.name, actorRole: user.role, action: 'login' });
  res.json({ ...publicUser(user), token });
});

app.post('/api/logout', (req, res) => {
  res.clearCookie('token', cookieOpts(req)).json({ ok: true });
});

app.get('/api/me', allow(), (_req, res) => {
  res.json(publicUser(res.locals.user));
});

app.patch('/api/me/profile', allow(), async (req, res) => {
  const b = z
    .object({
      name: z.string().trim().min(2).max(150).optional(),
      phone: z.string().trim().max(40).optional(),
      bio: z.string().trim().max(2000).optional(),
      avatarUrl: optionalSafeUrlSchema,
      department: z.string().trim().max(150).optional(),
      qualifications: z.string().trim().max(300).optional(),
      officeHours: z.string().trim().max(200).optional(),
    })
    .safeParse(req.body);
  if (!b.success) return void res.status(400).json({ error: 'Check profile fields' });
  const patch: any = { ...b.data };
  if (res.locals.user.role === 'Student') {
    delete patch.name;
  }
  const updated = await User.findByIdAndUpdate(res.locals.user.id, patch, { new: true });
  res.json(publicUser(updated));
});

app.post('/api/me/change-password', allow(), async (req, res) => {
  const user: any = res.locals.user;
  const minLen = ['Student', 'Applicant'].includes(user.role) ? 8 : 12;
  const b = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(minLen).max(72) }).safeParse(req.body);
  if (!b.success) return void res.status(400).json({ error: `New password must be ${minLen}+ characters.` });
  if (!(await bcrypt.compare(b.data.currentPassword, user.passwordHash))) {
    return void res.status(401).json({ error: 'Current password is incorrect' });
  }
  const updated: any = await User.findByIdAndUpdate(
    user.id,
    {
      passwordHash: await bcrypt.hash(b.data.newPassword, 12),
      mustChangePassword: false,
      $inc: { sessionVersion: 1 },
    },
    { new: true }
  );
  const newToken = jwt.sign({ id: user.id, v: updated.sessionVersion }, secret(), { expiresIn: '4h' });
  res.cookie('token', newToken, { ...cookieOpts(req), maxAge: 4 * 3600_000 });
  await Audit.create({ actor: user.id, actorName: user.name, actorRole: user.role, action: 'change-password' });
  res.json({ ok: true, token: newToken, user: publicUser(updated) });
});

// User & Role Management
app.get('/api/users', allow('Super Administrator', 'Administrator'), async (_req, res) => {
  res.json((await User.find().sort({ createdAt: -1 }).limit(300)).map(publicUser));
});

app.get('/api/lecturers', allow('Super Administrator', 'Administrator', 'Academic Director', 'Dean', 'Head of Department'), async (_req, res) => {
  res.json((await User.find({ role: { $in: ['Lecturer', 'Research Supervisor'] }, active: true }).sort('name')).map(publicUser));
});

const NewUser = z.object({
  name: z.string().trim().min(2),
  email: z.string().email(),
  password: z.string().min(12).max(72),
  role: z.enum(ROLES),
  department: z.string().trim().max(150).optional(),
});

app.post('/api/users', allow('Super Administrator', 'Administrator'), async (req, res) => {
  const body = NewUser.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Check the name and email. Passwords need 12 or more characters.' });
  if (body.data.role === 'Super Administrator' && res.locals.user.role !== 'Super Administrator') {
    return void res.status(403).json({ error: 'Only a Super Administrator can create Super Administrator accounts.' });
  }
  const { password, ...data } = body.data;
  try {
    const user = await User.create({ ...data, passwordHash: await bcrypt.hash(password, 12) });
    await Audit.create({
      actor: res.locals.user.id,
      actorName: res.locals.user.name,
      actorRole: res.locals.user.role,
      action: 'create-user',
      target: user.id,
      details: `${user.email} (${user.role})`,
    });
    res.status(201).json(publicUser(user));
  } catch (e: any) {
    if (e.code !== 11000) throw e;
    res.status(409).json({ error: 'That email already has an account' });
  }
});

app.patch('/api/users/:id', allow('Super Administrator', 'Administrator'), async (req, res) => {
  const targetId = String(req.params.id);
  if (!/^[a-f0-9]{24}$/.test(targetId)) return void res.status(400).json({ error: 'Invalid user ID' });
  const b = z.object({ role: z.enum(ROLES).optional(), active: z.boolean().optional(), invalidateSessions: z.boolean().optional() }).safeParse(req.body);
  if (!b.success) return void res.status(400).json({ error: 'Invalid user update' });
  const target: any = await User.findById(targetId);
  if (!target) return void res.status(404).json({ error: 'User not found' });
  if ((target.role === 'Super Administrator' || b.data.role === 'Super Administrator') && res.locals.user.role !== 'Super Administrator') {
    return void res.status(403).json({ error: 'Only a Super Administrator can modify Super Administrator accounts.' });
  }
  const patch: any = {};
  if (b.data.role !== undefined) patch.role = b.data.role;
  if (b.data.active !== undefined) patch.active = b.data.active;
  if (b.data.invalidateSessions || b.data.active === false) patch.$inc = { sessionVersion: 1 };
  const updated = await User.findByIdAndUpdate(targetId, patch, { new: true });
  await Audit.create({
    actor: res.locals.user.id,
    actorName: res.locals.user.name,
    actorRole: res.locals.user.role,
    action: 'update-user',
    target: target.id,
    details: JSON.stringify(b.data),
  });
  res.json(publicUser(updated));
});

// Mount all domain route modules
uploads(app, allow);
admissions(app, allow);
academic(app, allow);
portal(app, allow, awards(app, allow));
lms(app, allow);
finance(app, allow);
adminCms(app, allow);

app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (
    err.name === 'MongooseError' ||
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoServerSelectionError' ||
    err.message?.includes('buffering timed out') ||
    err.message?.includes('Client must be connected')
  ) {
    console.warn('Database temporarily unavailable:', err.message);
    return void res.status(503).json({ error: 'Database temporarily unavailable. Please retry in a moment.' });
  }
  const duplicate = err.code === 11000;
  if (!duplicate) console.error(err.message);
  res.status(duplicate ? 409 : 500).json({ error: duplicate ? 'That record already exists' : 'Something went wrong' });
});

// SEO: Dynamic robots.txt and sitemap.xml reflecting the active public origin
const PUBLIC_SITEMAP_PATHS = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/about', priority: '0.8', changefreq: 'monthly' },
  { path: '/vision-mission', priority: '0.7', changefreq: 'monthly' },
  { path: '/governance', priority: '0.7', changefreq: 'monthly' },
  { path: '/schools', priority: '0.8', changefreq: 'monthly' },
  { path: '/programmes', priority: '0.9', changefreq: 'weekly' },
  { path: '/admissions', priority: '0.9', changefreq: 'weekly' },
  { path: '/entry-requirements', priority: '0.8', changefreq: 'monthly' },
  { path: '/tuition-fees', priority: '0.8', changefreq: 'monthly' },
  { path: '/scholarships', priority: '0.7', changefreq: 'monthly' },
  { path: '/academic-calendar', priority: '0.7', changefreq: 'weekly' },
  { path: '/learning-teaching', priority: '0.7', changefreq: 'monthly' },
  { path: '/student-services', priority: '0.6', changefreq: 'monthly' },
  { path: '/library-resources', priority: '0.6', changefreq: 'monthly' },
  { path: '/research', priority: '0.7', changefreq: 'monthly' },
  { path: '/news', priority: '0.8', changefreq: 'weekly' },
  { path: '/faq', priority: '0.7', changefreq: 'monthly' },
  { path: '/contact', priority: '0.7', changefreq: 'monthly' },
  { path: '/policies', priority: '0.6', changefreq: 'monthly' },
  { path: '/privacy', priority: '0.3', changefreq: 'yearly' },
  { path: '/terms', priority: '0.3', changefreq: 'yearly' },
];

const KNOWN_SPA_PATHS = new Set([
  '/',
  '/about',
  '/vision-mission',
  '/governance',
  '/schools',
  '/programmes',
  '/admissions',
  '/apply',
  '/entry-requirements',
  '/tuition-fees',
  '/scholarships',
  '/academic-calendar',
  '/learning-teaching',
  '/student-services',
  '/library-resources',
  '/research',
  '/news',
  '/faq',
  '/contact',
  '/policies',
  '/privacy',
  '/terms',
  '/verify',
  '/login',
  '/set-password',
]);

function toProgrammeSlug(p: any): string {
  const s = String(p?.name || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || String(p?._id || '');
}

app.get('/robots.txt', (req, res) => {
  const origin = getSiteUrl(req).replace(/\/+$/, '');
  const lines = [
    'User-agent: *',
    'Allow: /',
    'Allow: /student-services',
    'Disallow: /api/',
    'Disallow: /login',
    'Disallow: /set-password',
    'Disallow: /verify/',
    'Disallow: /admin',
    'Disallow: /portal',
    'Disallow: /student/',
    'Disallow: /lecturer',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ];
  res.type('text/plain').send(lines.join('\n'));
});

app.get('/sitemap.xml', async (req, res) => {
  const origin = getSiteUrl(req).replace(/\/+$/, '');
  const lastmod = new Date().toISOString().slice(0, 10);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const entries = [...PUBLIC_SITEMAP_PATHS];
  try {
    const progs: any[] = await Programme.find({ published: { $ne: false } }).sort({ name: 1 });
    for (const p of progs) {
      const slug = toProgrammeSlug(p);
      if (slug) entries.push({ path: `/programmes/${slug}`, priority: '0.8', changefreq: 'monthly' });
    }
  } catch {
    // Keep static institutional URLs if database is temporarily unreachable
  }
  const urls = entries.map(
    (entry) =>
      `  <url>\n    <loc>${esc(origin + entry.path)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
  ).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  res.type('application/xml').send(xml);
});

const web = path.resolve(import.meta.dirname, '../../client/dist');
const webIndex = path.join(web, 'index.html');
if (fs.existsSync(webIndex)) {
  readBaseTemplate(webIndex);
  app.use(express.static(web, { redirect: false, index: false }));
  const PROGRAMME_ALIASES: Record<string, string> = {
    'mba-global-executive': 'master-of-business-administration-global-executive',
    'master-of-business-administration': 'master-of-business-administration-global-executive',
    'msc-computer-science-data-analytics': 'master-of-science-in-computer-science-and-data-analytics',
    'msc-computer-science-and-data-analytics': 'master-of-science-in-computer-science-and-data-analytics',
    'med-educational-leadership': 'master-of-education-in-educational-leadership',
    'ma-public-policy-governance': 'master-of-arts-in-public-policy-and-governance',
    'ma-public-policy-and-governance': 'master-of-arts-in-public-policy-and-governance',
  };
  app.get(/^(?!\/api).*/, async (req, res) => {
    const origin = getSiteUrl(req).replace(/\/+$/, '');
    const reqPath = req.path === '/' ? '/' : req.path.replace(/\/+$/, '');
    const isVerifyRoute = /^\/verify(?:\/[A-Za-z0-9-]+)?$/.test(reqPath);
    const progMatch = reqPath.match(/^\/programmes\/([a-z0-9-]+)$/i);

    if (progMatch) {
      const requested = progMatch[1].toLowerCase();
      const target = PROGRAMME_ALIASES[requested] || requested;
      let matchedProg: any = null;
      let dbFailed = false;
      try {
        const progs: any[] = await Programme.find({ published: { $ne: false } });
        matchedProg =
          progs.find((p) => {
            const slug = toProgrammeSlug(p);
            return slug === target || slug === requested || String(p?._id || '').toLowerCase() === requested;
          }) || null;
      } catch {
        dbFailed = true;
      }
      if (matchedProg) {
        const canonicalSlug = toProgrammeSlug(matchedProg);
        const tpl = loadRouteTemplate(web, `/programmes/${canonicalSlug}`, webIndex);
        const html = injectOriginAndSeo(tpl, origin, buildProgrammeSsrMeta(matchedProg, canonicalSlug, origin));
        return void res.status(200).type('html').send(html);
      }
      if (dbFailed) {
        const tpl = loadRouteTemplate(web, `/programmes/${target}`, webIndex);
        return void res.status(200).type('html').send(injectOriginAndSeo(tpl, origin));
      }
      const tpl = readBaseTemplate(webIndex);
      const notFoundHtml = injectOriginAndSeo(tpl, origin, {
        title: 'Programme Not Found | Global Graduate Institute (GGI)',
        description: 'The requested programme page could not be found on Global Graduate Institute.',
        path: reqPath,
        robots: 'noindex, nofollow, noarchive',
        extraJsonLd: null,
        bodyHtml: `<div class="min-h-screen flex flex-col bg-[#fbf8ef] text-[#252a33] max-w-3xl mx-auto px-6 py-20 text-center space-y-4"><h1>Programme Not Found</h1><p>The programme page you requested is not available. Browse our <a href="/programmes">Master's programmes</a>.</p></div>`,
      });
      return void res.status(404).type('html').send(notFoundHtml);
    }

    if (reqPath === '/login') {
      const tpl = readBaseTemplate(webIndex);
      return void res.status(200).type('html').send(
        injectOriginAndSeo(tpl, origin, {
          title: 'Portal Sign In | Global Graduate Institute',
          description: 'Sign in to the Global Graduate Institute student, lecturer, applicant, or administrator portal.',
          path: '/login',
          robots: 'noindex, nofollow, noarchive',
          extraJsonLd: null,
          bodyHtml: `<div class="min-h-screen flex items-center justify-center bg-[#fbf8ef] p-6"><h1>Portal Sign In</h1></div>`,
        })
      );
    }

    if (reqPath === '/set-password') {
      const tpl = readBaseTemplate(webIndex);
      return void res.status(200).type('html').send(
        injectOriginAndSeo(tpl, origin, {
          title: 'Set Password | Global Graduate Institute',
          description: 'Activate your Global Graduate Institute portal password.',
          path: '/set-password',
          robots: 'noindex, nofollow, noarchive',
          extraJsonLd: null,
          bodyHtml: `<div class="min-h-screen flex items-center justify-center bg-[#fbf8ef] p-6"><h1>Set Your Password</h1></div>`,
        })
      );
    }

    if (isVerifyRoute) {
      const tpl = readBaseTemplate(webIndex);
      return void res.status(200).type('html').send(
        injectOriginAndSeo(tpl, origin, {
          title: 'Verify Official Document | Global Graduate Institute (GGI)',
          description: 'Verify the authenticity of an official Global Graduate Institute certificate or academic transcript.',
          path: reqPath,
          robots: 'noindex, nofollow, noarchive',
          extraJsonLd: null,
          bodyHtml: `<div class="min-h-screen flex items-center justify-center bg-[#fbf8ef] p-6"><h1>Public Document Verification</h1></div>`,
        })
      );
    }

    if (KNOWN_SPA_PATHS.has(reqPath)) {
      const lookupPath = reqPath === '/apply' ? '/admissions' : reqPath;
      const tpl = loadRouteTemplate(web, lookupPath, webIndex);
      return void res.status(200).type('html').send(injectOriginAndSeo(tpl, origin));
    }

    const tpl = readBaseTemplate(webIndex);
    const notFoundHtml = injectOriginAndSeo(tpl, origin, {
      title: 'Page Not Found (404) | Global Graduate Institute (GGI)',
      description: 'The requested page could not be found on Global Graduate Institute.',
      path: reqPath,
      robots: 'noindex, nofollow, noarchive',
      extraJsonLd: null,
      bodyHtml: `<div class="min-h-screen flex flex-col bg-[#fbf8ef] text-[#252a33] max-w-3xl mx-auto px-6 py-20 text-center space-y-4"><h1>Page Not Found</h1><p>The page ${escapeHtml(reqPath)} does not exist. Return to <a href="/">Global Graduate Institute</a> or browse <a href="/programmes">Master's programmes</a>.</p></div>`,
    });
    res.status(404).type('html').send(notFoundHtml);
  });
} else {
  // Backend-only deployment mode (e.g., Render Web Service paired with Cloudflare Pages frontend)
  app.get('/', (_req, res) => {
    res.json({ status: 'ok', service: 'ggi-api', health: '/api/health' });
  });
  app.use((req, res) => {
    res.status(404).json({ error: `Not found: ${req.path}` });
  });
}
