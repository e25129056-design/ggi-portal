import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Calendar, CheckCircle2, Clock, GraduationCap, ShieldCheck } from 'lucide-react';
import { formatMoney, resolveAssetUrl } from '../lib/api';
import {
  buildProgrammeFaqs,
  buildProgrammeObjectives,
  buildProgrammeOutcomes,
  programmeSlug,
  PublicProgramme,
  PublicSchool,
} from '../lib/programmes';
import type { PublicPage } from '../pages/PublicSite';

export function ProgrammeDetailPage({
  programme,
  loading = false,
  error = false,
  onRetry,
  allProgrammes,
  schools,
  officialEmail,
  applicationFee,
  currency,
  onNavigate,
}: {
  programme?: PublicProgramme;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  allProgrammes: PublicProgramme[];
  schools: PublicSchool[];
  officialEmail: string;
  applicationFee: number;
  currency: string;
  onNavigate: (p: PublicPage, codeOrSlug?: string) => void;
}) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const navLink = (p: PublicPage, codeOrSlug?: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    onNavigate(p, codeOrSlug);
  };

  const school = programme
    ? schools.find((s) => String(s._id) === String(programme.school))
    : undefined;
  const schoolName = school?.name || 'Academic School';
  const tuitionLabel = programme
    ? typeof programme.tuitionFee === 'number' && programme.tuitionFee > 0
      ? formatMoney(programme.tuitionFee, programme.currency || currency)
      : '[Fee to be confirmed by GGI]'
    : '';
  const applicationFeeLabel = Number(applicationFee || 0) > 0 ? formatMoney(applicationFee, currency) : 'Free';
  const faqs = programme ? buildProgrammeFaqs(programme, officialEmail, applicationFeeLabel, tuitionLabel) : [];

  // Emit Course + FAQPage JSON-LD for this dedicated programme page
  useEffect(() => {
    const id = 'ggi-schema-extras';
    let el = document.getElementById(id) as HTMLScriptElement | null;
    if (!programme) {
      if (el) el.remove();
      return;
    }
    const origin = window.location.origin;
    const slug = programmeSlug(programme);
    const url = `${origin}/programmes/${slug}`;
    const payload = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Course',
          name: programme.name,
          description: programme.description || `${programme.awardLevel || 'Postgraduate'} programme at Global Graduate Institute.`,
          url,
          courseCode: programme.code || undefined,
          educationalCredentialAwarded: programme.awardLevel || undefined,
          provider: {
            '@type': 'EducationalOrganization',
            name: 'Global Graduate Institute',
            alternateName: 'GGI',
            sameAs: origin,
            email: officialEmail,
          },
          hasCourseInstance: {
            '@type': 'CourseInstance',
            courseMode: programme.studyMode || 'Online',
            courseWorkload: programme.duration || undefined,
          },
          offers:
            typeof programme.tuitionFee === 'number'
              ? {
                  '@type': 'Offer',
                  price: String(programme.tuitionFee),
                  priceCurrency: programme.currency || currency || 'USD',
                  category: 'Paid',
                  url,
                }
              : undefined,
        },
        {
          '@type': 'FAQPage',
          mainEntity: faqs.map((f) => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: f.answer,
            },
          })),
        },
      ],
    };
    if (!el) {
      el = document.createElement('script');
      el.type = 'application/ld+json';
      el.id = id;
      document.head.appendChild(el);
    }
    el.textContent = JSON.stringify(payload);
    return () => {
      const existing = document.getElementById(id);
      if (existing) existing.remove();
    };
  }, [programme, officialEmail, currency]);

  if (!programme) {
    if (loading) {
      return (
        <section
          role="status"
          aria-live="polite"
          className="max-w-3xl mx-auto px-4 sm:px-6 py-24 text-center space-y-4"
        >
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-[#0b1f4b]/20 border-t-[#0b1f4b]" />
          <p className="text-sm font-medium text-[#0b1f4b]">Loading programme details…</p>
          <p className="text-xs text-slate-500">Retrieving current curriculum, entry requirements, and tuition from Global Graduate Institute.</p>
        </section>
      );
    }
    if (error) {
      return (
        <section className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c9a227]">Programme Catalogue</p>
          <h1 className="text-3xl font-bold text-[#0b1f4b]">Unable to Load Programme Details</h1>
          <p className="text-sm text-slate-600">
            We could not reach the Global Graduate Institute programme catalogue right now. Please try again in a moment.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="px-5 py-2.5 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-sm font-semibold"
              >
                Try Again
              </button>
            )}
            <a
              href="/programmes"
              onClick={navLink('programmes')}
              className="px-5 py-2.5 rounded border border-slate-300 bg-white text-[#0b1f4b] text-sm font-semibold hover:border-[#0b1f4b]"
            >
              Browse All Programmes
            </a>
          </div>
        </section>
      );
    }
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c9a227]">Programme Catalogue</p>
        <h1 className="text-4xl font-bold text-[#0b1f4b]">Programme Not Found</h1>
        <p className="text-sm text-slate-600">
          The programme page you requested is not available or may have moved. Browse all active postgraduate programmes below.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <a
            href="/programmes"
            onClick={navLink('programmes')}
            className="px-5 py-2.5 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-sm font-semibold"
          >
            Browse All Programmes
          </a>
          <a
            href="/admissions"
            onClick={navLink('admissions')}
            className="px-5 py-2.5 rounded border border-slate-300 bg-white text-[#0b1f4b] text-sm font-semibold hover:border-[#0b1f4b]"
          >
            Admissions Overview
          </a>
        </div>
      </section>
    );
  }

  const objectives = buildProgrammeObjectives(programme, schoolName);
  const outcomes = buildProgrammeOutcomes(programme);
  const curriculum = Array.isArray(programme.curriculum) ? programme.curriculum : [];
  const related = allProgrammes.filter((p) => String(p._id) !== String(programme._id)).slice(0, 3);

  return (
    <article className="bg-[#fbf8ef]">
      {/* Breadcrumb & Header Banner */}
      <section className="bg-[#0b1f4b] text-white border-b-4 border-[#c9a227]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-5">
          <nav aria-label="Breadcrumb" className="text-xs text-slate-300 flex flex-wrap items-center gap-2">
            <a href="/" onClick={navLink('home')} className="hover:text-white hover:underline">Home</a>
            <span aria-hidden="true">/</span>
            <a href="/programmes" onClick={navLink('programmes')} className="hover:text-white hover:underline">Programmes</a>
            <span aria-hidden="true">/</span>
            <span className="text-[#e7cf82]">{programme.name}</span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e7cf82]">
                {programme.awardLevel || 'Postgraduate Programme'} · {schoolName}
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-tight">
                {programme.name}
              </h1>
              <p className="text-base text-slate-200 leading-relaxed max-w-2xl">
                {programme.description}
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <a
                  href="/admissions"
                  onClick={navLink('admissions')}
                  className="px-6 py-3 rounded bg-[#c9a227] hover:bg-[#b5901f] text-[#0b1f4b] text-sm font-semibold transition-colors"
                >
                  Apply Now
                </a>
                <a
                  href="/programmes"
                  onClick={navLink('programmes')}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded border border-white/30 hover:bg-white/10 text-white text-sm font-semibold transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" /> All Programmes
                </a>
              </div>
            </div>
            <div className="lg:col-span-4">
              <div className="rounded-lg overflow-hidden border border-white/15 bg-[#071535] h-56 sm:h-64">
                <img
                  src={resolveAssetUrl(programme.imageUrl) || '/assets/images/programme_business_exec_1797275954838.jpg'}
                  alt={`${programme.name} at Global Graduate Institute`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Key Facts Summary Strip */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-2 lg:grid-cols-4 gap-6 text-sm">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-[#2447a8] shrink-0 mt-0.5" />
            <div>
              <div className="text-xs text-slate-500">Duration</div>
              <div className="font-bold text-[#0b1f4b]">{programme.duration || 'Published in calendar'}</div>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Calendar className="w-5 h-5 text-[#2447a8] shrink-0 mt-0.5" />
            <div>
              <div className="text-xs text-slate-500">Study Mode</div>
              <div className="font-bold text-[#0b1f4b]">{programme.studyMode || 'Online / Blended'}</div>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <GraduationCap className="w-5 h-5 text-[#2447a8] shrink-0 mt-0.5" />
            <div>
              <div className="text-xs text-slate-500">Structure</div>
              <div className="font-bold text-[#0b1f4b] tabular-nums">
                {programme.credits || '—'} Credits · {programme.semesters || '—'} Semesters
              </div>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <BookOpen className="w-5 h-5 text-[#2447a8] shrink-0 mt-0.5" />
            <div>
              <div className="text-xs text-slate-500">Published Tuition</div>
              <div className="font-bold text-[#0b1f4b] tabular-nums">{tuitionLabel}</div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-8 space-y-10">
          {/* Overview */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 sm:p-7 space-y-3">
            <h2 className="text-2xl font-bold text-[#0b1f4b]">Programme Overview</h2>
            <p className="text-sm text-slate-700 leading-relaxed">{programme.description}</p>
            <p className="text-sm text-slate-600 leading-relaxed">
              Offered by the <strong className="text-[#0b1f4b]">{schoolName}</strong> at Global Graduate Institute (GGI), this programme leads to the award of <strong className="text-[#0b1f4b]">{programme.awardLevel || programme.name}</strong> upon successful completion of all required modules and approved assessments.
            </p>
            <p className="text-xs text-slate-500 pt-1">
              <strong className="text-slate-700">Accreditation &amp; Recognition Status:</strong> [To be completed by GGI — publish confirmed accrediting body and programme recognition details when officially approved.]
            </p>
          </section>

          {/* Objectives & Outcomes */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-xl font-bold text-[#0b1f4b]">Programme Objectives</h2>
              <ul className="space-y-2.5 text-sm text-slate-700">
                {objectives.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#c9a227] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-xl font-bold text-[#0b1f4b]">Learning Outcomes</h2>
              <ul className="space-y-2.5 text-sm text-slate-700">
                {outcomes.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#2447a8] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Curriculum & Modules */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 sm:p-7 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 className="text-2xl font-bold text-[#0b1f4b]">Curriculum &amp; Modules</h2>
              {programme.credits && (
                <span className="text-xs font-mono text-slate-600 tabular-nums">
                  Total: {programme.credits} Credits ({programme.semesters || '—'} Semesters)
                </span>
              )}
            </div>
            {curriculum.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border border-slate-200">
                  <thead className="bg-[#fbf8ef] text-slate-700 text-xs uppercase tracking-wider">
                    <tr>
                      <th className="p-3 text-left">Module Code</th>
                      <th className="p-3 text-left">Module Title</th>
                      <th className="p-3 text-right">Semester</th>
                      <th className="p-3 text-right">Credits</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {curriculum.map((m) => (
                      <tr key={m.code}>
                        <td className="p-3 font-mono text-xs text-[#0b1f4b]">{m.code}</td>
                        <td className="p-3 font-medium text-slate-800">{m.title}</td>
                        <td className="p-3 text-right tabular-nums text-slate-600">{m.semesterNumber ?? '—'}</td>
                        <td className="p-3 text-right tabular-nums font-semibold text-[#0b1f4b]">{m.credits ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                Detailed module listings are published through the Academic Registry and student course registration portal upon admission.
              </p>
            )}
          </section>

          {/* Admission Requirements & Assessment Approach */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-xl font-bold text-[#0b1f4b]">Admission Requirements</h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                {programme.admissionRequirements ||
                  'Applicants should hold a recognised bachelor degree or equivalent qualification, submit official academic transcripts, and provide a statement of purpose.'}
              </p>
              <a href="/entry-requirements" onClick={navLink('entry-requirements')} className="inline-block text-xs font-semibold text-[#2447a8] hover:underline">
                View full entry requirements &rarr;
              </a>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#0b1f4b]" />
                <h2 className="text-xl font-bold text-[#0b1f4b]">Assessment Approach</h2>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">
                Assessment combines continuous coursework submissions, timed online examinations within the GGI Learning Management System, and supervised written research where required. All semester results undergo independent approval before official transcript issuance.
              </p>
              <a href="/policies" onClick={navLink('policies')} className="inline-block text-xs font-semibold text-[#2447a8] hover:underline">
                Read academic policies &rarr;
              </a>
            </div>
          </section>

          {/* Frequently Asked Questions */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 sm:p-7 space-y-4">
            <h2 className="text-2xl font-bold text-[#0b1f4b]">Programme Frequently Asked Questions</h2>
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {faqs.map((f, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={f.question} className="py-3">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      aria-expanded={open}
                      className="w-full flex items-center justify-between text-left text-sm font-semibold text-[#0b1f4b] py-1 gap-4"
                    >
                      <span>{f.question}</span>
                      <span className="text-slate-500 text-lg leading-none shrink-0">{open ? '−' : '+'}</span>
                    </button>
                    {open && <p className="mt-2 text-sm text-slate-600 leading-relaxed">{f.answer}</p>}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Sidebar */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h2 className="text-xl font-bold text-[#0b1f4b]">Tuition &amp; Application</h2>
            <dl className="space-y-3 text-sm border-y border-slate-100 py-4">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Total Programme Tuition</dt>
                <dd className="font-bold text-[#0b1f4b] tabular-nums">{tuitionLabel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Application Fee</dt>
                <dd className="font-semibold text-[#0b1f4b] tabular-nums">{applicationFeeLabel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Delivery Mode</dt>
                <dd className="font-medium text-slate-800">{programme.studyMode || 'Online / Blended'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Duration</dt>
                <dd className="font-medium text-slate-800">{programme.duration || 'See calendar'}</dd>
              </div>
            </dl>
            <ol className="text-xs text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
              <li>Create an applicant profile in the GGI Admissions Portal.</li>
              <li>Select this programme, upload academic transcripts, and add a statement of purpose.</li>
              <li>Submit for Admissions review and track status online.</li>
            </ol>
            <a
              href="/admissions"
              onClick={navLink('admissions')}
              className="block w-full text-center px-5 py-3 rounded bg-[#c9a227] hover:bg-[#b5901f] text-[#0b1f4b] text-sm font-semibold transition-colors"
            >
              Start Online Application
            </a>
            <div className="pt-2 space-y-1.5 text-xs">
              <a href="/tuition-fees" onClick={navLink('tuition-fees')} className="block text-[#2447a8] hover:underline">
                Full Tuition &amp; Fees Overview &rarr;
              </a>
              <a href="/scholarships" onClick={navLink('scholarships')} className="block text-[#2447a8] hover:underline">
                Scholarships &amp; Financial Assistance &rarr;
              </a>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-sm">
            <h2 className="text-lg font-bold text-[#0b1f4b]">Admissions Enquiries</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Contact the Global Graduate Institute Admissions Office with questions about entry requirements, modules, or intake dates.
            </p>
            <a href={`mailto:${officialEmail}`} className="block text-xs font-semibold text-[#2447a8] hover:underline break-all">
              {officialEmail}
            </a>
            <a href="/contact" onClick={navLink('contact')} className="inline-block text-xs font-semibold text-[#0b1f4b] hover:underline pt-1">
              Go to Contact Page &rarr;
            </a>
          </div>
        </aside>
      </div>

      {/* Related Programmes */}
      {related.length > 0 && (
        <section className="bg-white border-t border-slate-200 py-12">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
            <h2 className="text-2xl font-bold text-[#0b1f4b]">Other Postgraduate Programmes</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {related.map((p) => {
                const s = programmeSlug(p);
                return (
                  <article key={p._id} className="p-5 rounded-lg border border-slate-200 bg-[#fbf8ef] flex flex-col justify-between gap-4">
                    <div>
                      <div className="text-xs text-slate-500">{p.awardLevel} · {p.duration}</div>
                      <h3 className="mt-1 text-lg font-bold text-[#0b1f4b] leading-snug">{p.name}</h3>
                      <p className="mt-2 text-xs text-slate-600 line-clamp-3">{p.description}</p>
                    </div>
                    <a
                      href={`/programmes/${s}`}
                      onClick={navLink('programme', s)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2447a8] hover:underline"
                    >
                      View Programme <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </article>
  );
}
