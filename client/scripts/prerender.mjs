import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const BASE_HTML_PATH = path.join(DIST_DIR, 'index.html');
const SITE_ORIGIN = (process.env.SITE_URL || 'https://ggi-portal-1.onrender.com').replace(/\/+$/, '');
const GSC_TOKEN = 'wYFfttSdc4lvJec26hck45fjAxi2z9Lkg2UYu2OUfoU';
const OFFICIAL_EMAIL = 'globalgraduationinstitute@gmail.com';

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escJsonLd(obj) {
  return JSON.stringify(obj).replace(/<\//g, '<\\/');
}

const PROGRAMMES = [
  {
    slug: 'master-of-business-administration-global-executive',
    name: 'Master of Business Administration (Global Executive)',
    awardLevel: 'Master of Business Administration',
    school: 'School of Business & Executive Leadership',
    duration: '24 Months',
    studyMode: 'Blended Executive',
    credits: 120,
    semesters: 4,
    title: 'Master of Business Administration (Global Executive) | GGI',
    description:
      "Study GGI's Blended Executive Master of Business Administration (Global Executive) — 24 months, 120 credits. Review modules, entry rules, and apply online.",
    summary:
      'Strategic leadership, corporate finance, organisational governance, and international operations for experienced professionals.',
    requirements:
      'Recognised Bachelor degree (or equivalent) plus minimum two years of professional or managerial experience.',
    modules: [
      'MBA701 – Strategic Management & Governance',
      'MBA702 – Managerial Economics & Quantitative Methods',
      'MBA711 – Corporate Finance & Risk Architecture',
      'MBA799 – Executive Capstone Dissertation',
    ],
  },
  {
    slug: 'master-of-science-in-computer-science-and-data-analytics',
    name: 'Master of Science in Computer Science & Data Analytics',
    awardLevel: 'Master of Science',
    school: 'School of Computing & Data Science',
    duration: '24 Months',
    studyMode: 'Online Full-Time',
    credits: 120,
    semesters: 4,
    title: 'Master of Science in Computer Science & Data Analytics | GGI',
    description:
      "Study GGI's online Master of Science in Computer Science & Data Analytics — 24 months, 120 credits. Review modules, entry criteria, and apply online.",
    summary:
      'Advanced distributed systems, statistical learning, data engineering, and research methodology.',
    requirements: 'Honours degree in Computing, Engineering, Mathematics, or related quantitative discipline.',
    modules: [
      'CS701 – Advanced Algorithms & Distributed Systems',
      'CS704 – Applied Machine Learning & Statistical Inference',
      'CS712 – Research Methods & Ethics in Computing',
      'CS799 – MSc Research Dissertation',
    ],
  },
  {
    slug: 'master-of-education-in-educational-leadership',
    name: 'Master of Education in Educational Leadership',
    awardLevel: 'Master of Education',
    school: 'School of Education & Social Leadership',
    duration: '18 Months',
    studyMode: 'Online Part-Time',
    credits: 90,
    semesters: 3,
    title: 'Master of Education in Educational Leadership | GGI',
    description:
      "Study GGI's online Master of Education in Educational Leadership — 18 months, 90 credits. Review curriculum, entry requirements, and apply online.",
    summary:
      'Academic quality assurance, institutional leadership, curriculum innovation, and comparative education policy.',
    requirements:
      'Bachelor degree in Education or related field; teaching or institutional leadership background recommended.',
    modules: [
      'EDU701 – Foundations of Educational Leadership',
      'EDU703 – Curriculum Design & Assessment Standards',
      'EDU790 – Educational Research Thesis',
    ],
  },
  {
    slug: 'master-of-arts-in-public-policy-and-governance',
    name: 'Master of Arts in Public Policy & Governance',
    awardLevel: 'Master of Arts',
    school: 'School of Public Policy & Global Governance',
    duration: '18 Months',
    studyMode: 'Online Full-Time',
    credits: 90,
    semesters: 3,
    title: 'Master of Arts in Public Policy & Governance | GGI',
    description:
      "Study GGI's online Master of Arts in Public Policy & Governance — 18 months, 90 credits. Explore modules, admission requirements, and apply online.",
    summary:
      'Evidence-based policy design, regulatory ethics, fiscal governance, and international institutional frameworks.',
    requirements: 'Recognised Bachelor degree in Social Sciences, Law, Economics, or Humanities.',
    modules: [
      'POL701 – Public Policy Analysis & Institutional Design',
      'POL705 – Global Governance & Regulatory Law',
      'POL790 – Policy Research Dissertation',
    ],
  },
];

function navHeader() {
  return `<header><nav aria-label="Main navigation"><a href="/">Global Graduate Institute (GGI)</a> · <a href="/about">About GGI</a> · <a href="/programmes">Master's Programmes</a> · <a href="/admissions">Admissions</a> · <a href="/research">Research</a> · <a href="/news">News</a> · <a href="/contact">Contact</a></nav></header>`;
}

function footerHtml() {
  return `<footer><p>Global Graduate Institute (GGI) — <a href="mailto:${escHtml(OFFICIAL_EMAIL)}">${escHtml(OFFICIAL_EMAIL)}</a></p><nav aria-label="Footer navigation"><a href="/programmes">Master's Programmes</a> · <a href="/schools">Schools &amp; Faculties</a> · <a href="/entry-requirements">Entry Requirements</a> · <a href="/tuition-fees">Tuition &amp; Fees</a> · <a href="/scholarships">Scholarships</a> · <a href="/academic-calendar">Academic Calendar</a> · <a href="/policies">Academic Policies</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></nav></footer>`;
}

function wrapPage(innerHtml) {
  return `<div class="min-h-screen flex flex-col bg-[#fbf8ef] text-[#252a33] max-w-5xl mx-auto px-6 py-10 space-y-6">${navHeader()}<main class="flex-1 space-y-4">${innerHtml}</main>${footerHtml()}</div>`;
}

function programmeListHtml() {
  return `<ul>${PROGRAMMES.map(
    (p) =>
      `<li><a href="/programmes/${escHtml(p.slug)}"><strong>${escHtml(p.name)}</strong></a> — ${escHtml(p.awardLevel)}, ${escHtml(p.duration)}, ${escHtml(p.studyMode)}, ${p.credits} credits. ${escHtml(p.summary)}</li>`
  ).join('')}</ul>`;
}

const ROUTES = [
  {
    path: '/',
    title: "Global Graduate Institute (GGI) – Master's Programmes",
    description:
      "Explore four online and blended Master's programmes in Business, Computing, Education, and Public Policy at Global Graduate Institute (GGI). Apply online.",
    bodyHtml: wrapPage(
      `<h1>Global Graduate Institute (GGI): Online Master's Programmes</h1>
      <p>Global Graduate Institute (GGI) offers four structured online and blended Master's programmes in Business, Computing &amp; Data Analytics, Educational Leadership, and Public Policy—supported by transparent admissions and QR-verifiable academic records.</p>
      <h2>Our Four Master's Programmes</h2>
      ${programmeListHtml()}
      <h2>Institutional Information</h2>
      <p>Review <a href="/about">About GGI</a>, <a href="/schools">Schools &amp; Faculties</a>, <a href="/admissions">Admissions &amp; Online Application</a>, <a href="/entry-requirements">Entry Requirements</a>, <a href="/tuition-fees">Tuition &amp; Fees</a>, and <a href="/scholarships">Scholarships &amp; Financial Assistance</a>.</p>
      <p><strong>Accreditation &amp; Recognition:</strong> [To be completed by GGI — publish confirmed accrediting body and recognition details when officially approved.]</p>`
    ),
  },
  {
    path: '/about',
    title: 'About Global Graduate Institute (GGI) | Mission & Governance',
    description:
      "Learn about Global Graduate Institute (GGI), its institutional mission, governance controls, transparency notice, and four Master's academic schools.",
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'About GGI', path: '/about' },
    ],
    bodyHtml: wrapPage(
      `<h1>About Global Graduate Institute</h1>
      <p>Global Graduate Institute (GGI) delivers structured online and blended Master's programmes across four academic schools, enforcing separation of duties between teaching, grading approval, and award issuance.</p>
      <p><strong>Accreditation &amp; Regulatory Recognition:</strong> [To be completed by GGI — enter confirmed accrediting body, licence/charter number, and official verification link.]</p>
      <p>Explore our <a href="/vision-mission">Vision &amp; Mission</a>, <a href="/governance">Leadership &amp; Governance</a>, <a href="/schools">Schools &amp; Faculties</a>, and <a href="/programmes">Master's Programmes</a>.</p>`
    ),
  },
  {
    path: '/vision-mission',
    title: 'Vision, Mission & Core Values | Global Graduate Institute (GGI)',
    description:
      "Read the vision, mission, and core academic values guiding online Master's programmes and integrity at Global Graduate Institute (GGI).",
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Vision & Mission', path: '/vision-mission' },
    ],
    bodyHtml: wrapPage(
      `<h1>Vision, Mission &amp; Core Values</h1>
      <p>Knowledge, Leadership and Excellence. Global Graduate Institute (GGI) provides accessible online and blended Master's education anchored in scholarly rigour, ethical leadership, and verifiable academic records.</p>`
    ),
  },
  {
    path: '/governance',
    title: 'Leadership & Governance | Global Graduate Institute (GGI)',
    description:
      'Understand the leadership offices, separation-of-duties grading oversight, and institutional governance controls at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Leadership & Governance', path: '/governance' },
    ],
    bodyHtml: wrapPage(
      `<h1>Leadership &amp; Governance</h1>
      <p>GGI enforces separation of duties between teaching, examination marking, academic approval, and credential issuance. Named leadership and faculty rosters: [To be added by GGI when formally confirmed].</p>`
    ),
  },
  {
    path: '/schools',
    title: 'Schools & Faculties | Global Graduate Institute (GGI)',
    description:
      "Explore GGI's four academic schools offering Master's programmes in Business, Computing & Data Science, Education, and Public Policy.",
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Schools & Faculties', path: '/schools' },
    ],
    bodyHtml: wrapPage(
      `<h1>Schools &amp; Faculties</h1>
      <p>Global Graduate Institute organises its Master's programmes across four academic schools:</p>
      ${programmeListHtml()}`
    ),
  },
  {
    path: '/programmes',
    title: "Master's Programmes | Global Graduate Institute (GGI)",
    description:
      "Compare GGI's four online and blended Master's programmes in Business, Computing & Data Science, Education, and Public Policy. View curricula and apply.",
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: "Master's Programmes", path: '/programmes' },
    ],
    extraJsonLd: {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: "Global Graduate Institute Master's Programmes",
      itemListElement: PROGRAMMES.map((p, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        url: `${SITE_ORIGIN}/programmes/${p.slug}`,
        item: {
          '@type': 'Course',
          name: p.name,
          url: `${SITE_ORIGIN}/programmes/${p.slug}`,
          description: p.summary,
          provider: {
            '@type': 'EducationalOrganization',
            name: 'Global Graduate Institute (GGI)',
            sameAs: SITE_ORIGIN,
          },
        },
      })),
    },
    bodyHtml: wrapPage(
      `<h1>GGI Master's Programmes</h1>
      <p>Browse the four current online and blended Master's programmes offered by Global Graduate Institute (GGI):</p>
      ${programmeListHtml()}
      <p>Next steps: <a href="/entry-requirements">Entry Requirements</a> · <a href="/tuition-fees">Tuition &amp; Fees</a> · <a href="/admissions">Apply Online</a>.</p>`
    ),
  },
  ...PROGRAMMES.map((p) => ({
    path: `/programmes/${p.slug}`,
    title: p.title,
    description: p.description,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: "Master's Programmes", path: '/programmes' },
      { name: p.name, path: `/programmes/${p.slug}` },
    ],
    extraJsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Course',
      name: p.name,
      description: p.summary,
      url: `${SITE_ORIGIN}/programmes/${p.slug}`,
      educationalCredentialAwarded: p.awardLevel,
      provider: {
        '@type': 'EducationalOrganization',
        name: 'Global Graduate Institute (GGI)',
        alternateName: 'GGI',
        sameAs: SITE_ORIGIN,
        email: OFFICIAL_EMAIL,
      },
      hasCourseInstance: {
        '@type': 'CourseInstance',
        courseMode: p.studyMode,
        courseWorkload: p.duration,
      },
    },
    bodyHtml: wrapPage(
      `<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/programmes">Master's Programmes</a> / <span>${escHtml(p.name)}</span></nav>
      <h1>${escHtml(p.name)}</h1>
      <p>${escHtml(p.awardLevel)} · ${escHtml(p.school)} · ${escHtml(p.duration)} · ${escHtml(p.studyMode)} · ${p.credits} Credits (${p.semesters} Semesters)</p>
      <h2>Programme Overview</h2>
      <p>${escHtml(p.summary)}</p>
      <h2>Core Modules</h2>
      <ul>${p.modules.map((m) => `<li>${escHtml(m)}</li>`).join('')}</ul>
      <h2>Admission Requirements</h2>
      <p>${escHtml(p.requirements)}</p>
      <h2>Tuition &amp; Accreditation Status</h2>
      <p>View current published tuition on the live programme page and <a href="/tuition-fees">Tuition &amp; Fees</a> page [GGI to confirm formal refund &amp; instalment schedule].</p>
      <p><strong>Accreditation &amp; Recognition:</strong> [To be completed by GGI — publish confirmed accrediting body and recognition details when officially approved.]</p>
      <p><a href="/admissions">Apply Online</a> · <a href="/programmes">View All Master's Programmes</a></p>`
    ),
  })),
  {
    path: '/admissions',
    title: 'Admissions & Online Application | Global Graduate Institute (GGI)',
    description:
      "Review entry requirements and submit your online application for GGI Master's programmes through the Global Graduate Institute Admissions Portal.",
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Admissions', path: '/admissions' },
    ],
    bodyHtml: wrapPage(
      `<h1>Admissions &amp; Online Application</h1>
      <p>Create an applicant account at Global Graduate Institute (GGI) to apply for any of our four Master's programmes, upload transcripts, and track your decision online. There is no application fee—applying is free.</p>
      <p>See <a href="/entry-requirements">Entry Requirements</a>, <a href="/tuition-fees">Tuition &amp; Fees</a>, and <a href="/programmes">Master's Programmes</a>.</p>`
    ),
  },
  {
    path: '/entry-requirements',
    title: 'Entry Requirements | Global Graduate Institute (GGI)',
    description:
      'Check general postgraduate entry criteria, required supporting documents, and programme-specific admission requirements at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Entry Requirements', path: '/entry-requirements' },
    ],
    bodyHtml: wrapPage(
      `<h1>Postgraduate Entry Requirements</h1>
      <p>Review general entry standards and programme-specific criteria for GGI Master's programmes.</p>
      <ul>${PROGRAMMES.map((p) => `<li><a href="/programmes/${escHtml(p.slug)}">${escHtml(p.name)}</a>: ${escHtml(p.requirements)}</li>`).join('')}</ul>`
    ),
  },
  {
    path: '/tuition-fees',
    title: 'Tuition & Fees | Global Graduate Institute (GGI)',
    description:
      'Review published postgraduate programme tuition fees, free online application details, and billing policies at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Tuition & Fees', path: '/tuition-fees' },
    ],
    bodyHtml: wrapPage(
      `<h1>Tuition &amp; Fees</h1>
      <p>Submitting an application to Global Graduate Institute is free (no application fee). Published tuition amounts are loaded from the official GGI catalogue. Formal refund terms and instalment schedules: [To be confirmed by GGI].</p>
      <p>For fee enquiries, email <a href="mailto:${escHtml(OFFICIAL_EMAIL)}">${escHtml(OFFICIAL_EMAIL)}</a>.</p>`
    ),
  },
  {
    path: '/scholarships',
    title: 'Scholarships & Financial Assistance | Global Graduate Institute',
    description:
      'Transparent guidance on financial assistance, payment plans, and fee enquiries at Global Graduate Institute (GGI). Contact the Admissions Office directly.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Scholarships & Financial Assistance', path: '/scholarships' },
    ],
    bodyHtml: wrapPage(
      `<h1>Scholarships &amp; Financial Assistance</h1>
      <p>GGI does not currently advertise automatic scholarships, guaranteed fee waivers, or free tuition programmes on the public catalogue. Contact <a href="mailto:${escHtml(OFFICIAL_EMAIL)}">${escHtml(OFFICIAL_EMAIL)}</a> for current enquiries.</p>`
    ),
  },
  {
    path: '/academic-calendar',
    title: 'Academic Calendar | Global Graduate Institute (GGI)',
    description:
      'View the active academic year, current semester information, and scheduled institutional events at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Academic Calendar', path: '/academic-calendar' },
    ],
    bodyHtml: wrapPage(
      `<h1>Academic Calendar</h1>
      <p>Key institutional dates, orientation milestones, and active academic session information maintained by the GGI Academic Registry.</p>`
    ),
  },
  {
    path: '/learning-teaching',
    title: 'Learning & Teaching | Global Graduate Institute (GGI)',
    description:
      'Discover how Global Graduate Institute delivers structured online postgraduate lessons, monitored assessments, and supervised research.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Learning & Teaching', path: '/learning-teaching' },
    ],
    bodyHtml: wrapPage(
      `<h1>Learning &amp; Teaching</h1>
      <p>Structured weekly online lessons, monitored assessments, dissertation supervision, and independent grade approval across all GGI Master's programmes.</p>`
    ),
  },
  {
    path: '/student-services',
    title: 'Student Services | Global Graduate Institute (GGI)',
    description:
      'Explore student portal services including course registration, transcript requests, finance tracking, and registry support at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Student Services', path: '/student-services' },
    ],
    bodyHtml: wrapPage(
      `<h1>Student Services</h1>
      <p>Academic administration, official transcript requests, QR document verification, finance tracking, and registry support for enrolled students.</p>`
    ),
  },
  {
    path: '/library-resources',
    title: 'Library & Learning Resources | Global Graduate Institute (GGI)',
    description:
      'Learn about digital course materials, weekly reading guides, and research submission repositories inside the Global Graduate Institute (GGI) portal.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Library & Learning Resources', path: '/library-resources' },
    ],
    bodyHtml: wrapPage(
      `<h1>Library &amp; Learning Resources</h1>
      <p>Enrolled students access module readings, lecture materials, and research submission repositories through the GGI Learning Management System.</p>`
    ),
  },
  {
    path: '/research',
    title: 'Research & Publications | Global Graduate Institute (GGI)',
    description:
      'Discover postgraduate research clusters in applied data science, governance, sustainable institutions, and executive strategy at Global Graduate Institute.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Research', path: '/research' },
    ],
    bodyHtml: wrapPage(
      `<h1>Research &amp; Innovation</h1>
      <p>Postgraduate research clusters across Computing &amp; Data Science, Business &amp; Executive Leadership, Education, and Public Policy at Global Graduate Institute (GGI).</p>`
    ),
  },
  {
    path: '/news',
    title: 'News & Announcements | Global Graduate Institute (GGI)',
    description:
      'Read the latest announcements, admissions updates, and academic calendar events from Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'News & Announcements', path: '/news' },
    ],
    bodyHtml: wrapPage(
      `<h1>News, Announcements &amp; Academic Events</h1>
      <p>Latest institutional updates, admissions notices, and academic calendar milestones from Global Graduate Institute (GGI).</p>`
    ),
  },
  {
    path: '/faq',
    title: 'Frequently Asked Questions | Global Graduate Institute (GGI)',
    description:
      'Find answers to common questions about postgraduate admissions, tuition fees, online delivery, and credential verification at Global Graduate Institute.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'FAQ', path: '/faq' },
    ],
    bodyHtml: wrapPage(
      `<h1>Frequently Asked Questions</h1>
      <p>Answers to common questions about GGI's online Master's programmes, admissions process, tuition enquiries, and QR credential verification.</p>`
    ),
  },
  {
    path: '/contact',
    title: 'Contact Global Graduate Institute (GGI) | Admissions & Registry',
    description:
      'Contact Global Graduate Institute (GGI) Admissions and Academic Registry by email at globalgraduationinstitute@gmail.com or via our online enquiry form.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Contact', path: '/contact' },
    ],
    bodyHtml: wrapPage(
      `<h1>Contact GGI</h1>
      <p>Reach the Admissions Office and Academic Registry at <a href="mailto:${escHtml(OFFICIAL_EMAIL)}">${escHtml(OFFICIAL_EMAIL)}</a>.</p>
      <p>Office telephone &amp; registered postal address: [To be added by GGI if applicable].</p>`
    ),
  },
  {
    path: '/policies',
    title: 'Academic Policies & Regulations | Global Graduate Institute (GGI)',
    description:
      'Review academic integrity standards, grading oversight, graduation eligibility, and credential verification policies at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Academic Policies', path: '/policies' },
    ],
    bodyHtml: wrapPage(
      `<h1>Academic Policies &amp; Regulations</h1>
      <p>Institutional standards governing academic integrity, separation of duties in grading, graduation eligibility, and credential verification at Global Graduate Institute (GGI).</p>`
    ),
  },
  {
    path: '/privacy',
    title: 'Privacy Policy | Global Graduate Institute (GGI)',
    description:
      'Read how Global Graduate Institute protects applicant, student, faculty, and academic credential records.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Privacy Policy', path: '/privacy' },
    ],
    bodyHtml: wrapPage(
      `<h1>Privacy Policy</h1>
      <p>Global Graduate Institute processes applicant, student, faculty, and academic credential records solely for educational administration, assessment integrity, and verifiable award issuance.</p>`
    ),
  },
  {
    path: '/terms',
    title: 'Terms & Conditions | Global Graduate Institute (GGI)',
    description:
      'Review the institutional terms of use, academic integrity standards, and credential verification policies for Global Graduate Institute.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Terms & Conditions', path: '/terms' },
    ],
    bodyHtml: wrapPage(
      `<h1>Terms and Conditions</h1>
      <p>Access to the GGI Portal, online examinations, course materials, and official academic records is governed by institutional academic integrity policies.</p>`
    ),
  },
];

function replaceMetaContent(html, attr, key, content) {
  const re = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="[^"]*"\\s*/?>`, 'i');
  const tag = `<meta ${attr}="${key}" content="${escHtml(content)}" />`;
  if (re.test(html)) return html.replace(re, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

function replaceCanonical(html, canonicalUrl) {
  const re = /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i;
  const tag = `<link rel="canonical" href="${escHtml(canonicalUrl)}" />`;
  if (re.test(html)) return html.replace(re, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

function upsertJsonLdScript(html, id, dataObj) {
  const re = new RegExp(`<script\\s+type="application\\/ld\\+json"\\s+id="${id}">[\\s\\S]*?<\\/script>`, 'i');
  if (!dataObj) return html.replace(re, '');
  const tag = `<script type="application/ld+json" id="${id}">${escJsonLd(dataObj)}</script>`;
  if (re.test(html)) return html.replace(re, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

function renderRouteHtml(baseHtml, route) {
  const canonicalUrl = `${SITE_ORIGIN}${route.path}`;
  let html = baseHtml;

  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escHtml(route.title)}</title>`);
  html = replaceMetaContent(html, 'name', 'description', route.description);
  html = replaceMetaContent(html, 'name', 'robots', 'index, follow');
  html = replaceCanonical(html, canonicalUrl);
  html = replaceMetaContent(html, 'property', 'og:title', route.title);
  html = replaceMetaContent(html, 'property', 'og:description', route.description);
  html = replaceMetaContent(html, 'property', 'og:url', canonicalUrl);
  html = replaceMetaContent(html, 'name', 'twitter:title', route.title);
  html = replaceMetaContent(html, 'name', 'twitter:description', route.description);

  const bcJsonLd =
    route.breadcrumbs && route.breadcrumbs.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: route.breadcrumbs.map((b, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: b.name,
            item: `${SITE_ORIGIN}${b.path}`,
          })),
        }
      : null;

  html = upsertJsonLdScript(html, 'ggi-breadcrumb-jsonld', bcJsonLd);
  html = upsertJsonLdScript(html, 'ggi-schema-extras', route.extraJsonLd || null);

  html = html.replace(/<div id="root"><\/div>/i, `<div id="root">${route.bodyHtml}</div>`);

  // Strict per-page invariants (fails build immediately on duplicates or missing tags)
  assert.equal((html.match(/<title>/gi) || []).length, 1, `${route.path}: must have exactly 1 <title>`);
  assert.equal((html.match(/name="description"/gi) || []).length, 1, `${route.path}: must have exactly 1 meta description`);
  assert.equal((html.match(/rel="canonical"/gi) || []).length, 1, `${route.path}: must have exactly 1 canonical link`);
  assert.equal((html.match(/name="google-site-verification"/gi) || []).length, 1, `${route.path}: must have exactly 1 GSC tag`);
  assert.equal((html.match(new RegExp(GSC_TOKEN, 'g')) || []).length, 1, `${route.path}: GSC token must appear exactly once`);
  assert.equal((html.match(/id="ggi-org-jsonld"/gi) || []).length, 1, `${route.path}: must have exactly 1 #ggi-org-jsonld`);
  const orgMatch = html.match(/<script\s+type="application\/ld\+json"\s+id="ggi-org-jsonld">([\s\S]*?)<\/script>/i);
  assert.ok(orgMatch, `${route.path}: missing #ggi-org-jsonld content`);
  const orgGraph = JSON.parse(orgMatch[1])['@graph'] || [];
  const webSiteNodes = orgGraph.filter((n) => n['@type'] === 'WebSite');
  const orgNodes = orgGraph.filter((n) => n['@type'] === 'EducationalOrganization');
  assert.equal(webSiteNodes.length, 1, `${route.path}: #ggi-org-jsonld must have exactly 1 WebSite node`);
  assert.equal(webSiteNodes[0].name, 'Global Graduate Institute', `${route.path}: WebSite name mismatch`);
  assert.equal(webSiteNodes[0].alternateName, 'GGI', `${route.path}: WebSite alternateName mismatch`);
  assert.ok(String(webSiteNodes[0].url).endsWith('/'), `${route.path}: WebSite url must end with /`);
  assert.equal(orgNodes.length, 1, `${route.path}: #ggi-org-jsonld must have exactly 1 EducationalOrganization node`);
  assert.ok(String(orgNodes[0].logo).endsWith('/favicon.png'), `${route.path}: EducationalOrganization logo mismatch`);
  assert.match(html, /<link\s+rel="icon"\s+type="image\/png"\s+href="\/favicon\.png"\s+sizes="192x192"\s*\/?>/i, `${route.path}: missing /favicon.png link`);
  assert.equal((html.match(/"@type"\s*:\s*"WebSite"/gi) || []).length, 1, `${route.path}: entire page must have exactly 1 WebSite node`);
  assert.match(html, /<meta\s+property="og:site_name"\s+content="Global Graduate Institute"\s*\/?>/i, `${route.path}: og:site_name must be Global Graduate Institute`);
  assert.equal((html.match(/<h1(\s|>)/gi) || []).length, 1, `${route.path}: must have exactly 1 <h1>`);

  return html;
}

const baseHtml = fs.readFileSync(BASE_HTML_PATH, 'utf8');
const seenTitles = new Set();
const seenDescs = new Set();
const seenCanonicals = new Set();

for (const route of ROUTES) {
  const canonicalUrl = `${SITE_ORIGIN}${route.path}`;
  assert.equal(seenTitles.has(route.title), false, `Duplicate title on ${route.path}: ${route.title}`);
  assert.equal(seenDescs.has(route.description), false, `Duplicate description on ${route.path}`);
  assert.equal(seenCanonicals.has(canonicalUrl), false, `Duplicate canonical on ${route.path}`);
  seenTitles.add(route.title);
  seenDescs.add(route.description);
  seenCanonicals.add(canonicalUrl);

  const html = renderRouteHtml(baseHtml, route);
  const outPath =
    route.path === '/'
      ? path.join(DIST_DIR, 'index.html')
      : path.join(DIST_DIR, route.path.replace(/^\/+/, ''), 'index.html');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
}

console.log(`Pre-rendered ${ROUTES.length} public routes with unique SEO metadata, canonical URLs, single H1, and zero duplicate tags.`);
