import type { Express, RequestHandler } from 'express';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  AWARD_LEVELS,
  AcademicYear,
  Audit,
  Course,
  CourseRegistration,
  Graduation,
  Invoice,
  ProfileChangeRequest,
  Programme,
  Role,
  STUDY_MODES,
  School,
  Semester,
  SemesterConfig,
  Setting,
  Student,
  Counter,
  User,
  normalizeAcademicEvent,
} from './models.js';
import { gpa, gradeFromEntry, GpaRules, Scale } from './grading.js';
import { createNotification } from './notify.js';
import { getSiteUrl } from './awards.js';
import { buildSimpleStudentPassword } from './portal.js';
import { nextUniqueSequence, optionalSafeUrlSchema } from './validation.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = z.string().trim().min(2).max(200);
const longText = z.string().trim().max(4000);
const year = z.coerce.number().int().min(1990).max(2100);
const count = z.coerce.number().int().positive().max(500);

const schoolBody = z.object({
  name: text,
  code: z.string().trim().max(20).optional(),
  deanName: z.string().trim().max(150).optional(),
  description: longText.optional(),
  active: z.boolean().optional(),
});

const programmeBody = z.object({
  name: text,
  school: id,
  code: z.string().trim().max(30).optional(),
  awardLevel: z.enum(AWARD_LEVELS).optional(),
  description: longText.optional(),
  admissionRequirements: longText.optional(),
  duration: z.string().trim().max(60).optional(),
  studyMode: z.enum(STUDY_MODES).optional(),
  semesters: count,
  credits: count,
  tuitionFee: z.coerce.number().min(0).max(500000).optional(),
  currency: z.string().trim().max(10).optional(),
  active: z.boolean().optional(),
  curriculum: z
    .array(
      z.object({
        code: text,
        title: text,
        credits: count,
        semesterNumber: count,
        core: z.boolean().optional(),
      })
    )
    .optional(),
});

const studentBody = z
  .object({
    name: text,
    email: z.string().email(),
    dob: z.string().date(),
    nationality: text,
    programme: id,
    admissionYear: year,
    expectedYear: year,
    phone: z.string().trim().max(40).optional(),
    address: z.string().trim().max(300).optional(),
  })
  .refine((s) => s.expectedYear >= s.admissionYear);

const semesterBody = z
  .object({
    semId: id.optional(),
    number: count,
    academicYear: text,
    startDate: z.string().date(),
    endDate: z.string().date(),
    institution: text,
    isHistorical: z.boolean().optional(),
    action: z.enum(['draft', 'submit', 'approve']).optional(),
    modules: z
      .array(
        z.object({
          code: text,
          title: text,
          credits: count,
          assignment: z.coerce.number().min(0).max(100).optional(),
          exam: z.coerce.number().min(0).max(100).optional(),
          final: z.coerce.number().min(0).max(100).optional(),
          letter: z.string().trim().max(5).optional(),
        })
      )
      .min(1)
      .max(30),
  })
  .refine((s) => s.endDate > s.startDate);

export async function evaluateGraduationEligibility(studentId: string) {
  const student: any = await Student.findById(studentId);
  if (!student) return { eligible: false, reasons: ['Student not found'] };
  const programme: any = await Programme.findById(student.programme);
  const GGI = 'Global Graduate Institute';
  const semesters = (await Semester.find({ student: student._id, status: 'Approved', institution: GGI }).sort({ number: 1 }).lean()) as any[];
  const openSemesters = await Semester.exists({ student: student._id, institution: GGI, status: { $ne: 'Approved' } });
  const modules = semesters.flatMap((s) => s.modules || []);
  const passed = new Map(modules.filter((m) => m.passed).map((m) => [m.code, Number(m.credits || 0)]));
  const credits = [...passed.values()].reduce((a, b) => a + b, 0);
  const rulesDoc: any = await Setting.findById('gpaRules');
  const rules: GpaRules = rulesDoc?.gpaRules ?? {
    minGraduationCgpa: 2.0,
    requireFinancialClearance: true,
    roundingDecimals: 2,
    allowRetakeReplacement: true,
  };
  const cgpa = gpa(modules, rules.roundingDecimals ?? 2);
  const unpaidInvoices = await Invoice.find({ studentId: student._id, status: { $in: ['Unpaid', 'Partial'] } }).lean();
  const outstandingBalance = (unpaidInvoices as any[]).reduce((s, inv) => s + Math.max(0, Number(inv.amount || 0) - Number(inv.amountPaid || 0)), 0);

  const reasons: string[] = [];
  if (!programme?.approvalReference) reasons.push('Programme approval reference is not recorded');
  if (openSemesters) reasons.push('Student has unapproved/draft semester records');
  if (!programme || semesters.length < programme.semesters) reasons.push(`Completed semesters (${semesters.length}) below required (${programme?.semesters ?? '?'})`);
  if (!programme || credits < programme.credits) reasons.push(`Earned credits (${credits}) below required (${programme?.credits ?? '?'})`);
  if (modules.some((m) => !passed.has(m.code))) reasons.push('Student has unpassed module(s)');
  if (cgpa < rules.minGraduationCgpa) reasons.push(`CGPA (${cgpa}) below minimum graduation CGPA (${rules.minGraduationCgpa})`);
  if (rules.requireFinancialClearance && outstandingBalance > 0) reasons.push(`Outstanding balance of ${outstandingBalance} must be cleared`);

  return {
    eligible: reasons.length === 0,
    reasons,
    semestersCompleted: semesters.length,
    semestersRequired: programme?.semesters ?? 0,
    creditsEarned: credits,
    creditsRequired: programme?.credits ?? 0,
    cgpa,
    minCgpa: rules.minGraduationCgpa,
    outstandingBalance,
    requireFinancialClearance: rules.requireFinancialClearance,
    alreadyGraduated: Boolean(await Graduation.exists({ student: student._id })),
  };
}

export function academic(app: Express, allow: (...r: Role[]) => RequestHandler) {
  const academicStaff = allow('Super Administrator', 'Administrator', 'Academic Director');
  const registry = allow('Super Administrator', 'Administrator', 'Academic Registrar', 'Registrar');
  const viewers = allow(
    'Super Administrator',
    'Administrator',
    'Academic Registrar',
    'Registrar',
    'Academic Director',
    'Examination Officer',
    'Admissions Officer',
    'Finance Officer',
    'Dean',
    'Head of Department'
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
  const bad = (res: any, error = 'Check the fields and try again') => res.status(400).json({ error });

  // Schools
  app.get('/api/schools', viewers, async (_q, res) => {
    res.json(await School.find().sort('name'));
  });
  app.post('/api/schools', academicStaff, async (req, res) => {
    const b = schoolBody.safeParse(req.body);
    if (!b.success) return void bad(res);
    const s = await School.create(b.data);
    await log(res, 'create-school', s.id, s.name);
    res.status(201).json(s);
  });
  app.patch('/api/schools/:id', academicStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void bad(res);
    const b = schoolBody.partial().safeParse(req.body);
    if (!b.success) return void bad(res);
    const s = await School.findByIdAndUpdate(targetId, b.data, { new: true });
    if (!s) return void res.status(404).json({ error: 'School not found' });
    await log(res, 'update-school', s.id);
    res.json(s);
  });

  // Programmes
  app.get('/api/programmes', viewers, async (_q, res) => {
    res.json(await Programme.find().sort('name'));
  });
  app.post('/api/programmes', academicStaff, async (req, res) => {
    const b = programmeBody.safeParse(req.body);
    if (!b.success || !(await School.exists({ _id: b.data.school }))) return void bad(res);
    const p = await Programme.create(b.data);
    await log(res, 'create-programme', p.id, p.name);
    res.status(201).json(p);
  });
  app.patch('/api/programmes/:id', academicStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void bad(res);
    const b = programmeBody.partial().safeParse(req.body);
    if (!b.success) return void bad(res);
    if (b.data.school && !(await School.exists({ _id: b.data.school }))) {
      return void bad(res, 'Selected school was not found');
    }
    try {
      const p: any = await Programme.findByIdAndUpdate(targetId, b.data, { new: true });
      if (!p) return void res.status(404).json({ error: 'Programme not found' });
      await log(res, 'update-programme', p.id, `${p.name} (${p.credits} credits, ${p.semesters} sem)`);
      res.json(p);
    } catch (e: any) {
      if (e?.code === 11000) return void res.status(409).json({ error: 'Another programme already uses that name' });
      throw e;
    }
  });
  app.post('/api/programmes/:id/approval', allow('Super Administrator'), async (req, res) => {
    const targetId = String(req.params.id);
    const b = z.object({ approvalReference: text }).safeParse(req.body);
    if (!b.success || !id.safeParse(targetId).success) return void bad(res, 'Enter the genuine approval reference');
    const p = await Programme.findByIdAndUpdate(targetId, b.data, { new: true });
    if (!p) return void res.status(404).json({ error: 'Programme not found' });
    await log(res, 'record-approval: ' + b.data.approvalReference, p.id);
    res.json({ ok: true });
  });

  // Academic Years & Calendar
  const academicEventBody = z.object({
    title: text,
    date: z.string().date(),
    type: text,
    description: longText.optional().default(''),
  });

  const formatAcademicYear = (ay: any) => {
    const plain = typeof ay?.toObject === 'function' ? ay.toObject() : { ...ay };
    return {
      ...plain,
      events: Array.isArray(plain.events) ? plain.events.map(normalizeAcademicEvent) : [],
    };
  };

  app.get('/api/academic-years', viewers, async (_req, res) => {
    const years = await AcademicYear.find().sort({ startDate: -1 });
    res.json(years.map(formatAcademicYear));
  });
  app.post('/api/academic-years', academicStaff, async (req, res) => {
    const b = z
      .object({
        name: text,
        startDate: z.string().date(),
        endDate: z.string().date(),
        current: z.boolean().optional(),
        events: z.array(academicEventBody).optional(),
      })
      .safeParse(req.body);
    if (!b.success || b.data.endDate <= b.data.startDate) return void bad(res);
    if (b.data.current) await AcademicYear.updateMany({}, { current: false });
    const ay = await AcademicYear.create({
      ...b.data,
      events: (b.data.events ?? []).map(normalizeAcademicEvent),
    });
    await log(res, 'create-academic-year', ay.id, ay.name);
    res.status(201).json(formatAcademicYear(ay));
  });
  app.post('/api/academic-years/:id/events', academicStaff, async (req, res) => {
    const targetId = String(req.params.id);
    const b = academicEventBody.safeParse(req.body);
    if (!b.success || !id.safeParse(targetId).success) return void bad(res);
    const existing: any = await AcademicYear.findById(targetId);
    if (!existing) return void res.status(404).json({ error: 'Academic year not found' });
    const normalizedExisting = Array.isArray(existing.events) ? existing.events.map(normalizeAcademicEvent) : [];
    const nextEvent = normalizeAcademicEvent(b.data);
    const ay = await AcademicYear.findByIdAndUpdate(
      targetId,
      { $set: { events: [...normalizedExisting, nextEvent] } },
      { new: true }
    );
    if (!ay) return void res.status(404).json({ error: 'Academic year not found' });
    await log(res, 'add-calendar-event', ay.id, nextEvent.title);
    res.json(formatAcademicYear(ay));
  });

  // Semester Configs
  app.get('/api/semester-configs', viewers, async (_req, res) => {
    res.json(await SemesterConfig.find().sort({ startDate: -1 }));
  });
  app.post('/api/semester-configs', academicStaff, async (req, res) => {
    const b = z.object({
      academicYear: text,
      number: count,
      name: text,
      startDate: z.string().date(),
      endDate: z.string().date(),
      registrationOpen: z.boolean().optional(),
      registrationDeadline: z.string().optional(),
      examPeriodStart: z.string().optional(),
      examPeriodEnd: z.string().optional(),
      current: z.boolean().optional(),
    }).safeParse(req.body);
    if (!b.success || b.data.endDate <= b.data.startDate) return void bad(res);
    if (b.data.current) await SemesterConfig.updateMany({}, { current: false });
    const sc = await SemesterConfig.create(b.data);
    await log(res, 'create-semester-config', sc.id, sc.name);
    res.status(201).json(sc);
  });
  app.patch('/api/semester-configs/:id', academicStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void bad(res);
    const b = z.object({ registrationOpen: z.boolean().optional(), current: z.boolean().optional() }).safeParse(req.body);
    if (!b.success) return void bad(res);
    if (b.data.current) await SemesterConfig.updateMany({}, { current: false });
    const sc = await SemesterConfig.findByIdAndUpdate(targetId, b.data, { new: true });
    if (!sc) return void res.status(404).json({ error: 'Semester config not found' });
    res.json(sc);
  });

  // Courses
  app.get('/api/courses', viewers, async (_req, res) => {
    res.json(await Course.find().sort('code'));
  });
  app.post('/api/courses', academicStaff, async (req, res) => {
    const b = z.object({
      code: text,
      title: text,
      school: id.optional(),
      programme: id.optional(),
      semesterNumber: count.optional(),
      credits: count,
      description: longText.optional(),
      lecturerId: id.optional(),
      schedule: z.string().trim().max(200).optional(),
      roomOrLink: z.string().trim().max(200).optional(),
      maxCapacity: count.optional(),
    }).safeParse(req.body);
    if (!b.success) return void bad(res);
    let lecturerName = '';
    if (b.data.lecturerId) {
      const lec: any = await User.findById(b.data.lecturerId);
      if (!lec) return void bad(res, 'Lecturer not found');
      lecturerName = lec.name;
    }
    const c = await Course.create({ ...b.data, lecturerName });
    await log(res, 'create-course', c.id, c.code);
    res.status(201).json(c);
  });
  app.patch('/api/courses/:id', academicStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void bad(res);
    const b = z.object({
      code: text.optional(),
      title: text.optional(),
      school: id.or(z.literal('')).optional(),
      programme: id.or(z.literal('')).optional(),
      semesterNumber: count.optional(),
      credits: count.optional(),
      description: longText.optional(),
      lecturerId: id.or(z.literal('')).optional(),
      schedule: z.string().trim().max(200).optional(),
      roomOrLink: z.string().trim().max(200).optional(),
      maxCapacity: count.optional(),
      active: z.boolean().optional(),
    }).safeParse(req.body);
    if (!b.success) return void bad(res);
    const update: any = { ...b.data };
    if (update.code !== undefined) update.code = update.code.trim().toUpperCase();
    if (b.data.school === '') update.school = null;
    if (b.data.programme === '') update.programme = null;
    if (b.data.lecturerId === '') {
      update.lecturerId = null;
      update.lecturerName = '';
    } else if (b.data.lecturerId) {
      const lec: any = await User.findById(b.data.lecturerId);
      if (!lec) return void bad(res, 'Lecturer not found');
      update.lecturerName = lec.name;
    }
    try {
      const c: any = await Course.findByIdAndUpdate(targetId, update, { new: true });
      if (!c) return void res.status(404).json({ error: 'Course not found' });
      await log(res, 'update-course', c.id, `${c.code}: ${c.title} (${c.credits} cr)`);
      res.json(c);
    } catch (e: any) {
      if (e?.code === 11000) return void res.status(409).json({ error: 'Another course already uses that code' });
      throw e;
    }
  });

  // Students
  app.get('/api/students', viewers, async (req, res) => {
    const q = String(req.query.q ?? '')
      .slice(0, 60)
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(200, Math.max(1, Math.floor(Number(req.query.limit)) || 20));
    const filter = q ? { $or: [{ name: new RegExp(q, 'i') }, { studentId: new RegExp(q, 'i') }, { email: new RegExp(q, 'i') }] } : {};
    const [items, total] = await Promise.all([
      Student.find(filter).sort('name').skip((page - 1) * limit).limit(limit),
      Student.countDocuments(filter),
    ]);
    res.setHeader('X-Total-Count', String(total));
    res.json(items);
  });
  app.post('/api/students', registry, async (req, res) => {
    const b = studentBody.safeParse(req.body);
    if (!b.success) return void bad(res);
    const p: any = await Programme.findById(b.data.programme);
    if (!p?.approvalReference) return void bad(res, 'This programme has no recorded approval, so students cannot be enrolled');
    if (await Student.exists({ email: b.data.email.toLowerCase() })) return void bad(res, 'A student with this email already exists');

    const existingUser: any = await User.findOne({ email: b.data.email.toLowerCase() });
    if (existingUser && existingUser.role !== 'Student') {
      return void res.status(409).json({ error: 'That email already belongs to a staff account' });
    }

    const y = b.data.admissionYear;
    const existingYearStudents: any[] = await Student.find({ studentId: new RegExp(`^GGI-${y}-`) }).select('studentId').lean();
    const seq = await nextUniqueSequence(`student-${y}`, existingYearStudents.map((st) => st.studentId), new RegExp(`^GGI-${y}-(\\d+)$`));
    const c = { value: seq };

    const simplePassword = buildSimpleStudentPassword(b.data.name, y);
    const token = randomBytes(32).toString('hex');
    const inviteHash = createHash('sha256').update(token).digest('hex');
    const inviteExpires = new Date(Date.now() + 24 * 3600_000);

    let studentUser = existingUser;
    let initialPassword: string | undefined;
    if (!studentUser) {
      studentUser = await User.create({
        name: b.data.name,
        email: b.data.email.toLowerCase(),
        role: 'Student',
        passwordHash: await bcrypt.hash(simplePassword, 12),
        mustChangePassword: true,
        inviteHash,
        inviteExpires,
      });
      initialPassword = simplePassword;
    }

    const s: any = await Student.create({
      ...b.data,
      userId: studentUser._id,
      studentId: `GGI-${y}-${String(c!.value).padStart(5, '0')}`,
    });
    await log(res, 'enrol-student', s.id, s.studentId);

    const siteUrl = getSiteUrl(req);
    const plain = typeof s.toObject === 'function' ? s.toObject() : { ...s };
    res.status(201).json({
      ...plain,
      _id: s._id,
      id: s.id,
      portalCredentials: {
        email: s.email,
        studentName: s.name,
        studentCode: s.studentId,
        initialPassword,
        suggestedInitialPassword: simplePassword,
        passwordApplied: Boolean(initialPassword),
        loginUrl: `${siteUrl}/login`,
        link: `${siteUrl}/set-password#${token}`,
      },
    });
  });
  app.get('/api/students/:id', viewers, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void bad(res);
    const s = await Student.findById(targetId);
    if (!s) return void res.status(404).json({ error: 'Student not found' });
    res.json(s);
  });
  app.patch('/api/students/:id', registry, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void bad(res);
    const b = z.object({
      name: text.optional(),
      email: z.string().email().optional(),
      studentId: z.string().trim().min(3).max(40).optional(),
      dob: z.string().date().optional(),
      nationality: text.optional(),
      phone: z.string().trim().max(40).optional(),
      address: z.string().trim().max(300).optional(),
      status: z.enum(['Active', 'Graduated', 'Deferred', 'Suspended', 'Withdrawn']).optional(),
      programme: id.optional(),
      admissionYear: year.optional(),
      expectedYear: year.optional(),
      avatarUrl: optionalSafeUrlSchema,
    }).safeParse(req.body);
    if (!b.success) return void bad(res);

    const existing: any = await Student.findById(targetId);
    if (!existing) return void res.status(404).json({ error: 'Student not found' });

    const admYr = b.data.admissionYear ?? existing.admissionYear;
    const expYr = b.data.expectedYear ?? existing.expectedYear;
    if (admYr && expYr && expYr < admYr) return void bad(res, 'Expected completion year must be on or after admission year');
    if (b.data.programme && !(await Programme.exists({ _id: b.data.programme }))) {
      return void bad(res, 'Selected programme was not found');
    }

    const patch: any = { ...b.data };
    if (patch.email) {
      patch.email = patch.email.toLowerCase();
      const dupStu = await Student.findOne({ email: patch.email });
      if (dupStu && String(dupStu._id) !== targetId) return void res.status(409).json({ error: 'Another student uses that email' });
      const dupUser: any = await User.findOne({ email: patch.email });
      if (dupUser && String(dupUser._id) !== String(existing.userId || '')) {
        return void res.status(409).json({ error: 'Another account already uses that email' });
      }
    }
    if (patch.studentId) {
      const dupCode = await Student.findOne({ studentId: patch.studentId });
      if (dupCode && String(dupCode._id) !== targetId) return void res.status(409).json({ error: 'Another student already uses that Student ID' });
    }

    const s: any = await Student.findByIdAndUpdate(targetId, patch, { new: true });
    if (!s) return void res.status(404).json({ error: 'Student not found' });
    if (s.userId) {
      const userPatch: any = {};
      if (patch.name !== undefined) userPatch.name = patch.name;
      if (patch.email !== undefined) userPatch.email = patch.email;
      if (patch.avatarUrl !== undefined) userPatch.avatarUrl = patch.avatarUrl;
      if (Object.keys(userPatch).length) await User.findByIdAndUpdate(String(s.userId), userPatch);
    }
    await log(res, 'update-student', s.id, `${s.studentId} — ${s.name}`);
    res.json(s);
  });

  // Student Semesters (Academic History & Previous Records)
  app.get('/api/students/:id/semesters', viewers, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void bad(res);
    res.json(await Semester.find({ student: targetId }).sort({ number: 1, startDate: 1 }));
  });
  app.post('/api/students/:id/semesters', registry, async (req, res) => {
    const targetId = String(req.params.id);
    const b = semesterBody.safeParse(req.body);
    if (!b.success || !(id.safeParse(targetId).success && (await Student.exists({ _id: targetId }))))
      return void bad(res, 'Check the dates and course lines');
    const key = { student: targetId, institution: b.data.institution, number: b.data.number };
    let old: any = null;
    if (b.data.semId) {
      const byId: any = await Semester.findById(b.data.semId);
      if (!byId || String(byId.student) !== targetId) return void res.status(404).json({ error: 'Semester record not found' });
      old = byId;
    } else {
      old = await Semester.findOne(key);
    }
    const isAdminUser = ['Super Administrator', 'Administrator'].includes(res.locals.user.role);
    if (old && old.status === 'Approved' && !isAdminUser) {
      return void bad(res, 'Approved semesters are locked and can only be modified by an Administrator');
    }

    const hasGrades = b.data.modules.some(
      (m) => m.assignment !== undefined || m.exam !== undefined || m.final !== undefined || Boolean(m.letter)
    );

    const scale = ((await Setting.findById('scale')) as any)?.scale as Scale | undefined;
    const rulesDoc: any = await Setting.findById('gpaRules');
    const decimals = rulesDoc?.gpaRules?.roundingDecimals ?? 2;

    let preparedModules: any[] = b.data.modules.map((m) => ({ code: m.code, title: m.title, credits: m.credits }));
    let computedGpa: number | undefined;
    const now = new Date().toISOString();

    if (hasGrades) {
      if (!scale) return void bad(res, 'Configure the institutional grading scale first');
      preparedModules = [];
      for (const m of b.data.modules) {
        const g = gradeFromEntry(scale, m);
        if (!g) return void bad(res, `Provide valid marks (0–100) or grade letter for ${m.code}`);
        preparedModules.push({
          code: m.code,
          title: m.title,
          credits: m.credits,
          ...g,
          enteredBy: res.locals.user.name,
          updatedAt: now,
        });
      }
      computedGpa = gpa(preparedModules, decimals);
    }

    const reqAction = b.data.action || (hasGrades ? 'submit' : 'draft');
    const editingApproved = old?.status === 'Approved' && isAdminUser;
    if (reqAction === 'approve' && !editingApproved && (!b.data.isHistorical || res.locals.user.role !== 'Super Administrator')) {
      return void res.status(403).json({ error: 'Only a Super Administrator can directly finalize pre-system historical records' });
    }
    if ((reqAction === 'submit' || reqAction === 'approve') && !hasGrades) {
      return void bad(res, 'Enter marks or grades for all courses before submitting or approving');
    }

    const status = reqAction === 'approve' ? 'Approved' : reqAction === 'submit' ? 'Submitted' : 'Draft';
    const patch: Record<string, any> = {
      number: b.data.number,
      academicYear: b.data.academicYear,
      startDate: b.data.startDate,
      endDate: b.data.endDate,
      institution: b.data.institution,
      isHistorical: Boolean(b.data.isHistorical),
      modules: preparedModules,
      status,
    };
    if (computedGpa !== undefined) patch.gpa = computedGpa;
    if (status === 'Submitted' || status === 'Approved') patch.submittedBy = old?.submittedBy || res.locals.user.id;
    if (status === 'Approved') {
      patch.approvedBy = res.locals.user.id;
      patch.approvedAt = now;
    }

    try {
      const s = old
        ? await Semester.findByIdAndUpdate(String(old._id), patch, { new: true })
        : await Semester.findOneAndUpdate(key, patch, { upsert: true, new: true, setDefaultsOnInsert: true });
      await log(
        res,
        editingApproved ? 'admin-edit-approved-semester' : status === 'Approved' ? 'approve-historical-semester' : old ? 'edit-semester' : 'add-semester',
        s!.id,
        `Sem ${b.data.number}`
      );
      res.json(s);
    } catch (e: any) {
      if (e?.code === 11000) return void res.status(409).json({ error: `Semester ${b.data.number} already exists for ${b.data.institution}` });
      throw e;
    }
  });
  app.delete('/api/students/:id/semesters/:semId', registry, async (req, res) => {
    const studentId = String(req.params.id);
    const semId = String(req.params.semId);
    if (!id.safeParse(studentId).success || !id.safeParse(semId).success) return void bad(res);
    const sem: any = await Semester.findById(semId);
    if (!sem || String(sem.student) !== studentId) return void res.status(404).json({ error: 'Semester not found' });
    const isAdminUser = ['Super Administrator', 'Administrator'].includes(res.locals.user.role);
    if (sem.status === 'Approved' && !isAdminUser) return void bad(res, 'Approved semesters cannot be deleted');
    await Semester.deleteOne({ _id: sem._id });
    await log(res, sem.status === 'Approved' ? 'admin-delete-approved-semester' : 'delete-semester', sem.id, `Sem ${sem.number}`);
    res.json({ ok: true });
  });

  // Course Registration Approvals
  app.get('/api/registrations', viewers, async (_req, res) => {
    const regs: any[] = await CourseRegistration.find().sort({ createdAt: -1 }).limit(200).lean();
    const students: any[] = await Student.find().lean();
    const courses: any[] = await Course.find().lean();
    const sMap = new Map(students.map((s) => [String(s._id), s]));
    const cMap = new Map(courses.map((c) => [String(c._id), c]));
    res.json(
      regs.map((r) => ({
        ...r,
        studentName: sMap.get(String(r.studentId))?.name || 'Student',
        studentCode: sMap.get(String(r.studentId))?.studentId || '',
        courseCode: cMap.get(String(r.courseId))?.code || '',
        courseTitle: cMap.get(String(r.courseId))?.title || '',
        credits: cMap.get(String(r.courseId))?.credits || 0,
      }))
    );
  });
  app.post('/api/registrations/:id/decision', registry, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void bad(res);
    const b = z.object({ status: z.enum(['Approved', 'Rejected']), notes: longText.optional() }).safeParse(req.body);
    if (!b.success) return void bad(res);
    const reg: any = await CourseRegistration.findByIdAndUpdate(
      targetId,
      { status: b.data.status, notes: b.data.notes || '', approvedBy: res.locals.user.id, approvedAt: new Date().toISOString() },
      { new: true }
    );
    if (!reg) return void res.status(404).json({ error: 'Registration not found' });
    const stu: any = await Student.findById(reg.studentId);
    if (stu?.userId) {
      await createNotification({
        userId: String(stu.userId),
        title: `Course Registration ${b.data.status}`,
        message: `Your course registration status is now ${b.data.status}.`,
        category: 'Registration',
        createdBy: res.locals.user.id,
        emailTo: stu.email,
      });
    }
    await log(res, `registration-${b.data.status.toLowerCase()}`, reg.id);
    res.json(reg);
  });

  // Profile Change Requests (sensitive academic/ID fields require approval)
  app.get('/api/profile-requests', registry, async (_req, res) => {
    res.json(await ProfileChangeRequest.find().sort({ createdAt: -1 }).limit(100));
  });
  app.post('/api/profile-requests/:id/decision', registry, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void bad(res);
    const b = z.object({ status: z.enum(['Approved', 'Rejected']), reviewNotes: longText.optional() }).safeParse(req.body);
    if (!b.success) return void bad(res);
    const pr: any = await ProfileChangeRequest.findById(targetId);
    if (!pr || pr.status !== 'Pending') return void bad(res, 'Request not found or already processed');
    pr.set({ status: b.data.status, reviewNotes: b.data.reviewNotes || '', reviewedBy: res.locals.user.id });
    await pr.save();
    if (b.data.status === 'Approved' && pr.requestedFields) {
      const allowedSensitive = ['name', 'dob', 'nationality'];
      const patch: any = {};
      for (const k of allowedSensitive) {
        if (typeof pr.requestedFields[k] === 'string' && pr.requestedFields[k].trim()) patch[k] = pr.requestedFields[k].trim();
      }
      if (Object.keys(patch).length) await Student.findByIdAndUpdate(String(pr.studentId), patch);
    }
    await createNotification({
      userId: String(pr.userId),
      title: `Profile Update Request ${b.data.status}`,
      message: `Your sensitive profile change request has been ${b.data.status.toLowerCase()}.`,
      category: 'General',
      createdBy: res.locals.user.id,
    });
    await log(res, `profile-request-${b.data.status.toLowerCase()}`, pr.id);
    res.json(pr);
  });

  // Results approval queue & graduation check
  app.get('/api/results/pending', viewers, async (_req, res) => {
    const sems: any[] = await Semester.find().sort({ updatedAt: -1 }).limit(200).lean();
    const students: any[] = await Student.find().lean();
    const sMap = new Map(students.map((s) => [String(s._id), s]));
    res.json(
      sems.map((s) => ({
        ...s,
        studentName: sMap.get(String(s.student))?.name || 'Student',
        studentCode: sMap.get(String(s.student))?.studentId || '',
      }))
    );
  });
  app.post('/api/semesters/:id/reject', allow('Super Administrator', 'Administrator', 'Examination Officer', 'Academic Director'), async (req, res) => {
    if (!id.safeParse(req.params.id).success) return void bad(res);
    const b = z.object({ reason: text }).safeParse(req.body);
    if (!b.success) return void bad(res, 'Provide a reason for returning results to Draft');
    const sem: any = await Semester.findOneAndUpdate(
      { _id: req.params.id, status: 'Submitted' },
      { status: 'Draft', rejectionReason: b.data.reason, reviewedBy: res.locals.user.id },
      { new: true }
    );
    if (!sem) return void bad(res, 'Only submitted results can be returned to draft');
    await log(res, 'return-results-draft', sem.id, b.data.reason);
    res.json({ ok: true });
  });

  app.get('/api/students/:id/graduation-check', viewers, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void bad(res);
    res.json(await evaluateGraduationEligibility(targetId));
  });
}
