export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface SeoConfig {
  title: string;
  description: string;
  path: string;
  robots?: 'index, follow' | 'noindex, nofollow, noarchive';
  jsonLd?: Record<string, any> | null;
  breadcrumbs?: BreadcrumbItem[];
}

const OFFICIAL_EMAIL = 'globalgraduationinstitute@gmail.com';
const SOCIAL_IMAGE_PATH = '/assets/images/hero_campus_graduates_1797275953593.jpg';
const LOGO_IMAGE_PATH = '/favicon-192x192.png';

function setMetaTag(attrName: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector(`meta[${attrName}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(url: string) {
  let el = document.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', url);
}

export function applySeo(cfg: SeoConfig) {
  const origin = window.location.origin;
  const cleanPath = cfg.path.startsWith('/') ? cfg.path : `/${cfg.path}`;
  const canonicalUrl = `${origin}${cleanPath}`;
  const imageUrl = `${origin}${SOCIAL_IMAGE_PATH}`;
  const robots = cfg.robots || 'index, follow';

  document.title = cfg.title;
  setMetaTag('name', 'description', cfg.description);
  setMetaTag('name', 'robots', robots);
  setCanonical(canonicalUrl);

  setMetaTag('property', 'og:type', 'website');
  setMetaTag('property', 'og:site_name', 'Global Graduate Institute');
  setMetaTag('property', 'og:title', cfg.title);
  setMetaTag('property', 'og:description', cfg.description);
  setMetaTag('property', 'og:url', canonicalUrl);
  setMetaTag('property', 'og:image', imageUrl);

  setMetaTag('name', 'twitter:card', 'summary_large_image');
  setMetaTag('name', 'twitter:title', cfg.title);
  setMetaTag('name', 'twitter:description', cfg.description);
  setMetaTag('name', 'twitter:image', imageUrl);

  const scriptId = 'ggi-page-jsonld';
  let script = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (cfg.jsonLd) {
    if (!script) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.id = scriptId;
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(cfg.jsonLd);
  } else if (script) {
    script.remove();
  }

  // BreadcrumbList JSON-LD for public pages
  const bcId = 'ggi-breadcrumb-jsonld';
  let bcScript = document.getElementById(bcId) as HTMLScriptElement | null;
  if (cfg.breadcrumbs && cfg.breadcrumbs.length > 0 && robots.startsWith('index')) {
    if (!bcScript) {
      bcScript = document.createElement('script');
      bcScript.type = 'application/ld+json';
      bcScript.id = bcId;
      document.head.appendChild(bcScript);
    }
    bcScript.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: cfg.breadcrumbs.map((b, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: b.name,
        item: `${origin}${b.path.startsWith('/') ? b.path : `/${b.path}`}`,
      })),
    });
  } else if (bcScript) {
    bcScript.remove();
  }

  // Keep org JSON-LD aligned with active origin
  const orgScript = document.getElementById('ggi-org-jsonld') as HTMLScriptElement | null;
  if (orgScript) {
    orgScript.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'EducationalOrganization',
          name: 'Global Graduate Institute',
          alternateName: 'GGI',
          url: `${origin}/`,
          logo: `${origin}${LOGO_IMAGE_PATH}`,
          description:
            'Global Graduate Institute (GGI) offers online and blended postgraduate programmes across Business, Computing & Data Analytics, Educational Leadership, and Public Policy.',
          email: OFFICIAL_EMAIL,
          slogan: 'Knowledge, Leadership and Excellence',
          contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'admissions and academic registry',
            email: OFFICIAL_EMAIL,
          },
        },
        {
          '@type': 'WebSite',
          name: 'Global Graduate Institute',
          alternateName: 'GGI',
          url: `${origin}/`,
          inLanguage: 'en',
        },
      ],
    });
  }
}

export function buildProgrammeSeo(name: string, slug: string, awardLevel?: string, duration?: string, description?: string): SeoConfig {
  const shortDesc = (description || '').trim();
  const baseDesc = `Study ${name} (${awardLevel || "Master's programme"}${duration ? `, ${duration}` : ''}) at Global Graduate Institute (GGI). View modules and apply online.`;
  const metaDesc =
    shortDesc.length >= 110 && shortDesc.length <= 160
      ? shortDesc
      : baseDesc.length <= 160
        ? baseDesc
        : `${baseDesc.slice(0, 156).replace(/\s+\S*$/, '')}…`;
  const fullTitle = `${name} | Global Graduate Institute (GGI)`;
  const title = fullTitle.length <= 65 ? fullTitle : `${name} | GGI`;
  return {
    title,
    description: metaDesc,
    path: `/programmes/${slug}`,
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: "Master's Programmes", path: '/programmes' },
      { name, path: `/programmes/${slug}` },
    ],
  };
}

export const PUBLIC_PAGE_SEO: Record<string, Omit<SeoConfig, 'path'>> = {
  home: {
    title: "Global Graduate Institute (GGI) – Master's Programmes",
    description:
      "Explore four online and blended Master's programmes in Business, Computing, Education, and Public Policy at Global Graduate Institute (GGI). Apply online.",
  },
  about: {
    title: 'About Global Graduate Institute (GGI) | Mission & Governance',
    description:
      "Learn about Global Graduate Institute (GGI), its institutional mission, governance controls, transparency notice, and four Master's academic schools.",
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'About GGI', path: '/about' },
    ],
  },
  'vision-mission': {
    title: 'Vision, Mission & Core Values | Global Graduate Institute (GGI)',
    description:
      "Read the vision, mission, and core academic values guiding online Master's programmes and integrity at Global Graduate Institute (GGI).",
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Vision & Mission', path: '/vision-mission' },
    ],
  },
  governance: {
    title: 'Leadership & Governance | Global Graduate Institute (GGI)',
    description:
      'Understand the leadership offices, separation-of-duties grading oversight, and institutional governance controls at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Leadership & Governance', path: '/governance' },
    ],
  },
  schools: {
    title: 'Schools & Faculties | Global Graduate Institute (GGI)',
    description:
      "Explore GGI's four academic schools offering Master's programmes in Business, Computing & Data Science, Education, and Public Policy.",
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Schools & Faculties', path: '/schools' },
    ],
  },
  programmes: {
    title: "Master's Programmes | Global Graduate Institute (GGI)",
    description:
      "Compare GGI's four online and blended Master's programmes in Business, Computing & Data Science, Education, and Public Policy. View curricula and apply.",
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: "Master's Programmes", path: '/programmes' },
    ],
  },
  admissions: {
    title: 'Admissions & Online Application | Global Graduate Institute (GGI)',
    description:
      "Review entry requirements and submit your online application for GGI Master's programmes through the Global Graduate Institute Admissions Portal.",
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Admissions', path: '/admissions' },
    ],
  },
  'entry-requirements': {
    title: 'Entry Requirements | Global Graduate Institute (GGI)',
    description:
      'Check general postgraduate entry criteria, required supporting documents, and programme-specific admission requirements at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Entry Requirements', path: '/entry-requirements' },
    ],
  },
  'tuition-fees': {
    title: 'Tuition & Fees | Global Graduate Institute (GGI)',
    description:
      'Review published postgraduate programme tuition fees, free online application details, and billing policies at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Tuition & Fees', path: '/tuition-fees' },
    ],
  },
  scholarships: {
    title: 'Scholarships & Financial Assistance | Global Graduate Institute',
    description:
      'Transparent guidance on financial assistance, payment plans, and fee enquiries at Global Graduate Institute (GGI). Contact the Admissions Office directly.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Scholarships & Financial Assistance', path: '/scholarships' },
    ],
  },
  'academic-calendar': {
    title: 'Academic Calendar | Global Graduate Institute (GGI)',
    description:
      'View the active academic year, current semester information, and scheduled institutional events at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Academic Calendar', path: '/academic-calendar' },
    ],
  },
  'learning-teaching': {
    title: 'Learning & Teaching | Global Graduate Institute (GGI)',
    description:
      'Discover how Global Graduate Institute delivers structured online postgraduate lessons, monitored assessments, and supervised research.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Learning & Teaching', path: '/learning-teaching' },
    ],
  },
  'student-services': {
    title: 'Student Services | Global Graduate Institute (GGI)',
    description:
      'Explore student portal services including course registration, transcript requests, finance tracking, and registry support at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Student Services', path: '/student-services' },
    ],
  },
  'library-resources': {
    title: 'Library & Learning Resources | Global Graduate Institute (GGI)',
    description:
      'Learn about digital course materials, weekly reading guides, and research submission repositories inside the Global Graduate Institute (GGI) portal.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Library & Learning Resources', path: '/library-resources' },
    ],
  },
  research: {
    title: 'Research & Publications | Global Graduate Institute (GGI)',
    description:
      'Discover postgraduate research clusters in applied data science, governance, sustainable institutions, and executive strategy at Global Graduate Institute.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Research', path: '/research' },
    ],
  },
  news: {
    title: 'News & Announcements | Global Graduate Institute (GGI)',
    description:
      'Read the latest announcements, admissions updates, and academic calendar events from Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'News & Announcements', path: '/news' },
    ],
  },
  faq: {
    title: 'Frequently Asked Questions | Global Graduate Institute (GGI)',
    description:
      'Find answers to common questions about postgraduate admissions, tuition fees, online delivery, and credential verification at Global Graduate Institute.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'FAQ', path: '/faq' },
    ],
  },
  contact: {
    title: 'Contact Global Graduate Institute (GGI) | Admissions & Registry',
    description:
      'Contact Global Graduate Institute (GGI) Admissions and Academic Registry by email at globalgraduationinstitute@gmail.com or via our online enquiry form.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Contact', path: '/contact' },
    ],
  },
  policies: {
    title: 'Academic Policies & Regulations | Global Graduate Institute (GGI)',
    description:
      'Review academic integrity standards, grading oversight, graduation eligibility, and credential verification policies at Global Graduate Institute (GGI).',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Academic Policies', path: '/policies' },
    ],
  },
  privacy: {
    title: 'Privacy Policy | Global Graduate Institute (GGI)',
    description:
      'Read how Global Graduate Institute protects applicant, student, faculty, and academic credential records.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Privacy Policy', path: '/privacy' },
    ],
  },
  terms: {
    title: 'Terms & Conditions | Global Graduate Institute (GGI)',
    description:
      'Review the institutional terms of use, academic integrity standards, and credential verification policies for Global Graduate Institute.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Terms & Conditions', path: '/terms' },
    ],
  },
  verify: {
    title: 'Verify Official Document | Global Graduate Institute (GGI)',
    description:
      'Verify the authenticity of an official Global Graduate Institute certificate or academic transcript using its unique verification code.',
    robots: 'noindex, nofollow, noarchive',
  },
  notfound: {
    title: 'Page Not Found (404) | Global Graduate Institute (GGI)',
    description: 'The requested page could not be found on Global Graduate Institute.',
    robots: 'noindex, nofollow, noarchive',
  },
};
