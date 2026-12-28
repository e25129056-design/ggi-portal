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

  const roundMoney = (n: number) => Math.round(Number(n || 0) * 100) / 100;
  const toStudentPayment = (p: any) => ({
    _id: p._id,
    id: p.id || String(p._id),
    receiptNumber: p.receiptNumber,
    invoiceId: p.invoiceId,
    studentId: p.studentId,
    amount: roundMoney(p.amount),
    currency: p.currency || 'USD',
    method: p.method,
    transactionRef: p.transactionRef,
    status: p.status,
    notes: p.notes || '',
    verifiedAt: p.verifiedAt || null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  });

  // Student Finance
  app.get('/api/student/finance', allow('Student'), async (_req, res) => {
    const stu: any = await findMe(res);
    if (!stu) {
      return void res.json({
        invoices: [],
        payments: [],
        summary: { totalBilled: 0, totalPaid: 0, totalPending: 0, outstanding: 0, pendingCount: 0, verifiedCount: 0, failedCount: 0 },
      });
    }
    const [invoices, payments] = await Promise.all([
      Invoice.find({ studentId: stu._id }).sort({ createdAt: -1 }).lean(),
      Payment.find({ studentId: stu._id }).sort({ createdAt: -1 }).lean(),
    ]);
    const activeInvoices = (invoices as any[]).filter((i) => i.status !== 'Waived');
    const totalBilled = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.amount || 0), 0));
    const totalPaid = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.amountPaid || 0), 0));
    const pendingPayments = (payments as any[]).filter((p) => p.status === 'Pending');
    const totalPending = roundMoney(pendingPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
    const verifiedCount = (payments as any[]).filter((p) => p.status === 'Verified').length;
    const failedCount = (payments as any[]).filter((p) => p.status === 'Failed').length;

    // Include per-invoice pendingAmount so UI can show accurate remaining submittable balance
    const pendingByInv = new Map<string, number>();
    for (const p of pendingPayments) {
      const k = String(p.invoiceId);
      pendingByInv.set(k, roundMoney((pendingByInv.get(k) || 0) + Number(p.amount || 0)));
    }
    const enrichedInvoices = (invoices as any[]).map((inv) => ({
      ...inv,
      amount: roundMoney(inv.amount),
      amountPaid: roundMoney(inv.amountPaid),
      pendingAmount: pendingByInv.get(String(inv._id)) || 0,
    }));

    res.json({
      invoices: enrichedInvoices,
      payments: (payments as any[]).map(toStudentPayment),
      summary: {
        totalBilled,
        totalPaid,
        totalPending,
        outstanding: roundMoney(Math.max(0, totalBilled - totalPaid)),
        pendingCount: pendingPayments.length,
        verifiedCount,
        failedCount,
      },
    });
  });

  // Student submits a payment transaction reference — NEVER marks invoice paid from client input; backend finance verification settles it
  app.post('/api/student/payments', allow('Student'), async (req, res) => {
    const stu: any = await findMe(res);
    if (!stu) return void res.status(404).json({ error: 'Student profile not found' });
    const b = z
      .object({
        invoiceId: id,
        amount: z.coerce.number().finite().min(0.01).max(500000),
        method: z.enum(['Bank Transfer', 'Card Gateway', 'Institutional Grant', 'Mobile Payment']),
        transactionRef: text,
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Provide a valid invoice, positive amount, and transaction reference.' });
    const amount = roundMoney(b.data.amount);
    if (amount < 0.01) return void res.status(400).json({ error: 'Payment amount must be at least 0.01.' });
    const normalizedRef = b.data.transactionRef.trim();
    const inv: any = await Invoice.findById(b.data.invoiceId);
    if (!inv || String(inv.studentId) !== String(stu._id)) return void res.status(404).json({ error: 'Invoice not found' });
    if (inv.status === 'Paid' || inv.status === 'Waived') return void res.status(400).json({ error: 'Invoice is already settled' });

    const remaining = roundMoney(Math.max(0, Number(inv.amount || 0) - Number(inv.amountPaid || 0)));
    const existingPending: any[] = await Payment.find({ invoiceId: inv._id, status: 'Pending' }).lean();
    const pendingSum = roundMoney(existingPending.reduce((s, p) => s + Number(p.amount || 0), 0));
    const availableToSubmit = roundMoney(Math.max(0, remaining - pendingSum));
    if (amount > remaining) {
      return void res.status(400).json({ error: `Amount exceeds remaining balance (${inv.currency || 'USD'} ${remaining.toFixed(2)}).` });
    }
    if (amount > availableToSubmit) {
      return void res.status(400).json({
        error: `You already have ${inv.currency || 'USD'} ${pendingSum.toFixed(2)} pending verification on this invoice. Maximum new submission is ${inv.currency || 'USD'} ${availableToSubmit.toFixed(2)}.`,
      });
    }

    const escapedRef = normalizedRef.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const dup = await Payment.exists({ transactionRef: new RegExp(`^${escapedRef}$`, 'i') });
    if (dup) return void res.status(409).json({ error: 'That transaction reference has already been submitted.' });

    const receiptNumber = `RCP-${new Date().getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`;
    try {
      const payment = await Payment.create({
        receiptNumber,
        invoiceId: inv._id,
        studentId: stu._id,
        amount,
        currency: inv.currency || 'USD',
        method: b.data.method,
        transactionRef: normalizedRef,
        status: 'Pending',
      });
      await log(res, 'submit-payment', payment.id, `${receiptNumber} (${amount})`);
      res.status(201).json({
        ok: true,
        payment: toStudentPayment(payment.toObject ? payment.toObject() : payment),
        message: 'Payment reference submitted for Finance Office verification.',
      });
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
        amount: z.coerce.number().finite().min(0.01).max(500000),
        currency: z.string().trim().min(1).max(10).default('USD'),
        dueDate: z.string().date(),
        academicYear: z.string().trim().max(40).optional(),
        semesterNumber: z.coerce.number().int().positive().optional(),
      })
      .safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Check invoice fields' });
    const stu: any = await Student.findById(b.data.studentId);
    if (!stu) return void res.status(404).json({ error: 'Student not found' });
    const amount = roundMoney(b.data.amount);
    const y = new Date().getFullYear();
    const existingInvs: any[] = await Invoice.find({ invoiceNumber: new RegExp(`^INV-${y}-`) }).select('invoiceNumber').lean();
    const seq = await nextUniqueSequence(`inv-${y}`, existingInvs.map((i) => i.invoiceNumber), new RegExp(`^INV-${y}-(\\d+)$`));
    const invoiceNumber = `INV-${y}-${String(seq).padStart(5, '0')}`;
    const inv = await Invoice.create({ ...b.data, amount, invoiceNumber, status: 'Unpaid', amountPaid: 0 });
    if (stu.userId) {
      await createNotification({
        userId: String(stu.userId),
        title: `New Fee Invoice (${invoiceNumber})`,
        message: `${b.data.feeType}: ${b.data.currency} ${amount.toFixed(2)} due ${b.data.dueDate}.`,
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
    const existing: any = await Invoice.findById(targetId);
    if (!existing) return void res.status(404).json({ error: 'Invoice not found' });
    if (existing.status === 'Paid') return void res.status(400).json({ error: 'Paid invoices cannot be waived.' });
    if (existing.status === 'Waived') return void res.status(400).json({ error: 'Invoice is already waived.' });
    const inv = await Invoice.findOneAndUpdate({ _id: targetId, status: { $in: ['Unpaid', 'Partial'] } }, { status: 'Waived' }, { new: true });
    if (!inv) return void res.status(409).json({ error: 'Invoice status changed; please refresh and retry.' });
    await log(res, 'waive-invoice', inv.id, existing.invoiceNumber || '');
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
        amount: roundMoney(p.amount),
        studentName: sMap.get(String(p.studentId))?.name || 'Student',
        studentCode: sMap.get(String(p.studentId))?.studentId || '',
        invoiceNumber: iMap.get(String(p.invoiceId))?.invoiceNumber || '',
        invoiceFeeType: iMap.get(String(p.invoiceId))?.feeType || '',
        invoiceAmount: roundMoney(iMap.get(String(p.invoiceId))?.amount || 0),
      }))
    );
  });

  // Backend transaction verification settles the invoice atomically from persisted DB records
  app.post('/api/finance/payments/:id/verify', financeStaff, async (req, res) => {
    const targetId = String(req.params.id);
    if (!id.safeParse(targetId).success) return void res.status(400).json({ error: 'Invalid payment ID' });
    const b = z.object({ status: z.enum(['Verified', 'Failed']), notes: z.string().trim().max(500).optional() }).safeParse(req.body);
    if (!b.success) return void res.status(400).json({ error: 'Invalid status' });

    const existing: any = await Payment.findById(targetId);
    if (!existing) return void res.status(404).json({ error: 'Payment not found' });
    if (existing.status !== 'Pending') return void res.status(400).json({ error: 'Payment has already been processed.' });

    if (b.data.status === 'Verified') {
      const inv: any = await Invoice.findById(String(existing.invoiceId));
      if (!inv) return void res.status(404).json({ error: 'Associated invoice not found.' });
      if (inv.status === 'Paid' || inv.status === 'Waived') {
        return void res.status(400).json({ error: `Cannot verify payment because invoice ${inv.invoiceNumber} is already ${inv.status}.` });
      }
      const alreadyVerified: any[] = await Payment.find({ invoiceId: inv._id, status: 'Verified' }).lean();
      const verifiedSum = roundMoney(alreadyVerified.reduce((s, p) => s + Number(p.amount || 0), 0));
      if (verifiedSum + Number(existing.amount || 0) > Number(inv.amount || 0) + 0.01) {
        return void res.status(400).json({ error: 'Verifying this payment would exceed the invoice total.' });
      }
    }

    const payment: any = await Payment.findOneAndUpdate(
      { _id: targetId, status: 'Pending' },
      { status: b.data.status, notes: b.data.notes || '', verifiedBy: res.locals.user.id, verifiedAt: new Date().toISOString() },
      { new: true }
    );
    if (!payment) return void res.status(409).json({ error: 'Payment has already been processed.' });

    const stu: any = await Student.findById(String(payment.studentId));
    if (b.data.status === 'Verified') {
      const inv: any = await Invoice.findById(String(payment.invoiceId));
      if (inv) {
        const verifiedPayments: any[] = await Payment.find({ invoiceId: inv._id, status: 'Verified' }).lean();
        const totalPaid = roundMoney(verifiedPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
        const newStatus = totalPaid >= Number(inv.amount || 0) - 0.005 ? 'Paid' : totalPaid > 0 ? 'Partial' : 'Unpaid';
        await Invoice.findByIdAndUpdate(inv._id, { amountPaid: Math.min(totalPaid, roundMoney(inv.amount)), status: newStatus });
      }
      if (stu?.userId) {
        await createNotification({
          userId: String(stu.userId),
          title: `Payment Receipt Confirmed (${payment.receiptNumber})`,
          message: `Your payment of ${payment.currency} ${roundMoney(payment.amount).toFixed(2)} (Ref: ${payment.transactionRef}) has been verified.`,
          category: 'Payment',
          createdBy: res.locals.user.id,
          emailTo: stu.email,
        });
      }
    } else if (stu?.userId) {
      const reason = b.data.notes ? ` Reason: ${b.data.notes}` : ' Please check your transaction reference and resubmit.';
      await createNotification({
        userId: String(stu.userId),
        title: `Payment Not Verified (${payment.receiptNumber})`,
        message: `Your payment of ${payment.currency} ${roundMoney(payment.amount).toFixed(2)} (Ref: ${payment.transactionRef}) could not be verified.${reason}`,
        category: 'Payment',
        createdBy: res.locals.user.id,
        emailTo: stu.email,
      });
    }
    await log(res, `verify-payment-${b.data.status.toLowerCase()}`, payment.id, payment.receiptNumber);
    res.json(payment);
  });

  app.get('/api/finance/reports', financeStaff, async (_req, res) => {
    const [invoices, payments]: [any[], any[]] = await Promise.all([Invoice.find().lean(), Payment.find().lean()]);
    const activeInvoices = invoices.filter((i) => i.status !== 'Waived');
    const totalBilled = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.amount || 0), 0));
    const totalCollected = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.amountPaid || 0), 0));
    const totalPending = roundMoney(payments.filter((p) => p.status === 'Pending').reduce((s, p) => s + Number(p.amount || 0), 0));
    const byFeeType: Record<string, { billed: number; paid: number }> = {};
    for (const inv of activeInvoices) {
      const k = inv.feeType || 'Other';
      byFeeType[k] ||= { billed: 0, paid: 0 };
      byFeeType[k].billed = roundMoney(byFeeType[k].billed + Number(inv.amount || 0));
      byFeeType[k].paid = roundMoney(byFeeType[k].paid + Number(inv.amountPaid || 0));
    }
    res.json({
      totalBilled,
      totalCollected,
      totalPending,
      totalOutstanding: roundMoney(Math.max(0, totalBilled - totalCollected)),
      collectionRate: totalBilled ? Math.round((100 * totalCollected) / totalBilled) : 0,
      pendingVerifications: payments.filter((p) => p.status === 'Pending').length,
      verifiedCount: payments.filter((p) => p.status === 'Verified').length,
      failedCount: payments.filter((p) => p.status === 'Failed').length,
      byFeeType,
    });
  });
}
