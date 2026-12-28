import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Compass,
  FileCheck2,
  GraduationCap,
  Landmark,
  Library,
  Mail,
  Scale,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { formatMoney, normalizeAcademicEvent } from '../lib/api';
import { programmeSlug, PublicProgramme, PublicSchool } from '../lib/programmes';
import type { PublicPage } from '../pages/PublicSite';

export type InstitutionalPageId =
  | 'vision-mission'
  | 'governance'
  | 'schools'
  | 'entry-requirements'
  | 'tuition-fees'
  | 'scholarships'
  | 'academic-calendar'
  | 'learning-teaching'
  | 'student-services'
  | 'library-resources'
  | 'faq'
  | 'policies';

export function InstitutionalPages({
  page,
  inst,
  officialEmail,
  schools,
  programmes,
  aboutItems,
  faqItems,
  activeYear,
  activeSem,
  onNavigate,
}: {
  page: InstitutionalPageId;
  inst: any;
  officialEmail: string;
  schools: PublicSchool[];
  programmes: PublicProgramme[];
  aboutItems: any[];
  faqItems: any[];
  activeYear: any;
  activeSem: any;
  onNavigate: (p: PublicPage, codeOrSlug?: string) => void;
}) {
  const [openFaq, setOpenFaq] = useState<string | null>(null);

  const navLink = (p: PublicPage, codeOrSlug?: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    onNavigate(p, codeOrSlug);
  };

  const schoolName = (sid?: string) => schools.find((s) => String(s._id) === String(sid))?.name || 'Academic School';

  const Breadcrumb = ({ current }: { current: string }) => (
    <nav aria-label="Breadcrumb" className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mb-4">
      <a href="/" onClick={navLink('home')} className="hover:text-[#0b1f4b] hover:underline">Home</a>
      <span aria-hidden="true">/</span>
      <span className="text-[#0b1f4b] font-medium">{current}</span>
    </nav>
  );

  // ==================== VISION & MISSION ====================
  if (page === 'vision-mission') {
    const relevant = aboutItems.filter((c) => /vision|mission|value/i.test(`${c.title} ${c.category}`));
    const displayItems = relevant.length > 0 ? relevant : aboutItems;
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Vision & Mission" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Institutional Purpose</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Vision, Mission &amp; Core Values</h1>
          <p className="mt-2 text-base text-slate-600 font-serif italic">{inst.motto}</p>
        </div>

        <div className="bg-[#0b1f4b] text-white rounded-lg p-7 sm:p-8 flex items-start gap-4">
          <Compass className="w-7 h-7 text-[#c9a227] shrink-0 mt-1" />
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-white">Guiding Motto: {inst.motto}</h2>
            <p className="text-sm text-slate-200 leading-relaxed">
              Global Graduate Institute (GGI) exists to provide structured, accessible online and blended postgraduate education anchored in academic integrity, transparent assessment, and verifiable credential records.
            </p>
          </div>
        </div>

        <div className="space-y-5">
          {displayItems.map((item) => (
            <article key={item._id} className="bg-white border border-slate-200 rounded-lg p-6">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#2447a8]">{item.category}</div>
              <h2 className="mt-1 text-2xl font-bold text-[#0b1f4b]">{item.title}</h2>
              {item.summary && <p className="mt-2 text-sm font-medium text-slate-700">{item.summary}</p>}
              <p className="mt-3 text-sm text-slate-600 whitespace-pre-line leading-relaxed">{item.body}</p>
            </article>
          ))}
        </div>

        <div className="flex flex-wrap gap-4 text-sm pt-2">
          <a href="/about" onClick={navLink('about')} className="font-semibold text-[#2447a8] hover:underline">About GGI &rarr;</a>
          <a href="/governance" onClick={navLink('governance')} className="font-semibold text-[#2447a8] hover:underline">Leadership &amp; Governance &rarr;</a>
          <a href="/schools" onClick={navLink('schools')} className="font-semibold text-[#2447a8] hover:underline">Schools &amp; Faculties &rarr;</a>
        </div>
      </section>
    );
  }

  // ==================== LEADERSHIP & GOVERNANCE ====================
  if (page === 'governance') {
    const govItems = aboutItems.filter((c) => /governance|leadership/i.test(`${c.title} ${c.category}`));
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Leadership & Governance" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Institutional Oversight</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Leadership &amp; Governance</h1>
          <p className="mt-2 text-sm text-slate-600 max-w-2xl">
            How Global Graduate Institute (GGI) maintains academic accountability, separation of duties in assessment approvals, and transparent administrative oversight.
          </p>
        </div>

        <div className="p-5 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 leading-relaxed flex items-start gap-3">
          <Landmark className="w-5 h-5 text-[#0b1f4b] shrink-0 mt-0.5" />
          <div>
            <strong className="text-[#0b1f4b]">Transparency Notice:</strong> {inst.notice} Named executive appointments and faculty rosters are published only when formally confirmed by authorised institutional administrators.
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {govItems.map((item) => (
            <article key={item._id} className="bg-white border border-slate-200 rounded-lg p-6 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#2447a8]">{item.category}</div>
              <h2 className="text-xl font-bold text-[#0b1f4b]">{item.title}</h2>
              {item.summary && <p className="text-sm font-medium text-slate-700">{item.summary}</p>}
              <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">{item.body}</p>
            </article>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Academic Governance Controls</h2>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-slate-700">
            {[
              'Role-based access separating Super Administrators, Deans, Academic Directors, Lecturers, Examination Officers, and Finance Officers.',
              'Separation of duties: faculty submitting grades cannot independently approve their own semester results.',
              'Graduation eligibility checks verifying required credits and approved semesters before awards are conferred.',
              'Tamper-evident audit logs and unique QR verification codes on issued certificates and transcripts.',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#c9a227] shrink-0 mt-0.5" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        {schools.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h2 className="text-2xl font-bold text-[#0b1f4b]">Academic Offices by School</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {schools.map((s) => (
                <div key={s._id} className="p-4 rounded border border-slate-200 bg-[#fbf8ef]">
                  <div className="text-xs font-mono text-slate-500">{s.code || 'SCHOOL'}</div>
                  <h3 className="text-base font-bold text-[#0b1f4b] mt-0.5">{s.name}</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Leadership: {!s.deanName || /configurable/i.test(s.deanName) ? 'Office of the Dean — [Named appointment to be added by GGI]' : s.deanName}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  // ==================== SCHOOLS & FACULTIES ====================
  if (page === 'schools') {
    return (
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Schools & Faculties" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Academic Structure</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Schools &amp; Faculties</h1>
          <p className="mt-2 text-sm text-slate-600 max-w-2xl">
            Global Graduate Institute organises its postgraduate teaching and supervision across {schools.length || 4} academic schools covering Business, Computing &amp; Data Science, Education, and Public Policy.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {schools.map((s, idx) => {
            const schoolProgs = programmes.filter((p) => String(p.school) === String(s._id));
            return (
              <article key={s._id} className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <div className="text-xs font-mono text-[#2447a8]">0{idx + 1}. {s.code || 'SCHOOL'}</div>
                  <h2 className="text-2xl font-bold text-[#0b1f4b]">{s.name}</h2>
                  <p className="text-sm text-slate-600 leading-relaxed">{s.description}</p>
                </div>
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Programmes in this School</h3>
                  {schoolProgs.length > 0 ? (
                    <ul className="space-y-2">
                      {schoolProgs.map((p) => {
                        const slug = programmeSlug(p);
                        return (
                          <li key={p._id}>
                            <a
                              href={`/programmes/${slug}`}
                              onClick={navLink('programme', slug)}
                              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2447a8] hover:underline"
                            >
                              {p.name} <ArrowRight className="w-3.5 h-3.5" />
                            </a>
                            <div className="text-xs text-slate-500">{p.awardLevel} · {p.duration} · {p.studyMode}</div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-500">Programme offerings are managed via the Academic Registry.</p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  // ==================== ENTRY REQUIREMENTS ====================
  if (page === 'entry-requirements') {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Entry Requirements" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Admissions Criteria</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Postgraduate Entry Requirements</h1>
          <p className="mt-2 text-sm text-slate-600 max-w-2xl">
            Prospective applicants should review general postgraduate requirements alongside the specific criteria listed for each Global Graduate Institute programme.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h2 className="text-xl font-bold text-[#0b1f4b]">General Academic Standards</h2>
            <ul className="space-y-2.5 text-sm text-slate-700">
              {[
                'A recognised undergraduate degree or equivalent qualification appropriate to the chosen postgraduate pathway.',
                'Evidence of prior academic achievement submitted through official transcripts or certified records.',
                'A concise personal or research statement explaining academic preparation and study goals.',
                'Ability to study in English and engage with structured online assessments and written coursework.',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#c9a227] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h2 className="text-xl font-bold text-[#0b1f4b]">Required Application Documents</h2>
            <ul className="space-y-2.5 text-sm text-slate-700">
              {[
                'Completed online application form via the GGI Admissions Portal.',
                'Academic transcripts and qualification certificate (PDF, DOC, JPG, or PNG, up to 5 MB per file).',
                'Personal & research statement (minimum 20 words, detailing goals and background).',
                Number(inst.applicationFee || 0) > 0
                  ? 'Settlement of the non-refundable application assessment fee via the finance desk.'
                  : 'No application fee required — online applications are free to submit.',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <FileCheck2 className="w-4 h-4 text-[#2447a8] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Requirements by Programme</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-slate-200">
              <thead className="bg-[#fbf8ef] text-xs uppercase text-slate-600">
                <tr>
                  <th className="p-3 text-left">Programme</th>
                  <th className="p-3 text-left">Award Level</th>
                  <th className="p-3 text-left">Entry Requirements</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {programmes.map((p) => {
                  const slug = programmeSlug(p);
                  return (
                    <tr key={p._id}>
                      <td className="p-3 font-medium">
                        <a href={`/programmes/${slug}`} onClick={navLink('programme', slug)} className="text-[#2447a8] hover:underline">
                          {p.name}
                        </a>
                      </td>
                      <td className="p-3 text-xs text-slate-600">{p.awardLevel}</td>
                      <td className="p-3 text-slate-700">{p.admissionRequirements || 'Recognised bachelor degree or equivalent.'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="pt-2">
            <a href="/admissions" onClick={navLink('admissions')} className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-[#c9a227] hover:bg-[#b5901f] text-[#0b1f4b] text-xs font-semibold">
              Proceed to Admissions &amp; Apply Online <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>
    );
  }

  // ==================== TUITION & FEES ====================
  if (page === 'tuition-fees') {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Tuition & Fees" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Transparent Fee Schedule</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Tuition &amp; Fees</h1>
          <p className="mt-2 text-sm text-slate-600 max-w-2xl">
            All published figures below reflect the current Global Graduate Institute catalogue. Tuition is billed transparently through the student finance portal with verified payment receipts.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="text-xs font-mono text-[#2447a8]">Application Fee</div>
            <div className="mt-1 text-3xl font-bold text-[#0b1f4b] tabular-nums">
              {Number(inst.applicationFee || 0) > 0 ? formatMoney(inst.applicationFee, inst.currency) : 'Free'}
            </div>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              {Number(inst.applicationFee || 0) > 0
                ? 'Non-refundable fee per application cycle, settled via the institutional finance desk upon submission.'
                : 'There is no application fee to apply to any GGI postgraduate programme. Submit your online application at no cost.'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="text-xs font-mono text-[#2447a8]">Payment &amp; Billing Policy</div>
            <div className="mt-1 text-xl font-bold text-[#0b1f4b]">Verified Institutional Invoices</div>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              Students view invoices, submit payment references, and track verification directly in the Student Portal. For fee enquiries, email{' '}
              <a href={`mailto:${officialEmail}`} className="text-[#2447a8] hover:underline break-all">{officialEmail}</a>.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Published Programme Tuition</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-slate-200">
              <thead className="bg-[#fbf8ef] text-xs uppercase text-slate-600">
                <tr>
                  <th className="p-3 text-left">Programme</th>
                  <th className="p-3 text-left">School</th>
                  <th className="p-3 text-left">Duration</th>
                  <th className="p-3 text-right">Credits</th>
                  <th className="p-3 text-right">Total Tuition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {programmes.map((p) => {
                  const slug = programmeSlug(p);
                  return (
                    <tr key={p._id}>
                      <td className="p-3 font-medium">
                        <a href={`/programmes/${slug}`} onClick={navLink('programme', slug)} className="text-[#2447a8] hover:underline">
                          {p.name}
                        </a>
                      </td>
                      <td className="p-3 text-xs text-slate-600">{schoolName(p.school)}</td>
                      <td className="p-3 text-xs text-slate-600">{p.duration}</td>
                      <td className="p-3 text-right tabular-nums text-slate-700">{p.credits}</td>
                      <td className="p-3 text-right tabular-nums font-bold text-[#0b1f4b]">{formatMoney(p.tuitionFee, p.currency)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-600">
            Global Graduate Institute does not advertise free tuition. Any future approved tuition revisions, refund terms, or instalment arrangements are confirmed in writing on your official offer letter and student invoice [GGI to confirm formal refund &amp; instalment schedule]. See{' '}
            <a href="/scholarships" onClick={navLink('scholarships')} className="text-[#2447a8] font-medium hover:underline">
              Scholarships &amp; Financial Assistance
            </a>{' '}
            for current guidance.
          </p>
        </div>
      </section>
    );
  }

  // ==================== SCHOLARSHIPS & FINANCIAL ASSISTANCE ====================
  if (page === 'scholarships') {
    return (
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Scholarships & Financial Assistance" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Financial Guidance</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Scholarships &amp; Financial Assistance</h1>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-4">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Current Availability Notice</h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            Global Graduate Institute (GGI) is committed to accurate, transparent public information. GGI does <strong>not</strong> currently advertise automatic scholarships, guaranteed fee waivers, or free tuition programmes on the public catalogue.
          </p>
          <p className="text-sm text-slate-600 leading-relaxed">
            Where targeted fee assistance, employer sponsorship documentation, or staged tuition payment schedules are available for a specific intake, eligibility and terms are confirmed exclusively in writing by the Admissions Office and Finance Desk.
          </p>
          <div className="p-5 rounded-lg bg-[#fbf8ef] border border-[#e6dcc0] space-y-2 text-sm">
            <h3 className="font-bold text-[#0b1f4b]">Enquire About Financial Assistance</h3>
            <p className="text-slate-700">
              Prospective or admitted students seeking current information on payment plans, institutional invoices, or sponsorship letters should email:
            </p>
            <a href={`mailto:${officialEmail}`} className="inline-flex items-center gap-2 font-semibold text-[#2447a8] hover:underline break-all">
              <Mail className="w-4 h-4 shrink-0" /> {officialEmail}
            </a>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-sm">
          <a href="/tuition-fees" onClick={navLink('tuition-fees')} className="font-semibold text-[#2447a8] hover:underline">View Tuition &amp; Fees &rarr;</a>
          <a href="/admissions" onClick={navLink('admissions')} className="font-semibold text-[#2447a8] hover:underline">Admissions &amp; Online Application &rarr;</a>
        </div>
      </section>
    );
  }

  // ==================== ACADEMIC CALENDAR ====================
  if (page === 'academic-calendar') {
    const events: any[] = Array.isArray(activeYear?.events) ? activeYear.events : [];
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Academic Calendar" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Important Dates</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Academic Calendar</h1>
          <p className="mt-2 text-sm text-slate-600">
            Key institutional dates, orientation milestones, and active academic session information maintained by the GGI Academic Registry.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="text-xs font-mono text-[#2447a8]">Active Academic Year</div>
            <div className="mt-1 text-2xl font-bold text-[#0b1f4b]">{activeYear?.name || 'To be announced'}</div>
            {activeYear?.startDate && activeYear?.endDate && (
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                {activeYear.startDate} to {activeYear.endDate}
              </p>
            )}
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="text-xs font-mono text-[#2447a8]">Current Semester</div>
            <div className="mt-1 text-2xl font-bold text-[#0b1f4b]">{activeSem?.name || 'Published upon enrolment'}</div>
            <p className="mt-1 text-xs text-slate-600">Registration dates are communicated inside the Student Portal.</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-[#0b1f4b]" />
            <h2 className="text-2xl font-bold text-[#0b1f4b]">Scheduled Institutional Events</h2>
          </div>
          {events.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {events.map((rawEv, idx) => {
                const ev = normalizeAcademicEvent(rawEv);
                return (
                  <div key={idx} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-base text-[#0b1f4b]">{ev.title}</div>
                      <div className="text-xs text-[#2447a8] font-medium mt-0.5">{ev.type}</div>
                      {ev.description && <p className="text-xs text-slate-600 mt-1">{ev.description}</p>}
                    </div>
                    <span className="font-mono text-xs text-slate-700 bg-[#fbf8ef] border border-[#e6dcc0] px-3 py-1.5 rounded tabular-nums shrink-0 self-start sm:self-center">
                      {ev.date || 'TBA'}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-600">No upcoming events have been published for the current cycle yet.</p>
          )}
        </div>
      </section>
    );
  }

  // ==================== LEARNING & TEACHING ====================
  if (page === 'learning-teaching') {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Learning & Teaching" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Pedagogy &amp; Delivery</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Learning &amp; Teaching</h1>
          <p className="mt-2 text-sm text-slate-600 max-w-2xl">
            How Global Graduate Institute delivers structured online full-time, part-time, and blended executive postgraduate study through its integrated digital learning platform.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[
            { icon: <BookOpen className="w-5 h-5" />, title: 'Structured Weekly Lessons', desc: 'Enrolled students access organised weekly modules, course announcements, and curated learning materials through the GGI Learning Management System.' },
            { icon: <GraduationCap className="w-5 h-5" />, title: 'Assignments & Timed Assessments', desc: 'Coursework submissions and monitored timed examinations support rigorous evaluation under clear academic integrity rules.' },
            { icon: <Users className="w-5 h-5" />, title: 'Dissertation & Research Supervision', desc: 'Students undertaking research components submit milestone drafts and receive structured academic feedback from assigned supervisors.' },
            { icon: <ShieldCheck className="w-5 h-5" />, title: 'Verified Assessment Approval', desc: 'Submitted marks are reviewed and independently approved before release to students and recording on official transcripts.' },
          ].map((card) => (
            <div key={card.title} className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <div className="inline-flex p-2.5 rounded-md bg-[#fbf8ef] border border-[#e6dcc0] text-[#0b1f4b]">{card.icon}</div>
              <h2 className="text-xl font-bold text-[#0b1f4b]">{card.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{card.desc}</p>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#0b1f4b]">Explore Our Postgraduate Programmes</h2>
            <p className="text-xs text-slate-600 mt-1">Review duration, study mode, curriculum modules, and tuition for each pathway.</p>
          </div>
          <a href="/programmes" onClick={navLink('programmes')} className="px-5 py-2.5 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-center">
            View Programmes
          </a>
        </div>
      </section>
    );
  }

  // ==================== STUDENT SERVICES ====================
  if (page === 'student-services') {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Student Services" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Student Support</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Student Services</h1>
          <p className="mt-2 text-sm text-slate-600 max-w-2xl">
            Enrolled students manage academic administration, document requests, finance records, and support enquiries directly inside the GGI Student Portal.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { title: 'Academic Administration', desc: 'Online semester course registration, approved results viewing, credit tracking, and academic calendar notices.' },
            { title: 'Official Documents & Verification', desc: 'Submit official transcript requests, download issued certificates and transcripts, and share QR verification codes with employers or institutions.' },
            { title: 'Finance & Support Desk', desc: 'Track tuition invoices and verified payment receipts, raise support tickets inside the portal, or contact the registry directly by email.' },
          ].map((box) => (
            <div key={box.title} className="bg-white border border-slate-200 rounded-lg p-6 space-y-2">
              <h2 className="text-lg font-bold text-[#0b1f4b]">{box.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{box.desc}</p>
            </div>
          ))}
        </div>

        <div className="bg-[#0b1f4b] text-white rounded-lg p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-white">Need Assistance from the Registry?</h2>
            <p className="text-xs text-slate-300">
              Email our official support desk at{' '}
              <a href={`mailto:${officialEmail}`} className="text-[#e7cf82] hover:underline break-all">{officialEmail}</a>.
            </p>
          </div>
          <a href="/contact" onClick={navLink('contact')} className="px-5 py-2.5 rounded bg-[#c9a227] hover:bg-[#b5901f] text-[#0b1f4b] text-xs font-semibold whitespace-nowrap self-start sm:self-center">
            Contact Registry
          </a>
        </div>
      </section>
    );
  }

  // ==================== LIBRARY & LEARNING RESOURCES ====================
  if (page === 'library-resources') {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Library & Learning Resources" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Digital Scholarship</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Library &amp; Learning Resources</h1>
          <p className="mt-2 text-sm text-slate-600 max-w-2xl">
            How Global Graduate Institute organises digital course readings, structured lecture materials, and research submission resources for enrolled postgraduate students.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 flex items-start gap-4">
          <Library className="w-7 h-7 text-[#2447a8] shrink-0 mt-1" />
          <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
            <h2 className="text-2xl font-bold text-[#0b1f4b]">Integrated Digital Course Materials</h2>
            <p>
              Enrolled students access module-specific reading guides, downloadable lesson documents, assignment briefs, and research milestone resources inside the authenticated GGI Learning Management System.
            </p>
            <p className="text-slate-600">
              All digital materials are restricted to registered students and faculty in accordance with academic publishing and institutional access controls. GGI publishes only verified internal course resources and does not claim third-party commercial library subscriptions unless formally announced.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-2">
            <h2 className="text-lg font-bold text-[#0b1f4b]">Course Repository</h2>
            <p className="text-slate-600 leading-relaxed">Weekly lecture notes, syllabus outlines, and structured assessment guidance grouped by registered module.</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-2">
            <h2 className="text-lg font-bold text-[#0b1f4b]">Research &amp; Dissertation Support</h2>
            <p className="text-slate-600 leading-relaxed">Document upload workflows for research proposals, milestone drafts, ethics reviews, and supervisor feedback archives.</p>
          </div>
        </div>
      </section>
    );
  }

  // ==================== FAQ ====================
  if (page === 'faq') {
    const institutionalFaqs = [
      {
        _id: 'inst-contact',
        title: 'How do I contact Global Graduate Institute (GGI)?',
        body: `Reach the Admissions Office and Academic Registry by email at ${officialEmail} or through the online enquiry form on our Contact page.`,
      },
      {
        _id: 'inst-study',
        title: 'Are GGI postgraduate programmes delivered online?',
        body: 'Yes. Programmes are delivered in online full-time, online part-time, and blended executive modes via the integrated GGI Learning Management System. Check each programme page for its published delivery mode.',
      },
      {
        _id: 'inst-verify',
        title: 'How can employers verify a GGI certificate or transcript?',
        body: 'Every official certificate and academic transcript carries a unique verification code and QR code. Visit the Public Document Verification page and enter the code to confirm whether the record is valid or revoked.',
      },
      {
        _id: 'inst-scholarships',
        title: 'Does Global Graduate Institute offer scholarships or free tuition?',
        body: `GGI does not currently advertise automatic scholarships or free tuition on the public catalogue. Contact ${officialEmail} for current guidance on payment plans or sponsorship documentation.`,
      },
    ];
    const combined = [...faqItems, ...institutionalFaqs];
    return (
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <Breadcrumb current="Frequently Asked Questions" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Prospective Student Help</p>
          <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Frequently Asked Questions</h1>
          <p className="mt-2 text-sm text-slate-600">
            Clear answers about admissions, programmes, tuition fees, online delivery, and credential verification at Global Graduate Institute (GGI).
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg px-6 divide-y divide-slate-200">
          {combined.map((f) => {
            const open = openFaq === f._id;
            return (
              <div key={f._id} className="py-4">
                <button
                  type="button"
                  onClick={() => setOpenFaq(open ? null : f._id)}
                  aria-expanded={open}
                  className="w-full flex items-center justify-between text-left text-base font-semibold text-[#0b1f4b] gap-4"
                >
                  <span>{f.title}</span>
                  <span className="text-slate-500 text-xl leading-none shrink-0">{open ? '−' : '+'}</span>
                </button>
                {open && <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{f.body || f.summary}</p>}
              </div>
            );
          })}
        </div>

        <div className="text-sm text-slate-600">
          Still have a question?{' '}
          <a href="/contact" onClick={navLink('contact')} className="font-semibold text-[#2447a8] hover:underline">
            Send an enquiry to the Admissions Office
          </a>{' '}
          or email{' '}
          <a href={`mailto:${officialEmail}`} className="font-semibold text-[#2447a8] hover:underline break-all">
            {officialEmail}
          </a>.
        </div>
      </section>
    );
  }

  // ==================== ACADEMIC POLICIES & REGULATIONS ====================
  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div>
        <Breadcrumb current="Academic Policies & Regulations" />
        <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Standards &amp; Compliance</p>
        <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Academic Policies &amp; Regulations</h1>
        <p className="mt-2 text-sm text-slate-600 max-w-2xl">
          Core institutional regulations safeguarding academic integrity, fair assessment, privacy, and verifiable award issuance at Global Graduate Institute (GGI).
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[
          { icon: <Scale className="w-5 h-5" />, title: 'Academic Integrity & Examinations', desc: 'Online examinations enforce timed sessions and integrity monitoring. Sharing assessment materials, impersonation, or plagiarism is strictly prohibited and subject to institutional review.' },
          { icon: <ShieldCheck className="w-5 h-5" />, title: 'Separation of Duties in Grading', desc: 'Lecturers submitting assessment scores cannot independently approve final semester results. All grades require review by an authorised independent academic or examination officer.' },
          { icon: <GraduationCap className="w-5 h-5" />, title: 'Graduation Eligibility & Awards', desc: 'Certificates and transcripts are issued only after credit and semester completion requirements are verified and graduation is formally approved.' },
          { icon: <FileCheck2 className="w-5 h-5" />, title: 'Credential Verification & Revocation', desc: 'Every issued award carries a unique QR verification code. If a document is administratively re-issued or invalidated, the public verification registry reflects REVOKED status immediately.' },
        ].map((policy) => (
          <div key={policy.title} className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <div className="inline-flex p-2.5 rounded-md bg-[#fbf8ef] border border-[#e6dcc0] text-[#0b1f4b]">{policy.icon}</div>
            <h2 className="text-xl font-bold text-[#0b1f4b]">{policy.title}</h2>
            <p className="text-sm text-slate-600 leading-relaxed">{policy.desc}</p>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap gap-6 text-sm">
        <a href="/privacy" onClick={navLink('privacy')} className="font-semibold text-[#2447a8] hover:underline">Privacy Policy &rarr;</a>
        <a href="/terms" onClick={navLink('terms')} className="font-semibold text-[#2447a8] hover:underline">Terms &amp; Conditions &rarr;</a>
        <a href="/verify" onClick={navLink('verify')} className="font-semibold text-[#2447a8] hover:underline">Public Document Verification &rarr;</a>
      </div>
    </section>
  );
}
