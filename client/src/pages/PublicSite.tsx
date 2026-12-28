import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  FileCheck2,
  GraduationCap,
  Mail,
  MapPin,
  Menu,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api, AWARD_LEVELS, downloadAuthenticatedPdf, formatDate, formatMoney, normalizeAcademicEvent, resolveAssetUrl, STUDY_MODES, uploadFile, User } from '../lib/api';
import { GGILogo, Modal, StatusText } from '../components/Shell';
import { findProgrammeBySlug, programmeSlug } from '../lib/programmes';
import { applySeo, buildProgrammeSeo, PUBLIC_PAGE_SEO } from '../lib/seo';
import { InstitutionalPageId, InstitutionalPages } from '../components/InstitutionalPages';
import { ProgrammeDetailPage } from '../components/ProgrammeDetailPage';

export type PublicPage =
  | 'home'
  | 'about'
  | 'vision-mission'
  | 'governance'
  | 'schools'
  | 'programmes'
  | 'programme'
  | 'admissions'
  | 'entry-requirements'
  | 'tuition-fees'
  | 'scholarships'
  | 'academic-calendar'
  | 'learning-teaching'
  | 'student-services'
  | 'library-resources'
  | 'research'
  | 'news'
  | 'faq'
  | 'contact'
  | 'policies'
  | 'privacy'
  | 'terms'
  | 'verify'
  | 'notfound';

const INSTITUTIONAL_PAGE_IDS = new Set<string>([
  'vision-mission',
  'governance',
  'schools',
  'entry-requirements',
  'tuition-fees',
  'scholarships',
  'academic-calendar',
  'learning-teaching',
  'student-services',
  'library-resources',
  'faq',
  'policies',
]);

export function PublicSite({
  page,
  verifyCode,
  programmeSlugParam,
  user,
  onNavigate,
  onOpenAuth,
  onSignOut,
}: {
  page: PublicPage;
  verifyCode?: string;
  programmeSlugParam?: string;
  user: User | null;
  onNavigate: (p: PublicPage, codeOrSlug?: string) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onSignOut: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [overviewLoaded, setOverviewLoaded] = useState(false);
  const [overviewError, setOverviewError] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [selectedProg, setSelectedProg] = useState<any>(null);
  const [progSearch, setProgSearch] = useState('');
  const [progSchool, setProgSchool] = useState('');
  const [progLevel, setProgLevel] = useState('');
  const [progMode, setProgMode] = useState('');
  const [openFaq, setOpenFaq] = useState<string | null>(null);

  // Newsletter & Contact
  const [newsletterMsg, setNewsletterMsg] = useState('');
  const [contactMsg, setContactMsg] = useState('');
  const [contactErr, setContactErr] = useState('');

  // Verify
  const [vInput, setVInput] = useState(verifyCode || '');
  const [vResult, setVResult] = useState<any>(null);
  const [vErr, setVErr] = useState('');

  // Applicant portal state (when signed in as Applicant on Admissions/Apply)
  const [myApps, setMyApps] = useState<any[]>([]);
  const [appDocs, setAppDocs] = useState<{ name: string; url: string }[]>([]);
  const [appMsg, setAppMsg] = useState('');
  const [appErr, setAppErr] = useState('');

  const loadOverview = () => {
    setOverviewLoaded(false);
    setOverviewError(false);
    api('/public/overview')
      .then((res) => {
        setData(res);
        setOverviewError(false);
      })
      .catch(() => {
        setOverviewError(true);
      })
      .finally(() => setOverviewLoaded(true));
  };

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    if (verifyCode) {
      setVInput(verifyCode);
      setVErr('');
      setVResult(null);
      api(`/verify/${encodeURIComponent(verifyCode)}`)
        .then(setVResult)
        .catch((e) => setVErr(e.message));
    }
  }, [verifyCode]);

  const loadApplicantApps = () => {
    if (user && user.role === 'Applicant') {
      api<any[]>('/applicant/applications').then(setMyApps).catch(() => {});
    }
  };
  useEffect(loadApplicantApps, [user]);

  const inst = data?.institutional ?? {
    name: 'Global Graduate Institute',
    shortName: 'GGI',
    motto: 'Knowledge, Leadership and Excellence',
    contactEmail: 'globalgraduationinstitute@gmail.com',
    supportEmail: 'globalgraduationinstitute@gmail.com',
    address: 'Academic Senate House, Global Online Campus',
    applicationFee: 0,
    currency: 'USD',
  };
  const officialEmail = inst.contactEmail && !String(inst.contactEmail).includes('ggi.edu.example')
    ? inst.contactEmail
    : 'globalgraduationinstitute@gmail.com';
  const schools: any[] = data?.schools ?? [];
  const programmes: any[] = data?.programmes ?? [];
  const cms: any[] = data?.cms ?? [];

  const aboutItems = cms.filter((c) => c.section === 'about');
  const researchItems = cms.filter((c) => c.section === 'research');
  const newsItems = cms.filter((c) => c.section === 'news');
  const faqItems = cms.filter((c) => c.section === 'faq');

  const activeProgramme = page === 'programme' ? findProgrammeBySlug(programmes, programmeSlugParam) : undefined;

  // Refine SEO tags and BreadcrumbList when viewing an individual programme detail page, and prevent soft-404 indexing
  useEffect(() => {
    if (page !== 'programme') return;
    if (activeProgramme) {
      const slug = programmeSlug(activeProgramme);
      applySeo(
        buildProgrammeSeo(
          activeProgramme.name,
          slug,
          activeProgramme.awardLevel,
          activeProgramme.duration,
          activeProgramme.description
        )
      );
    } else if (overviewLoaded && !overviewError) {
      applySeo({
        ...PUBLIC_PAGE_SEO.notfound,
        title: 'Programme Not Found | Global Graduate Institute (GGI)',
        path: location.pathname,
      });
    }
  }, [page, activeProgramme, overviewLoaded, overviewError, programmeSlugParam]);

  useEffect(() => {
    if (page === 'programme') return; // Handled directly inside ProgrammeDetailPage
    const id = 'ggi-schema-extras';
    let el = document.getElementById(id) as HTMLScriptElement | null;
    let payload: Record<string, any> | null = null;
    if (page === 'programmes' && programmes.length > 0) {
      payload = {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Global Graduate Institute Postgraduate Programmes',
        itemListElement: programmes.map((p, idx) => {
          const s = programmeSlug(p);
          return {
            '@type': 'ListItem',
            position: idx + 1,
            url: `${window.location.origin}/programmes/${s}`,
            item: {
              '@type': 'Course',
              name: p.name,
              url: `${window.location.origin}/programmes/${s}`,
              description: p.description || `${p.awardLevel} programme at Global Graduate Institute.`,
              provider: {
                '@type': 'EducationalOrganization',
                name: 'Global Graduate Institute',
                sameAs: window.location.origin,
              },
            },
          };
        }),
      };
    } else if ((page === 'home' || page === 'admissions' || page === 'faq') && faqItems.length > 0) {
      payload = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: faqItems.map((f) => ({
          '@type': 'Question',
          name: f.title,
          acceptedAnswer: {
            '@type': 'Answer',
            text: f.body || f.summary || '',
          },
        })),
      };
    }
    if (payload) {
      if (!el) {
        el = document.createElement('script');
        el.type = 'application/ld+json';
        el.id = id;
        document.head.appendChild(el);
      }
      el.textContent = JSON.stringify(payload);
    } else if (el) {
      el.remove();
    }
    return () => {
      const existing = document.getElementById(id);
      if (existing && (page === 'verify' || page === 'notfound')) existing.remove();
    };
  }, [page, programmes, faqItems.length]);
  const testimonials = cms.filter((c) => c.section === 'testimonial');

  const navLink = (p: PublicPage, codeOrSlug?: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    onNavigate(p, codeOrSlug);
  };

  const schoolName = (sid: string) => schools.find((s) => String(s._id) === String(sid))?.name || 'Academic School';

  const filteredProgrammes = programmes.filter((p) => {
    if (progSchool && String(p.school) !== progSchool) return false;
    if (progLevel && p.awardLevel !== progLevel) return false;
    if (progMode && p.studyMode !== progMode) return false;
    if (progSearch) {
      const q = progSearch.toLowerCase();
      return p.name.toLowerCase().includes(q) || (p.code || '').toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q);
    }
    return true;
  });

  async function handleNewsletter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNewsletterMsg('');
    const form = e.currentTarget;
    const email = String(new FormData(form).get('email') || '');
    try {
      const r: any = await api('/public/newsletter', { email });
      form.reset();
      setNewsletterMsg(r.message || 'Subscribed.');
    } catch (err) {
      setNewsletterMsg((err as Error).message);
    }
  }

  async function handleContact(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setContactErr('');
    setContactMsg('');
    const form = e.currentTarget;
    try {
      const r: any = await api('/public/contact', Object.fromEntries(new FormData(form)));
      form.reset();
      setContactMsg(r.message || 'Message received.');
    } catch (err) {
      setContactErr((err as Error).message);
    }
  }

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    setVErr('');
    setVResult(null);
    if (!vInput.trim()) return;
    try {
      const r = await api(`/verify/${encodeURIComponent(vInput.trim())}`);
      setVResult(r);
    } catch (err) {
      setVErr((err as Error).message);
    }
  }

  async function handleUploadAppDoc(file: File) {
    setAppErr('');
    try {
      const up = await uploadFile(file);
      setAppDocs((prev) => [...prev, { name: up.originalName, url: up.url }]);
    } catch (err) {
      setAppErr((err as Error).message);
    }
  }

  async function handleSubmitApplication(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAppErr('');
    setAppMsg('');
    const form = e.currentTarget;
    const raw = Object.fromEntries(new FormData(form));
    try {
      await api('/applicant/applications', { ...raw, documents: appDocs });
      form.reset();
      setAppDocs([]);
      setAppMsg('Application submitted successfully. Track its progress below.');
      loadApplicantApps();
    } catch (err) {
      setAppErr((err as Error).message);
    }
  }

  const navLinks: { id: PublicPage; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'about', label: 'About GGI' },
    { id: 'programmes', label: 'Programmes' },
    { id: 'admissions', label: 'Admissions' },
    { id: 'research', label: 'Research' },
    { id: 'news', label: 'News' },
    { id: 'contact', label: 'Contact' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#fbf8ef] text-[#252a33]">
      {/* Top Bar (Clean 3-Zone Contract) */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="/"
            onClick={navLink('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <GGILogo size={34} />
            <span className="font-serif text-xl font-bold text-[#0b1f4b] tracking-tight whitespace-nowrap">
              Global Graduate Institute
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600" aria-label="Main navigation">
            {navLinks.map((l) => (
              <a
                key={l.id}
                href={l.id === 'home' ? '/' : `/${l.id}`}
                onClick={navLink(l.id)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                  page === l.id || (l.id === 'programmes' && page === 'programme')
                    ? 'border-[#c9a227] text-[#0b1f4b] font-semibold'
                    : 'border-transparent hover:text-[#0b1f4b]'
                }`}
              >
                {l.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('admissions')}
              className="hidden sm:inline-flex items-center px-4 py-2 rounded bg-[#c9a227] hover:bg-[#b5901f] text-[#0b1f4b] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Apply Now
            </button>
            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                className="px-4 py-2 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                Sign Out ({user.role})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-4 py-2 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                Student Login
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              aria-label="Toggle mobile menu"
              className="lg:hidden p-2 rounded text-slate-700 hover:bg-slate-100"
            >
              {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenu && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {navLinks.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => {
                  onNavigate(l.id);
                  setMobileMenu(false);
                }}
                className={`block w-full text-left px-3 py-2 rounded text-sm ${
                  page === l.id ? 'bg-[#fbf8ef] text-[#0b1f4b] font-semibold' : 'text-slate-700'
                }`}
              >
                {l.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                onNavigate('verify');
                setMobileMenu(false);
              }}
              className="block w-full text-left px-3 py-2 rounded text-sm text-slate-700"
            >
              Verify Document
            </button>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* ==================== HOME PAGE ==================== */}
        {page === 'home' && (
          <>
            {/* Hero */}
            <section className="relative bg-[#0b1f4b] text-white overflow-hidden">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#e7cf82]">
                    {inst.motto}
                  </p>
                  <h1 className="mt-3 text-4xl sm:text-5xl font-bold text-white leading-[1.12]">
                    Global Graduate Institute (GGI): Online Master&apos;s Programmes
                  </h1>
                  <p className="mt-5 text-base sm:text-lg text-slate-200 leading-relaxed max-w-xl">
                    Global Graduate Institute (GGI) offers four structured online and blended Master&apos;s programmes in Business, Computing &amp; Data Analytics, Educational Leadership, and Public Policy—supported by transparent admissions and verifiable academic records.
                  </p>
                  <div className="mt-8 flex flex-wrap gap-3">
                    <a
                      href="/admissions"
                      onClick={navLink('admissions')}
                      className="px-6 py-3 rounded bg-[#c9a227] hover:bg-[#b5901f] text-[#0b1f4b] text-sm font-semibold whitespace-nowrap transition-colors"
                    >
                      Apply Now
                    </a>
                    <a
                      href="/programmes"
                      onClick={navLink('programmes')}
                      className="px-6 py-3 rounded border border-white/30 hover:bg-white/10 text-white text-sm font-semibold whitespace-nowrap transition-colors"
                    >
                      Explore Programmes
                    </a>
                  </div>
                </div>
                <div className="lg:col-span-6">
                  <div className="h-72 sm:h-96 lg:h-full min-h-[340px] rounded-lg overflow-hidden border border-white/15 bg-[#071535] relative">
                    <img
                      src="/assets/images/hero_campus_graduates_1797275953593.jpg"
                      alt="Postgraduate scholars at Global Graduate Institute (GGI)"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Institutional Highlights Strip */}
            <section className="bg-white border-b border-slate-200">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {[
                  { icon: <GraduationCap className="w-5 h-5" />, title: 'Four Master’s Pathways', desc: `${programmes.length || 4} active postgraduate programmes across ${schools.length || 4} academic schools` },
                  { icon: <BookOpen className="w-5 h-5" />, title: 'Structured LMS', desc: 'Weekly seminars, digital readings, timed assessments, and research supervision' },
                  { icon: <ShieldCheck className="w-5 h-5" />, title: 'Academic Integrity', desc: 'Multi-stage grade approval and tamper-evident QR document verification' },
                  { icon: <Calendar className="w-5 h-5" />, title: 'Flexible Delivery', desc: 'Online full-time, online part-time, and blended executive study modes' },
                ].map((h) => (
                  <div key={h.title} className="flex items-start gap-3.5">
                    <div className="p-2.5 rounded-md bg-[#fbf8ef] border border-[#e6dcc0] text-[#0b1f4b] shrink-0">{h.icon}</div>
                    <div>
                      <h2 className="text-base font-bold text-[#0b1f4b]">{h.title}</h2>
                      <p className="mt-1 text-xs text-slate-600 leading-relaxed">{h.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* About GGI Introduction & Internal Discovery */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-4">
              <div className="bg-white border border-slate-200 rounded-lg p-7 sm:p-9 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-8 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">About Global Graduate Institute (GGI)</p>
                  <h2 className="text-3xl font-bold text-[#0b1f4b]">Online Postgraduate Study Built on Academic Integrity</h2>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    Global Graduate Institute (GGI) is dedicated to structured, online postgraduate education for working professionals and aspiring scholars. Through an integrated Learning Management System, GGI coordinates course registration, weekly module instruction, monitored assessments, dissertation milestones, and transparent tuition billing in one institutional platform.
                  </p>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Prospective applicants can review all four current master’s programmes, inspect published curriculum modules and entry requirements, submit supporting transcripts online, and track admission decisions directly through the Admissions Portal.
                  </p>
                </div>
                <div className="lg:col-span-4 space-y-2.5 text-sm border-t lg:border-t-0 lg:border-l border-slate-200 pt-5 lg:pt-0 lg:pl-7">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">Quick Institutional Links</h3>
                  <a href="/about" onClick={navLink('about')} className="block font-semibold text-[#2447a8] hover:underline">About GGI &amp; Governance &rarr;</a>
                  <a href="/schools" onClick={navLink('schools')} className="block font-semibold text-[#2447a8] hover:underline">Schools &amp; Faculties &rarr;</a>
                  <a href="/admissions" onClick={navLink('admissions')} className="block font-semibold text-[#2447a8] hover:underline">Admissions &amp; Online Application &rarr;</a>
                  <a href="/entry-requirements" onClick={navLink('entry-requirements')} className="block font-semibold text-[#2447a8] hover:underline">Entry Requirements &rarr;</a>
                  <a href="/tuition-fees" onClick={navLink('tuition-fees')} className="block font-semibold text-[#2447a8] hover:underline">Tuition &amp; Fees &rarr;</a>
                </div>
              </div>
            </section>

            {/* Featured Postgraduate Programmes */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Current Master’s Pathways</p>
                  <h2 className="mt-1 text-3xl font-bold text-[#0b1f4b]">GGI Postgraduate Programmes</h2>
                  <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
                    Explore programme overviews, curriculum modules, study modes, entry criteria, and published tuition for each of the four current programmes at Global Graduate Institute (GGI).
                  </p>
                </div>
                <a
                  href="/programmes"
                  onClick={navLink('programmes')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2447a8] hover:underline whitespace-nowrap shrink-0"
                >
                  View all programmes <ArrowRight className="w-4 h-4" />
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {programmes.length > 0 ? (
                  programmes.slice(0, 4).map((p) => {
                    const slug = programmeSlug(p);
                    return (
                      <article key={p._id} className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                        <div className="h-44 bg-[#0b1f4b] overflow-hidden">
                          <img
                            src={resolveAssetUrl(p.imageUrl) || '/assets/images/programme_business_exec_1797275954838.jpg'}
                            alt={`${p.name} at Global Graduate Institute (GGI)`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-5 flex-1 flex flex-col">
                          <div className="text-xs text-slate-500">
                            {p.awardLevel} · {p.duration} · {p.studyMode}
                          </div>
                          <h3 className="mt-1.5 text-lg font-bold text-[#0b1f4b] leading-snug">
                            <a href={`/programmes/${slug}`} onClick={navLink('programme', slug)} className="hover:underline">
                              {p.name}
                            </a>
                          </h3>
                          <p className="mt-2 text-xs text-slate-600 line-clamp-3 flex-1">{p.description}</p>
                          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                            <span className="font-mono text-[#0b1f4b] font-semibold tabular-nums">{p.credits} Credits</span>
                            <a
                              href={`/programmes/${slug}`}
                              onClick={navLink('programme', slug)}
                              className="font-semibold text-[#2447a8] hover:underline"
                            >
                              View Programme &rarr;
                            </a>
                          </div>
                        </div>
                      </article>
                    );
                  })
                ) : (
                  [
                    {
                      slug: 'master-of-business-administration-global-executive',
                      name: 'Master of Business Administration (Global Executive)',
                      meta: 'Master of Business Administration · 24 Months · Blended Executive',
                    },
                    {
                      slug: 'master-of-science-in-computer-science-and-data-analytics',
                      name: 'Master of Science in Computer Science & Data Analytics',
                      meta: 'Master of Science · 24 Months · Online Full-Time',
                    },
                    {
                      slug: 'master-of-education-in-educational-leadership',
                      name: 'Master of Education in Educational Leadership',
                      meta: 'Master of Education · 18 Months · Online Part-Time',
                    },
                    {
                      slug: 'master-of-arts-in-public-policy-and-governance',
                      name: 'Master of Arts in Public Policy & Governance',
                      meta: 'Master of Arts · 18 Months · Online Full-Time',
                    },
                  ].map((item) => (
                    <article key={item.slug} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
                      <div>
                        <div className="text-xs text-slate-500">{item.meta}</div>
                        <h3 className="mt-1.5 text-lg font-bold text-[#0b1f4b] leading-snug">
                          <a href={`/programmes/${item.slug}`} onClick={navLink('programme', item.slug)} className="hover:underline">
                            {item.name}
                          </a>
                        </h3>
                      </div>
                      <a
                        href={`/programmes/${item.slug}`}
                        onClick={navLink('programme', item.slug)}
                        className="text-xs font-semibold text-[#2447a8] hover:underline"
                      >
                        View Programme &rarr;
                      </a>
                    </article>
                  ))
                )}
              </div>

              <div className="mt-6 bg-white border border-slate-200 rounded-lg px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
                <span>
                  <strong className="text-[#0b1f4b]">Admissions overview:</strong> Entry generally requires a recognised bachelor’s degree (or equivalent qualification for executive tracks), official transcripts, and a statement of purpose. Application fee: <span className="font-semibold text-[#0b1f4b]">{Number(inst.applicationFee || 0) > 0 ? formatMoney(inst.applicationFee, inst.currency) : 'Free'}</span>.
                </span>
                <div className="flex flex-wrap gap-4 shrink-0">
                  <a href="/entry-requirements" onClick={navLink('entry-requirements')} className="font-semibold text-[#2447a8] hover:underline">
                    Entry Requirements &rarr;
                  </a>
                  <a href="/admissions" onClick={navLink('admissions')} className="font-semibold text-[#2447a8] hover:underline">
                    Start Application &rarr;
                  </a>
                </div>
              </div>
            </section>

            {/* Academic Faculties & Schools + Why Choose GGI */}
            <section className="bg-white border-y border-slate-200 py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10">
                <div className="lg:col-span-7">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Faculties &amp; Schools</p>
                  <h2 className="mt-1 text-3xl font-bold text-[#0b1f4b]">Academic Schools</h2>
                  <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {schools.map((s, idx) => (
                      <div key={s._id} className="p-5 rounded-lg border border-slate-200 bg-[#fbf8ef]">
                        <div className="text-xs font-mono text-slate-500">
                          0{idx + 1}. {s.code || 'SCHOOL'}
                        </div>
                        <h3 className="mt-1 text-base font-bold text-[#0b1f4b]">{s.name}</h3>
                        <p className="mt-2 text-xs text-slate-600 leading-relaxed">{s.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="lg:col-span-5 flex flex-col justify-between bg-[#0b1f4b] text-white rounded-lg p-7">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#e7cf82]">Why Choose GGI</p>
                    <h2 className="mt-2 text-2xl font-bold text-white">Built for Postgraduate Rigour</h2>
                    <ul className="mt-5 space-y-3 text-sm text-slate-200">
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#c9a227] shrink-0 mt-0.5" />
                        <span>Direct supervision on dissertations, milestones, and applied research.</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#c9a227] shrink-0 mt-0.5" />
                        <span>Transparent GPA rules, examination audit trails, and independent results approval.</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#c9a227] shrink-0 mt-0.5" />
                        <span>Instant public verification of transcripts and certificates via QR registry.</span>
                      </li>
                    </ul>
                  </div>
                  <div className="mt-8 pt-5 border-t border-white/15 flex items-center justify-between gap-3">
                    <a
                      href="/verify"
                      onClick={navLink('verify')}
                      className="text-xs font-semibold text-[#e7cf82] hover:underline"
                    >
                      Verify an Issued Document &rarr;
                    </a>
                    <a
                      href="/about"
                      onClick={navLink('about')}
                      className="px-4 py-2 rounded bg-white/10 hover:bg-white/20 text-xs font-semibold text-white"
                    >
                      About GGI
                    </a>
                  </div>
                </div>
              </div>
            </section>

            {/* Research & Admissions Split */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                <img
                  src="/assets/images/research_innovation_hall_1797275954906.jpg"
                  alt="GGI Research Library"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-52 w-full object-cover"
                />
                <div className="p-6 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Research &amp; Innovation</p>
                    <h2 className="mt-1 text-2xl font-bold text-[#0b1f4b]">Scholarly Inquiry &amp; Supervision</h2>
                    <p className="mt-2 text-sm text-slate-600">
                      Master’s dissertations and doctoral research tracks are supported by milestone tracking, supervisor feedback, and structured ethics reviews.
                    </p>
                  </div>
                  <a
                    href="/research"
                    onClick={navLink('research')}
                    className="mt-5 self-start text-sm font-semibold text-[#2447a8] hover:underline"
                  >
                    Explore Research Clusters &rarr;
                  </a>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">News &amp; Announcements</p>
                  <h2 className="mt-1 text-2xl font-bold text-[#0b1f4b]">Latest Institutional Updates</h2>
                  <div className="mt-4 divide-y divide-slate-100">
                    {newsItems.slice(0, 3).map((n) => (
                      <div key={n._id} className="py-3">
                        <div className="text-xs text-slate-500">
                          {n.category || 'Announcement'} · <span className="tabular-nums">{formatDate(n.date || n.createdAt)}</span>
                        </div>
                        <h3 className="text-base font-bold text-[#0b1f4b] mt-0.5">{n.title}</h3>
                        <p className="text-xs text-slate-600 mt-1">{n.summary}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <a
                  href="/news"
                  onClick={navLink('news')}
                  className="mt-4 self-start text-sm font-semibold text-[#2447a8] hover:underline"
                >
                  View All News &amp; Calendar &rarr;
                </a>
              </div>
            </section>

            {/* Verified CMS Testimonials (only if published by Admin) */}
            {testimonials.length > 0 && (
              <section className="bg-white border-t border-slate-200 py-14">
                <div className="max-w-7xl mx-auto px-4 sm:px-6">
                  <h2 className="text-2xl font-bold text-[#0b1f4b] mb-6">Scholars &amp; Alumni Perspectives</h2>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {testimonials.map((t) => (
                      <blockquote key={t._id} className="p-5 rounded-lg border border-slate-200 bg-[#fbf8ef]">
                        <p className="text-sm text-slate-700 leading-relaxed">“{t.body}”</p>
                        <footer className="mt-3 text-xs font-semibold text-[#0b1f4b]">
                          {t.author || t.title} {t.category ? `· ${t.category}` : ''}
                        </footer>
                      </blockquote>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* FAQ + Newsletter */}
            <section className="bg-white border-t border-slate-200 py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10">
                <div className="lg:col-span-7">
                  <h2 className="text-2xl font-bold text-[#0b1f4b] mb-4">Frequently Asked Questions</h2>
                  <div className="divide-y divide-slate-200 border-y border-slate-200">
                    {faqItems.map((f) => {
                      const open = openFaq === f._id;
                      return (
                        <div key={f._id} className="py-3">
                          <button
                            type="button"
                            onClick={() => setOpenFaq(open ? null : f._id)}
                            className="w-full flex items-center justify-between text-left text-sm font-semibold text-[#0b1f4b] py-1"
                          >
                            <span>{f.title}</span>
                            <span className="text-slate-500 text-lg leading-none">{open ? '−' : '+'}</span>
                          </button>
                          {open && <p className="mt-2 text-sm text-slate-600 leading-relaxed">{f.body}</p>}
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="lg:col-span-5">
                  <div className="p-6 rounded-lg border border-slate-200 bg-[#fbf8ef]">
                    <h2 className="text-xl font-bold text-[#0b1f4b]">Subscribe to Academic Updates</h2>
                    <p className="mt-1 text-xs text-slate-600">
                      Receive admissions intake dates, research calls, and institutional announcements.
                    </p>
                    <form onSubmit={handleNewsletter} className="mt-4 flex gap-2">
                      <input
                        name="email"
                        type="email"
                        required
                        placeholder="you@example.com"
                        className="flex-1 rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <button className="px-4 py-2 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-xs font-semibold whitespace-nowrap">
                        Subscribe
                      </button>
                    </form>
                    {newsletterMsg && <p className="mt-2 text-xs text-[#0b1f4b] font-medium">{newsletterMsg}</p>}
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ==================== ABOUT GGI ==================== */}
        {page === 'about' && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Institutional Profile</p>
              <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">About Global Graduate Institute</h1>
              <p className="mt-2 text-base text-slate-600 font-serif italic">{inst.motto}</p>
            </div>
            <div className="p-5 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 leading-relaxed space-y-2">
              <p>
                <strong className="text-[#0b1f4b]">Governance &amp; Accreditation Transparency Notice:</strong> {inst.notice}
              </p>
              <p className="text-xs text-slate-600">
                <strong className="text-[#0b1f4b]">Accreditation &amp; Regulatory Recognition:</strong> [To be completed by GGI — enter confirmed accrediting body, licence/charter number, and official verification link before claiming external accreditation.]
              </p>
            </div>
            <div className="space-y-6">
              {aboutItems.map((item) => (
                <article key={item._id} className="bg-white border border-slate-200 rounded-lg p-6">
                  <div className="text-xs font-semibold text-[#2447a8] uppercase tracking-wider">{item.category}</div>
                  <h2 className="mt-1 text-2xl font-bold text-[#0b1f4b]">{item.title}</h2>
                  <p className="mt-2 text-sm font-medium text-slate-700">{item.summary}</p>
                  <p className="mt-3 text-sm text-slate-600 whitespace-pre-line leading-relaxed">{item.body}</p>
                </article>
              ))}
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap gap-6 text-sm">
              <a href="/programmes" onClick={navLink('programmes')} className="font-semibold text-[#2447a8] hover:underline">Postgraduate Programmes &rarr;</a>
              <a href="/admissions" onClick={navLink('admissions')} className="font-semibold text-[#2447a8] hover:underline">Admissions &amp; Apply &rarr;</a>
              <a href="/vision-mission" onClick={navLink('vision-mission')} className="font-semibold text-[#2447a8] hover:underline">Vision &amp; Mission &rarr;</a>
              <a href="/governance" onClick={navLink('governance')} className="font-semibold text-[#2447a8] hover:underline">Leadership &amp; Governance &rarr;</a>
              <a href="/schools" onClick={navLink('schools')} className="font-semibold text-[#2447a8] hover:underline">Schools &amp; Faculties &rarr;</a>
              <a href="/policies" onClick={navLink('policies')} className="font-semibold text-[#2447a8] hover:underline">Academic Policies &rarr;</a>
            </div>
          </section>
        )}

        {/* ==================== INSTITUTIONAL SUB-PAGES ==================== */}
        {INSTITUTIONAL_PAGE_IDS.has(page) && (
          <InstitutionalPages
            page={page as InstitutionalPageId}
            inst={inst}
            officialEmail={officialEmail}
            schools={schools}
            programmes={programmes}
            aboutItems={aboutItems}
            faqItems={faqItems}
            activeYear={data?.activeYear}
            activeSem={data?.activeSem}
            onNavigate={onNavigate}
          />
        )}

        {/* ==================== DEDICATED PROGRAMME DETAIL PAGE ==================== */}
        {page === 'programme' && (
          <ProgrammeDetailPage
            programme={activeProgramme}
            loading={!overviewLoaded}
            error={overviewError}
            onRetry={loadOverview}
            allProgrammes={programmes}
            schools={schools}
            officialEmail={officialEmail}
            applicationFee={inst.applicationFee}
            currency={inst.currency}
            onNavigate={onNavigate}
          />
        )}

        {/* ==================== PROGRAMMES DIRECTORY ==================== */}
        {page === 'programmes' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Postgraduate Catalogue</p>
                <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">GGI Master&apos;s Programmes</h1>
                <p className="mt-2 text-sm text-slate-600 max-w-2xl">
                  Browse the four current online and blended Master&apos;s programmes offered by Global Graduate Institute (GGI), with curriculum modules, study modes, entry criteria, and published tuition.
                </p>
                <div className="mt-3 flex flex-wrap gap-4 text-xs">
                  <a href="/admissions" onClick={navLink('admissions')} className="font-semibold text-[#2447a8] hover:underline">Admissions &amp; Apply &rarr;</a>
                  <a href="/entry-requirements" onClick={navLink('entry-requirements')} className="font-semibold text-[#2447a8] hover:underline">Entry Requirements &rarr;</a>
                  <a href="/tuition-fees" onClick={navLink('tuition-fees')} className="font-semibold text-[#2447a8] hover:underline">Tuition &amp; Fees &rarr;</a>
                  <a href="/about" onClick={navLink('about')} className="font-semibold text-[#2447a8] hover:underline">About GGI &rarr;</a>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4 mb-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block text-xs font-medium text-slate-600">
                Search Programmes
                <div className="relative mt-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    value={progSearch}
                    onChange={(e) => setProgSearch(e.target.value)}
                    placeholder="Title or code..."
                    className="w-full rounded border border-slate-300 pl-9 pr-3 py-2 text-sm"
                  />
                </div>
              </label>
              <label className="block text-xs font-medium text-slate-600">
                School / Faculty
                <select value={progSchool} onChange={(e) => setProgSchool(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                  <option value="">All Schools</option>
                  {schools.map((s) => (
                    <option key={s._id} value={s._id}>{s.name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Award Level
                <select value={progLevel} onChange={(e) => setProgLevel(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                  <option value="">All Award Levels</option>
                  {AWARD_LEVELS.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Study Mode
                <select value={progMode} onChange={(e) => setProgMode(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                  <option value="">All Study Modes</option>
                  {STUDY_MODES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredProgrammes.map((p) => (
                <article key={p._id} className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-slate-500">
                      {p.awardLevel} · {schoolName(p.school)} · {p.studyMode}
                    </div>
                    <h2 className="mt-1.5 text-2xl font-bold text-[#0b1f4b]">{p.name}</h2>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">{p.description}</p>
                    <dl className="mt-4 grid grid-cols-3 gap-3 py-3 border-y border-slate-100 text-xs">
                      <div>
                        <dt className="text-slate-500">Duration</dt>
                        <dd className="font-semibold text-[#0b1f4b] mt-0.5">{p.duration}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Credits</dt>
                        <dd className="font-semibold text-[#0b1f4b] mt-0.5 tabular-nums">{p.credits} Credits ({p.semesters} Sem)</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Tuition</dt>
                        <dd className="font-semibold text-[#0b1f4b] mt-0.5 tabular-nums">{formatMoney(p.tuitionFee, p.currency)}</dd>
                      </div>
                    </dl>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <a
                      href={`/programmes/${programmeSlug(p)}`}
                      onClick={navLink('programme', programmeSlug(p))}
                      className="text-sm font-semibold text-[#2447a8] hover:underline"
                    >
                      View Full Programme Page &rarr;
                    </a>
                    <a
                      href="/admissions"
                      onClick={navLink('admissions')}
                      className="px-4 py-2 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-xs font-semibold"
                    >
                      Apply Now
                    </a>
                  </div>
                </article>
              ))}
              {!filteredProgrammes.length && (
                <div className="md:col-span-2 bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-600">
                  No programmes match your current filters.
                </div>
              )}
            </div>

            <Modal open={Boolean(selectedProg)} title={selectedProg?.name || 'Programme Details'} onClose={() => setSelectedProg(null)}>
              {selectedProg && (
                <div className="space-y-4 text-sm">
                  <div className="text-xs text-slate-500">
                    {selectedProg.awardLevel} · {schoolName(selectedProg.school)} · {selectedProg.studyMode} · {selectedProg.duration}
                  </div>
                  <p className="text-slate-700 leading-relaxed">{selectedProg.description}</p>
                  <div>
                    <h4 className="font-semibold text-[#0b1f4b]">Admission Requirements</h4>
                    <p className="mt-1 text-slate-600">{selectedProg.admissionRequirements || 'Recognised bachelor degree or equivalent.'}</p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-[#0b1f4b]">Tuition &amp; Fees</h4>
                    <p className="mt-1 text-slate-600 tabular-nums">{formatMoney(selectedProg.tuitionFee, selectedProg.currency)} total programme tuition.</p>
                  </div>
                  {Array.isArray(selectedProg.curriculum) && selectedProg.curriculum.length > 0 && (
                    <div>
                      <h4 className="font-semibold text-[#0b1f4b] mb-2">Curriculum Structure</h4>
                      <table className="w-full text-xs border border-slate-200">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr>
                            <th className="p-2 text-left">Code</th>
                            <th className="p-2 text-left">Module Title</th>
                            <th className="p-2 text-right">Sem</th>
                            <th className="p-2 text-right">Credits</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedProg.curriculum.map((m: any) => (
                            <tr key={m.code}>
                              <td className="p-2 font-mono">{m.code}</td>
                              <td className="p-2">{m.title}</td>
                              <td className="p-2 text-right tabular-nums">{m.semesterNumber}</td>
                              <td className="p-2 text-right tabular-nums">{m.credits}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div className="pt-3 border-t border-slate-200 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProg(null);
                        onNavigate('admissions');
                      }}
                      className="px-5 py-2.5 rounded bg-[#c9a227] text-[#0b1f4b] text-xs font-semibold"
                    >
                      Proceed to Admissions
                    </button>
                  </div>
                </div>
              )}
            </Modal>
          </section>
        )}

        {/* ==================== ADMISSIONS & ONLINE APPLICATION ==================== */}
        {page === 'admissions' && (
          <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-10">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Postgraduate Admissions</p>
              <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Admissions &amp; Online Application</h1>
              <p className="mt-2 text-sm text-slate-600 max-w-2xl">
                Create an applicant account at Global Graduate Institute (GGI) to submit your postgraduate application, upload academic transcripts, track admission review decisions, and download your offer letter.
              </p>
              <div className="mt-3 flex flex-wrap gap-4 text-xs">
                <a href="/programmes" onClick={navLink('programmes')} className="font-semibold text-[#2447a8] hover:underline">Explore Postgraduate Programmes &rarr;</a>
                <a href="/entry-requirements" onClick={navLink('entry-requirements')} className="font-semibold text-[#2447a8] hover:underline">Entry Requirements &rarr;</a>
                <a href="/tuition-fees" onClick={navLink('tuition-fees')} className="font-semibold text-[#2447a8] hover:underline">Tuition &amp; Fees &rarr;</a>
                <a href="/about" onClick={navLink('about')} className="font-semibold text-[#2447a8] hover:underline">About GGI &rarr;</a>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="text-xs font-mono text-[#2447a8]">01. Requirements</div>
                <h2 className="mt-1 text-lg font-bold text-[#0b1f4b]">Entry Criteria</h2>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                  Recognised undergraduate degree (or equivalent professional qualification for executive tracks), official transcript, and statement of purpose.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="text-xs font-mono text-[#2447a8]">
                  {Number(inst.applicationFee || 0) > 0 ? '02. Application Fee' : '02. Free Application'}
                </div>
                <h2 className="mt-1 text-lg font-bold text-[#0b1f4b] tabular-nums">
                  {Number(inst.applicationFee || 0) > 0 ? formatMoney(inst.applicationFee, inst.currency) : 'Free'}
                </h2>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                  {Number(inst.applicationFee || 0) > 0
                    ? 'Non-refundable assessment fee per application cycle, settled via the institutional finance desk upon submission.'
                    : 'No application fee is charged. Submit your postgraduate application online at no cost.'}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="text-xs font-mono text-[#2447a8]">03. Enrolment</div>
                <h2 className="mt-1 text-lg font-bold text-[#0b1f4b]">Offer &amp; Activation</h2>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                  Approved applicants receive an official provisional offer letter PDF and are activated with a GGI Student ID for semester registration.
                </p>
              </div>
            </div>

            {!user || user.role !== 'Applicant' ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                <div>
                  <h2 className="text-2xl font-bold text-[#0b1f4b]">Applicant Portal Access</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Sign in to an existing applicant account or register a new applicant profile to complete the online application form.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="px-5 py-2.5 rounded bg-[#c9a227] hover:bg-[#b5901f] text-[#0b1f4b] text-xs font-semibold"
                  >
                    Create Applicant Account
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="px-5 py-2.5 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-xs font-semibold"
                  >
                    Applicant Sign In
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-8">
                {/* Application Status Tracker */}
                <div className="bg-white border border-slate-200 rounded-lg p-6">
                  <h2 className="text-2xl font-bold text-[#0b1f4b] mb-4">Your Applications ({user.name})</h2>
                  {myApps.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                          <tr>
                            <th className="py-2.5 text-left">App No.</th>
                            <th className="py-2.5 text-left">Programme</th>
                            <th className="py-2.5 text-left">Intake</th>
                            <th className="py-2.5 text-left">Status</th>
                            <th className="py-2.5 text-left">Decision Notes</th>
                            <th className="py-2.5 text-right">Offer Letter</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {myApps.map((a) => (
                            <tr key={a._id}>
                              <td className="py-3 font-mono text-xs">{a.applicationNumber}</td>
                              <td className="py-3 font-medium text-[#0b1f4b]">{a.programmeName}</td>
                              <td className="py-3 text-xs text-slate-600">{a.intakeTerm}</td>
                              <td className="py-3"><StatusText status={a.status} /></td>
                              <td className="py-3 text-xs text-slate-600">{a.decisionNotes || '—'}</td>
                              <td className="py-3 text-right">
                                {a.offerLetterCode ? (
                                  <button
                                    type="button"
                                    onClick={() => downloadAuthenticatedPdf(`/api/applicant/offer/${a.offerLetterCode}/pdf`, `Offer-${a.applicationNumber}.pdf`).catch((e) => setAppErr(e.message))}
                                    className="text-xs font-semibold text-[#2447a8] hover:underline"
                                  >
                                    Download Offer PDF
                                  </button>
                                ) : (
                                  <span className="text-xs text-slate-400">Pending</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-600">You have not submitted an application yet. Use the form below to apply.</p>
                  )}
                </div>

                {/* Online Application Form */}
                <form onSubmit={handleSubmitApplication} className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                  <h2 className="text-2xl font-bold text-[#0b1f4b]">Submit New Postgraduate Application</h2>
                  {appMsg && <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-3">{appMsg}</p>}
                  {appErr && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3">{appErr}</p>}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <label className="block text-xs font-medium text-slate-700">
                      Programme
                      <select name="programmeId" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                        {programmes.map((p) => (
                          <option key={p._id} value={p._id}>{p.name} ({p.awardLevel})</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Study Mode
                      <select name="studyMode" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                        {STUDY_MODES.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Intake Term
                      <input name="intakeTerm" defaultValue="Autumn 2026" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Date of Birth
                      <input name="dob" type="date" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Nationality
                      <input name="nationality" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <label className="block text-xs font-medium text-slate-700 sm:col-span-2 lg:col-span-3">
                      Residential Address
                      <input name="address" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Previous Institution
                      <input name="previousInstitution" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Highest Qualification
                      <input name="qualification" required placeholder="e.g. BSc Honours" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Prior GPA / Classification
                      <input name="gpaScore" required placeholder="e.g. 3.6 / 4.0" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                  </div>

                  <label className="block text-xs font-medium text-slate-700">
                    Personal &amp; Research Statement
                    <textarea name="personalStatement" rows={4} required minLength={20} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </label>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Supporting Documents (PDF, DOC, JPG/PNG, max 5 MB)
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadAppDoc(f);
                      }}
                      className="text-xs text-slate-600"
                    />
                    {appDocs.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs text-slate-700">
                        {appDocs.map((d, i) => (
                          <li key={i}>Attached: {d.name}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <button className="px-6 py-2.5 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-sm font-semibold">
                    Submit Application
                  </button>
                </form>
              </div>
            )}
          </section>
        )}

        {/* ==================== RESEARCH ==================== */}
        {page === 'research' && (
          <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Scholarly Inquiry</p>
              <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">Research &amp; Innovation</h1>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {researchItems.map((r) => (
                <article key={r._id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  {r.imageUrl && <img src={resolveAssetUrl(r.imageUrl)} alt={r.title} loading="lazy" referrerPolicy="no-referrer" className="h-52 w-full object-cover" />}
                  <div className="p-6">
                    <div className="text-xs text-[#2447a8] font-semibold">{r.category}</div>
                    <h2 className="mt-1 text-2xl font-bold text-[#0b1f4b]">{r.title}</h2>
                    <p className="mt-2 text-sm text-slate-700">{r.summary}</p>
                    <p className="mt-3 text-sm text-slate-600 leading-relaxed">{r.body}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* ==================== NEWS & EVENTS ==================== */}
        {page === 'news' && (
          <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-10">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Institutional Dispatch</p>
              <h1 className="mt-1 text-4xl font-bold text-[#0b1f4b]">News, Announcements &amp; Academic Events</h1>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {newsItems.map((n) => (
                <article key={n._id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  {n.imageUrl && <img src={resolveAssetUrl(n.imageUrl)} alt={n.title} loading="lazy" referrerPolicy="no-referrer" className="h-48 w-full object-cover" />}
                  <div className="p-6">
                    <div className="text-xs text-slate-500">
                      {n.category || 'News'} · <span className="tabular-nums">{formatDate(n.date || n.createdAt)}</span>
                    </div>
                    <h2 className="mt-1 text-2xl font-bold text-[#0b1f4b]">{n.title}</h2>
                    <p className="mt-2 text-sm font-medium text-slate-700">{n.summary}</p>
                    <p className="mt-3 text-sm text-slate-600 leading-relaxed">{n.body}</p>
                  </div>
                </article>
              ))}
            </div>
            {data?.activeYear?.events?.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-lg p-6">
                <h2 className="text-2xl font-bold text-[#0b1f4b] mb-4">Academic Calendar ({data.activeYear.name})</h2>
                <div className="divide-y divide-slate-100">
                  {data.activeYear.events.map((rawEv: any, i: number) => {
                    const ev = normalizeAcademicEvent(rawEv);
                    return (
                      <div key={i} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-sm text-[#0b1f4b]">{ev.title}</span>
                          <span className="text-xs text-slate-500 ml-2">· {ev.type}</span>
                          {ev.description && <p className="text-xs text-slate-600 mt-0.5">{ev.description}</p>}
                        </div>
                        <span className="font-mono text-xs text-slate-600 tabular-nums shrink-0">{ev.date || '—'}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {/* ==================== CONTACT ==================== */}
        {page === 'contact' && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#2447a8]">Get in Touch</p>
              <h1 className="text-4xl font-bold text-[#0b1f4b]">Contact GGI</h1>
              <p className="text-sm text-slate-600">Reach the Admissions Office, Academic Registry, or Student Support desk.</p>
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-sm">
                <div className="flex items-center gap-3">
                  <Mail className="w-4 h-4 text-[#0b1f4b] shrink-0" />
                  <a href={`mailto:${officialEmail}`} className="text-[#2447a8] font-medium hover:underline break-all">
                    {officialEmail}
                  </a>
                </div>
                <div className="flex items-center gap-3"><MapPin className="w-4 h-4 text-[#0b1f4b] shrink-0" /> <span>{inst.address}</span></div>
                {!inst.phone && (
                  <p className="text-xs text-slate-500 pt-1">
                    Office telephone &amp; registered postal address: [To be added by GGI if applicable]
                  </p>
                )}
              </div>
            </div>
            <form onSubmit={handleContact} className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <h2 className="text-2xl font-bold text-[#0b1f4b]">Send an Enquiry</h2>
              {contactMsg && <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-3">{contactMsg}</p>}
              {contactErr && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3">{contactErr}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-medium text-slate-700">
                  Your Name
                  <input name="name" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Email Address
                  <input name="email" type="email" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </div>
              <label className="block text-xs font-medium text-slate-700">
                Subject
                <input name="subject" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Message
                <textarea name="message" rows={4} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <button className="px-6 py-2.5 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-sm font-semibold">
                Send Enquiry
              </button>
            </form>
          </section>
        )}

        {/* ==================== VERIFY DOCUMENT ==================== */}
        {page === 'verify' && (
          <section className="max-w-2xl mx-auto px-4 sm:px-6 py-14">
            <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-6">
              <div className="flex items-center gap-3">
                <FileCheck2 className="w-7 h-7 text-[#0b1f4b]" />
                <div>
                  <h1 className="text-3xl font-bold text-[#0b1f4b]">Public Document Verification</h1>
                  <p className="text-xs text-slate-500">Verify the authenticity of an issued GGI certificate or official transcript.</p>
                </div>
              </div>
              <form onSubmit={handleVerify} className="flex flex-col sm:flex-row gap-3">
                <input
                  value={vInput}
                  onChange={(e) => setVInput(e.target.value)}
                  placeholder="Enter verification number (e.g. A1B2C3...)"
                  required
                  className="flex-1 rounded border border-slate-300 px-3 py-2.5 text-sm font-mono uppercase"
                />
                <button className="px-6 py-2.5 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-sm font-semibold whitespace-nowrap">
                  Verify Document
                </button>
              </form>
              {vErr && <p role="alert" className="text-sm text-red-700">{vErr}</p>}
              {vResult && (
                <div className="border border-slate-200 rounded-lg p-5 bg-[#fbf8ef] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Registry Status</span>
                    <StatusText status={vResult.status} />
                  </div>
                  {vResult.name ? (
                    <>
                      <p className="text-lg font-bold text-[#0b1f4b]">{vResult.name}</p>
                      <p className="text-sm text-slate-700">
                        {vResult.type} issued by {vResult.institution}
                      </p>
                      {vResult.programme && (
                        <p className="text-sm text-slate-700">
                          {vResult.programme} {vResult.awardLevel ? `(${vResult.awardLevel})` : ''}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        Document No: {vResult.number} · Issued: {vResult.issued}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-slate-600">No valid institutional credential matches this verification number.</p>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ==================== LEGAL PAGES ==================== */}
        {page === 'privacy' && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12 bg-white border border-slate-200 rounded-lg my-8">
            <h1 className="text-3xl font-bold text-[#0b1f4b]">Privacy Policy</h1>
            <p className="mt-4 text-sm text-slate-600 leading-relaxed">
              Global Graduate Institute processes applicant, student, faculty, and academic credential records solely for educational administration, assessment integrity, financial reconciliation, and verifiable award issuance. Confidential academic marks and personal identification records are restricted to authorised personnel and are never exposed through public document verification endpoints.
            </p>
          </section>
        )}

        {page === 'terms' && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12 bg-white border border-slate-200 rounded-lg my-8">
            <h1 className="text-3xl font-bold text-[#0b1f4b]">Terms and Conditions</h1>
            <p className="mt-4 text-sm text-slate-600 leading-relaxed">
              Access to the GGI Portal, online examinations, course materials, and official academic records is governed by institutional academic integrity policies. Unauthorised modification of academic records, misrepresentation of credentials, or sharing of examination materials is strictly prohibited and logged in the institutional audit trail.
            </p>
            <p className="mt-4 text-sm text-slate-600">
              For official enquiries regarding academic records or policies, contact{' '}
              <a href={`mailto:${officialEmail}`} className="text-[#2447a8] font-medium hover:underline">
                {officialEmail}
              </a>
              .
            </p>
          </section>
        )}

        {/* ==================== 404 NOT FOUND ==================== */}
        {page === 'notfound' && (
          <section className="max-w-2xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c9a227]">Error 404</p>
            <h1 className="text-4xl font-bold text-[#0b1f4b]">Page Not Found</h1>
            <p className="text-sm text-slate-600">
              The page you requested does not exist or may have moved. Use the links below to continue exploring Global Graduate Institute.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button type="button" onClick={() => onNavigate('home')} className="px-5 py-2.5 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-sm font-semibold">
                Return Home
              </button>
              <button type="button" onClick={() => onNavigate('programmes')} className="px-5 py-2.5 rounded border border-slate-300 bg-white text-[#0b1f4b] text-sm font-semibold hover:border-[#0b1f4b]">
                Browse Programmes
              </button>
              <button type="button" onClick={() => onNavigate('verify')} className="px-5 py-2.5 rounded border border-slate-300 bg-white text-[#0b1f4b] text-sm font-semibold hover:border-[#0b1f4b]">
                Verify Document
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Comprehensive Institutional Footer */}
      <footer className="bg-[#0b1f4b] text-slate-300 border-t-4 border-[#c9a227]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
          <div>
            <div className="flex items-center gap-2.5 text-white">
              <GGILogo light size={30} />
              <span className="font-serif text-lg font-bold">Global Graduate Institute</span>
            </div>
            <p className="mt-3 text-slate-300 italic font-serif text-sm">{inst.motto}</p>
            <p className="mt-2 text-slate-400 leading-relaxed">{inst.address}</p>
            <p className="mt-3">
              <a href={`mailto:${officialEmail}`} className="text-slate-200 hover:text-white hover:underline break-all">
                {officialEmail}
              </a>
            </p>
          </div>
          <div>
            <h3 className="text-white font-semibold uppercase tracking-wider mb-3">University</h3>
            <ul className="space-y-2">
              <li><a href="/about" onClick={navLink('about')} className="hover:text-white">About GGI</a></li>
              <li><a href="/vision-mission" onClick={navLink('vision-mission')} className="hover:text-white">Vision &amp; Mission</a></li>
              <li><a href="/governance" onClick={navLink('governance')} className="hover:text-white">Leadership &amp; Governance</a></li>
              <li><a href="/schools" onClick={navLink('schools')} className="hover:text-white">Schools &amp; Faculties</a></li>
              <li><a href="/research" onClick={navLink('research')} className="hover:text-white">Research &amp; Publications</a></li>
              <li><a href="/news" onClick={navLink('news')} className="hover:text-white">News &amp; Announcements</a></li>
            </ul>
          </div>
          <div>
            <h3 className="text-white font-semibold uppercase tracking-wider mb-3">Study &amp; Admissions</h3>
            <ul className="space-y-2">
              <li><a href="/programmes" onClick={navLink('programmes')} className="hover:text-white">Academic Programmes</a></li>
              <li><a href="/admissions" onClick={navLink('admissions')} className="hover:text-white">Admissions &amp; Apply Online</a></li>
              <li><a href="/entry-requirements" onClick={navLink('entry-requirements')} className="hover:text-white">Entry Requirements</a></li>
              <li><a href="/tuition-fees" onClick={navLink('tuition-fees')} className="hover:text-white">Tuition &amp; Fees</a></li>
              <li><a href="/scholarships" onClick={navLink('scholarships')} className="hover:text-white">Scholarships &amp; Assistance</a></li>
              <li><a href="/academic-calendar" onClick={navLink('academic-calendar')} className="hover:text-white">Academic Calendar</a></li>
            </ul>
          </div>
          <div>
            <h3 className="text-white font-semibold uppercase tracking-wider mb-3">Resources &amp; Registry</h3>
            <ul className="space-y-2">
              <li><a href="/learning-teaching" onClick={navLink('learning-teaching')} className="hover:text-white">Learning &amp; Teaching</a></li>
              <li><a href="/student-services" onClick={navLink('student-services')} className="hover:text-white">Student Services</a></li>
              <li><a href="/library-resources" onClick={navLink('library-resources')} className="hover:text-white">Library &amp; Learning Resources</a></li>
              <li><a href="/faq" onClick={navLink('faq')} className="hover:text-white">Frequently Asked Questions</a></li>
              <li><a href="/verify" onClick={navLink('verify')} className="hover:text-white">Certificate Verification</a></li>
              <li><a href="/policies" onClick={navLink('policies')} className="hover:text-white">Academic Policies</a></li>
              <li><a href="/contact" onClick={navLink('contact')} className="hover:text-white">Contact Registry</a></li>
              <li><a href="/privacy" onClick={navLink('privacy')} className="hover:text-white">Privacy Policy</a></li>
              <li><a href="/terms" onClick={navLink('terms')} className="hover:text-white">Terms &amp; Conditions</a></li>
              <li><button type="button" onClick={() => onOpenAuth('login')} className="hover:text-white">Student &amp; Staff Login</button></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10 py-4 px-4 sm:px-6 text-center text-xs text-slate-400">
          &copy; {new Date().getFullYear()} Global Graduate Institute (GGI). All rights reserved.
        </div>
      </footer>
    </div>
  );
}
