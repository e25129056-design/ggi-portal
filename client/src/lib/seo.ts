export interface SeoConfig {
  title: string;
  description: string;
  path: string;
  robots?: 'index, follow' | 'noindex, nofollow, noarchive';
  jsonLd?: Record<string, any> | null;
}

const OFFICIAL_EMAIL = 'globalgraduationinstitute@gmail.com';
const SOCIAL_IMAGE_PATH = '/assets/images/hero_campus_graduates_1797275953593.jpg';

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
          url: origin,
          logo: imageUrl,
          description:
            'Online and blended postgraduate institution offering programmes across Business, Computing & Data Science, Education, and Public Policy.',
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
          url: origin,
          inLanguage: 'en',
        },
      ],
    });
  }
}

export const PUBLIC_PAGE_SEO: Record<string, Omit<SeoConfig, 'path'>> = {
  home: {
    title: 'Global Graduate Institute (GGI) | Postgraduate Education & Academic Registry',
    description:
      'Explore online and blended postgraduate programmes in Business, Computing, Education, and Public Policy at Global Graduate Institute, apply online, and verify official academic credentials.',
  },
  about: {
    title: 'About Global Graduate Institute (GGI) | Mission, Governance & Schools',
    description:
      'Learn about Global Graduate Institute’s academic mission, governance controls, leadership structure, and four postgraduate schools.',
  },
  programmes: {
    title: 'Postgraduate Programmes | Global Graduate Institute (GGI)',
    description:
      'Browse Master of Business Administration, MSc Computer Science & Data Analytics, MEd Educational Leadership, and MA Public Policy programmes at Global Graduate Institute.',
  },
  admissions: {
    title: 'Postgraduate Admissions & Online Application | Global Graduate Institute (GGI)',
    description:
      'Review entry requirements, study modes, and submit your postgraduate application online through the Global Graduate Institute Admissions Portal.',
  },
  research: {
    title: 'Research & Innovation | Global Graduate Institute (GGI)',
    description:
      'Discover postgraduate research clusters in applied data science, algorithmic governance, sustainable public institutions, and executive strategy at GGI.',
  },
  news: {
    title: 'News, Announcements & Academic Calendar | Global Graduate Institute (GGI)',
    description:
      'Read the latest announcements, admissions updates, and academic calendar dates from Global Graduate Institute.',
  },
  contact: {
    title: 'Contact Global Graduate Institute (GGI) | Admissions & Registry',
    description:
      'Contact the Global Graduate Institute Admissions Office and Academic Registry by email at globalgraduationinstitute@gmail.com or via our online enquiry form.',
  },
  privacy: {
    title: 'Privacy Policy | Global Graduate Institute (GGI)',
    description:
      'Read how Global Graduate Institute protects applicant, student, faculty, and academic credential records.',
  },
  terms: {
    title: 'Terms & Conditions | Global Graduate Institute (GGI)',
    description:
      'Review the institutional terms of use, academic integrity standards, and credential verification policies for Global Graduate Institute.',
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
