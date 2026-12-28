import type { Express, RequestHandler } from 'express';
import { z } from 'zod';
import {
  Application,
  Audit,
  CmsContent,
  ContactMessage,
  Course,
  CourseRegistration,
  Graduation,
  Invoice,
  Notification,
  Programme,
  Role,
  School,
  Semester,
  Setting,
  Student,
  SupportTicket,
  UploadAsset,
  User,
} from './models.js';
import { createNotification, isSmtpConfigured } from './notify.js';
import { getMongoDiagnostics, isLiveMongo } from './db.js';
import { optionalSafeUrlSchema } from './validation.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = z.string().trim().min(2).max(200);

export function adminCms(app: Express, allow: (...r: Role[]) => RequestHandler) {
  const admins = allow(
    'Super Administrator',
    'Administrator',
    'President',
    'Academic Registrar',
    'Registrar',
    'Academic Director',
    'Admissions Officer',
    'Examination Officer',
    'Finance Officer'
  );
  const superOnly = allow('Super Administrator', 'Administrator');
  const log = (res: any, action: string, target: unknown, details = '') =>
    Audit.create({
      actor: res.locals.user.id,
      actorName: res.locals.user.name,
      actorRole: res.locals.user.role,
      action,
      target: String(target),
      details,
    });

  // Live Admin Dashboard Stats (computed directly from persisted collections — zero hardcoded figures)
  app.get('/api/admin/dashboard', admins, async (_req, res) => {
    const [
      totalUsers,
      totalStudents,
      totalLecturers,
      totalApplications,
      approvedAdmissions,
      activeProgrammes,
      registeredCourses,
      pendingResultApprovals,
      graduatedCount,
      invoices,
      recentAudits,
      students,
      semesters,
    ]: any[] = await Promise.all([
      User.countDocuments(),
      Student.countDocuments(),
      User.countDocuments({ role: { $in: ['Lecturer', 'Research Supervisor'] } }),
      Application.countDocuments(),
      Application.countDocuments({ status: { $in: ['Approved', 'Enrolled'] } }),
      Programme.countDocuments({ active: true }),
      CourseRegistration.countDocuments({ status: 'Approved' }),
      Semester.countDocuments({ status: 'Submitted' }),
      Graduation.countDocuments(),
      Invoice.find().lean(),
      Audit.find().sort({ createdAt: -1 }).limit(12).lean(),
      Student.find({ status: 'Active' }).lean(),
      Semester.find({ status: 'Approved' }).lean(),
    ]);

    const activeInvoices = invoices.filter((i: any) => i.status !== 'Waived');
    const totalRevenue = activeInvoices.reduce((s: number, i: any) => s + Number(i.amountPaid || 0), 0);
    const totalBilled = activeInvoices.reduce((s: number, i: any) => s + Number(i.amount || 0), 0);
    const outstandingBalances = Math.max(0, totalBilled - totalRevenue);

    // Count students who have approved semester records as potential graduation candidates if not yet graduated
    const stuWithResults = new Set(semesters.map((s: any) => String(s.student)));
    const graduationCandidates = students.filter((s: any) => stuWithResults.has(String(s._id))).length;

    res.json({
      totalUsers,
      totalStudents,
      totalLecturers,
      totalApplications,
      approvedAdmissions,
      activeProgrammes,
      registeredCourses,
      pendingResultApprovals,
      graduationCandidates,
      graduatedCount,
      totalRevenue,
      outstandingBalances,
      recentAudits,
    });
  });

  // CMS & Content Management
  app.get('/api/cms', admins, async (_req, res) => {
    res.json(await CmsContent.find().sort('order'));
  });
  app.post('/api/cms', superOnly, async (req, res) => {
    const b = z
      .object({
        section: z.enum(['about', 'news', 'research', 'faq', 'testimonial']),
        title: text,
        summary: z.string().trim().min(2).max(500),
        body: z.string().trim().min(2).max(8000),
        category: z.string().trim().max(120).optional(),
        author: z.string().trim().max(120).optional(),
        date: z.string().trim().max(30).optional(),
        imageUrl: optionalSafeUrlSchema,
        published: z.boolean().default(true),
        order: z.coerce.number().int().default(0),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Complete title, summary, and content body.' });
    const item = await CmsContent.create(b.data);
    if (b.data.imageUrl?.startsWith('/api/uploads/')) {
      const fname = b.data.imageUrl.slice('/api/uploads/'.length).split('?')[0];
      if (/^[a-zA-Z0-9._-]+$/.test(fname)) {
        await UploadAsset.findOneAndUpdate({ filename: fname }, { visibility: 'public' });
      }
    }
    await log(res, 'create-cms', item.id, `${item.section}: ${item.title}`);
    res.status(201).json(item);
  });
  app.patch('/api/cms/:id', superOnly, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid ID' });
    const b = z
      .object({
        section: z.enum(['about', 'news', 'research', 'faq', 'testimonial']).optional(),
        title: text.optional(),
        summary: z.string().trim().min(2).max(500).optional(),
        body: z.string().trim().min(2).max(8000).optional(),
        category: z.string().trim().max(120).optional(),
        author: z.string().trim().max(120).optional(),
        date: z.string().trim().max(30).optional(),
        imageUrl: optionalSafeUrlSchema,
        published: z.boolean().optional(),
        order: z.coerce.number().int().optional(),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid CMS content update' });
    const item = await CmsContent.findByIdAndUpdate(targetId, b.data, { new: true });
    if (!item) return void res.status(404).json({ error: 'Content item not found' });
    if (b.data.imageUrl?.startsWith('/api/uploads/')) {
      const fname = b.data.imageUrl.slice('/api/uploads/'.length).split('?')[0];
      if (/^[a-zA-Z0-9._-]+$/.test(fname)) {
        await UploadAsset.findOneAndUpdate({ filename: fname }, { visibility: 'public' });
      }
    }
    await log(res, 'update-cms', item.id);
    res.json(item);
  });
  app.delete('/api/cms/:id', superOnly, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid ID' });
    await CmsContent.deleteOne({ _id: targetId });
    await log(res, 'delete-cms', targetId);
    res.json({ ok: true });
  });

  // Institutional Settings & Integration Status (never exposes secret values!)
  app.get('/api/settings/institutional', admins, async (_req, res) => {
    const doc: any = await Setting.findById('institutional');
    res.json(doc?.institutional ?? {});
  });
  app.put('/api/settings/institutional', superOnly, async (req, res) => {
    const b = z
      .object({
        name: text,
        shortName: z.string().trim().min(2).max(20),
        motto: text,
        contactEmail: z.string().email(),
        supportEmail: z.string().email(),
        phone: z.string().trim().max(50).optional().default(''),
        address: z.string().trim().max(300),
        applicationFee: z.coerce.number().min(0).max(5000).optional().default(0),
        currency: z.string().trim().max(10),
        notice: z.string().trim().max(1000),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid institutional settings' });
    await Setting.findByIdAndUpdate('institutional', { institutional: b.data }, { upsert: true });
    await log(res, 'update-institutional-settings', 'institutional');
    res.json({ ok: true });
  });

  app.get('/api/settings/integrations', superOnly, async (_req, res) => {
    const mongo = getMongoDiagnostics();
    const connected = mongo.connected || isLiveMongo();
    res.json({
      mongodbConfigured: mongo.configured,
      mongodbConnected: connected,
      mongodbError: !connected && mongo.configured ? 'Unable to reach the configured database. Check server configuration and network access.' : '',
      smtpConfigured: isSmtpConfigured(),
      jwtSecretConfigured: Boolean(process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32),
      siteUrlConfigured: Boolean(process.env.SITE_URL),
    });
  });

  // In-app Notifications
  app.get('/api/notifications', allow(), async (_req, res) => {
    const u = res.locals.user;
    const list: any[] = await Notification.find({ $or: [{ userId: u.id }, { targetRole: u.role }, { targetRole: 'All' }] })
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();
    res.json(
      list.map((n) => ({
        ...n,
        read: Array.isArray(n.readBy) && n.readBy.includes(String(u.id)),
      }))
    );
  });

  app.post('/api/notifications/read', allow(), async (req, res) => {
    const u = res.locals.user;
    const uId = String(u.id);
    if (req.body.id && id.safeParse(req.body.id).success) {
      const n: any = await Notification.findById(req.body.id);
      if (n) {
        const isRecipient = String(n.userId || '') === uId || n.targetRole === u.role || n.targetRole === 'All';
        if (!isRecipient) return void res.status(403).json({ error: 'Not authorised' });
        const readBy = new Set<string>(n.readBy || []);
        readBy.add(uId);
        n.set('readBy', [...readBy]);
        await n.save();
      }
    } else {
      const list: any[] = await Notification.find({ $or: [{ userId: uId }, { targetRole: u.role }, { targetRole: 'All' }] });
      for (const n of list) {
        const readBy = new Set<string>(n.readBy || []);
        if (!readBy.has(uId)) {
          readBy.add(uId);
          n.set('readBy', [...readBy]);
          await n.save();
        }
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/broadcast', admins, async (req, res) => {
    const b = z
      .object({
        targetRole: z.string().trim().min(2),
        title: text,
        message: z.string().trim().min(2).max(2000),
        category: z.string().trim().default('General'),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Provide target audience, title, and message.' });
    const n = await createNotification({ ...b.data, createdBy: res.locals.user.id });
    await log(res, 'broadcast-notification', n.id, `${b.data.targetRole}: ${b.data.title}`);
    res.status(201).json(n);
  });

  // Support Helpdesk Tickets
  app.get('/api/support/tickets', allow(), async (_req, res) => {
    const u = res.locals.user;
    const isStaff = ['Super Administrator', 'Administrator', 'Academic Registrar', 'Registrar', 'Admissions Officer', 'Finance Officer'].includes(u.role);
    res.json(await SupportTicket.find(isStaff ? {} : { userId: u.id }).sort({ updatedAt: -1 }).limit(100));
  });

  app.post('/api/support/tickets', allow(), async (req, res) => {
    const b = z.object({ subject: text, category: text, message: z.string().trim().min(5).max(3000) }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Complete subject, category, and message.' });
    const t = await SupportTicket.create({
      userId: res.locals.user.id,
      userName: res.locals.user.name,
      ...b.data,
      status: 'Open',
      replies: [],
    });
    res.status(201).json(t);
  });

  app.post('/api/support/tickets/:id/reply', allow(), async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid ticket' });
    const t: any = await SupportTicket.findById(targetId);
    if (!t) return void res.status(404).json({ error: 'Ticket not found' });
    const isStaff = ['Super Administrator', 'Administrator', 'Academic Registrar', 'Registrar', 'Admissions Officer', 'Finance Officer'].includes(
      res.locals.user.role
    );
    if (!isStaff && String(t.userId) !== String(res.locals.user.id)) return void res.status(403).json({ error: 'Not authorised' });
    const b = z.object({ message: z.string().trim().min(2).max(3000), status: z.enum(['Open', 'In Progress', 'Resolved']).optional() }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Enter a reply message' });
    const replies = [...(t.replies || []), { senderName: res.locals.user.name, senderRole: res.locals.user.role, message: b.data.message, createdAt: new Date().toISOString() }];
    t.set({ replies, ...(b.data.status && isStaff ? { status: b.data.status } : {}) });
    await t.save();
    res.json(t);
  });

  // Audit Logs, Academic Reports, Contact Messages
  app.get('/api/audit-logs', allow('Super Administrator', 'Administrator'), async (req, res) => {
    const q = String(req.query.q ?? '')
      .slice(0, 60)
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const filter = q ? { $or: [{ action: new RegExp(q, 'i') }, { actorName: new RegExp(q, 'i') }, { details: new RegExp(q, 'i') }] } : {};
    res.json(await Audit.find(filter).sort({ createdAt: -1 }).limit(200));
  });

  app.get('/api/admin/reports', admins, async (_req, res) => {
    const [schools, programmes, students, applications, semesters, courses]: any[] = await Promise.all([
      School.find().lean(),
      Programme.find().lean(),
      Student.find().lean(),
      Application.find().lean(),
      Semester.find({ status: 'Approved' }).lean(),
      Course.find().lean(),
    ]);
    const programmeDistribution = programmes.map((p: any) => ({
      name: p.name,
      awardLevel: p.awardLevel,
      students: students.filter((s: any) => String(s.programme) === String(p._id)).length,
      applications: applications.filter((a: any) => String(a.programmeId) === String(p._id)).length,
    }));
    const allModules = semesters.flatMap((s: any) => s.modules || []);
    const passRate = allModules.length ? Math.round((100 * allModules.filter((m: any) => m.passed).length) / allModules.length) : 0;
    res.json({
      schoolsCount: schools.length,
      programmesCount: programmes.length,
      coursesCount: courses.length,
      studentsByStatus: {
        Active: students.filter((s: any) => s.status === 'Active').length,
        Graduated: students.filter((s: any) => s.status === 'Graduated').length,
        Other: students.filter((s: any) => !['Active', 'Graduated'].includes(s.status)).length,
      },
      passRate,
      programmeDistribution,
    });
  });

  app.get('/api/admin/contact-messages', admins, async (_req, res) => {
    res.json(await ContactMessage.find().sort({ createdAt: -1 }).limit(100));
  });
}
