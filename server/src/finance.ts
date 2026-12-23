import type { Express, RequestHandler } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Audit, Counter, Invoice, Payment, Role, Student } from './models.js';
import { createNotification } from './notify.js';
import { nextUniqueSequence } from './validation.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = z.string().trim().min(2).max(200);

export function finance(app: Express, allow: (...r: Role[]) => RequestHandler) {
  const financeStaff = allow('Super Administrator', 'Administrator', 'Finance Officer');
  const log = (res: any, action: string, target: unknown, details = '') =>
    Audit.create({
      actor: res.locals.user.id,
      actorName: res.locals.user.name,
      actorRole: res.locals.user.role,
      action,
      target: String(target),
      details,
    });

  const findMe = (res: any) =>
    Student.findOne({ $or: [{ userId: res.locals.user.id }, { email: String(res.locals.user.email || '').toLowerCase() }] });

  // Student Finance
  app.get('/api/student/finance', allow('Student'), async (_req, res) => {
    const stu: any = await findMe(res);
    if (!stu) return void res.json({ invoices: [], payments: [], summary: { totalBilled: 0, totalPaid: 0, outstanding: 0 } });
    const [invoices, payments] = await Promise.all([
      Invoice.find({ studentId: stu._id }).sort({ createdAt: -1 }).lean(),
      Payment.find({ studentId: stu._id }).sort({ createdAt: -1 }).lean(),
    ]);
    const totalBilled = (invoices as any[]).filter((i) => i.status !== 'Waived').reduce((s, i) => s + Number(i.amount || 0), 0);
    const totalPaid = (invoices as any[]).filter((i) => i.status !== 'Waived').reduce((s, i) => s + Number(i.amountPaid || 0), 0);
    res.json({
      invoices,
      payments,
      summary: { totalBilled, totalPaid, outstanding: Math.max(0, totalBilled - totalPaid) },
    });
  });

  // Student submits a payment transaction reference — NEVER marks invoice paid from client input; backend finance verification settles it
  app.post('/api/student/payments', allow('Student'), async (req, res) => {
    const stu: any = await findMe(res);
    if (!stu) return void res.status(404).json({ error: 'Student profile not found' });
    const b = z
      .object({
        invoiceId: id,
        amount: z.coerce.number().positive().max(500000),
        method: z.enum(['Bank Transfer', 'Card Gateway', 'Institutional Grant', 'Mobile Payment']),
        transactionRef: text,
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Provide a valid invoice, positive amount, and transaction reference.' });
    const inv: any = await Invoice.findById(b.data.invoiceId);
    if (!inv || String(inv.studentId) !== String(stu._id)) return void res.status(404).json({ error: 'Invoice not found' });
    if (inv.status === 'Paid' || inv.status === 'Waived') return void res.status(400).json({ error: 'Invoice is already settled' });
    const remaining = Math.max(0, Number(inv.amount || 0) - Number(inv.amountPaid || 0));
    if (b.data.amount > remaining) return void res.status(400).json({ error: `Amount exceeds remaining balance (${remaining})` });

    const receiptNumber = `RCP-${new Date().getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`;
    try {
      const payment = await Payment.create({
        receiptNumber,
        invoiceId: inv._id,
        studentId: stu._id,
        amount: b.data.amount,
        currency: inv.currency || 'USD',
        method: b.data.method,
        transactionRef: b.data.transactionRef,
        status: 'Pending',
      });
      await log(res, 'submit-payment', payment.id, `${receiptNumber} (${b.data.amount})`);
      res.status(201).json({ ok: true, payment, message: 'Payment reference submitted for backend Finance Office verification.' });
    } catch (e: any) {
      if (e.code === 11000) return void res.status(409).json({ error: 'That transaction reference has already been submitted.' });
      throw e;
    }
  });

  // Finance Officer / Admin endpoints
  app.get('/api/finance/invoices', financeStaff, async (_req, res) => {
    const [invoices, students]: [any[], any[]] = await Promise.all([
      Invoice.find().sort({ createdAt: -1 }).limit(200).lean(),
      Student.find().lean(),
    ]);
    const sMap = new Map(students.map((s) => [String(s._id), s]));
    res.json(
      invoices.map((inv) => ({
        ...inv,
        studentName: sMap.get(String(inv.studentId))?.name || 'Student',
        studentCode: sMap.get(String(inv.studentId))?.studentId || '',
      }))
    );
  });

  app.post('/api/finance/invoices', financeStaff, async (req, res) => {
    const b = z
      .object({
        studentId: id,
        feeType: z.enum(['Tuition', 'Registration', 'Examination', 'Application', 'Other']),
        description: text,
        amount: z.coerce.number().positive().max(500000),
        currency: z.string().trim().max(10).default('USD'),
        dueDate: z.string().date(),
        academicYear: z.string().trim().max(40).optional(),
        semesterNumber: z.coerce.number().int().positive().optional(),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Check invoice fields' });
    const stu: any = await Student.findById(b.data.studentId);
    if (!stu) return void res.status(404).json({ error: 'Student not found' });
    const y = new Date().getFullYear();
    const existingInvs: any[] = await Invoice.find({ invoiceNumber: new RegExp(`^INV-${y}-`) }).select('invoiceNumber').lean();
    const seq = await nextUniqueSequence(`inv-${y}`, existingInvs.map((i) => i.invoiceNumber), new RegExp(`^INV-${y}-(\\d+)$`));
    const invoiceNumber = `INV-${y}-${String(seq).padStart(5, '0')}`;
    const inv = await Invoice.create({ ...b.data, invoiceNumber, status: 'Unpaid', amountPaid: 0 });
    if (stu.userId) {
      await createNotification({
        userId: String(stu.userId),
        title: `New Fee Invoice (${invoiceNumber})`,
        message: `${b.data.feeType}: ${b.data.currency} ${b.data.amount} due ${b.data.dueDate}.`,
        category: 'Payment',
        createdBy: res.locals.user.id,
        emailTo: stu.email,
      });
    }
    await log(res, 'create-invoice', inv.id, invoiceNumber);
    res.status(201).json(inv);
  });

  app.post('/api/finance/invoices/:id/waive', financeStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid ID' });
    const inv = await Invoice.findByIdAndUpdate(targetId, { status: 'Waived' }, { new: true });
    if (!inv) return void res.status(404).json({ error: 'Invoice not found' });
    await log(res, 'waive-invoice', inv.id);
    res.json(inv);
  });

  app.get('/api/finance/payments', financeStaff, async (_req, res) => {
    const [payments, students, invoices]: [any[], any[], any[]] = await Promise.all([
      Payment.find().sort({ createdAt: -1 }).limit(200).lean(),
      Student.find().lean(),
      Invoice.find().lean(),
    ]);
    const sMap = new Map(students.map((s) => [String(s._id), s]));
    const iMap = new Map(invoices.map((i) => [String(i._id), i]));
    res.json(
      payments.map((p) => ({
        ...p,
        studentName: sMap.get(String(p.studentId))?.name || 'Student',
        studentCode: sMap.get(String(p.studentId))?.studentId || '',
        invoiceNumber: iMap.get(String(p.invoiceId))?.invoiceNumber || '',
      }))
    );
  });

  // Backend transaction verification settles the invoice from persisted DB records
  app.post('/api/finance/payments/:id/verify', financeStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid payment ID' });
    const b = z.object({ status: z.enum(['Verified', 'Failed']), notes: z.string().trim().max(500).optional() }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid status' });
    const payment: any = await Payment.findById(targetId);
    if (!payment || payment.status !== 'Pending') return void res.status(400).json({ error: 'Payment not found or already processed' });
    payment.set({ status: b.data.status, notes: b.data.notes || '', verifiedBy: res.locals.user.id, verifiedAt: new Date().toISOString() });
    await payment.save();

    if (b.data.status === 'Verified') {
      const inv: any = await Invoice.findById(String(payment.invoiceId));
      if (inv) {
        const verifiedPayments: any[] = await Payment.find({ invoiceId: inv._id, status: 'Verified' }).lean();
        const totalPaid = verifiedPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
        const newStatus = totalPaid >= Number(inv.amount || 0) ? 'Paid' : totalPaid > 0 ? 'Partial' : 'Unpaid';
        await Invoice.findByIdAndUpdate(inv._id, { amountPaid: totalPaid, status: newStatus });
      }
      const stu: any = await Student.findById(String(payment.studentId));
      if (stu?.userId) {
        await createNotification({
          userId: String(stu.userId),
          title: `Payment Receipt Confirmed (${payment.receiptNumber})`,
          message: `Your payment of ${payment.currency} ${payment.amount} (Ref: ${payment.transactionRef}) has been verified.`,
          category: 'Payment',
          createdBy: res.locals.user.id,
          emailTo: stu.email,
        });
      }
    }
    await log(res, `verify-payment-${b.data.status.toLowerCase()}`, payment.id, payment.receiptNumber);
    res.json(payment);
  });

  app.get('/api/finance/reports', financeStaff, async (_req, res) => {
    const [invoices, payments]: [any[], any[]] = await Promise.all([Invoice.find().lean(), Payment.find().lean()]);
    const activeInvoices = invoices.filter((i) => i.status !== 'Waived');
    const totalBilled = activeInvoices.reduce((s, i) => s + Number(i.amount || 0), 0);
    const totalCollected = activeInvoices.reduce((s, i) => s + Number(i.amountPaid || 0), 0);
    const byFeeType: Record<string, { billed: number; paid: number }> = {};
    for (const inv of activeInvoices) {
      const k = inv.feeType || 'Other';
      byFeeType[k] ||= { billed: 0, paid: 0 };
      byFeeType[k].billed += Number(inv.amount || 0);
      byFeeType[k].paid += Number(inv.amountPaid || 0);
    }
    res.json({
      totalBilled,
      totalCollected,
      totalOutstanding: Math.max(0, totalBilled - totalCollected),
      collectionRate: totalBilled ? Math.round((100 * totalCollected) / totalBilled) : 0,
      pendingVerifications: payments.filter((p) => p.status === 'Pending').length,
      byFeeType,
    });
  });
}
