import { FormEvent, useState } from 'react';
import { api, formatDate, formatMoney, ROLES } from '../lib/api';
import { Modal, StatCard, StatusText } from '../components/Shell';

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
  runAction: (fn: () => Promise<any>, okText: string) => Promise<void>;
}) {
  if (mode === 'finreports' && finReport) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Billed" value={formatMoney(finReport.totalBilled)} />
          <StatCard label="Verified Revenue" value={formatMoney(finReport.totalCollected)} />
          <StatCard label="Outstanding Balances" value={formatMoney(finReport.totalOutstanding)} />
          <StatCard label="Collection Rate" value={`${finReport.collectionRate}%`} sub={`${finReport.pendingVerifications} pending verification`} />
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">Revenue Breakdown by Fee Category</h2>
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr><th className="py-2 text-left">Fee Type</th><th className="py-2 text-right">Billed</th><th className="py-2 text-right">Collected</th><th className="py-2 text-right">Outstanding</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Object.entries(finReport.byFeeType || {}).map(([k, v]: [string, any]) => (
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
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction(() => api('/finance/invoices', Object.fromEntries(new FormData(e.currentTarget))), 'Invoice created and student notified.');
            e.currentTarget.reset();
          }}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
        >
          <h2 className="text-xl font-bold text-[#0b1f4b]">Issue Student Invoice</h2>
          <label className="block font-medium text-slate-700">
            Student
            <select name="studentId" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
              {students.map((s) => (
                <option key={s._id} value={s._id}>{s.studentId} — {s.name}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="font-medium text-slate-700">
              Fee Type
              <select name="feeType" className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm">
                <option>Tuition</option>
                <option>Registration</option>
                <option>Examination</option>
                <option>Application</option>
                <option>Other</option>
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Amount (USD)
              <input name="amount" type="number" step="0.01" min="1" required className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm" />
            </label>
          </div>
          <input name="description" required placeholder="Invoice description" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          <input name="dueDate" type="date" required className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Create Invoice</button>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
          <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">Pending &amp; Recent Payments (Backend Verification)</h2>
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr><th className="py-2 text-left">Receipt</th><th className="py-2 text-left">Student</th><th className="py-2 text-left">Ref</th><th className="py-2 text-right">Amount</th><th className="py-2 text-left">Status</th><th className="py-2 text-right">Verify</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.map((p) => (
                <tr key={p._id}>
                  <td className="py-2 font-mono text-xs">{p.receiptNumber}</td>
                  <td className="py-2 text-xs">{p.studentName} ({p.studentCode})</td>
                  <td className="py-2 font-mono text-xs">{p.transactionRef}</td>
                  <td className="py-2 text-right tabular-nums">{formatMoney(p.amount, p.currency)}</td>
                  <td className="py-2"><StatusText status={p.status} /></td>
                  <td className="py-2 text-right space-x-2">
                    {p.status === 'Pending' ? (
                      <>
                        <button type="button" onClick={() => runAction(() => api(`/finance/payments/${p._id}/verify`, { status: 'Verified' }), `Verified payment ${p.receiptNumber}.`)} className="text-xs font-semibold text-emerald-700 hover:underline">Verify</button>
                        <button type="button" onClick={() => runAction(() => api(`/finance/payments/${p._id}/verify`, { status: 'Failed' }), `Marked payment ${p.receiptNumber} failed.`)} className="text-xs font-semibold text-red-700 hover:underline">Reject</button>
                      </>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
        <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">All Student Invoices</h2>
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
            <tr><th className="py-2 text-left">Invoice</th><th className="py-2 text-left">Student</th><th className="py-2 text-left">Fee Type</th><th className="py-2 text-right">Amount</th><th className="py-2 text-right">Paid</th><th className="py-2 text-left">Status</th><th className="py-2 text-right">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invoices.map((inv) => (
              <tr key={inv._id}>
                <td className="py-2 font-mono text-xs">{inv.invoiceNumber}</td>
                <td className="py-2 text-xs">{inv.studentName} ({inv.studentCode})</td>
                <td className="py-2 text-xs">{inv.feeType} — {inv.description}</td>
                <td className="py-2 text-right tabular-nums">{formatMoney(inv.amount, inv.currency)}</td>
                <td className="py-2 text-right tabular-nums">{formatMoney(inv.amountPaid, inv.currency)}</td>
                <td className="py-2"><StatusText status={inv.status} /></td>
                <td className="py-2 text-right">
                  {inv.status !== 'Waived' && inv.status !== 'Paid' && (
                    <button type="button" onClick={() => runAction(() => api(`/finance/invoices/${inv._id}/waive`, {}), `Waived ${inv.invoiceNumber}.`)} className="text-xs text-[#2447a8] hover:underline">Waive</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
  runAction: (fn: () => Promise<any>, okText: string) => Promise<void>;
}) {
  const [editingCms, setEditingCms] = useState<any>(null);

  if (mode === 'cms') {
    return (
      <div className="space-y-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction(() => api('/cms', Object.fromEntries(new FormData(e.currentTarget))), 'CMS content item published.');
            e.currentTarget.reset();
          }}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
        >
          <h2 className="text-xl font-bold text-[#0b1f4b]">Publish Website Content (CMS)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select name="section" className="rounded border border-slate-300 px-3 py-2 text-sm">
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
          </div>
        </div>

        <Modal open={Boolean(editingCms)} title="Edit CMS Content" onClose={() => setEditingCms(null)}>
          {editingCms && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(async () => {
                  await api(`/cms/${editingCms._id}`, Object.fromEntries(new FormData(e.currentTarget)), 'PATCH');
                  setEditingCms(null);
                }, 'CMS content updated.');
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
          onSubmit={(e) => {
            e.preventDefault();
            runAction(() => api('/notifications/broadcast', Object.fromEntries(new FormData(e.currentTarget))), 'Notification broadcast sent.');
            e.currentTarget.reset();
          }}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
        >
          <h2 className="text-xl font-bold text-[#0b1f4b]">Broadcast Institutional Announcement</h2>
          <label className="block font-medium text-slate-700">
            Target Audience
            <select name="targetRole" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
              <option value="All">All Portal Users</option>
              <option value="Student">All Students</option>
              <option value="Lecturer">All Lecturers</option>
              <option value="Applicant">All Applicants</option>
            </select>
          </label>
          <select name="category" className="w-full rounded border border-slate-300 px-3 py-2 text-sm">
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
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h2 className="text-xl font-bold text-[#0b1f4b]">Support Tickets &amp; Public Enquiries</h2>
            {tickets.map((t) => (
              <form
                key={t._id}
                onSubmit={(e: FormEvent<HTMLFormElement>) => {
                  e.preventDefault();
                  runAction(() => api(`/support/tickets/${t._id}/reply`, Object.fromEntries(new FormData(e.currentTarget))), 'Reply posted to ticket.');
                  e.currentTarget.reset();
                }}
                className="border border-slate-200 rounded p-3 space-y-2 text-xs"
              >
                <div className="flex justify-between">
                  <strong>{t.subject} — {t.userName}</strong>
                  <StatusText status={t.status} />
                </div>
                <p className="text-slate-600">{t.message}</p>
                <div className="flex gap-2">
                  <input name="message" required placeholder="Reply..." className="flex-1 rounded border border-slate-300 px-2 py-1" />
                  <select name="status" defaultValue={t.status} className="rounded border border-slate-300 px-2 py-1">
                    <option>Open</option><option>In Progress</option><option>Resolved</option>
                  </select>
                  <button className="px-3 py-1 rounded bg-[#0b1f4b] text-white font-semibold">Send</button>
                </div>
              </form>
            ))}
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
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <StatCard label="Schools" value={reports.schoolsCount} />
          <StatCard label="Programmes" value={reports.programmesCount} />
          <StatCard label="Courses" value={reports.coursesCount} />
          <StatCard label="Module Pass Rate" value={`${reports.passRate}%`} />
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">Enrolment &amp; Applications by Programme</h2>
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr><th className="py-2 text-left">Programme</th><th className="py-2 text-left">Award Level</th><th className="py-2 text-right">Applications</th><th className="py-2 text-right">Enrolled Students</th></tr>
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
              <div className="text-slate-500">MongoDB Connection</div>
              <div className="mt-1 font-semibold text-sm text-[#0b1f4b]">
                {integrations?.mongodbConnected
                  ? 'Connected (Live MongoDB)'
                  : integrations?.mongodbConfigured
                    ? 'Connection Failed (Temporary Fallback)'
                    : 'Not Configured (Temporary Local Store)'}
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
              <div className="text-slate-500">JWT_SECRET Env</div>
              <div className="mt-1 font-semibold text-sm text-[#0b1f4b]">{integrations?.jwtSecretConfigured ? 'Configured (32+ chars)' : 'Runtime Ephemeral Fallback'}</div>
            </div>
            <div className="p-4 border border-slate-200 rounded">
              <div className="text-slate-500">SITE_URL Env</div>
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
          <label className="font-medium text-slate-700">Admissions Email<input name="contactEmail" type="email" defaultValue={instSettings.contactEmail} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="font-medium text-slate-700">Registry Support Email<input name="supportEmail" type="email" defaultValue={instSettings.supportEmail} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="font-medium text-slate-700">Phone<input name="phone" defaultValue={instSettings.phone} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="font-medium text-slate-700">Application Fee<input name="applicationFee" type="number" min="0" defaultValue={instSettings.applicationFee} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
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
          className="rounded border border-slate-300 px-3 py-1.5 text-sm w-64"
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="border-b border-slate-200 text-slate-500 uppercase">
            <tr><th className="py-2 text-left">Timestamp</th><th className="py-2 text-left">Actor</th><th className="py-2 text-left">Role</th><th className="py-2 text-left">Action</th><th className="py-2 text-left">Target / Details</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {auditLogs.map((a) => (
              <tr key={a._id}>
                <td className="py-2 font-mono tabular-nums">{String(a.createdAt || '').replace('T', ' ').slice(0, 19)}</td>
                <td className="py-2 font-medium text-[#0b1f4b]">{a.actorName || a.actor || 'System'}</td>
                <td className="py-2 text-slate-600">{a.actorRole || '—'}</td>
                <td className="py-2 font-mono">{a.action}</td>
                <td className="py-2 text-slate-600">{a.details || a.target || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
