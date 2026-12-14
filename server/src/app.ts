import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import { z } from 'zod';
import { User, Audit, ROLES, Role } from './models.js';
import { academic } from './academic.js';
import { awards } from './awards.js';
import { portal } from './portal.js';

export const app = express();
app.set('trust proxy', 1);
app.use(helmet(), express.json({ limit: '50kb' }), cookieParser());

// CSRF defence: state-changing requests need a header other sites cannot send
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && req.get('x-ggi') !== '1') return void res.status(403).json({ error: 'Request blocked' });
  next();
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'ggi-api' }));

const secret = () => process.env.JWT_SECRET!;
const cookie = () => ({ httpOnly: true, sameSite: 'strict' as const, secure: process.env.NODE_ENV === 'production' });
const publicUser = (u: any) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active });

function allow(...roles: Role[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    let id: string, v: number;
    try { ({ id, v } = jwt.verify(req.cookies.token, secret()) as { id: string; v: number }); }
    catch { return void res.status(401).json({ error: 'Please sign in' }); }
    const user = await User.findById(id);
    if (!user?.active || user.sessionVersion !== v) return void res.status(401).json({ error: 'Please sign in' });
    if (roles.length && !roles.includes(user.role as Role)) return void res.status(403).json({ error: 'You do not have permission' });
    res.locals.user = user;
    next();
  };
}

const Login = z.object({ email: z.string().email(), password: z.string().min(1).max(72) });
app.post('/api/login', rateLimit({ windowMs: 15 * 60_000, limit: 10 }), async (req, res) => {
  const body = Login.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Enter a valid email and password' });
  const user = await User.findOne({ email: body.data.email.toLowerCase() });
  if (!user?.active || !(await bcrypt.compare(body.data.password, user.passwordHash)))
    return void res.status(401).json({ error: 'Email or password is incorrect' });
  res.cookie('token', jwt.sign({ id: user.id, v: user.sessionVersion }, secret(), { expiresIn: '2h' }), { ...cookie(), maxAge: 2 * 3600_000 });
  await Audit.create({ actor: user.id, action: 'login' });
  res.json(publicUser(user));
});
app.post('/api/logout', (_req, res) => { res.clearCookie('token', cookie()).json({ ok: true }); });
app.get('/api/me', allow(), (_req, res) => { res.json(publicUser(res.locals.user)); });

app.get('/api/users', allow('Super Administrator'), async (_req, res) => {
  res.json((await User.find().sort({ createdAt: -1 }).limit(200)).map(publicUser));
});
const NewUser = z.object({ name: z.string().trim().min(2), email: z.string().email(), password: z.string().min(12).max(72), role: z.enum(ROLES) });
app.post('/api/users', allow('Super Administrator'), async (req, res) => {
  const body = NewUser.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Check the name and email. Passwords need 12 or more characters.' });
  const { password, ...data } = body.data;
  try {
    const user = await User.create({ ...data, passwordHash: await bcrypt.hash(password, 12) });
    await Audit.create({ actor: res.locals.user.id, action: 'create-user', target: user.id });
    res.status(201).json(publicUser(user));
  } catch (e: any) {
    if (e.code !== 11000) throw e;
    res.status(409).json({ error: 'That email already has an account' });
  }
});

academic(app, allow);
portal(app, allow, awards(app, allow));
app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
  const duplicate = err.code === 11000;
  if (!duplicate) console.error(err.message);
  res.status(duplicate ? 409 : 500).json({ error: duplicate ? 'That record already exists' : 'Something went wrong' });
});

const web = path.resolve(import.meta.dirname, '../../client/dist');
app.use(express.static(web));
app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(web, 'index.html')));
