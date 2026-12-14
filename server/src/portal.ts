import type { Express, RequestHandler } from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { User, Audit, Role } from './models.js';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');

export function portal(app: Express, allow: (...r: Role[]) => RequestHandler, sendPdf: RequestHandler) {
  const model = (n: string) => mongoose.model(n);
  const me = (res: any) => model('Student').findOne({ email: res.locals.user.email });

  // Registrar creates a one-time link; creating another one also resets a forgotten password
  app.post('/api/students/:id/invite', allow('Super Administrator', 'Registrar'), async (req, res) => {
    const id = String(req.params.id);
    const student: any = mongoose.isValidObjectId(id) && await model('Student').findById(id);
    if (!student || !process.env.SITE_URL) return void res.status(400).json({ error: 'Check the student and SITE_URL' });
    let user = await User.findOne({ email: student.email });
    if (user && user.role !== 'Student') return void res.status(409).json({ error: 'That email belongs to a staff account' });
    user ??= new User({ name: student.name, email: student.email, role: 'Student', passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 12) });
    const token = randomBytes(32).toString('hex');
    user.set({ inviteHash: hash(token), inviteExpires: new Date(Date.now() + 24 * 3600_000) });
    await user.save();
    await Audit.create({ actor: res.locals.user.id, action: 'student-invite', target: user.id });
    res.json({ link: `${process.env.SITE_URL}/set-password#${token}` });
  });

  app.post('/api/set-password', rateLimit({ windowMs: 15 * 60_000, limit: 10 }), async (req, res) => {
    const b = z.object({ token: z.string().length(64), password: z.string().min(12).max(72) }).safeParse(req.body);
    const user = b.success && await User.findOneAndUpdate(
      { inviteHash: hash(b.data.token), inviteExpires: { $gt: new Date() } },
      { passwordHash: await bcrypt.hash(b.data.password, 12), $unset: { inviteHash: 1, inviteExpires: 1 }, $inc: { sessionVersion: 1 } });
    if (!user) return void res.status(400).json({ error: 'Use 12 or more characters. If it still fails, ask the registry for a new link.' });
    res.json({ ok: true });
  });

  app.get('/api/my/records', allow('Student'), async (_req, res) => {
    const student: any = await me(res);
    if (!student) return void res.json({ semesters: [], documents: [] });
    res.json({
      studentId: student.studentId,
      semesters: await model('Semester').find({ student: student._id, status: 'Approved' }).sort({ startDate: 1 }),
      documents: await model('Credential').find({ student: student._id, revoked: false }).select('code type createdAt')
    });
  });
  app.get('/api/my/credentials/:code/pdf', allow('Student'), async (req, res, next) => {
    const student: any = await me(res);
    const own = student && await model('Credential').exists({ code: String(req.params.code), student: student._id });
    if (!own) return void res.status(404).json({ error: 'Document not found' });
    sendPdf(req, res, next);
  });
}
