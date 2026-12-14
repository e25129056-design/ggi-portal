import type { Express, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { z } from 'zod';
import { Audit, Role } from './models.js';
import { grade, gpa, Scale } from './grading.js';

const { Schema, model } = mongoose;
const GGI = 'Global Graduate Institute';
const Setting = model('Setting', new Schema({ _id: String, scale: Schema.Types.Mixed }));
const Graduation = model('Graduation', new Schema({ student: { type: Schema.Types.ObjectId, unique: true }, approvedBy: Schema.Types.ObjectId }, { timestamps: true }));
const Credential = model('Credential', new Schema({
  code: { type: String, unique: true }, student: Schema.Types.ObjectId, type: String, data: Schema.Types.Mixed,
  revoked: { type: Boolean, default: false }
}, { timestamps: true }));

const id = z.string().regex(/^[a-f0-9]{24}$/);
const mark = z.coerce.number().min(0).max(100);
const scaleBody = z.object({ assignmentWeight: mark, passMark: mark, bands: z.array(z.object({ letter: z.string().min(1).max(3), min: mark, points: z.coerce.number().min(0).max(10) })).min(2) })
  .refine(s => s.bands.some(b => b.min === 0));

export function awards(app: Express, allow: (...r: Role[]) => RequestHandler) {
  const Student = mongoose.model('Student'), Semester = mongoose.model('Semester'), Programme = mongoose.model('Programme');
  const registry = allow('Super Administrator', 'Registrar');
  const approvers = allow('Examination Officer', 'Academic Director');
  const director = allow('Academic Director');
  const log = (res: any, action: string, target: unknown) => Audit.create({ actor: res.locals.user.id, action, target: String(target) });
  const bad = (res: any, error: string) => res.status(400).json({ error });
  const approved = (student: unknown) => Semester.find({ student, status: 'Approved', institution: GGI }).sort({ number: 1 }).lean<any[]>();

  app.post('/api/grade-scale', allow('Super Administrator'), async (req, res) => {
    const b = scaleBody.safeParse(req.body); if (!b.success) return void bad(res, 'Check the scale. One band must start at 0.');
    await Setting.findByIdAndUpdate('scale', { scale: b.data }, { upsert: true }); await log(res, 'set-grade-scale: ' + JSON.stringify(b.data), 'scale');
    res.json({ ok: true });
  });

  app.post('/api/semesters/:id/scores', registry, async (req, res) => {
    const b = z.object({ scores: z.array(z.object({ code: z.string().trim(), assignment: mark, exam: mark })) }).safeParse(req.body);
    const sem: any = id.safeParse(req.params.id).success && await Semester.findById(req.params.id);
    const scale = (await Setting.findById('scale'))?.scale as Scale | undefined;
    if (!b.success || !sem || sem.status !== 'Draft' || sem.institution !== GGI) return void bad(res, `Enter scores only for a draft ${GGI} semester`);
    if (!scale) return void bad(res, 'Set the grading scale first');
    for (const m of sem.modules) {
      const s = b.data.scores.find(x => x.code === m.code);
      if (!s) return void bad(res, `Missing scores for ${m.code}`);
      const g = grade(scale, s.assignment, s.exam);
      m.set({ ...g, passed: g.final >= scale.passMark });
    }
    sem.set({ status: 'Submitted', gpa: gpa(sem.modules), submittedBy: res.locals.user.id });
    await sem.save(); await log(res, 'submit-results', sem.id); res.json({ ok: true });
  });
  app.post('/api/semesters/:id/approve', approvers, async (req, res) => {
    const sem = id.safeParse(req.params.id).success && await Semester.findOneAndUpdate(
      { _id: req.params.id, status: 'Submitted', submittedBy: { $ne: res.locals.user._id } }, { status: 'Approved' });
    if (!sem) return void bad(res, 'Only results submitted by someone else can be approved');
    await log(res, 'approve-results', sem.id); res.json({ ok: true });
  });

  app.post('/api/students/:id/graduate', director, async (req, res) => {
    if (req.body.confirmed !== 'yes') return void bad(res, 'Confirm dissertation, integrity and finance checks');
    const student: any = id.safeParse(req.params.id).success && await Student.findById(req.params.id);
    if (!student) return void bad(res, 'Student not found');
    const programme: any = await Programme.findById(student.programme);
    const semesters = await approved(student._id);
    const modules = semesters.flatMap(s => s.modules);
    const passed = new Map(modules.filter(m => m.passed).map(m => [m.code, m.credits]));
    const credits = [...passed.values()].reduce((a: number, b: number) => a + b, 0);
    const open = await Semester.exists({ student: student._id, institution: GGI, status: { $ne: 'Approved' } });
    if (open || !programme?.approvalReference || semesters.length < programme.semesters || credits < programme.credits || modules.some(m => !passed.has(m.code)))
      return void bad(res, 'Not eligible: check semesters, credits, failed modules and unapproved results');
    await Graduation.create({ student: student._id, approvedBy: res.locals.user._id });
    await student.updateOne({ status: 'Graduated' }); await log(res, 'approve-graduation', student.id); res.json({ ok: true });
  });

  app.get('/api/students/:id/credentials', registry, async (req, res) => {
    if (!id.safeParse(req.params.id).success) return void bad(res, 'Student not found');
    res.json(await Credential.find({ student: req.params.id }).sort('createdAt'));
  });
  app.post('/api/students/:id/credentials', registry, async (req, res) => {
    const type = req.body.type;
    const student: any = id.safeParse(req.params.id).success && await Student.findById(req.params.id);
    if (!student || !['Certificate', 'Transcript'].includes(type)) return void bad(res, 'Check the request');
    if (type === 'Certificate' && !(await Graduation.exists({ student: student._id }))) return void bad(res, 'Graduation has not been approved');
    const semesters = await approved(student._id);
    if (!semesters.length) return void bad(res, 'There are no approved results');
    const programme: any = await Programme.findById(student.programme);
    const code = randomBytes(10).toString('hex').toUpperCase();
    await Credential.create({ code, student: student._id, type, data: {
      name: student.name, studentId: student.studentId, programme: programme.name,
      cgpa: gpa(semesters.flatMap(s => s.modules)), semesters: type === 'Transcript' ? semesters : undefined
    } });
    await log(res, 'issue-' + type, code); res.status(201).json({ code });
  });
  app.post('/api/credentials/:code/revoke', registry, async (req, res) => {
    const c = await Credential.findOneAndUpdate({ code: String(req.params.code) }, { revoked: true });
    if (!c) return void bad(res, 'Credential not found');
    await log(res, 'revoke', c.get('code')); res.json({ ok: true });
  });

  const sendPdf: RequestHandler = async (req, res) => {
    const c: any = await Credential.findOne({ code: String(req.params.code), revoked: false });
    if (!c || !process.env.SITE_URL) return void res.status(404).json({ error: 'Unavailable. Check SITE_URL is set.' });
    const url = `${process.env.SITE_URL}/verify/${c.code}`;
    const qr = await QRCode.toBuffer(url);
    const d = c.data;
    const doc = new PDFDocument({ size: 'A4', margin: 56, layout: c.type === 'Certificate' ? 'landscape' : 'portrait' });
    res.type('pdf').attachment(`${c.type}-${c.code}.pdf`); doc.pipe(res);
    doc.fillColor('#0b1f4b').fontSize(26).font('Times-Bold').text(GGI, { align: 'center' });
    doc.fontSize(12).font('Times-Italic').text('Knowledge, Leadership and Excellence', { align: 'center' }).moveDown(2);
    doc.fillColor('#252a33').font('Times-Roman').fontSize(16).text(c.type === 'Certificate' ? 'This certifies that' : 'Academic transcript', { align: 'center' }).moveDown();
    doc.fontSize(24).text(d.name, { align: 'center' }).fontSize(14).text(c.type === 'Certificate' ? `has been awarded ${d.programme}` : `${d.studentId} | ${d.programme} | CGPA ${d.cgpa}`, { align: 'center' }).moveDown();
    for (const s of d.semesters ?? []) {
      doc.fontSize(12).font('Times-Bold').text(`Semester ${s.number}, ${s.academicYear} (GPA ${s.gpa})`).font('Times-Roman').fontSize(10);
      for (const m of s.modules) doc.text(`${m.code}  ${m.title}: ${m.credits} credits, score ${m.final}, grade ${m.letter}, points ${m.points}`);
      doc.moveDown();
    }
    doc.fontSize(10).moveDown().text(`Issued ${c.createdAt.toISOString().slice(0, 10)}. Number ${c.code}.`).text('Authorised signature: ______________________').text(`Verify at ${url}`);
    doc.image(qr, { width: 90 }); doc.end();
  };
  app.get('/api/credentials/:code/pdf', registry, sendPdf);

  app.get('/api/verify/:code', rateLimit({ windowMs: 60_000, limit: 30 }), async (req, res) => {
    const c: any = await Credential.findOne({ code: String(req.params.code).toUpperCase() });
    if (!c) return void res.json({ status: 'INVALID' });
    res.json({ status: c.revoked ? 'REVOKED' : 'VALID', institution: GGI, type: c.type, name: c.data.name, number: c.code,
      issued: c.createdAt.toISOString().slice(0, 10), programme: c.type === 'Certificate' ? c.data.programme : undefined });
  });
  return sendPdf;
}
