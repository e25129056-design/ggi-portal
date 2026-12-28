import fs from 'node:fs';
import path from 'node:path';

export interface SsrMeta {
  title: string;
  description: string;
  path: string;
  robots?: 'index, follow' | 'noindex, nofollow, noarchive';
  breadcrumbs?: { name: string; path: string }[];
  extraJsonLd?: Record<string, any> | null;
  bodyHtml?: string;
}

const OFFICIAL_EMAIL = 'globalgraduationinstitute@gmail.com';
const SOCIAL_IMAGE_PATH = '/assets/images/hero_campus_graduates_1797275953593.jpg';
const LOGO_IMAGE_PATH = '/favicon-192x192.png';

export function escapeHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonLd(obj: unknown): string {
  return JSON.stringify(obj).replace(/<\//g, '<\\/');
}

function setMeta(html: string, attr: 'name' | 'property', key: string, content: string): string {
  const re = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="[^"]*"\\s*\\/?>`, 'i');
  const tag = `<meta ${attr}="${key}" content="${escapeHtml(content)}" />`;
  if (re.test(html)) return html.replace(re, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

function setCanonical(html: string, canonicalUrl: string): string {
  const re = /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i;
  const tag = `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`;
  if (re.test(html)) return html.replace(re, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

function upsertJsonLd(html: string, id: string, dataObj: Record<string, any> | null | undefined): string {
  const re = new RegExp(`<script\\s+type="application\\/ld\\+json"\\s+id="${id}">[\\s\\S]*?<\\/script>`, 'i');
  if (!dataObj) return html.replace(re, '');
  const tag = `<script type="application/ld+json" id="${id}">${escapeJsonLd(dataObj)}</script>`;
  if (re.test(html)) return html.replace(re, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

function replaceRootContent(html: string, innerHtml: string): string {
  const startMarker = '<div id="root">';
  const startIdx = html.indexOf(startMarker);
  if (startIdx === -1) return html;
  const scriptIdx = html.indexOf('<script type="module"', startIdx);
  if (scriptIdx === -1) return html;
  const endIdx = html.lastIndexOf('</div>', scriptIdx);
  if (endIdx === -1 || endIdx < startIdx) return html;
  return `${html.slice(0, startIdx + startMarker.length)}${innerHtml}${html.slice(endIdx)}`;
}

const templateCache = new Map<string, string>();
let lastBaseTemplate = '';

function readFileSafe(filePath: string): string | null {
  try {
    const html = fs.readFileSync(filePath, 'utf8');
    templateCache.set(filePath, html);
    return html;
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      return templateCache.get(filePath) ?? null;
    }
    throw err;
  }
}

export function readBaseTemplate(fallbackIndex: string): string {
  const fresh = readFileSafe(fallbackIndex);
  if (fresh !== null) {
    lastBaseTemplate = fresh;
    return fresh;
  }
  if (lastBaseTemplate) return lastBaseTemplate;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><meta name="robots" content="noindex, nofollow, noarchive" /><title>Global Graduate Institute (GGI)</title></head><body><div id="root"><p>Global Graduate Institute is refreshing its pages. Please reload in a moment.</p></div></body></html>`;
}

/**
 * Loads the pre-rendered route HTML if present under client/dist/<route>/index.html,
 * falling back to client/dist/index.html (or the cached template if dist is mid-rebuild).
 */
export function loadRouteTemplate(webDir: string, reqPath: string, fallbackIndex: string): string {
  const clean = reqPath === '/' ? '' : reqPath.replace(/^\/+|\/+$/g, '');
  if (clean && !clean.includes('..')) {
    const candidate = path.resolve(webDir, clean, 'index.html');
    if (candidate.startsWith(webDir + path.sep)) {
      const html = readFileSafe(candidate);
      if (html !== null) return html;
    }
  }
  return readBaseTemplate(fallbackIndex);
}

/**
 * Rewrites origin-sensitive canonical/OG/JSON-LD tags in-place with zero duplication.
 * Leaves the existing google-site-verification tag completely untouched.
 */
export function injectOriginAndSeo(html: string, origin: string, meta?: SsrMeta): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const imageUrl = `${cleanOrigin}${SOCIAL_IMAGE_PATH}`;
  let out = html;

  if (meta) {
    const cleanPath = meta.path.startsWith('/') ? meta.path : `/${meta.path}`;
    const canonicalUrl = `${cleanOrigin}${cleanPath}`;
    const robots = meta.robots || 'index, follow';

    out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);
    out = setMeta(out, 'name', 'description', meta.description);
    out = setMeta(out, 'name', 'robots', robots);
    out = setCanonical(out, canonicalUrl);
    out = setMeta(out, 'property', 'og:title', meta.title);
    out = setMeta(out, 'property', 'og:description', meta.description);
    out = setMeta(out, 'property', 'og:url', canonicalUrl);
    out = setMeta(out, 'property', 'og:image', imageUrl);
    out = setMeta(out, 'name', 'twitter:title', meta.title);
    out = setMeta(out, 'name', 'twitter:description', meta.description);
    out = setMeta(out, 'name', 'twitter:image', imageUrl);

    if (robots.startsWith('index') && meta.breadcrumbs?.length) {
      out = upsertJsonLd(out, 'ggi-breadcrumb-jsonld', {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: meta.breadcrumbs.map((b, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: b.name,
          item: `${cleanOrigin}${b.path.startsWith('/') ? b.path : `/${b.path}`}`,
        })),
      });
    } else if (!robots.startsWith('index')) {
      out = upsertJsonLd(out, 'ggi-breadcrumb-jsonld', null);
    }

    if (meta.extraJsonLd !== undefined) {
      out = upsertJsonLd(out, 'ggi-schema-extras', meta.extraJsonLd);
    }

    if (meta.bodyHtml !== undefined) {
      out = replaceRootContent(out, meta.bodyHtml);
    }
  } else {
    // Re-align origin on pre-rendered static route HTML
    out = out.replace(/https:\/\/ggi-portal-1\.onrender\.com/g, cleanOrigin);
    out = setMeta(out, 'property', 'og:image', imageUrl);
    out = setMeta(out, 'name', 'twitter:image', imageUrl);
  }

  const logoUrl = `${cleanOrigin}${LOGO_IMAGE_PATH}`;
  out = setMeta(out, 'property', 'og:site_name', 'Global Graduate Institute');

  // Keep single #ggi-org-jsonld aligned with the active origin (never duplicate)
  out = upsertJsonLd(out, 'ggi-org-jsonld', {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'EducationalOrganization',
        name: 'Global Graduate Institute',
        alternateName: 'GGI',
        url: `${cleanOrigin}/`,
        logo: logoUrl,
        description:
          "Global Graduate Institute (GGI) offers online and blended Master's programmes across Business, Computing & Data Analytics, Educational Leadership, and Public Policy.",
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
        url: `${cleanOrigin}/`,
        inLanguage: 'en',
      },
    ],
  });

  return out;
}

export function buildProgrammeSsrMeta(programme: any, slug: string, origin: string): SsrMeta {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const name = String(programme?.name || "Master's Programme");
  const awardLevel = String(programme?.awardLevel || "Master's programme");
  const duration = String(programme?.duration || '');
  const studyMode = String(programme?.studyMode || 'Online / Blended');
  const desc = String(programme?.description || '').trim();
  const baseDesc = `Study ${name} (${awardLevel}${duration ? `, ${duration}` : ''}) at Global Graduate Institute (GGI). View modules and apply online.`;
  const metaDesc =
    desc.length >= 110 && desc.length <= 160
      ? desc
      : baseDesc.length <= 160
        ? baseDesc
        : `${baseDesc.slice(0, 156).replace(/\s+\S*$/, '')}…`;
  const fullTitle = `${name} | Global Graduate Institute (GGI)`;
  const title = fullTitle.length <= 65 ? fullTitle : `${name} | GGI`;
  const url = `${cleanOrigin}/programmes/${slug}`;
  const curriculum = Array.isArray(programme?.curriculum) ? programme.curriculum : [];
  const modulesHtml = curriculum.length
    ? `<h2>Core Modules</h2><ul>${curriculum
        .map((m: any) => `<li>${escapeHtml(m.code)} – ${escapeHtml(m.title)}</li>`)
        .join('')}</ul>`
    : '';
  const bodyHtml = `<div class="min-h-screen flex flex-col bg-[#fbf8ef] text-[#252a33] max-w-5xl mx-auto px-6 py-10 space-y-6"><header><nav aria-label="Main navigation"><a href="/">Global Graduate Institute (GGI)</a> · <a href="/programmes">Master's Programmes</a> · <a href="/admissions">Admissions</a> · <a href="/contact">Contact</a></nav></header><main class="flex-1 space-y-4"><nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/programmes">Master's Programmes</a> / <span>${escapeHtml(name)}</span></nav><h1>${escapeHtml(name)}</h1><p>${escapeHtml(awardLevel)}${duration ? ` · ${escapeHtml(duration)}` : ''} · ${escapeHtml(studyMode)}</p><p>${escapeHtml(desc || baseDesc)}</p>${modulesHtml}${programme?.admissionRequirements ? `<h2>Admission Requirements</h2><p>${escapeHtml(programme.admissionRequirements)}</p>` : ''}<p><strong>Accreditation &amp; Recognition:</strong> [To be completed by GGI — publish confirmed accrediting body and recognition details when officially approved.]</p><p><a href="/admissions">Apply Online</a> · <a href="/programmes">View All Master's Programmes</a></p></main><footer><p>Global Graduate Institute (GGI) — <a href="mailto:${escapeHtml(OFFICIAL_EMAIL)}">${escapeHtml(OFFICIAL_EMAIL)}</a></p></footer></div>`;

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
    extraJsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Course',
      name,
      description: desc || baseDesc,
      url,
      courseCode: programme?.code || undefined,
      educationalCredentialAwarded: awardLevel || undefined,
      provider: {
        '@type': 'EducationalOrganization',
        name: 'Global Graduate Institute (GGI)',
        alternateName: 'GGI',
        sameAs: cleanOrigin,
        email: OFFICIAL_EMAIL,
      },
      hasCourseInstance: {
        '@type': 'CourseInstance',
        courseMode: studyMode,
        courseWorkload: duration || undefined,
      },
    },
    bodyHtml,
  };
}
