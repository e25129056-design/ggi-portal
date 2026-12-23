import type { Express, RequestHandler } from 'express';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Audit, Credential, Role, Semester, Student, User } from './models.js';
import { getSiteUrl } from './awards.js';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const id = z.string().regex(/^[a-f0-9]{24}$/);

export function buildSimpleStudentPassword(fullName: string, admissionYear: number | string): string {
  const firstWord = String(fullName || '').trim().split(/\s+/)[0] || 'student';
  const cleanFirst = firstWord.toLowerCase().replace(/[^a-z0-9]/g, '') || 'student';
  return `${cleanFirst}${admissionYear}`;
}

export function portal(app: Express, allow: (...r: Role[]) => RequestHandler, sendPdf: RequestHandler) {
  const me = (res: any) =>
    Student.findOne({ $or: [{ userId: res.locals.user.id }, { email: String(res.locals.user.email || '').toLowerCase() }] });

  // Registrar provisions simple initial password (firstname + admission year) and/or one-time link
  app.post('/api/students/:id/invite', allow('Super Administrator', 'Administrator', 'Academic Registrar', 'Registrar'), async (req, res) => {
    const rawId = String(req.params.id);
    const student: any = id.safeParse(rawId).success && (await Student.findById(rawId));
    if (!student) return void res.status(400).json({ error: 'Student not found' });

    let user: any = await User.findOne({ email: student.email });
    if (user && user.role !== 'Student') return void res.status(409).json({ error: 'That email belongs to a staff account' });

    const simplePassword = buildSimpleStudentPassword(student.name, student.admissionYear || new Date().getFullYear());
    const forceInitial = Boolean(req.body?.setInitialPassword);
    const shouldApplyInitial = !user || Boolean(user.inviteHash) || forceInitial;

    const token = randomBytes(32).toString('hex');
    const inviteExpires = new Date(Date.now() + 24 * 3600_000);

    if (!user) {
      user = await User.create({
        name: student.name,
        email: student.email,
        role: 'Student',
        passwordHash: await bcrypt.hash(simplePassword, 12),
        mustChangePassword: true,
        inviteHash: hash(token),
        inviteExpires,
      });
    } else {
      const patch: Record<string, any> = {
        inviteHash: hash(token),
        inviteExpires,
      };
      if (shouldApplyInitial) {
        patch.passwordHash = await bcrypt.hash(simplePassword, 12);
        patch.mustChangePassword = true;
        patch.sessionVersion = Number(user.sessionVersion || 0) + 1;
      }
      user = await User.findByIdAndUpdate(user.id, patch, { new: true });
    }

    if (!student.userId) await Student.findByIdAndUpdate(student.id, { userId: user.id });

    await Audit.create({
      actor: res.locals.user.id,
      actorName: res.locals.user.name,
      actorRole: res.locals.user.role,
      action: shouldApplyInitial ? 'student-set-initial-password' : 'student-invite',
      target: user.id,
      details: student.studentId,
    });

    const siteUrl = getSiteUrl(req);
    res.json({
      email: student.email,
      studentName: student.name,
      studentCode: student.studentId,
      initialPassword: shouldApplyInitial ? simplePassword : undefined,
      suggestedInitialPassword: simplePassword,
      passwordApplied: shouldApplyInitial,
      loginUrl: `${siteUrl}/login`,
      link: `${siteUrl}/set-password#${token}`,
    });
  });

  app.post('/api/set-password', rateLimit({ windowMs: 15 * 60_000, limit: 10 }), async (req, res) => {
    const b = z.object({ token: z.string().length(64), password: z.string().min(8).max(72) }).safeParse(req.body);
    const user =
      b.success &&
      (await User.findOneAndUpdate(
        { inviteHash: hash(b.data.token), inviteExpires: { $gt: new Date() } },
        {
          passwordHash: await bcrypt.hash(b.data.password, 12),
          mustChangePassword: false,
          $unset: { inviteHash: 1, inviteExpires: 1 },
          $inc: { sessionVersion: 1 },
        }
      ));
    if (!user) return void res.status(400).json({ error: 'Use 8 or more characters. If it still fails, ask the registry for a new link.' });
    res.json({ ok: true });
  });

  app.get('/api/my/records', allow('Student'), async (_req, res) => {
    const student: any = await me(res);
    if (!student) return void res.json({ semesters: [], documents: [] });
    res.json({
      studentId: student.studentId,
      semesters: await Semester.find({ student: student._id, status: 'Approved' }).sort({ startDate: 1 }),
      documents: await Credential.find({ student: student._id, revoked: false }).select('code type issuedAt createdAt'),
    });
  });

  app.get('/api/my/credentials/:code/pdf', allow('Student'), async (req, res, next) => {
    const student: any = await me(res);
    const code = String(req.params.code || '').trim().toUpperCase();
    const own = student && (await Credential.exists({ code, student: student._id }));
    if (!own) return void res.status(404).json({ error: 'Document not found' });
    req.params.code = code;
    sendPdf(req, res, next);
  });
}
