import type { Express, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Audit, Role } from './models.js';

const { Schema, model } = mongoose;
const ref = (name: string) => ({ type: Schema.Types.ObjectId, ref: name, required: true });
const School = model('School', new Schema({ name: { type: String, required: true, unique: true } }));
const Programme = model('Programme', new Schema({
  school: ref('School'), name: { type: String, required: true, unique: true },
  semesters: Number, credits: Number, approvalReference: { type: String, default: '' }
}));
const Student = model('Student', new Schema({
  studentId: { type: String, unique: true }, name: String, email: { type: String, unique: true, lowercase: true },
  dob: String, nationality: String, programme: ref('Programme'), admissionYear: Number, expectedYear: Number,
  status: { type: String, default: 'Active' }
}));
const semesterSchema = new Schema({
  student: ref('Student'), number: Number, academicYear: String, startDate: String, endDate: String,
  institution: String, status: { type: String, default: 'Draft' },
  gpa: Number, submittedBy: Schema.Types.ObjectId,
  modules: [{ _id: false, code: String, title: String, credits: Number, assignment: Number, exam: Number, final: Number, letter: String, points: Number, passed: Boolean }]
});
semesterSchema.index({ student: 1, institution: 1, number: 1 }, { unique: true });
const Semester = model('Semester', semesterSchema);
const Counter = model('Counter', new Schema({ _id: String, value: Number }));

const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = z.string().trim().min(2).max(150);
const year = z.coerce.number().int().min(1990).max(2100);
const count = z.coerce.number().int().positive().max(500);
const schoolBody = z.object({ name: text });
const programmeBody = z.object({ name: text, school: id, semesters: count, credits: count });
const studentBody = z.object({ name: text, email: z.string().email(), dob: z.string().date(), nationality: text, programme: id, admissionYear: year, expectedYear: year })
  .refine(s => s.expectedYear >= s.admissionYear);
const semesterBody = z.object({
  number: count, academicYear: text, startDate: z.string().date(), endDate: z.string().date(), institution: text,
  modules: z.array(z.object({ code: text, title: text, credits: count })).min(1).max(30)
}).refine(s => s.endDate > s.startDate);

export function academic(app: Express, allow: (...r: Role[]) => RequestHandler) {
  const academicStaff = allow('Super Administrator', 'Academic Director');
  const registry = allow('Super Administrator', 'Registrar');
  const viewers = allow('Super Administrator', 'Academic Director', 'Registrar', 'Examination Officer');
  const log = (res: any, action: string, target: unknown) => Audit.create({ actor: res.locals.user.id, action, target: String(target) });
  const bad = (res: any, error = 'Check the fields and try again') => res.status(400).json({ error });

  app.get('/api/schools', viewers, async (_q, res) => { res.json(await School.find().sort('name')); });
  app.post('/api/schools', academicStaff, async (req, res) => {
    const b = schoolBody.safeParse(req.body); if (!b.success) return void bad(res);
    const s = await School.create(b.data); await log(res, 'create-school', s.id); res.status(201).json(s);
  });
  app.get('/api/programmes', viewers, async (_q, res) => { res.json(await Programme.find().sort('name')); });
  app.post('/api/programmes', academicStaff, async (req, res) => {
    const b = programmeBody.safeParse(req.body); if (!b.success || !(await School.exists({ _id: b.data.school }))) return void bad(res);
    const p = await Programme.create(b.data); await log(res, 'create-programme', p.id); res.status(201).json(p);
  });
  app.post('/api/programmes/:id/approval', allow('Super Administrator'), async (req, res) => {
    const b = z.object({ approvalReference: text }).safeParse(req.body);
    if (!b.success || !id.safeParse(req.params.id).success) return void bad(res, 'Enter the genuine approval reference');
    const p = await Programme.findByIdAndUpdate(req.params.id, b.data);
    if (!p) return void res.status(404).json({ error: 'Programme not found' });
    await log(res, 'record-approval: ' + b.data.approvalReference, p.id); res.json({ ok: true });
  });

  app.get('/api/students', viewers, async (req, res) => {
    const q = String(req.query.q ?? '').slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const filter = q ? { $or: [{ name: new RegExp(q, 'i') }, { studentId: new RegExp(q, 'i') }] } : {};
    res.json(await Student.find(filter).sort('name').skip((page - 1) * 20).limit(20));
  });
  app.post('/api/students', registry, async (req, res) => {
    const b = studentBody.safeParse(req.body); if (!b.success) return void bad(res);
    const p = await Programme.findById(b.data.programme);
    if (!p?.approvalReference) return void bad(res, 'This programme has no recorded approval, so students cannot be enrolled');
    if (await Student.exists({ email: b.data.email.toLowerCase() })) return void bad(res, 'A student with this email already exists');
    const y = b.data.admissionYear;
    const c = await Counter.findByIdAndUpdate(`student-${y}`, { $inc: { value: 1 } }, { upsert: true, new: true });
    const s = await Student.create({ ...b.data, studentId: `GGI-${y}-${String(c!.value).padStart(5, '0')}` });
    await log(res, 'enrol-student', s.id); res.status(201).json(s);
  });

  app.get('/api/students/:id/semesters', viewers, async (req, res) => {
    if (!id.safeParse(req.params.id).success) return void bad(res);
    res.json(await Semester.find({ student: req.params.id }).sort({ startDate: 1 }));
  });
  app.post('/api/students/:id/semesters', registry, async (req, res) => {
    const b = semesterBody.safeParse(req.body);
    if (!b.success || !(id.safeParse(req.params.id).success && await Student.exists({ _id: req.params.id }))) return void bad(res, 'Check the dates and module lines');
    const key = { student: req.params.id, institution: b.data.institution, number: b.data.number };
    const old = await Semester.findOne(key);
    if (old && old.status !== 'Draft') return void bad(res, 'Only draft semesters can be changed');
    const s = await Semester.findOneAndUpdate(key, b.data, { upsert: true, new: true, setDefaultsOnInsert: true });
    await log(res, old ? 'edit-semester' : 'add-semester', s!.id); res.json(s);
  });
}
