import type { Express, Request, RequestHandler } from 'express';
import { randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { z } from 'zod';
import {
  Audit,
  Credential,
  Graduation,
  Programme,
  Role,
  Semester,
  Setting,
  Student,
  TranscriptRequest,
  User,
} from './models.js';
import { gpa, gradeFromEntry, GpaRules, Scale } from './grading.js';
import { evaluateGraduationEligibility } from './academic.js';
import { createNotification } from './notify.js';
import { ensureImageFileForPdf, resolveImageFileForPdf } from './uploads.js';

const GGI = 'Global Graduate Institute';
const id = z.string().regex(/^[a-f0-9]{24}$/);
const mark = z.coerce.number().min(0).max(100);
const scaleBody = z
  .object({
    assignmentWeight: mark,
    passMark: mark,
    bands: z.array(z.object({ letter: z.string().min(1).max(3), min: mark, points: z.coerce.number().min(0).max(10) })).min(2),
  })
  .refine((s) => s.bands.some((b) => b.min === 0));

const gpaRulesBody = z.object({
  minGraduationCgpa: z.coerce.number().min(0).max(10),
  requireFinancialClearance: z.boolean(),
  roundingDecimals: z.coerce.number().int().min(1).max(3),
  allowRetakeReplacement: z.boolean(),
});

export function getSiteUrl(req: Request) {
  const candidates = [process.env.SITE_URL?.trim(), process.env.FRONTEND_URL?.trim()].filter(Boolean) as string[];
  for (const envUrl of candidates) {
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(envUrl)) {
      return envUrl.replace(/\/+$/, '');
    }
  }
  const origin = req.get('origin');
  if (origin && /^https?:\/\//i.test(origin)) return origin.replace(/\/+$/, '');
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  const host = req.get('x-forwarded-host') || req.get('host');
  if (host) return `${proto}://${host}`;
  return (candidates[0] || 'http://localhost:3000').replace(/\/+$/, '');
}

export function drawGgiCrest(doc: PDFKit.PDFDocument, cx: number, cy: number) {
  doc.save();
  doc
    .moveTo(cx - 22, cy - 22)
    .lineTo(cx + 22, cy - 22)
    .lineTo(cx + 22, cy + 4)
    .quadraticCurveTo(cx + 22, cy + 20, cx, cy + 28)
    .quadraticCurveTo(cx - 22, cy + 20, cx - 22, cy + 4)
    .closePath()
    .fillAndStroke('#0b1f4b', '#c9a227');
  // Open book motif in gold
  doc
    .moveTo(cx - 12, cy - 8)
    .lineTo(cx, cy - 4)
    .lineTo(cx + 12, cy - 8)
    .lineTo(cx + 12, cy + 8)
    .lineTo(cx, cy + 12)
    .lineTo(cx - 12, cy + 8)
    .closePath()
    .lineWidth(1.5)
    .stroke('#c9a227');
  doc.moveTo(cx, cy - 4).lineTo(cx, cy + 12).stroke('#c9a227');
  doc.restore();
}

export function awards(app: Express, allow: (...r: Role[]) => RequestHandler) {
  const registry = allow('Super Administrator', 'Administrator', 'Academic Registrar', 'Registrar');
  const approvers = allow('Super Administrator', 'Administrator', 'Examination Officer', 'Academic Director');
  const director = allow('Super Administrator', 'Administrator', 'Academic Director');
  const viewers = allow(
    'Super Administrator',
    'Administrator',
    'Academic Registrar',
    'Registrar',
    'Academic Director',
    'Examination Officer'
  );
  const log = (res: any, action: string, target: unknown, details = '') =>
    Audit.create({
      actor: res.locals.user.id,
      actorName: res.locals.user.name,
      actorRole: res.locals.user.role,
      action,
      target: String(target),
      details,
    });
  const bad = (res: any, error: string) => res.status(400).json({ error });
  const approved = (student: unknown) => Semester.find({ student, status: 'Approved', institution: GGI }).sort({ number: 1 }).lean();

  app.get('/api/grade-scale', allow(), async (_req, res) => {
    const s: any = await Setting.findById('scale');
    res.json(s?.scale ?? null);
  });

  app.post('/api/grade-scale', allow('Super Administrator', 'Administrator'), async (req, res) => {
    const b = scaleBody.safeParse(req.body);
    if (!b.success) return void bad(res, 'Check the scale. One band must start at 0.');
    await Setting.findByIdAndUpdate('scale', { scale: b.data }, { upsert: true });
    await log(res, 'set-grade-scale', 'scale', JSON.stringify(b.data));
    res.json({ ok: true });
  });

  app.get('/api/gpa-rules', allow(), async (_req, res) => {
    const s: any = await Setting.findById('gpaRules');
    res.json(
      s?.gpaRules ?? {
        minGraduationCgpa: 2.0,
        requireFinancialClearance: true,
        roundingDecimals: 2,
        allowRetakeReplacement: true,
      }
    );
  });

  app.post('/api/gpa-rules', allow('Super Administrator', 'Administrator', 'Academic Director'), async (req, res) => {
    const b = gpaRulesBody.safeParse(req.body);
    if (!b.success) return void bad(res, 'Invalid GPA rules');
    await Setting.findByIdAndUpdate('gpaRules', { gpaRules: b.data }, { upsert: true });
    await log(res, 'set-gpa-rules', 'gpaRules', JSON.stringify(b.data));
    res.json({ ok: true });
  });

  app.post('/api/semesters/:id/scores', registry, async (req, res) => {
    const scoreLine = z.object({
      code: z.string().trim(),
      assignment: mark.optional(),
      exam: mark.optional(),
      final: mark.optional(),
      letter: z.string().trim().max(5).optional(),
    });
    const b = z.object({ scores: z.array(scoreLine) }).safeParse(req.body);
    const semId = String(req.params.id);
    const sem: any = id.safeParse(semId).success && (await Semester.findById(semId));
    const scale = ((await Setting.findById('scale')) as any)?.scale as Scale | undefined;
    const rulesDoc: any = await Setting.findById('gpaRules');
    const decimals = rulesDoc?.gpaRules?.roundingDecimals ?? 2;
    if (!b.success || !sem || sem.status !== 'Draft' || sem.institution !== GGI)
      return void bad(res, `Enter scores only for a draft ${GGI} semester`);
    if (!scale) return void bad(res, 'Set the grading scale first');
    for (const m of sem.modules) {
      const s = b.data.scores.find((x) => x.code === m.code);
      if (!s) return void bad(res, `Missing scores for ${m.code}`);
      const g = gradeFromEntry(scale, s);
      if (!g) return void bad(res, `Provide valid marks (0–100) or grade letter for ${m.code}`);
      const patch = { ...g, enteredBy: res.locals.user.name, updatedAt: new Date().toISOString() };
      if (typeof m.set === 'function') m.set(patch);
      else Object.assign(m, patch);
    }
    sem.set({ status: 'Submitted', gpa: gpa(sem.modules, decimals), submittedBy: res.locals.user.id });
    await sem.save();
    await log(res, 'submit-results', sem.id);
    res.json({ ok: true });
  });

  app.post('/api/semesters/:id/approve', approvers, async (req, res) => {
    const semId = String(req.params.id);
    if (!id.safeParse(semId).success) return void bad(res, 'Invalid semester');
    const existing: any = await Semester.findById(semId);
    if (!existing || existing.status !== 'Submitted') return void bad(res, 'Semester results must be in Submitted status');
    const isSelfSubmit = String(existing.submittedBy || '') === String(res.locals.user.id);
    const allowHistoricalSelfApprove = Boolean(existing.isHistorical) && res.locals.user.role === 'Super Administrator';
    if (isSelfSubmit && !allowHistoricalSelfApprove) {
      return void res.status(403).json({ error: 'Only results submitted by someone else can be approved' });
    }
    const sem: any = await Semester.findByIdAndUpdate(
      existing._id,
      { status: 'Approved', approvedBy: res.locals.user.id, approvedAt: new Date().toISOString() },
      { new: true }
    );
    const stu: any = await Student.findById(String(sem.student));
    if (stu?.userId) {
      await createNotification({
        userId: String(stu.userId),
        title: `Official Results Released — Semester ${sem.number}`,
        message: `Your official results for ${sem.academicYear} Semester ${sem.number} (GPA ${sem.gpa}) have been approved and released.`,
        category: 'Results',
        createdBy: res.locals.user.id,
        emailTo: stu.email,
      });
    }
    await log(res, allowHistoricalSelfApprove && isSelfSubmit ? 'approve-historical-results' : 'approve-results', sem.id);
    res.json({ ok: true });
  });

  app.post('/api/students/:id/graduate', director, async (req, res) => {
    if (req.body.confirmed !== 'yes') return void bad(res, 'Confirm dissertation, integrity and finance checks');
    const studentId = String(req.params.id);
    if (!id.safeParse(studentId).success) return void bad(res, 'Student not found');
    const check = await evaluateGraduationEligibility(studentId);
    if (!check.eligible) {
      return void bad(res, `Not eligible: ${check.reasons.join('; ')}`);
    }
    if (check.alreadyGraduated) return void bad(res, 'Student has already been approved for graduation');
    const student: any = await Student.findById(studentId);
    await Graduation.create({
      student: student._id,
      approvedBy: res.locals.user._id || res.locals.user.id,
      cgpa: check.cgpa,
      totalCredits: check.creditsEarned,
      financialCleared: check.outstandingBalance === 0,
      notes: String(req.body.notes || ''),
    });
    await student.updateOne({ status: 'Graduated' });
    if (student.userId) {
      await createNotification({
        userId: String(student.userId),
        title: 'Graduation Approved',
        message: `Congratulations! Your graduation has been approved by the Academic Directorate (CGPA ${check.cgpa}).`,
        category: 'Graduation',
        createdBy: res.locals.user.id,
        emailTo: student.email,
      });
    }
    await log(res, 'approve-graduation', student.id);
    res.json({ ok: true });
  });

  app.get('/api/students/:id/credentials', viewers, async (req, res) => {
    const studentId = String(req.params.id);
    if (!id.safeParse(studentId).success) return void bad(res, 'Student not found');
    res.json(await Credential.find({ student: studentId }).sort('createdAt'));
  });

  app.get('/api/credentials', viewers, async (_req, res) => {
    res.json(await Credential.find().sort({ createdAt: -1 }).limit(200));
  });

  const parseIssuedDate = (c: any): Date => {
    const raw = String(c?.issuedAt || c?.createdAt || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return new Date(`${raw}T12:00:00Z`);
    const dt = raw ? new Date(raw) : new Date();
    return Number.isNaN(dt.getTime()) ? new Date() : dt;
  };
  const formatIssuedIso = (c: any): string => {
    const raw = String(c?.issuedAt || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    return parseIssuedDate(c).toISOString().slice(0, 10);
  };

  app.post('/api/students/:id/credentials', registry, async (req, res) => {
    const rawIssuedAt = typeof req.body?.issuedAt === 'string' && req.body.issuedAt.trim() ? req.body.issuedAt.trim() : undefined;
    const parsedReq = z
      .object({
        type: z.enum(['Certificate', 'Transcript']),
        issuedAt: z.string().date().optional(),
      })
      .safeParse({ type: req.body?.type, issuedAt: rawIssuedAt });
    const studentId = String(req.params.id);
    const student: any = id.safeParse(studentId).success && (await Student.findById(studentId));
    if (!student || !parsedReq.success) return void bad(res, 'Check the request');
    const { type, issuedAt } = parsedReq.data;
    if (type === 'Certificate' && !(await Graduation.exists({ student: student._id })))
      return void bad(res, 'Graduation has not been approved');
    const semesters: any[] = await approved(student._id);
    if (!semesters.length) return void bad(res, 'There are no approved results');
    const programme: any = await Programme.findById(student.programme);
    const stuUser: any = student.userId ? await User.findById(String(student.userId)) : null;
    const rulesDoc: any = await Setting.findById('gpaRules');
    const decimals = (rulesDoc?.gpaRules as GpaRules | undefined)?.roundingDecimals ?? 2;
    const graduated = Boolean(await Graduation.exists({ student: student._id }));
    const finalIssuedAt = issuedAt || new Date().toISOString().slice(0, 10);
    let code = '';
    let created = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      code = randomBytes(10).toString('hex').toUpperCase();
      try {
        await Credential.create({
          code,
          student: student._id,
          type,
          issuedAt: finalIssuedAt,
          data: {
            name: student.name,
            studentId: student.studentId,
            avatarUrl: student.avatarUrl || stuUser?.avatarUrl || '',
            programme: programme?.name || 'Postgraduate Programme',
            awardLevel: programme?.awardLevel || 'Postgraduate Award',
            graduated,
            cgpa: gpa(
              semesters.flatMap((s) => s.modules),
              decimals
            ),
            semesters: type === 'Transcript' ? semesters : undefined,
          },
        });
        created = true;
        break;
      } catch (e: any) {
        if (e?.code !== 11000) throw e;
      }
    }
    if (!created) return void res.status(503).json({ error: 'Unable to allocate unique verification code. Please retry.' });
    if (student.userId) {
      await createNotification({
        userId: String(student.userId),
        title: `${type} Issued (${code})`,
        message: `Your official ${type.toLowerCase()} is now available in your Student Portal.`,
        category: 'Certificate',
        createdBy: res.locals.user.id,
        emailTo: student.email,
      });
    }
    await log(res, 'issue-' + type, code, `${student.studentId} (Issued ${finalIssuedAt})`);
    res.status(201).json({ code, type, issuedAt: finalIssuedAt, verificationUrl: `${getSiteUrl(req)}/verify/${code}` });
  });

  app.patch('/api/credentials/:code', registry, async (req, res) => {
    const code = String(req.params.code).toUpperCase();
    const existing: any = await Credential.findOne({ code });
    if (!existing) return void res.status(404).json({ error: 'Credential not found' });

    const rawIssuedAt = typeof req.body?.issuedAt === 'string' && req.body.issuedAt.trim() ? req.body.issuedAt.trim() : undefined;
    const editSchema = z.object({
      issuedAt: z.string().date().optional(),
      name: z.string().trim().min(2).max(200).optional(),
      studentId: z.string().trim().min(2).max(40).optional(),
      programme: z.string().trim().min(2).max(200).optional(),
      awardLevel: z.string().trim().max(120).optional(),
      graduated: z.boolean().optional(),
      cgpa: z.coerce.number().min(0).max(10).optional(),
      syncFromRecords: z.boolean().optional(),
      semesters: z
        .array(
          z.object({
            number: z.coerce.number().int().positive().max(30),
            academicYear: z.string().trim().min(2).max(60),
            gpa: z.coerce.number().min(0).max(10).optional(),
            modules: z
              .array(
                z.object({
                  code: z.string().trim().min(1).max(30),
                  title: z.string().trim().min(1).max(200),
                  credits: z.coerce.number().positive().max(200),
                  final: z.coerce.number().min(0).max(100).optional(),
                  letter: z.string().trim().max(5).optional(),
                  points: z.coerce.number().min(0).max(10).optional(),
                  passed: z.boolean().optional(),
                })
              )
              .min(1)
              .max(40),
          })
        )
        .optional(),
    });

    const parsed = editSchema.safeParse({ ...req.body, issuedAt: rawIssuedAt });
    if (!parsed.success) return void bad(res, 'Check the credential fields and date format (YYYY-MM-DD)');
    const b = parsed.data;

    const rulesDoc: any = await Setting.findById('gpaRules');
    const decimals = (rulesDoc?.gpaRules as GpaRules | undefined)?.roundingDecimals ?? 2;
    const scale = ((await Setting.findById('scale')) as any)?.scale as Scale | undefined;

    let nextData: any = { ...(existing.data || {}) };

    if (b.syncFromRecords && existing.student) {
      const stu: any = await Student.findById(String(existing.student));
      if (stu) {
        const prog: any = stu.programme ? await Programme.findById(String(stu.programme)) : null;
        const stuUser: any = stu.userId ? await User.findById(String(stu.userId)) : null;
        const sems: any[] = await approved(stu._id);
        const graduated = Boolean(await Graduation.exists({ student: stu._id }));
        nextData = {
          ...nextData,
          name: stu.name,
          studentId: stu.studentId,
          avatarUrl: stu.avatarUrl || stuUser?.avatarUrl || nextData.avatarUrl || '',
          programme: prog?.name || nextData.programme,
          awardLevel: prog?.awardLevel || nextData.awardLevel,
          graduated,
          cgpa: sems.length ? gpa(sems.flatMap((s) => s.modules), decimals) : nextData.cgpa,
          semesters: existing.type === 'Transcript' && sems.length ? sems : nextData.semesters,
        };
      }
    }

    if (b.name !== undefined) nextData.name = b.name;
    if (b.studentId !== undefined) nextData.studentId = b.studentId;
    if (b.programme !== undefined) nextData.programme = b.programme;
    if (b.awardLevel !== undefined) nextData.awardLevel = b.awardLevel;
    if (b.graduated !== undefined) nextData.graduated = b.graduated;

    if (b.semesters !== undefined && existing.type === 'Transcript') {
      const normalizedSems = b.semesters.map((s) => {
        const mods = s.modules.map((m) => {
          const out: any = {
            code: m.code.toUpperCase(),
            title: m.title,
            credits: m.credits,
          };
          if (m.final !== undefined) out.final = m.final;
          if (m.letter !== undefined && m.letter !== '') out.letter = m.letter;
          if (m.points !== undefined) out.points = m.points;
          if (scale && (out.points === undefined || !out.letter)) {
            const computed = gradeFromEntry(scale, {
              final: m.final,
              letter: m.letter,
            });
            if (computed) {
              if (out.final === undefined) out.final = computed.final;
              if (!out.letter) out.letter = computed.letter;
              if (out.points === undefined) out.points = computed.points;
              if (m.passed === undefined) out.passed = computed.passed;
            }
          }
          if (m.passed !== undefined) out.passed = m.passed;
          else if (out.passed === undefined) out.passed = Number(out.points ?? 0) > 0;
          return out;
        });
        return {
          number: s.number,
          academicYear: s.academicYear,
          modules: mods,
          gpa: s.gpa !== undefined ? s.gpa : gpa(mods, decimals),
        };
      });
      nextData.semesters = normalizedSems;
      if (b.cgpa === undefined) {
        nextData.cgpa = gpa(normalizedSems.flatMap((s) => s.modules), decimals);
      }
    }

    if (b.cgpa !== undefined) nextData.cgpa = b.cgpa;

    const updatePayload: any = { data: nextData };
    if (b.issuedAt !== undefined) updatePayload.issuedAt = b.issuedAt;

    const updated: any = await Credential.findOneAndUpdate({ code }, updatePayload, { new: true });
    await log(res, 'update-credential', code, `${nextData.name} (Issued ${updated?.issuedAt || formatIssuedIso(updated)})`);
    res.json(updated);
  });

  app.post('/api/credentials/:code/revoke', registry, async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{6,40}$/.test(code)) return void bad(res, 'Invalid credential code');
    const b = z.object({ reason: z.string().trim().max(300).optional() }).safeParse(req.body ?? {});
    if (!b.success) return void bad(res, 'Invalid revocation reason');
    const c: any = await Credential.findOneAndUpdate(
      { code },
      { revoked: true, revokedReason: b.data.reason || 'Revoked by Academic Registry', revokedBy: res.locals.user.id },
      { new: true }
    );
    if (!c) return void bad(res, 'Credential not found');
    await log(res, 'revoke', code);
    res.json({ ok: true });
  });

  // Transcript requests queue
  app.get('/api/transcript-requests', viewers, async (_req, res) => {
    const list: any[] = await TranscriptRequest.find().sort({ createdAt: -1 }).limit(100).lean();
    const students: any[] = await Student.find().lean();
    const sMap = new Map(students.map((s) => [String(s._id), s]));
    res.json(
      list.map((r) => ({
        ...r,
        studentName: sMap.get(String(r.studentId))?.name || 'Student',
        studentCode: sMap.get(String(r.studentId))?.studentId || '',
      }))
    );
  });

  app.post('/api/transcript-requests/:id/issue', registry, async (req, res) => {
    const trId = String(req.params.id);
    if (!id.safeParse(trId).success) return void bad(res, 'Invalid request');
    const tr: any = await TranscriptRequest.findById(trId);
    if (!tr) return void res.status(404).json({ error: 'Transcript request not found' });
    if (tr.status === 'Issued' && tr.credentialCode) {
      return void res.status(409).json({ error: 'This transcript request has already been issued.', code: tr.credentialCode });
    }
    const student: any = await Student.findById(String(tr.studentId));
    if (!student) return void bad(res, 'Student not found');
    const semesters: any[] = await approved(student._id);
    if (!semesters.length) return void bad(res, 'No approved results found for this student');
    const programme: any = await Programme.findById(student.programme);
    const stuUser: any = student.userId ? await User.findById(String(student.userId)) : null;
    const graduated = Boolean(await Graduation.exists({ student: student._id }));
    let code = '';
    let created = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      code = randomBytes(10).toString('hex').toUpperCase();
      try {
        await Credential.create({
          code,
          student: student._id,
          type: 'Transcript',
          issuedAt: new Date().toISOString().slice(0, 10),
          data: {
            name: student.name,
            studentId: student.studentId,
            avatarUrl: student.avatarUrl || stuUser?.avatarUrl || '',
            programme: programme?.name || 'Postgraduate Programme',
            awardLevel: programme?.awardLevel || 'Postgraduate Award',
            graduated,
            cgpa: gpa(semesters.flatMap((s) => s.modules)),
            semesters,
          },
        });
        created = true;
        break;
      } catch (e: any) {
        if (e?.code !== 11000) throw e;
      }
    }
    if (!created) return void res.status(503).json({ error: 'Unable to allocate unique verification code. Please retry.' });
    tr.set({ status: 'Issued', credentialCode: code, processedBy: res.locals.user.id });
    await tr.save();
    await createNotification({
      userId: String(tr.userId),
      title: 'Official Transcript Issued',
      message: `Your requested transcript (${code}) has been issued and is ready for download.`,
      category: 'Certificate',
      createdBy: res.locals.user.id,
    });
    await log(res, 'issue-transcript-request', code);
    res.json({ ok: true, code });
  });

  app.post('/api/transcript-requests/:id/reject', registry, async (req, res) => {
    const trId = String(req.params.id);
    if (!id.safeParse(trId).success) return void bad(res, 'Invalid request');
    const b = z.object({ notes: z.string().trim().max(500).optional() }).safeParse(req.body ?? {});
    if (!b.success) return void bad(res, 'Invalid notes');
    const tr: any = await TranscriptRequest.findByIdAndUpdate(
      trId,
      { status: 'Rejected', notes: b.data.notes || '', processedBy: res.locals.user.id },
      { new: true }
    );
    if (!tr) return void res.status(404).json({ error: 'Request not found' });
    await createNotification({
      userId: String(tr.userId),
      title: 'Transcript Request Declined',
      message: tr.notes || 'Please contact the Academic Registry for details.',
      category: 'Certificate',
      createdBy: res.locals.user.id,
    });
    res.json({ ok: true });
  });

  const drawStar = (doc: PDFKit.PDFDocument, cx: number, cy: number, rOuter: number, rInner: number, color: string) => {
    doc.save();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? rOuter : rInner;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) doc.moveTo(x, y);
      else doc.lineTo(x, y);
    }
    doc.closePath().fill(color);
    doc.restore();
  };

  const drawOrnateCrest = (doc: PDFKit.PDFDocument, cx: number, cy: number, scale = 1) => {
    doc.save();
    doc.translate(cx, cy).scale(scale);
    // Gold laurel wreath arcs left and right
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const angle = (Math.PI * 0.62) - i * 0.19;
        const rx = side * Math.sin(angle) * 29;
        const ry = Math.cos(angle) * 27 - 1;
        doc.save();
        doc.translate(rx, ry).rotate(side * (-angle + Math.PI * 0.35));
        doc.ellipse(0, 0, 4.8, 2.1).fill('#d4ab2c');
        doc.restore();
      }
    }
    // Shield
    doc
      .moveTo(-20, -21)
      .lineTo(20, -21)
      .lineTo(20, 2)
      .quadraticCurveTo(20, 18, 0, 26)
      .quadraticCurveTo(-20, 18, -20, 2)
      .closePath()
      .lineWidth(2)
      .fillAndStroke('#0b1f4b', '#d4ab2c');
    // Star at top of shield
    drawStar(doc, 0, -14, 4.2, 1.8, '#e2be47');
    // Open book
    doc
      .moveTo(-11, -7)
      .lineTo(0, -3)
      .lineTo(11, -7)
      .lineTo(11, 6)
      .lineTo(0, 10)
      .lineTo(-11, 6)
      .closePath()
      .lineWidth(1.4)
      .stroke('#e2be47');
    doc.moveTo(0, -3).lineTo(0, 10).stroke('#e2be47');
    doc.moveTo(-8, -2).lineTo(-2, 0).moveTo(8, -2).lineTo(2, 0).lineWidth(0.9).stroke('#e2be47');
    doc.moveTo(-8, 2).lineTo(-2, 4).moveTo(8, 2).lineTo(2, 4).lineWidth(0.9).stroke('#e2be47');
    // GGI text
    doc.fillColor('#e2be47').font('Times-Bold').fontSize(8.5).text('GGI', -16, 11.5, { width: 32, align: 'center', lineBreak: false });
    doc.restore();
  };

  const drawWatermarkCrest = (doc: PDFKit.PDFDocument, cx: number, cy: number) => {
    doc.save();
    doc.opacity(0.22);
    doc.translate(cx, cy);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const angle = Math.PI * 0.58 - i * 0.21;
        const rx = side * Math.sin(angle) * 34;
        const ry = Math.cos(angle) * 32;
        doc.save();
        doc.translate(rx, ry).rotate(side * (-angle + Math.PI * 0.35));
        doc.ellipse(0, 0, 6.2, 2.7).fill('#64748b');
        doc.restore();
      }
    }
    doc
      .moveTo(-19, -15)
      .lineTo(0, -9)
      .lineTo(19, -15)
      .lineTo(19, 9)
      .lineTo(0, 15)
      .lineTo(-19, 9)
      .closePath()
      .fill('#94a3b8');
    doc.moveTo(0, -9).lineTo(0, 15).lineWidth(2).stroke('#ffffff');
    doc.restore();
  };

  const drawGradCapIcon = (doc: PDFKit.PDFDocument, x: number, y: number) => {
    doc.save();
    doc.translate(x, y);
    doc.moveTo(0, -5).lineTo(10, -1).lineTo(0, 3).lineTo(-10, -1).closePath().fill('#e2be47');
    doc.moveTo(-6, 1).lineTo(-6, 5).quadraticCurveTo(0, 7.5, 6, 5).lineTo(6, 1).lineWidth(1.2).stroke('#e2be47');
    doc.moveTo(9, 0).lineTo(9, 6).lineWidth(1).stroke('#e2be47');
    doc.restore();
  };

  const drawGoldSeal = (doc: PDFKit.PDFDocument, cx: number, cy: number, scale = 1) => {
    doc.save();
    doc.translate(cx, cy);
    if (scale !== 1) doc.scale(scale);
    // Navy ribbons at bottom
    doc.moveTo(-17, 16).lineTo(-25, 54).lineTo(-14, 47).lineTo(-5, 55).lineTo(-2, 20).closePath().fill('#0b1f4b');
    doc.moveTo(2, 20).lineTo(5, 55).lineTo(14, 47).lineTo(25, 54).lineTo(17, 16).closePath().fill('#163475');
    // Multi-pointed gold rosette starburst
    const points = 48;
    for (let i = 0; i < points; i++) {
      const a = (i * Math.PI * 2) / points;
      const r = i % 2 === 0 ? 37 : 33.5;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) doc.moveTo(x, y);
      else doc.lineTo(x, y);
    }
    doc.closePath().lineWidth(1).fillAndStroke('#d4ab2c', '#a67c14');
    // Concentric rings
    doc.circle(0, 0, 30).lineWidth(1.2).fillAndStroke('#e2be47', '#9a7110');
    doc.circle(0, 0, 26).lineWidth(0.9).stroke('#9a7110');
    // Laurel wreath inside seal
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const angle = Math.PI * 0.56 - i * 0.21;
        const rx = side * Math.sin(angle) * 20;
        const ry = Math.cos(angle) * 19;
        doc.save();
        doc.translate(rx, ry).rotate(side * (-angle + Math.PI * 0.35));
        doc.ellipse(0, 0, 3.6, 1.5).fill('#9a7110');
        doc.restore();
      }
    }
    drawStar(doc, 0, -16, 4, 1.7, '#9a7110');
    // Open book inside seal
    doc
      .moveTo(-10, -9)
      .lineTo(0, -5)
      .lineTo(10, -9)
      .lineTo(10, 3)
      .lineTo(0, 7)
      .lineTo(-10, 3)
      .closePath()
      .lineWidth(1.3)
      .stroke('#8a6209');
    doc.moveTo(0, -5).lineTo(0, 7).lineWidth(1.1).stroke('#8a6209');
    doc.fillColor('#6e4c05').font('Times-Bold').fontSize(9.5).text('GGI', -18, 9, { width: 36, align: 'center', lineBreak: false });
    doc.restore();
  };

  const drawCertCrest = (doc: PDFKit.PDFDocument, cx: number, cy: number) => {
    doc.save();
    doc.translate(cx, cy);
    // Gold laurel branches framing left & right
    for (const side of [-1, 1]) {
      for (let i = 0; i < 11; i++) {
        const angle = Math.PI * 0.72 - i * 0.17;
        const rx = side * Math.sin(angle) * 35;
        const ry = Math.cos(angle) * 31 - 2;
        doc.save();
        doc.translate(rx, ry).rotate(side * (-angle + Math.PI * 0.35));
        doc.ellipse(0, 0, 5.4, 2.2).fill('#d4ab2c');
        doc.restore();
      }
    }
    // Deep blue globe at upper center with white latitude/longitude lines
    doc.circle(0, -17, 17.5).fill('#103e94');
    doc.save();
    doc.circle(0, -17, 17.5).clip();
    doc.ellipse(0, -17, 9.5, 17.5).lineWidth(1.1).stroke('#ffffff');
    doc.moveTo(0, -35).lineTo(0, 1).lineWidth(1.1).stroke('#ffffff');
    doc.moveTo(-18, -17).lineTo(18, -17).lineWidth(1.1).stroke('#ffffff');
    doc.moveTo(-16, -24).quadraticCurveTo(0, -21, 16, -24).lineWidth(1).stroke('#ffffff');
    doc.moveTo(-16, -10).quadraticCurveTo(0, -13, 16, -10).lineWidth(1).stroke('#ffffff');
    doc.restore();
    doc.circle(0, -17, 17.5).lineWidth(1).stroke('#081b4b');

    // Open book in navy & ivory below globe
    doc
      .moveTo(-21, -4)
      .lineTo(-21, 20)
      .quadraticCurveTo(-10, 19, 0, 24)
      .quadraticCurveTo(10, 19, 21, 20)
      .lineTo(21, -4)
      .quadraticCurveTo(10, 0, 0, 4)
      .quadraticCurveTo(-10, 0, -21, -4)
      .closePath()
      .lineWidth(1.8)
      .fillAndStroke('#ffffff', '#081b4b');
    doc.moveTo(0, 4).lineTo(0, 24).lineWidth(1.5).stroke('#081b4b');
    // Book page lines
    for (const dy of [3, 8, 13]) {
      doc.moveTo(-16, dy).quadraticCurveTo(-9, dy + 2, -3, dy + 4).lineWidth(1.1).stroke('#081b4b');
      doc.moveTo(16, dy).quadraticCurveTo(9, dy + 2, 3, dy + 4).lineWidth(1.1).stroke('#081b4b');
    }

    // Curved ribbon banner across bottom with GGI
    doc
      .moveTo(-40, 27)
      .quadraticCurveTo(0, 19, 40, 27)
      .lineTo(35, 34)
      .lineTo(40, 40)
      .quadraticCurveTo(0, 32, -40, 40)
      .lineTo(-35, 34)
      .closePath()
      .lineWidth(1.4)
      .fillAndStroke('#081b4b', '#d4ab2c');
    doc.fillColor('#f3d473').font('Times-Bold').fontSize(12.5).text('GGI', -28, 25, {
      width: 56,
      align: 'center',
      lineBreak: false,
    });
    doc.restore();
  };

  const drawWorldMapWatermark = (doc: PDFKit.PDFDocument, W: number, H: number) => {
    doc.save();
    doc.opacity(0.11);
    const fill = '#738bb3';
    // Stylized continents mapped to page canvas
    const continents: [number, number][][] = [
      // North America + Central America
      [
        [95, 165], [140, 132], [205, 118], [268, 132], [285, 162], [250, 190], [272, 224],
        [244, 248], [218, 242], [205, 268], [225, 296], [206, 308], [182, 286], [156, 264],
        [134, 232], [116, 198], [76, 194],
      ],
      // Greenland
      [[278, 92], [326, 86], [336, 118], [300, 136], [276, 118]],
      // South America
      [
        [226, 312], [268, 316], [308, 344], [322, 376], [298, 424], [266, 466], [244, 504],
        [232, 488], [228, 428], [212, 376], [214, 336],
      ],
      // Europe
      [
        [376, 154], [412, 132], [462, 128], [486, 148], [478, 184], [446, 196], [418, 198],
        [394, 206], [372, 192],
      ],
      // UK / Ireland
      [[358, 162], [370, 154], [374, 178], [358, 180]],
      // Africa
      [
        [374, 222], [430, 212], [484, 228], [504, 266], [526, 294], [504, 338], [486, 392],
        [458, 434], [432, 424], [422, 366], [412, 318], [370, 294], [358, 256],
      ],
      // Madagascar
      [[512, 384], [524, 378], [520, 412], [508, 408]],
      // Eurasia / Asia
      [
        [484, 134], [556, 112], [648, 110], [728, 124], [768, 146], [744, 182], [712, 198],
        [724, 232], [696, 258], [674, 296], [642, 304], [618, 282], [596, 308], [574, 282],
        [548, 262], [516, 268], [492, 238], [482, 188],
      ],
      // Japan & Maritime SE Asia
      [[744, 192], [758, 196], [746, 230], [734, 226]],
      [[664, 318], [716, 326], [742, 344], [692, 348], [658, 332]],
      // Australia & New Zealand
      [
        [678, 372], [732, 364], [762, 394], [756, 438], [716, 448], [674, 428], [666, 396],
      ],
      [[772, 446], [786, 438], [784, 468], [768, 466]],
    ];
    for (const poly of continents) {
      poly.forEach(([px, py], i) => {
        const sx = (px / 842) * W;
        const sy = (py / 595) * H;
        if (i === 0) doc.moveTo(sx, sy);
        else doc.lineTo(sx, sy);
      });
      doc.closePath().fill(fill);
    }
    doc.restore();
  };

  const drawCornerRibbons = (doc: PDFKit.PDFDocument, W: number, H: number) => {
    doc.save();
    // Clip ribbons neatly inside the outer double gold frame
    doc.rect(14, 14, W - 28, H - 28).clip();

    // Helper to draw mirrored ribbon at each corner using canvas transforms
    const drawSingleCorner = (flipX: boolean, flipY: boolean) => {
      doc.save();
      doc.translate(flipX ? W : 0, flipY ? H : 0);
      doc.scale(flipX ? -1 : 1, flipY ? -1 : 1);

      // Outer deep navy wedge
      doc
        .moveTo(0, 0)
        .lineTo(250, 0)
        .bezierCurveTo(155, 22, 65, 86, 0, 168)
        .closePath()
        .fill('#081b4b');

      // Lighter navy satin fold
      doc
        .moveTo(0, 0)
        .lineTo(152, 0)
        .bezierCurveTo(98, 28, 45, 72, 0, 118)
        .closePath()
        .fill('#143578');

      // Metallic gold sweeping curve border
      doc
        .moveTo(254, 0)
        .bezierCurveTo(158, 24, 68, 90, 0, 174)
        .lineTo(0, 156)
        .bezierCurveTo(64, 78, 150, 18, 232, 0)
        .closePath()
        .fill('#d4ab2c');

      // Bright gold specular highlight streak along inner edge
      doc
        .moveTo(240, 0)
        .bezierCurveTo(152, 20, 64, 82, 0, 162)
        .lineWidth(2.2)
        .stroke('#f0d16a');

      // Thin secondary gold accent curve inside navy corner
      doc
        .moveTo(156, 0)
        .bezierCurveTo(100, 26, 46, 68, 0, 112)
        .lineWidth(1.5)
        .stroke('#c9a227');

      doc.restore();
    };

    drawSingleCorner(false, false);
    drawSingleCorner(true, false);
    drawSingleCorner(false, true);
    drawSingleCorner(true, true);

    doc.restore();
  };

  const getCertificateHeading = (awardLevel?: string, programme?: string) => {
    const raw = `${awardLevel || ''} ${programme || ''}`.toLowerCase();
    if (/\b(phd|doctor|doctorate|dphil|dba|edd)\b/.test(raw)) return 'Doctoral Degree Certificate';
    if (/\b(master|mba|msc|ma|med|mphil|llm|mpa|mph)\b/.test(raw)) return "Master's Degree Certificate";
    if (/\b(postgraduate diploma|pgd|pgdip)\b/.test(raw)) return 'Postgraduate Diploma Certificate';
    if (/\b(postgraduate certificate|pgc|pgcert)\b/.test(raw)) return 'Postgraduate Certificate';
    const cleanLevel = String(awardLevel || '').trim();
    if (cleanLevel) {
      return /certificate$/i.test(cleanLevel) ? cleanLevel : `${cleanLevel} Certificate`;
    }
    return 'Postgraduate Degree Certificate';
  };

  const drawCertificatePdf = (doc: PDFKit.PDFDocument, c: any, qr: Buffer) => {
    const d = c.data || {};
    const W = doc.page.width; // 841.89
    const H = doc.page.height; // 595.28

    // 1. Warm ivory parchment background
    doc.rect(0, 0, W, H).fill('#fdf8eb');

    // 2. Subtle guilloche security wave lines
    doc.save();
    doc.rect(14, 14, W - 28, H - 28).clip();
    doc.lineWidth(0.45).strokeOpacity(0.32);
    for (let y = 18; y < H - 14; y += 7) {
      doc.moveTo(14, y);
      for (let x = 14; x <= W - 14; x += 28) {
        const wave = Math.sin((x + y * 2) * 0.045) * 2.2;
        doc.lineTo(x, y + wave);
      }
      doc.stroke('#ebdcb4');
    }
    doc.restore();

    // 3. Pale blue-grey world map security watermark
    drawWorldMapWatermark(doc, W, H);

    // 4. Sweeping navy & gold corner ribbons
    drawCornerRibbons(doc, W, H);

    // 5. Outer & inner double gold rectangular frame
    doc.rect(10, 10, W - 20, H - 20).lineWidth(1.6).stroke('#b58c1f');
    doc.rect(14, 14, W - 28, H - 28).lineWidth(2.4).stroke('#d4ab2c');
    doc.rect(19, 19, W - 38, H - 38).lineWidth(0.8).stroke('#c9a227');

    // 6. Top institutional crest & header
    drawCertCrest(doc, 186, 78);

    const headerX = 236;
    const headerW = 430;
    doc.fillColor('#081b4b').font('Times-Bold').fontSize(23.5).text(GGI.toUpperCase(), headerX, 42, {
      width: headerW,
      align: 'center',
      lineBreak: false,
    });
    doc.fillColor('#081b4b').font('Times-Bold').fontSize(21.5).text('(GGI)', headerX, 70, {
      width: headerW,
      align: 'center',
      lineBreak: false,
    });
    doc.fillColor('#081b4b').font('Times-Italic').fontSize(15).text('Knowledge • Leadership • Excellence', headerX, 98, {
      width: headerW,
      align: 'center',
      lineBreak: false,
    });

    // Centered gold divider line beneath header motto
    doc.moveTo(276, 128).lineTo(616, 128).lineWidth(1.6).stroke('#d4ab2c');

    // 7. Award heading (dynamic by award level)
    const heading = getCertificateHeading(d.awardLevel, d.programme);
    const headingSize = heading.length > 34 ? 27 : 33;
    doc.fillColor('#081b4b').font('Times-Bold').fontSize(headingSize).text(heading, 56, 146, {
      width: W - 112,
      align: 'center',
      lineBreak: false,
    });

    // 8. Certification wording & student name
    doc.fillColor('#081b4b').font('Times-Italic').fontSize(17.5).text('This is to certify that', 56, 195, {
      width: W - 112,
      align: 'center',
      lineBreak: false,
    });

    const studentName = String(d.name || 'Graduand').trim();
    const nameSize = studentName.length > 32 ? 25 : studentName.length > 22 ? 30 : 34;
    const nameH = doc.font('Times-Bold').fontSize(nameSize).heightOfString(studentName, { width: W - 120 });
    doc.fillColor('#081b4b').font('Times-Bold').fontSize(nameSize).text(studentName, 60, 224, {
      width: W - 120,
      align: 'center',
    });

    const afterNameY = Math.max(270, 224 + nameH + 10);
    doc
      .fillColor('#081b4b')
      .font('Times-Italic')
      .fontSize(15.5)
      .text('having successfully completed all the requirements prescribed by the', 72, afterNameY, {
        width: W - 144,
        align: 'center',
        lineBreak: false,
      });
    doc
      .fillColor('#081b4b')
      .font('Times-Italic')
      .fontSize(15.5)
      .text('Global Graduate Institute, is hereby awarded the degree of', 72, afterNameY + 21, {
        width: W - 144,
        align: 'center',
        lineBreak: false,
      });

    // 9. Programme name & closing honours clause
    const programmeTitle = String(d.programme || 'Postgraduate Programme').trim();
    const progSize = programmeTitle.length > 52 ? 19 : programmeTitle.length > 38 ? 22 : 25.5;
    const progY = afterNameY + 50;
    const progH = doc.font('Times-Bold').fontSize(progSize).heightOfString(programmeTitle, { width: W - 120 });
    doc.fillColor('#081b4b').font('Times-Bold').fontSize(progSize).text(programmeTitle, 60, progY, {
      width: W - 120,
      align: 'center',
    });

    const clauseY = Math.min(404, progY + progH + 11);
    doc
      .fillColor('#081b4b')
      .font('Times-Italic')
      .fontSize(15.5)
      .text('with all the rights, privileges and honours thereto pertaining.', 72, clauseY, {
        width: W - 144,
        align: 'center',
        lineBreak: false,
      });

    // 10. Bottom Row: Certificate No & Award Date (left), Gold Medallion Seal (center), QR Box (right)
    const awardDateLong = parseIssuedDate(c).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });

    doc.fillColor('#081b4b').font('Times-Bold').fontSize(11.5).text('Certificate No:', 50, 458, { lineBreak: false });
    doc.fillColor('#081b4b').font('Times-Roman').fontSize(11.5).text(String(c.code), 146, 458, { lineBreak: false });

    doc.fillColor('#081b4b').font('Times-Bold').fontSize(11.5).text('Award Date:', 50, 479, { lineBreak: false });
    doc.fillColor('#081b4b').font('Times-Roman').fontSize(11.5).text(awardDateLong, 146, 479, { lineBreak: false });

    drawGoldSeal(doc, W / 2, 472, 1.24);

    const qrSize = 84;
    const qrX = W - 134;
    const qrY = 432;
    doc.rect(qrX, qrY, qrSize, qrSize).lineWidth(2).fillAndStroke('#ffffff', '#d4ab2c');
    doc.image(qr, qrX + 5, qrY + 5, { width: qrSize - 10, height: qrSize - 10 });
    doc.fillColor('#081b4b').font('Times-Roman').fontSize(11.5).text('Verify Online', qrX - 10, qrY + qrSize + 5, {
      width: qrSize + 20,
      align: 'center',
      lineBreak: false,
    });
  };

  const drawTranscriptHeader = (
    doc: PDFKit.PDFDocument,
    campusImagePath: string | null,
    isContinuation = false,
    contMeta?: { name: string; studentId: string; pageNum: number }
  ) => {
    const W = doc.page.width;
    if (isContinuation) {
      doc.save();
      doc.rect(0, 0, W, 42).fill('#0b1f4b');
      doc.rect(0, 42, W, 3).fill('#d4ab2c');
      drawOrnateCrest(doc, 28, 21, 0.52);
      doc.fillColor('#ffffff').font('Times-Bold').fontSize(12).text(`${GGI} (GGI) — Official Academic Transcript`, 52, 10, { lineBreak: false });
      if (contMeta) {
        doc
          .fillColor('#f3e6b3')
          .font('Times-Roman')
          .fontSize(8.5)
          .text(`${contMeta.name} (${contMeta.studentId})   ·   Page ${contMeta.pageNum}`, 52, 25, { lineBreak: false });
      }
      doc.restore();
      return;
    }

    // Right-side campus building architectural backdrop clipped cleanly behind sweeping navy/gold banner
    doc.save();
    doc.rect(340, 0, W - 340, 88).clip();
    doc.rect(340, 0, W - 340, 88).fill('#e2e8f0');
    if (campusImagePath) {
      try {
        doc.image(campusImagePath, 345, -4, { width: W - 335 });
      } catch {
        // fallback cleanly to subtle tint
      }
    }
    doc.rect(340, 0, 75, 88).fillOpacity(0.35).fill('#ffffff');
    doc.restore();

    // Sweeping gold accent ribbon along bottom edge of header
    doc.save();
    doc
      .moveTo(0, 62)
      .bezierCurveTo(185, 96, 390, 74, W, 0)
      .lineTo(W, 10)
      .bezierCurveTo(405, 82, 190, 102, 0, 74)
      .closePath()
      .fill('#d4ab2c');
    doc.restore();

    // Main deep navy curved header
    doc.save();
    doc
      .moveTo(0, 0)
      .lineTo(W - 108, 0)
      .bezierCurveTo(425, 58, 220, 92, 0, 66)
      .closePath()
      .fill('#0b1f4b');
    doc.restore();

    // Crest + Title + Motto
    drawOrnateCrest(doc, 60, 38, 1);
    doc.fillColor('#ffffff').font('Times-Bold').fontSize(18.5).text(`${GGI} (GGI)`, 104, 21, { lineBreak: false });
    doc.fillColor('#f3e6b3').font('Times-Italic').fontSize(10.5).text('Knowledge, Leadership and Excellence', 120, 44, { lineBreak: false });

    // Centered Title Pill Banner with gold flanking rules
    doc.save();
    doc.moveTo(32, 102).lineTo(120, 102).lineWidth(1.5).stroke('#d4ab2c');
    doc.moveTo(475, 102).lineTo(563, 102).lineWidth(1.5).stroke('#d4ab2c');
    doc.roundedRect(128, 89, 339, 25, 10).lineWidth(1.8).fillAndStroke('#0b1f4b', '#d4ab2c');
    doc.fillColor('#ffffff').font('Times-Bold').fontSize(13.5).text('OFFICIAL ACADEMIC TRANSCRIPT', 128, 96, {
      width: 339,
      align: 'center',
      lineBreak: false,
    });
    doc.restore();
  };

  const drawTranscriptFooter = (doc: PDFKit.PDFDocument, issuedLong: string, code: string) => {
    const W = doc.page.width;
    const H = doc.page.height;
    doc.save();
    // Sweeping gold upper border curve
    doc
      .moveTo(0, H - 50)
      .bezierCurveTo(190, H - 36, 405, H - 36, W, H - 50)
      .lineTo(W, H)
      .lineTo(0, H)
      .closePath()
      .fill('#d4ab2c');
    // Main deep navy footer curve
    doc
      .moveTo(0, H - 43)
      .bezierCurveTo(190, H - 29, 405, H - 29, W, H - 43)
      .lineTo(W, H)
      .lineTo(0, H)
      .closePath()
      .fill('#0b1f4b');

    // Centered motto with gold flanking rules
    doc.moveTo(26, H - 23).lineTo(175, H - 23).lineWidth(1).stroke('#d4ab2c');
    doc.moveTo(420, H - 23).lineTo(W - 26, H - 23).lineWidth(1).stroke('#d4ab2c');
    doc.fillColor('#ffffff').font('Times-Italic').fontSize(10).text('Knowledge, Leadership and Excellence', 175, H - 28.5, {
      width: 245,
      align: 'center',
      lineBreak: false,
    });

    // Bottom left issued & verification code
    doc.fillColor('#e2e8f0').font('Times-Bold').fontSize(7.2).text(`Issued: ${issuedLong}`, 24, H - 17, { lineBreak: false });
    doc.text(`Transcript Verification Number: ${code}`, 24, H - 9, { lineBreak: false });
    doc.restore();
  };

  const drawStudentAvatarBox = (doc: PDFKit.PDFDocument, x: number, y: number, w: number, h: number, avatarPath: string | null, name: string) => {
    doc.save();
    doc.roundedRect(x, y, w, h, 6).fill('#f1f5f9');
    if (avatarPath) {
      doc.save();
      try {
        doc.roundedRect(x + 1.5, y + 1.5, w - 3, h - 3, 5).clip();
        doc.image(avatarPath, x + 1.5, y + 1.5, { cover: [w - 3, h - 3], align: 'center', valign: 'center' });
      } catch {
        avatarPath = null;
      } finally {
        doc.restore();
      }
    }
    if (!avatarPath) {
      // Dignified portrait placeholder with initials
      const cx = x + w / 2;
      doc.circle(cx, y + 27, 13).fill('#cbd5e1');
      doc
        .moveTo(x + 13, y + h - 4)
        .quadraticCurveTo(cx, y + 41, x + w - 13, y + h - 4)
        .closePath()
        .fill('#94a3b8');
      const initials = String(name || 'GG')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0].toUpperCase())
        .join('');
      doc.fillColor('#0b1f4b').font('Times-Bold').fontSize(9.5).text(initials || 'GGI', x, y + 22, { width: w, align: 'center', lineBreak: false });
    }
    doc.roundedRect(x, y, w, h, 6).lineWidth(1.8).stroke('#d4ab2c');
    doc.restore();
  };

  const drawTranscriptPdf = async (doc: PDFKit.PDFDocument, c: any, verifyUrl: string, qr: Buffer, avatarPath: string | null) => {
    const d = c.data || {};
    const campusImagePath = resolveImageFileForPdf('/assets/images/hero_campus_graduates_1797275953593.jpg');
    const issuedDate = parseIssuedDate(c);
    const issuedLong = issuedDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    const semesters: any[] = d.semesters ?? [];
    const totalCreditsEarned = semesters.reduce(
      (sum, s) => sum + (s.modules || []).filter((m: any) => m.passed !== false).reduce((a: number, m: any) => a + Number(m.credits || 0), 0),
      0
    );
    const awardStatusText = d.graduated ? 'Graduated / Conferred' : 'Active / In Progress';
    const cgpaText = Number(d.cgpa ?? 0).toFixed(2);
    const maxY = doc.page.height - 54; // leave clean room above footer

    let pageNum = 1;
    drawTranscriptHeader(doc, campusImagePath, false);

    // Student Profile Section (y = 122..204)
    drawStudentAvatarBox(doc, 36, 122, 74, 82, avatarPath, d.name);

    const metaRows: [string, string][] = [
      ['Student Name:', d.name || 'Student'],
      ['Student ID:', d.studentId || '—'],
      ['Programme:', `${d.programme || 'Postgraduate Programme'}`],
      ['Cumulative GPA:', cgpaText],
      ['Award Status:', awardStatusText],
    ];
    let my = 125;
    for (const [label, val] of metaRows) {
      doc.fillColor('#0b1f4b').font('Times-Bold').fontSize(9.5).text(label, 124, my, { width: 108, lineBreak: false });
      const valH = doc.font('Times-Bold').fontSize(9.5).heightOfString(val, { width: 222 });
      doc.fillColor('#0b1f4b').font('Times-Bold').fontSize(9.5).text(val, 236, my, { width: 222 });
      my += Math.max(15.5, valH + 3.5);
    }

    // Thin gold divider & right-side watermark crest
    doc.save();
    doc.moveTo(462, 124).lineTo(462, 202).lineWidth(1).stroke('#d4ab2c');
    doc.restore();
    drawWatermarkCrest(doc, 513, 163);

    let y = Math.max(212, my + 6);
    const leftX = 32;
    const cols = [
      { key: 'sno', label: 'S/No.', width: 36, align: 'center' as const },
      { key: 'code', label: 'Course Code', width: 72, align: 'center' as const },
      { key: 'title', label: 'Course Title', width: 213, align: 'left' as const },
      { key: 'credits', label: 'Credits', width: 48, align: 'center' as const },
      { key: 'mark', label: 'Mark', width: 48, align: 'center' as const },
      { key: 'grade', label: 'Grade', width: 48, align: 'center' as const },
      { key: 'points', label: 'Grade Points', width: 66, align: 'center' as const },
    ];
    const tableW = cols.reduce((s, col) => s + col.width, 0); // 531

    const drawSemesterHeaders = (sem: any, topY: number) => {
      // Top split bar: Navy left + Gold right GPA tab
      doc.save();
      const leftBarW = 398;
      const rightBarW = tableW - leftBarW;
      doc.roundedRect(leftX, topY, leftBarW, 18, 4).fill('#0b1f4b');
      doc.rect(leftX, topY + 9, leftBarW, 9).fill('#0b1f4b');
      doc.roundedRect(leftX + leftBarW, topY, rightBarW, 18, 4).fill('#e2be47');
      doc.rect(leftX + leftBarW, topY + 9, rightBarW, 9).fill('#e2be47');
      drawGradCapIcon(doc, leftX + 16, topY + 9);
      doc
        .fillColor('#ffffff')
        .font('Times-Bold')
        .fontSize(10)
        .text(`Semester ${sem.number} — ${sem.academicYear}`, leftX + 33, topY + 4.5, { width: leftBarW - 40, lineBreak: false });
      doc
        .fillColor('#0b1f4b')
        .font('Times-Bold')
        .fontSize(9.5)
        .text(`Semester GPA: ${Number(sem.gpa ?? 0).toFixed(2)}`, leftX + leftBarW, topY + 4.5, {
          width: rightBarW,
          align: 'center',
          lineBreak: false,
        });
      doc.restore();

      // Table column headers
      const colY = topY + 18;
      const colH = 16;
      doc.save();
      doc.rect(leftX, colY, tableW, colH).fill('#0b1f4b');
      let cx = leftX;
      for (let i = 0; i < cols.length; i++) {
        const col = cols[i];
        doc.fillColor('#ffffff').font('Times-Bold').fontSize(8.2).text(col.label, cx + 4, colY + 4.5, {
          width: col.width - 8,
          align: col.align,
          lineBreak: false,
        });
        if (i > 0) {
          doc.moveTo(cx, colY).lineTo(cx, colY + colH).lineWidth(0.5).stroke('#3b558a');
        }
        cx += col.width;
      }
      doc.restore();
      return colY + colH;
    };

    const nextPage = () => {
      drawTranscriptFooter(doc, issuedLong, c.code);
      doc.addPage();
      pageNum += 1;
      drawTranscriptHeader(doc, campusImagePath, true, { name: d.name, studentId: d.studentId, pageNum });
      y = 58;
    };

    for (const sem of semesters) {
      const modules: any[] = sem.modules || [];
      const firstTitle = modules[0]?.title || 'Course';
      const firstRowH = Math.max(15, doc.font('Times-Roman').fontSize(8.2).heightOfString(firstTitle, { width: 203 }) + 5.5);
      if (y + 34 + firstRowH > maxY) {
        nextPage();
      }
      y = drawSemesterHeaders(sem, y);

      for (let idx = 0; idx < modules.length; idx++) {
        const m = modules[idx];
        const titleH = doc.font('Times-Roman').fontSize(8.2).heightOfString(String(m.title || ''), { width: 203 });
        const rowH = Math.max(15, titleH + 5.5);
        if (y + rowH > maxY) {
          nextPage();
          y = drawSemesterHeaders(sem, y);
        }

        const bg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
        doc.save();
        doc.rect(leftX, y, tableW, rowH).fillAndStroke(bg, '#94a3b8');
        let cx = leftX;
        const textTop = y + (rowH - titleH) / 2;
        const singleTop = y + (rowH - 8.5) / 2;
        const cells = [
          { val: String(idx + 1), font: 'Times-Roman', top: singleTop },
          { val: String(m.code || ''), font: 'Times-Roman', top: singleTop },
          { val: String(m.title || ''), font: 'Times-Roman', top: textTop },
          { val: String(m.credits ?? '—'), font: 'Times-Roman', top: singleTop },
          { val: m.final !== undefined && m.final !== null ? String(m.final) : '—', font: 'Times-Roman', top: singleTop },
          { val: String(m.letter ?? '—'), font: 'Times-Bold', top: singleTop },
          { val: m.points !== undefined && m.points !== null ? Number(m.points).toFixed(1) : '—', font: 'Times-Roman', top: singleTop },
        ];
        for (let i = 0; i < cols.length; i++) {
          const col = cols[i];
          const cell = cells[i];
          if (i > 0) {
            doc.moveTo(cx, y).lineTo(cx, y + rowH).lineWidth(0.5).stroke('#cbd5e1');
          }
          doc.fillColor('#0f172a').font(cell.font).fontSize(8.2).text(cell.val, cx + 5, cell.top, {
            width: col.width - 10,
            align: col.align,
            lineBreak: col.key === 'title',
          });
          cx += col.width;
        }
        doc.restore();
        y += rowH;
      }
      y += 7;
    }

    // Bottom Academic Summary + Gold Medallion Seal + QR Verification Box
    if (y + 116 > maxY) {
      nextPage();
    }

    const summaryY = Math.max(y + 4, 658);
    const actualSummaryY = summaryY + 114 > maxY ? y + 4 : summaryY;

    // 1. Academic Summary Box (left)
    const sumX = 32;
    const sumW = 205;
    doc.save();
    doc.roundedRect(sumX, actualSummaryY, sumW, 20, 4).fill('#0b1f4b');
    doc.rect(sumX, actualSummaryY + 10, sumW, 10).fill('#0b1f4b');
    doc.fillColor('#ffffff').font('Times-Bold').fontSize(9.5).text('Academic Summary', sumX + 10, actualSummaryY + 5, { lineBreak: false });

    const sumRows: [string, string][] = [
      ['Total Credits Earned:', String(totalCreditsEarned)],
      ['Cumulative GPA:', cgpaText],
      ['Award Status:', awardStatusText],
    ];
    let sy = actualSummaryY + 20;
    for (let i = 0; i < sumRows.length; i++) {
      const [k, v] = sumRows[i];
      doc.rect(sumX, sy, sumW, 17).fillAndStroke(i % 2 === 0 ? '#ffffff' : '#f8fafc', '#94a3b8');
      doc.fillColor('#0b1f4b').font('Times-Bold').fontSize(8.2).text(k, sumX + 8, sy + 4.5, { width: 105, lineBreak: false });
      doc.fillColor('#0b1f4b').font('Times-Bold').fontSize(8.2).text(v, sumX + 114, sy + 4.5, { width: 84, align: 'center', lineBreak: false });
      sy += 17;
    }

    // Issued + Verification Number below summary with gold vertical bar
    doc.moveTo(sumX, sy + 8).lineTo(sumX, sy + 29).lineWidth(2).stroke('#d4ab2c');
    doc.fillColor('#0b1f4b').font('Times-Bold').fontSize(7.6).text(`Issued: ${issuedLong}`, sumX + 7, sy + 8, { lineBreak: false });
    doc.text(`Transcript Verification Number: ${c.code}`, sumX + 7, sy + 18.5, { lineBreak: false });
    doc.restore();

    // 2. Gold Medallion Seal (center)
    drawGoldSeal(doc, 312, actualSummaryY + 44);

    // 3. QR Verification Card (right)
    const qrBoxX = 448;
    const qrBoxW = 115;
    const qrBoxH = 112;
    doc.save();
    doc.roundedRect(qrBoxX, actualSummaryY, qrBoxW, qrBoxH, 4).fillAndStroke('#ffffff', '#cbd5e1');
    doc.roundedRect(qrBoxX, actualSummaryY, qrBoxW, 16, 4).fill('#0b1f4b');
    doc.rect(qrBoxX, actualSummaryY + 8, qrBoxW, 8).fill('#0b1f4b');
    doc.fillColor('#ffffff').font('Times-Bold').fontSize(7.5).text('Verify This Transcript', qrBoxX, actualSummaryY + 4.5, {
      width: qrBoxW,
      align: 'center',
      lineBreak: false,
    });
    doc.image(qr, qrBoxX + (qrBoxW - 65) / 2, actualSummaryY + 19, { width: 65, height: 65 });
    doc.fillColor('#1e293b').font('Times-Roman').fontSize(6.4).text('Scan QR Code or visit:', qrBoxX + 4, actualSummaryY + 87, {
      width: qrBoxW - 8,
      align: 'center',
      lineBreak: false,
    });
    const shortVerify = verifyUrl.replace(/^https?:\/\//i, '');
    doc.fillColor('#0b1f4b').font('Times-Bold').fontSize(5.8).text(shortVerify, qrBoxX + 4, actualSummaryY + 96, {
      width: qrBoxW - 8,
      align: 'center',
      height: 14,
      ellipsis: true,
    });
    doc.restore();

    // Footer on final page
    drawTranscriptFooter(doc, issuedLong, c.code);
  };

  const sendPdf: RequestHandler = async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const c: any = await Credential.findOne({ code, revoked: false });
    if (!c) return void res.status(404).json({ error: 'Document unavailable or revoked' });
    const url = `${getSiteUrl(req)}/verify/${c.code}`;
    const qr = await QRCode.toBuffer(url);
    const d = c.data;
    const isCert = c.type === 'Certificate';

    const stu: any = c.student ? await Student.findById(String(c.student)) : null;
    const stuUser: any = stu?.userId ? await User.findById(String(stu.userId)) : null;
    const liveAvatarUrl = stu?.avatarUrl || stuUser?.avatarUrl || d.avatarUrl || '';
    const avatarPath = await ensureImageFileForPdf(liveAvatarUrl);

    const doc = isCert
      ? new PDFDocument({ size: 'A4', margin: 0, layout: 'landscape' })
      : new PDFDocument({ size: 'A4', margin: 0, layout: 'portrait' });
    res.type('pdf').attachment(`${c.type}-${c.code}.pdf`);
    doc.pipe(res);

    if (isCert) {
      drawCertificatePdf(doc, c, qr);
      doc.end();
      return;
    }

    await drawTranscriptPdf(doc, c, url, qr, avatarPath);
    doc.end();
  };

  app.get('/api/credentials/:code/pdf', registry, sendPdf);

  app.get('/api/verify/:code', rateLimit({ windowMs: 60_000, limit: 30 }), async (req, res) => {
    const c: any = await Credential.findOne({ code: String(req.params.code).toUpperCase() });
    if (!c) return void res.json({ status: 'INVALID' });
    res.json({
      status: c.revoked ? 'REVOKED' : 'VALID',
      institution: GGI,
      type: c.type,
      name: c.data.name,
      number: c.code,
      issued: formatIssuedIso(c),
      programme: c.type === 'Certificate' ? c.data.programme : undefined,
      awardLevel: c.type === 'Certificate' ? c.data.awardLevel : undefined,
    });
  });

  return sendPdf;
}
