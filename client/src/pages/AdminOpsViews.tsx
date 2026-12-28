import { FormEvent, useMemo, useState } from 'react';
import { Eye, Search } from 'lucide-react';
import { api, formatDate, formatMoney, ROLES } from '../lib/api';
import { Modal, StatCard, StatusText } from '../components/Shell';

type RunActionFn = (fn: () => Promise<any>, okText: string) => Promise<boolean>;

export function FinanceViews({
  mode,
  invoices,
  payments,
  students,
  finReport,
  runAction,
}: {
  mode: 'finance' | 'finreports';
  invoices: any[];
  payments: any[];
  students: any[];
  finReport: any;
  runAction: RunActionFn;
}) {
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Verified' | 'Failed'>('All');
  const [search, setSearch] = useState('');
  const [selectedPayment, setSelectedPayment] = useState<any>(null);
  const [verifyNotes, setVerifyNotes] = useState('');

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(p.receiptNumber || '').toLowerCase().includes(q) ||
        String(p.transactionRef || '').toLowerCase().includes(q) ||
        String(p.studentName || '').toLowerCase().includes(q) ||
        String(p.studentCode || '').toLowerCase().includes(q) ||
        String(p.invoiceNumber || '').toLowerCase().includes(q)
      );
    });
  }, [payments, statusFilter, search]);

  const counts = useMemo(
    () => ({
      All: payments.length,
      Pending: payments.filter((p) => p.status === 'Pending').length,
      Verified: payments.filter((p) => p.status === 'Verified').length,
      Failed: payments.filter((p) => p.status === 'Failed').length,
    }),
    [payments]
  );

  if (mode === 'finreports' && finReport) {
    const entries = Object.entries(finReport.byFeeType || {});
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Billed" value={formatMoney(finReport.totalBilled)} />
          <StatCard label="Verified Revenue" value={formatMoney(finReport.totalCollected)} />
          <StatCard
            label="Pending Verification"
            value={formatMoney(finReport.totalPending || 0)}
            sub={`${finReport.pendingVerifications || 0} awaiting review`}
          />
          <StatCard
            label="Outstanding Balances"
            value={formatMoney(finReport.totalOutstanding)}
            sub={`${finReport.collectionRate}% collection rate`}
          />
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">Revenue Breakdown by Fee Category</h2>
          {entries.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="py-2 text-left">Fee Type</th>
                    <th className="py-2 text-right">Billed</th>
                    <th className="py-2 text-right">Collected</th>
                    <th className="py-2 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map(([k, v]: [string, any]) => (
                    <tr key={k}>
                      <td className="py-2.5 font-medium text-[#0b1f4b]">{k}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatMoney(v.billed)}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatMoney(v.paid)}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatMoney(Math.max(0, v.billed - v.paid))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-4">No active invoices have been recorded yet.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Pending Review" value={counts.Pending} sub="Awaiting Finance Office action" />
        <StatCard label="Verified Payments" value={counts.Verified} />
        <StatCard label="Rejected / Failed" value={counts.Failed} />
        <StatCard label="Issued Invoices" value={invoices.length} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const ok = await runAction(
              () => api('/finance/invoices', Object.fromEntries(new FormData(form))),
              'Invoice created and student notified.'
            );
            if (ok) form.reset();
          }}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs self-start"
        >
          <h2 className="text-xl font-bold text-[#0b1f4b]">Issue Student Invoice</h2>
          <p className="text-slate-500">Invoices are recorded in the ledger and notify the student immediately.</p>
          <label className="block font-medium text-slate-700">
            Student
            <select
              name="studentId"
              required
              disabled={!students.length}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm bg-white disabled:bg-slate-50"
            >
              {!students.length ? (
                <option value="">No enrolled students yet</option>
              ) : (
                students.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.studentId} — {s.name}
                  </option>
                ))
              )}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="font-medium text-slate-700">
              Fee Type
              <select name="feeType" className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm bg-white">
                <option>Tuition</option>
                <option>Registration</option>
                <option>Examination</option>
                <option>Other</option>
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Amount (USD)
              <input name="amount" type="number" step="0.01" min="0.01" required className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm" />
            </label>
          </div>
          <label className="block font-medium text-slate-700">
            Description
            <input name="description" required placeholder="e.g. Semester 1 Tuition Fee" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="block font-medium text-slate-700">
            Due Date
            <input name="dueDate" type="date" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <button
            disabled={!students.length}
            className="w-full px-5 py-2.5 rounded bg-[#0b1f4b] text-white font-semibold hover:bg-[#14306e] disabled:opacity-50"
          >
            Create Invoice
          </button>
        </form>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#0b1f4b]">Payment Verification Queue</h2>
              <p className="text-xs text-slate-500">Review submitted payment references and update invoice balances cleanly.</p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search receipt, ref, or student..."
                className="w-full rounded border border-slate-300 pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
            {(['All', 'Pending', 'Verified', 'Failed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded text-xs font-semibold transition-colors ${
                  statusFilter === st ? 'bg-[#0b1f4b] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {st} ({counts[st]})
              </button>
            ))}
          </div>

          {filteredPayments.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="py-2 text-left">Receipt</th>
                    <th className="py-2 text-left">Student</th>
                    <th className="py-2 text-left">Method / Ref</th>
                    <th className="py-2 text-right">Amount</th>
                    <th className="py-2 text-left">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPayments.map((p) => (
                    <tr key={p._id} className="hover:bg-slate-50">
                      <td className="py-2.5 font-mono text-xs whitespace-nowrap">
                        {p.receiptNumber}
                        {p.invoiceNumber && <div className="text-[11px] text-slate-500">{p.invoiceNumber}</div>}
                      </td>
                      <td className="py-2.5 text-xs">
                        <div className="font-medium text-[#0b1f4b]">{p.studentName}</div>
                        <div className="text-slate-500 font-mono">{p.studentCode}</div>
                      </td>
                      <td className="py-2.5 text-xs">
                        <div>{p.method}</div>
                        <div className="font-mono text-slate-500 break-all">{p.transactionRef}</div>
                      </td>
                      <td className="py-2.5 text-right tabular-nums font-medium whitespace-nowrap">{formatMoney(p.amount, p.currency)}</td>
                      <td className="py-2.5"><StatusText status={p.status} /></td>
                      <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPayment(p);
                            setVerifyNotes(p.notes || '');
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#2447a8] hover:underline"
                        >
                          <Eye className="w-3.5 h-3.5" /> Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-6 text-center">No payments match the selected filter.</p>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">All Student Invoices</h2>
        {invoices.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="py-2 text-left">Invoice</th>
                  <th className="py-2 text-left">Student</th>
                  <th className="py-2 text-left">Fee Type</th>
                  <th className="py-2 text-right">Amount</th>
                  <th className="py-2 text-right">Paid</th>
                  <th className="py-2 text-left">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv._id} className="hover:bg-slate-50">
                    <td className="py-2.5 font-mono text-xs whitespace-nowrap">{inv.invoiceNumber}</td>
                    <td className="py-2.5 text-xs">
                      <div className="font-medium text-[#0b1f4b]">{inv.studentName}</div>
                      <div className="text-slate-500 font-mono">{inv.studentCode}</div>
                    </td>
                    <td className="py-2.5 text-xs">
                      {inv.feeType}
                      <div className="text-slate-500">{inv.description}</div>
                    </td>
                    <td className="py-2.5 text-right tabular-nums whitespace-nowrap">{formatMoney(inv.amount, inv.currency)}</td>
                    <td className="py-2.5 text-right tabular-nums whitespace-nowrap">{formatMoney(inv.amountPaid, inv.currency)}</td>
                    <td className="py-2.5"><StatusText status={inv.status} /></td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {inv.status !== 'Waived' && inv.status !== 'Paid' ? (
                        <button
                          type="button"
                          onClick={() => runAction(() => api(`/finance/invoices/${inv._id}/waive`, {}), `Waived ${inv.invoiceNumber}.`)}
                          className="text-xs font-semibold text-[#2447a8] hover:underline"
                        >
                          Waive
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-500 py-6 text-center">No invoices have been issued yet.</p>
        )}
      </div>

      <Modal open={Boolean(selectedPayment)} title="Payment Transaction Details" onClose={() => setSelectedPayment(null)}>
        {selectedPayment && (
          <div className="space-y-4 text-sm">
            <div className="bg-[#fbf8ef] border border-[#e6dcc0] rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Receipt Number</div>
                <div className="font-mono font-semibold text-[#0b1f4b]">{selectedPayment.receiptNumber}</div>
              </div>
              <div>
                <div className="text-slate-500">Status</div>
                <StatusText status={selectedPayment.status} />
              </div>
              <div>
                <div className="text-slate-500">Amount</div>
                <div className="text-base font-bold text-[#0b1f4b] tabular-nums">{formatMoney(selectedPayment.amount, selectedPayment.currency)}</div>
              </div>
              <div>
                <div className="text-slate-500">Payment Method</div>
                <div className="font-medium text-slate-800">{selectedPayment.method}</div>
              </div>
              <div>
                <div className="text-slate-500">Student</div>
                <div className="font-medium text-slate-800">
                  {selectedPayment.studentName} ({selectedPayment.studentCode})
                </div>
              </div>
              <div>
                <div className="text-slate-500">Invoice</div>
                <div className="font-mono text-slate-800">{selectedPayment.invoiceNumber || '—'}</div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-slate-500">Transaction Reference</div>
                <div className="font-mono font-semibold text-[#0b1f4b] break-all">{selectedPayment.transactionRef}</div>
              </div>
              <div>
                <div className="text-slate-500">Submitted</div>
                <div className="text-slate-700">{formatDate(selectedPayment.createdAt)}</div>
              </div>
              <div>
                <div className="text-slate-500">Processed</div>
                <div className="text-slate-700">{selectedPayment.verifiedAt ? formatDate(selectedPayment.verifiedAt) : 'Not yet processed'}</div>
              </div>
            </div>

            {selectedPayment.status === 'Pending' ? (
              <div className="space-y-3 text-xs">
                <label className="block font-medium text-slate-700">
                  Finance Office Notes / Rejection Reason (visible to student)
                  <textarea
                    rows={3}
                    value={verifyNotes}
                    onChange={(e) => setVerifyNotes(e.target.value)}
                    placeholder="Add confirmation details or explain why the transaction reference could not be verified..."
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <div className="flex flex-wrap gap-3 justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await runAction(
                        () => api(`/finance/payments/${selectedPayment._id}/verify`, { status: 'Failed', notes: verifyNotes }),
                        `Marked payment ${selectedPayment.receiptNumber} as not verified.`
                      );
                      if (ok) setSelectedPayment(null);
                    }}
                    className="px-4 py-2 rounded border border-red-300 text-red-700 font-semibold hover:bg-red-50"
                  >
                    Mark as Failed / Reject
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await runAction(
                        () => api(`/finance/payments/${selectedPayment._id}/verify`, { status: 'Verified', notes: verifyNotes }),
                        `Verified payment ${selectedPayment.receiptNumber} and updated invoice balance.`
                      );
                      if (ok) setSelectedPayment(null);
                    }}
                    className="px-4 py-2 rounded bg-emerald-700 text-white font-semibold hover:bg-emerald-800"
                  >
                    Confirm &amp; Verify Payment
                  </button>
                </div>
              </div>
            ) : (
              selectedPayment.notes && (
                <div className="border border-slate-200 rounded p-3 text-xs">
                  <div className="font-semibold text-slate-700 mb-1">Finance Office Notes</div>
                  <p className="text-slate-600">{selectedPayment.notes}</p>
                </div>
              )
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function GovernanceViews({
  mode,
  cmsItems,
  instSettings,
  integrations,
  auditLogs,
  auditQuery,
  setAuditQuery,
  reports,
  tickets,
  contactMessages,
  notifications,
  runAction,
}: {
  mode: 'cms' | 'notifications' | 'reports' | 'security' | 'settings' | 'audit';
  cmsItems: any[];
  instSettings: any;
  integrations: any;
  auditLogs: any[];
  auditQuery: string;
  setAuditQuery: (q: string) => void;
  reports: any;
  tickets: any[];
  contactMessages: any[];
  notifications: any[];
  runAction: RunActionFn;
}) {
  const [editingCms, setEditingCms] = useState<any>(null);

  if (mode === 'cms') {
    return (
      <div className="space-y-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const ok = await runAction(
              () => api('/cms', Object.fromEntries(new FormData(form))),
              'CMS content item published.'
            );
            if (ok) form.reset();
          }}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
        >
          <h2 className="text-xl font-bold text-[#0b1f4b]">Publish Website Content (CMS)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select name="section" className="rounded border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="about">About GGI</option>
              <option value="news">News &amp; Events</option>
              <option value="research">Research Highlights</option>
              <option value="faq">FAQ</option>
              <option value="testimonial">Verified Testimonial</option>
            </select>
            <input name="title" required placeholder="Title" className="rounded border border-slate-300 px-3 py-2 text-sm" />
            <input name="category" placeholder="Category / School / Role" className="rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <input name="summary" required placeholder="Short summary" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          <textarea name="body" rows={3} required placeholder="Full content body..." className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Publish Content</button>
        </form>

        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <h2 className="text-xl font-bold text-[#0b1f4b]">Published Website Content</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {cmsItems.map((c) => (
              <div key={c._id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-[#2447a8] uppercase">{c.section}</span> · <strong className="text-sm text-[#0b1f4b]">{c.title}</strong>
                  <p className="text-slate-600 mt-0.5">{c.summary}</p>
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setEditingCms(c)} className="font-semibold text-[#2447a8] hover:underline">Edit</button>
                  <button type="button" onClick={() => runAction(() => api(`/cms/${c._id}`, undefined, 'DELETE'), 'Content removed.')} className="font-semibold text-red-700 hover:underline">Delete</button>
                </div>
              </div>
            ))}
            {!cmsItems.length && <p className="text-sm text-slate-500 py-3">No CMS items published yet.</p>}
          </div>
        </div>

        <Modal open={Boolean(editingCms)} title="Edit CMS Content" onClose={() => setEditingCms(null)}>
          {editingCms && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const ok = await runAction(
                  () => api(`/cms/${editingCms._id}`, Object.fromEntries(new FormData(form)), 'PATCH'),
                  'CMS content updated.'
                );
                if (ok) setEditingCms(null);
              }}
              className="space-y-3 text-xs"
            >
              <input name="title" defaultValue={editingCms.title} required className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="category" defaultValue={editingCms.category} className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="summary" defaultValue={editingCms.summary} required className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <textarea name="body" rows={5} defaultValue={editingCms.body} required className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Save Changes</button>
            </form>
          )}
        </Modal>
      </div>
    );
  }

  if (mode === 'notifications') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const ok = await runAction(
              () => api('/notifications/broadcast', Object.fromEntries(new FormData(form))),
              'Notification broadcast sent.'
            );
            if (ok) form.reset();
          }}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs self-start"
        >
          <h2 className="text-xl font-bold text-[#0b1f4b]">Broadcast Institutional Announcement</h2>
          <label className="block font-medium text-slate-700">
            Target Audience
            <select name="targetRole" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="All">All Portal Users</option>
              <option value="Student">All Students</option>
              <option value="Lecturer">All Lecturers</option>
              <option value="Applicant">All Applicants</option>
            </select>
          </label>
          <select name="category" className="w-full rounded border border-slate-300 px-3 py-2 text-sm bg-white">
            <option>General</option>
            <option>Admission</option>
            <option>Registration</option>
            <option>Examination</option>
            <option>Results</option>
            <option>Payment</option>
          </select>
          <input name="title" required placeholder="Announcement title" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          <textarea name="message" rows={4} required placeholder="Announcement message..." className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Publish Announcement</button>
        </form>

        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h2 className="text-xl font-bold text-[#0b1f4b]">Recent Notifications</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {notifications.slice(0, 8).map((n) => (
                <div key={n._id} className="py-2">
                  <div className="font-semibold text-[#0b1f4b]">{n.title} ({n.category})</div>
                  <p className="text-slate-600">{n.message}</p>
                </div>
              ))}
              {!notifications.length && <p className="text-sm text-slate-500 py-2">No notifications yet.</p>}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h2 className="text-xl font-bold text-[#0b1f4b]">Support Tickets &amp; Public Enquiries</h2>
            {tickets.map((t) => (
              <form
                key={t._id}
                onSubmit={async (e: FormEvent<HTMLFormElement>) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const ok = await runAction(
                    () => api(`/support/tickets/${t._id}/reply`, Object.fromEntries(new FormData(form))),
                    'Reply posted to ticket.'
                  );
                  if (ok) form.reset();
                }}
                className="border border-slate-200 rounded p-3 space-y-2 text-xs"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{t.subject} — {t.userName}</strong>
                  <StatusText status={t.status} />
                </div>
                <p className="text-slate-600">{t.message}</p>
                <div className="flex flex-wrap gap-2">
                  <input name="message" required placeholder="Reply..." className="flex-1 min-w-[160px] rounded border border-slate-300 px-2 py-1" />
                  <select name="status" defaultValue={t.status} className="rounded border border-slate-300 px-2 py-1 bg-white">
                    <option>Open</option><option>In Progress</option><option>Resolved</option>
                  </select>
                  <button className="px-3 py-1 rounded bg-[#0b1f4b] text-white font-semibold">Send</button>
                </div>
              </form>
            ))}
            {!tickets.length && <p className="text-xs text-slate-500">No support tickets submitted.</p>}
            {contactMessages.slice(0, 5).map((m) => (
              <div key={m._id} className="border-t border-slate-100 pt-2 text-xs">
                <strong>Public Enquiry: {m.subject}</strong> from {m.name} ({m.email}) — {m.message}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'reports' && reports) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Schools" value={reports.schoolsCount} />
          <StatCard label="Programmes" value={reports.programmesCount} />
          <StatCard label="Courses" value={reports.coursesCount} />
          <StatCard label="Module Pass Rate" value={`${reports.passRate}%`} />
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">Enrolment &amp; Applications by Programme</h2>
          {(reports.programmeDistribution || []).length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="py-2 text-left">Programme</th>
                    <th className="py-2 text-left">Award Level</th>
                    <th className="py-2 text-right">Applications</th>
                    <th className="py-2 text-right">Enrolled Students</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(reports.programmeDistribution || []).map((r: any) => (
                    <tr key={r.name}>
                      <td className="py-2.5 font-medium text-[#0b1f4b]">{r.name}</td>
                      <td className="py-2.5 text-xs text-slate-600">{r.awardLevel}</td>
                      <td className="py-2.5 text-right tabular-nums">{r.applications}</td>
                      <td className="py-2.5 text-right tabular-nums">{r.students}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-4">No programmes configured yet.</p>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'security') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Security Posture &amp; Environment Readiness</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-4 border border-slate-200 rounded">
              <div className="text-slate-500">Database Connection</div>
              <div className="mt-1 font-semibold text-sm text-[#0b1f4b]">
                {integrations?.mongodbConnected
                  ? 'Connected (Live Database)'
                  : integrations?.mongodbConfigured
                    ? 'Connection Unavailable'
                    : 'Local Store Active'}
              </div>
              {integrations?.mongodbError && !integrations?.mongodbConnected && (
                <div className="mt-1 text-[11px] text-amber-700 break-words">{integrations.mongodbError}</div>
              )}
            </div>
            <div className="p-4 border border-slate-200 rounded">
              <div className="text-slate-500">SMTP Email Dispatch</div>
              <div className="mt-1 font-semibold text-sm text-[#0b1f4b]">{integrations?.smtpConfigured ? 'Configured via Env' : 'Env Vars Not Set (In-App Active)'}</div>
            </div>
            <div className="p-4 border border-slate-200 rounded">
              <div className="text-slate-500">Session Signing Key</div>
              <div className="mt-1 font-semibold text-sm text-[#0b1f4b]">{integrations?.jwtSecretConfigured ? 'Configured (32+ chars)' : 'Runtime Ephemeral Fallback'}</div>
            </div>
            <div className="p-4 border border-slate-200 rounded">
              <div className="text-slate-500">Canonical Site URL</div>
              <div className="mt-1 font-semibold text-sm text-[#0b1f4b]">{integrations?.siteUrlConfigured ? 'Configured' : 'Using Request Origin'}</div>
            </div>
          </div>
          <div className="border-t border-slate-200 pt-4">
            <h3 className="text-base font-bold text-[#0b1f4b] mb-2">Institutional Role-Based Access Control</h3>
            <p className="text-xs text-slate-600 mb-3">
              Supported roles: {ROLES.join(', ')}. Public registration is strictly limited to Applicant accounts. Results approval enforces separation of duties (submitters cannot approve their own marks).
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'settings' && instSettings) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runAction(() => api('/settings/institutional', Object.fromEntries(new FormData(e.currentTarget)), 'PUT'), 'Institutional settings updated.');
        }}
        className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 max-w-3xl text-xs"
      >
        <h2 className="text-2xl font-bold text-[#0b1f4b]">Institutional Settings</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="font-medium text-slate-700">Institution Name<input name="name" defaultValue={instSettings.name} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="font-medium text-slate-700">Short Name<input name="shortName" defaultValue={instSettings.shortName} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="font-medium text-slate-700">Motto<input name="motto" defaultValue={instSettings.motto} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="font-medium text-slate-700">Admissions &amp; Official Email<input name="contactEmail" type="email" defaultValue={instSettings.contactEmail || 'globalgraduationinstitute@gmail.com'} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="font-medium text-slate-700">Registry Support Email<input name="supportEmail" type="email" defaultValue={instSettings.supportEmail || 'globalgraduationinstitute@gmail.com'} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="font-medium text-slate-700">Official Phone (Optional)<input name="phone" type="tel" defaultValue={instSettings.phone || ''} placeholder="Leave blank if not published" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="font-medium text-slate-700">Application Fee (0 = Free)<input name="applicationFee" type="number" min="0" defaultValue={instSettings.applicationFee ?? 0} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="font-medium text-slate-700">Currency<input name="currency" defaultValue={instSettings.currency || 'USD'} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
        </div>
        <label className="block font-medium text-slate-700">Address<input name="address" defaultValue={instSettings.address} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
        <label className="block font-medium text-slate-700">Governance &amp; Transparency Notice<textarea name="notice" rows={3} defaultValue={instSettings.notice} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
        <button className="px-6 py-2.5 rounded bg-[#0b1f4b] text-white font-semibold">Save Settings</button>
      </form>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-[#0b1f4b]">Immutable Audit Logs</h2>
        <input
          value={auditQuery}
          onChange={(e) => setAuditQuery(e.target.value)}
          placeholder="Search action, actor, or details..."
          className="rounded border border-slate-300 px-3 py-1.5 text-sm w-full sm:w-64"
        />
      </div>
      {auditLogs.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="border-b border-slate-200 text-slate-500 uppercase">
              <tr><th className="py-2 text-left">Timestamp</th><th className="py-2 text-left">Actor</th><th className="py-2 text-left">Role</th><th className="py-2 text-left">Action</th><th className="py-2 text-left">Target / Details</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((a) => (
                <tr key={a._id}>
                  <td className="py-2 font-mono tabular-nums whitespace-nowrap">{String(a.createdAt || '').replace('T', ' ').slice(0, 19)}</td>
                  <td className="py-2 font-medium text-[#0b1f4b]">{a.actorName || a.actor || 'System'}</td>
                  <td className="py-2 text-slate-600">{a.actorRole || '—'}</td>
                  <td className="py-2 font-mono">{a.action}</td>
                  <td className="py-2 text-slate-600">{a.details || a.target || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-slate-500 py-4">No audit log entries match your search.</p>
      )}
    </div>
  );
}
