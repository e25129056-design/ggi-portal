import type { Express, RequestHandler } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import PDFDocument from 'pdfkit';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  AcademicYear,
  Application,
  Audit,
  CmsContent,
  ContactMessage,
  Counter,
  Invoice,
  NewsletterSubscriber,
  Programme,
  Role,
  STUDY_MODES,
  School,
  SemesterConfig,
  Setting,
  Student,
  User,
  normalizeAcademicEvent,
} from './models.js';
import { drawGgiCrest } from './awards.js';
import { createNotification } from './notify.js';
import { nextUniqueSequence, safeUrlSchema } from './validation.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = z.string().trim().min(2).max(200);

export function admissions(app: Express, allow: (...r: Role[]) => RequestHandler) {
  const admissionsStaff = allow('Super Administrator', 'Administrator', 'Admissions Officer', 'Academic Registrar', 'Registrar');
  const log = (res: any, action: string, target: unknown, details = '') =>
    Audit.create({
      actor: res.locals.user.id,
      actorName: res.locals.user.name,
      actorRole: res.locals.user.role,
      action,
      target: String(target),
      details,
    });

  // Public Website Data (strictly non-confidential public directory & CMS)
  app.get('/api/public/overview', async (_req, res) => {
    const [schools, programmes, cms, settingDoc, activeYear, activeSem] = await Promise.all([
      School.find({ active: true }).sort('name').lean(),
      Programme.find({ active: true }).sort('name').lean(),
      CmsContent.find({ published: true }).sort('order').lean(),
      Setting.findById('institutional'),
      AcademicYear.findOne({ current: true }),
      SemesterConfig.findOne({ current: true }),
    ]);
    const plainActiveYear = activeYear
      ? {
          ...(typeof (activeYear as any).toObject === 'function' ? (activeYear as any).toObject() : activeYear),
          events: Array.isArray((activeYear as any).events) ? (activeYear as any).events.map(normalizeAcademicEvent) : [],
        }
      : null;
    res.json({
      institutional: (settingDoc as any)?.institutional ?? {
        name: 'Global Graduate Institute',
        shortName: 'GGI',
        motto: 'Knowledge, Leadership and Excellence',
        applicationFee: 75,
        currency: 'USD',
      },
      schools,
      programmes,
      cms,
      activeYear: plainActiveYear,
      activeSem,
    });
  });

  app.get('/api/public/programmes', async (_req, res) => {
    res.json(await Programme.find({ active: true }).sort('name').lean());
  });

  app.post('/api/public/newsletter', rateLimit({ windowMs: 15 * 60_000, limit: 20 }), async (req, res) => {
    const b = z.object({ email: z.string().email() }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Enter a valid email address' });
    try {
      await NewsletterSubscriber.create({ email: b.data.email.toLowerCase() });
    } catch (e: any) {
      if (e.code !== 11000) throw e;
    }
    res.status(201).json({ ok: true, message: 'Subscribed to GGI updates.' });
  });

  app.post('/api/public/contact', rateLimit({ windowMs: 15 * 60_000, limit: 15 }), async (req, res) => {
    const b = z.object({ name: text, email: z.string().email(), subject: text, message: z.string().trim().min(5).max(3000) }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Complete all required contact fields.' });
    await ContactMessage.create(b.data);
    res.status(201).json({ ok: true, message: 'Your enquiry has been received by the Admissions & Registry Office.' });
  });

  // Public Applicant Account Registration (NEVER creates staff/admin accounts)
  app.post('/api/auth/register-applicant', rateLimit({ windowMs: 15 * 60_000, limit: 15 }), async (req, res) => {
    const b = z
      .object({
        name: text,
        email: z.string().email(),
        password: z.string().min(12).max(72),
        phone: z.string().trim().max(40).optional(),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Provide full name, valid email, and a password of 12+ characters.' });
    try {
      const user = await User.create({
        name: b.data.name,
        email: b.data.email.toLowerCase(),
        passwordHash: await bcrypt.hash(b.data.password, 12),
        role: 'Applicant',
        phone: b.data.phone || '',
      });
      await Audit.create({ actor: user.id, actorName: user.name, actorRole: 'Applicant', action: 'register-applicant', target: user.id });
      res.status(201).json({ ok: true, message: 'Applicant account created. You may now sign in to submit and track your application.' });
    } catch (e: any) {
      if (e.code === 11000) return void res.status(409).json({ error: 'An account with this email already exists.' });
      throw e;
    }
  });

  // Applicant portal endpoints
  app.get('/api/applicant/applications', allow('Applicant', 'Student'), async (_req, res) => {
    const apps = await Application.find({ userId: res.locals.user.id }).sort({ createdAt: -1 }).lean();
    res.json(apps);
  });

  app.post('/api/applicant/applications', allow('Applicant'), async (req, res) => {
    const b = z
      .object({
        phone: z.string().trim().max(40).optional(),
        dob: z.string().date(),
        nationality: text,
        address: text,
        programmeId: id,
        studyMode: z.enum(STUDY_MODES),
        intakeTerm: text,
        previousInstitution: text,
        qualification: text,
        gpaScore: z.string().trim().min(1).max(40),
        personalStatement: z.string().trim().min(20).max(5000),
        documents: z.array(z.object({ name: text, url: safeUrlSchema })).optional(),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Complete all required application fields and statement (20+ chars).' });
    const prog: any = await Programme.findById(b.data.programmeId);
    if (!prog || !prog.active) return void res.status(400).json({ error: 'Selected programme is unavailable.' });
    const year = new Date().getFullYear();
    const existingApps: any[] = await Application.find({ applicationNumber: new RegExp(`^APP-${year}-`) }).select('applicationNumber').lean();
    const appSeq = await nextUniqueSequence(`app-${year}`, existingApps.map((a) => a.applicationNumber), new RegExp(`^APP-${year}-(\\d+)$`));
    const applicationNumber = `APP-${year}-${String(appSeq).padStart(5, '0')}`;
    const appDoc = await Application.create({
      ...b.data,
      applicationNumber,
      userId: res.locals.user.id,
      applicantName: res.locals.user.name,
      email: res.locals.user.email,
      programmeName: prog.name,
      awardLevel: prog.awardLevel,
      status: 'Submitted',
    });
    await createNotification({
      userId: res.locals.user.id,
      title: `Application Submitted (${applicationNumber})`,
      message: `Your application for ${prog.name} has been received for Admissions review.`,
      category: 'Admission',
      createdBy: res.locals.user.id,
      emailTo: res.locals.user.email,
    });
    await log(res, 'submit-application', appDoc.id, applicationNumber);
    res.status(201).json(appDoc);
  });

  app.get('/api/applicant/offer/:code/pdf', allow('Applicant', 'Student', 'Super Administrator', 'Administrator', 'Admissions Officer', 'Academic Registrar', 'Registrar'), async (req, res) => {
    const appDoc: any = await Application.findOne({ offerLetterCode: String(req.params.code) });
    if (!appDoc) return void res.status(404).json({ error: 'Offer letter not found' });
    if (['Applicant', 'Student'].includes(res.locals.user.role) && String(appDoc.userId) !== String(res.locals.user.id)) {
      return void res.status(403).json({ error: 'You do not have permission' });
    }
    const prog: any = await Programme.findById(String(appDoc.programmeId));
    const doc = new PDFDocument({ size: 'A4', margin: 56 });
    res.type('pdf').attachment(`GGI-Offer-${appDoc.applicationNumber}.pdf`);
    doc.pipe(res);
    drawGgiCrest(doc, 80, 74);
    doc.fillColor('#0b1f4b').font('Times-Bold').fontSize(20).text('Global Graduate Institute', 120, 56);
    doc.fillColor('#c9a227').font('Times-Italic').fontSize(10).text('Knowledge, Leadership and Excellence', 120, 80);
    doc.fillColor('#252a33').font('Times-Bold').fontSize(13).text('PROVISIONAL OFFER OF ADMISSION', 120, 98);
    doc.moveTo(56, 126).lineTo(doc.page.width - 56, 126).lineWidth(1.5).stroke('#c9a227');
    doc.y = 144;
    doc.font('Times-Roman').fontSize(11);
    doc.text(`Date: ${String(appDoc.offerIssuedAt || new Date().toISOString()).slice(0, 10)}`);
    doc.text(`Reference: ${appDoc.offerLetterCode}   |   Application No: ${appDoc.applicationNumber}`).moveDown();
    doc.text(`Dear ${appDoc.applicantName},`).moveDown(0.7);
    doc.text(
      `Following review by the Admissions Committee, we are pleased to offer you admission to the ${appDoc.programmeName} (${appDoc.awardLevel || 'Postgraduate'}) at Global Graduate Institute for the ${appDoc.intakeTerm} intake.`
    );
    doc.moveDown(0.8);
    doc.font('Times-Bold').text('Programme Summary:');
    doc.font('Times-Roman').text(`• Study Mode: ${appDoc.studyMode}`);
    doc.text(`• Duration & Credits: ${prog?.duration || '24 Months'} (${prog?.credits || 120} Credits)`);
    doc.text(`• Tuition Schedule: ${prog?.currency || 'USD'} ${prog?.tuitionFee ?? 0}`);
    doc.moveDown(0.8);
    doc.text('Enrolment Instructions: Once your admission is confirmed by the Academic Registry, your institutional student ID and portal access will be activated for semester course registration.');
    doc.moveDown(2);
    doc.text('Yours sincerely,');
    doc.moveDown(1.5);
    doc.font('Times-Bold').text('Office of Admissions & Academic Registry');
    doc.font('Times-Roman').text('Global Graduate Institute');
    doc.end();
  });

  // Admissions Officer / Admin Queue
  app.get('/api/admissions', admissionsStaff, async (req, res) => {
    for (const key of Object.keys(req.query)) {
      if (key.includes('$') || key.includes('[') || key.includes(']')) {
        return void res.status(400).json({ error: 'Invalid query parameter' });
      }
    }
    const allowedStatuses = ['Submitted', 'Under Review', 'Shortlisted', 'Approved', 'Waitlisted', 'Rejected', 'Enrolled'] as const;
    const rawStatus = req.query.status;
    if (rawStatus !== undefined && rawStatus !== '') {
      const parsed = z.enum(allowedStatuses).safeParse(rawStatus);
      if (!parsed.success) return void res.status(400).json({ error: 'Invalid status filter' });
      return void res.json(await Application.find({ status: parsed.data }).sort({ createdAt: -1 }).limit(200));
    }
    res.json(await Application.find({}).sort({ createdAt: -1 }).limit(200));
  });

  app.post('/api/admissions/:id/decision', admissionsStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid application ID' });
    const b = z
      .object({
        status: z.enum(['Under Review', 'Shortlisted', 'Approved', 'Waitlisted', 'Rejected']),
        decisionNotes: z.string().trim().max(2000).optional(),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid decision status' });
    const appDoc: any = await Application.findById(targetId);
    if (!appDoc) return void res.status(404).json({ error: 'Application not found' });
    if (appDoc.status === 'Enrolled') {
      return void res.status(400).json({ error: 'Enrolled applications cannot be modified by a decision update' });
    }
    const patch: any = {
      status: b.data.status,
      decisionNotes: b.data.decisionNotes || '',
      reviewedBy: res.locals.user.id,
    };
    if (b.data.status === 'Approved' && !appDoc.offerLetterCode) {
      patch.offerLetterCode = `OFFER-${randomBytes(5).toString('hex').toUpperCase()}`;
      patch.offerIssuedAt = new Date().toISOString();
    }
    const updated: any = await Application.findByIdAndUpdate(targetId, patch, { new: true });
    await createNotification({
      userId: String(appDoc.userId),
      title: `Admission Status Update: ${b.data.status}`,
      message:
        b.data.status === 'Approved'
          ? `Congratulations! Your application (${appDoc.applicationNumber}) for ${appDoc.programmeName} has been approved. Your offer letter is ready.`
          : `Your application (${appDoc.applicationNumber}) status is now ${b.data.status}.`,
      category: 'Admission',
      createdBy: res.locals.user.id,
      emailTo: appDoc.email,
    });
    await log(res, `admission-${b.data.status.toLowerCase().replace(/\s+/g, '-')}`, appDoc.id, appDoc.applicationNumber);
    res.json(updated);
  });

  app.post('/api/admissions/:id/enrol', admissionsStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid application ID' });
    const appDoc: any = await Application.findById(targetId);
    if (!appDoc || appDoc.status !== 'Approved') return void res.status(400).json({ error: 'Only approved applications can be enrolled' });
    const prog: any = await Programme.findById(String(appDoc.programmeId));
    if (!prog?.approvalReference) return void res.status(400).json({ error: 'Programme lacks recorded approval reference' });
    if (await Student.exists({ email: appDoc.email.toLowerCase() })) {
      return void res.status(409).json({ error: 'A student record with this email already exists' });
    }
    const admissionYear = new Date().getFullYear();
    const durationYears = Math.max(1, Math.ceil((prog.semesters || 4) / 2));
    const existingYearStudents: any[] = await Student.find({ studentId: new RegExp(`^GGI-${admissionYear}-`) }).select('studentId').lean();
    const stuSeq = await nextUniqueSequence(`student-${admissionYear}`, existingYearStudents.map((st) => st.studentId), new RegExp(`^GGI-${admissionYear}-(\\d+)$`));
    const studentId = `GGI-${admissionYear}-${String(stuSeq).padStart(5, '0')}`;

    const student: any = await Student.create({
      studentId,
      userId: appDoc.userId,
      name: appDoc.applicantName,
      email: appDoc.email,
      dob: appDoc.dob,
      nationality: appDoc.nationality,
      phone: appDoc.phone || '',
      address: appDoc.address || '',
      programme: prog._id,
      admissionYear,
      expectedYear: admissionYear + durationYears,
      status: 'Active',
    });

    await User.findByIdAndUpdate(String(appDoc.userId), { role: 'Student', $inc: { sessionVersion: 1 } });
    await Application.findByIdAndUpdate(appDoc.id, { status: 'Enrolled', enrolledStudentId: studentId });

    // Create initial tuition invoice if programme has tuitionFee > 0
    if (Number(prog.tuitionFee || 0) > 0) {
      const existingInvs: any[] = await Invoice.find({ invoiceNumber: new RegExp(`^INV-${admissionYear}-`) }).select('invoiceNumber').lean();
      const invSeq = await nextUniqueSequence(`inv-${admissionYear}`, existingInvs.map((i) => i.invoiceNumber), new RegExp(`^INV-${admissionYear}-(\\d+)$`));
      await Invoice.create({
        invoiceNumber: `INV-${admissionYear}-${String(invSeq).padStart(5, '0')}`,
        studentId: student._id,
        feeType: 'Tuition',
        description: `Programme Tuition — ${prog.name}`,
        amount: prog.tuitionFee,
        currency: prog.currency || 'USD',
        dueDate: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10),
        academicYear: `${admissionYear}/${admissionYear + 1}`,
        semesterNumber: 1,
        status: 'Unpaid',
        amountPaid: 0,
      });
    }

    await createNotification({
      userId: String(appDoc.userId),
      title: `Enrolment Confirmed — Student ID ${studentId}`,
      message: `You are now enrolled in ${prog.name}. Sign in again to access your Student Portal.`,
      category: 'Admission',
      createdBy: res.locals.user.id,
      emailTo: appDoc.email,
    });
    await log(res, 'enrol-applicant', student.id, studentId);
    res.status(201).json({ ok: true, student });
  });
}
