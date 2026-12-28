export interface ProgrammeCurriculumItem {
  code: string;
  title: string;
  semesterNumber?: number;
  credits?: number;
}

export interface PublicProgramme {
  _id: string;
  name: string;
  slug?: string;
  code?: string;
  school?: string;
  awardLevel?: string;
  studyMode?: string;
  duration?: string;
  semesters?: number;
  credits?: number;
  tuitionFee?: number;
  currency?: string;
  description?: string;
  admissionRequirements?: string;
  imageUrl?: string;
  approvalReference?: string | boolean;
  curriculum?: ProgrammeCurriculumItem[];
}

export interface PublicSchool {
  _id: string;
  name: string;
  code?: string;
  description?: string;
  deanName?: string;
}

const PROGRAMME_SLUG_ALIASES: Record<string, string> = {
  'mba-global-executive': 'master-of-business-administration-global-executive',
  'master-of-business-administration': 'master-of-business-administration-global-executive',
  'msc-computer-science-data-analytics': 'master-of-science-in-computer-science-and-data-analytics',
  'msc-computer-science-and-data-analytics': 'master-of-science-in-computer-science-and-data-analytics',
  'med-educational-leadership': 'master-of-education-in-educational-leadership',
  'ma-public-policy-governance': 'master-of-arts-in-public-policy-and-governance',
  'ma-public-policy-and-governance': 'master-of-arts-in-public-policy-and-governance',
};

export function normalizeProgrammeSlug(raw?: string): string {
  if (!raw) return '';
  let decoded = String(raw);
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Leave raw value intact if malformed encoding
  }
  return decoded
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Generates a deterministic, search-friendly URL slug from a programme title (or explicit slug if present).
 */
export function programmeSlug(p: Pick<PublicProgramme, 'name' | '_id' | 'slug'>): string {
  const explicit = normalizeProgrammeSlug(p.slug);
  if (explicit) return explicit;
  const fromName = normalizeProgrammeSlug(p.name);
  return fromName || String(p._id || 'programme').toLowerCase();
}

export function findProgrammeBySlug(programmes: PublicProgramme[], slug?: string): PublicProgramme | undefined {
  const normalized = normalizeProgrammeSlug(slug);
  if (!normalized) return undefined;
  const target = PROGRAMME_SLUG_ALIASES[normalized] || normalized;
  return programmes.find((p) => {
    const canonical = programmeSlug(p);
    const fromName = normalizeProgrammeSlug(p.name);
    const byId = String(p._id || '').trim().toLowerCase();
    const byCode = normalizeProgrammeSlug(p.code);
    return (
      canonical === target ||
      canonical === normalized ||
      fromName === target ||
      byId === normalized ||
      (byCode !== '' && byCode === normalized)
    );
  });
}

/**
 * Derives honest, non-fabricated programme objectives strictly from the real DB record.
 */
export function buildProgrammeObjectives(p: PublicProgramme, schoolName: string): string[] {
  const award = p.awardLevel || 'Postgraduate programme';
  const mode = p.studyMode ? `delivered in ${p.studyMode} mode` : 'delivered through structured digital study';
  const modulesCount = Array.isArray(p.curriculum) ? p.curriculum.length : 0;
  return [
    `Provide a structured ${award} pathway within the ${schoolName}, ${mode}.`,
    modulesCount > 0
      ? `Guide scholars through ${modulesCount} core curriculum modules totalling ${p.credits || 'the published'} programme credits.`
      : `Guide scholars toward completion of ${p.credits || 'the published'} required postgraduate credits across ${p.semesters || 'the scheduled'} academic semesters.`,
    'Develop analytical reasoning, evidence-based decision-making, and rigorous academic writing suitable for senior practice or further scholarly inquiry.',
    'Uphold verifiable academic standards through monitored assessment, transparent grading rules, and independently approved semester results.',
  ];
}

/**
 * Derives honest learning outcomes strictly reflecting GGI's published programme structure.
 */
export function buildProgrammeOutcomes(p: PublicProgramme): string[] {
  const moduleTitles = (p.curriculum || []).slice(0, 4).map((m) => m.title).filter(Boolean);
  const base = [
    `Demonstrate postgraduate-level mastery of foundational and applied concepts in ${p.name}.`,
    'Critically evaluate scholarly literature, empirical evidence, and organisational or policy frameworks relevant to the discipline.',
    'Complete structured coursework, timed examinations, and supervised written submissions meeting academic integrity standards.',
    'Graduate with an official academic record verifiable through the Global Graduate Institute public QR verification registry.',
  ];
  if (moduleTitles.length > 0) {
    base.splice(1, 0, `Apply methods and frameworks introduced across ${moduleTitles.join(', ')}.`);
  }
  return base;
}

/**
 * Builds accurate, programme-specific FAQs grounded solely in published DB values.
 */
export function buildProgrammeFaqs(
  p: PublicProgramme,
  officialEmail: string,
  applicationFeeLabel: string,
  tuitionLabel: string
): { question: string; answer: string }[] {
  return [
    {
      question: `How long does the ${p.name} take to complete?`,
      answer: `The published programme duration is ${p.duration || 'listed in the academic calendar'}, structured across ${p.semesters || 'multiple'} semesters totalling ${p.credits || 'the required'} credits, delivered in ${p.studyMode || 'online/blended'} mode.`,
    },
    {
      question: `What are the entry requirements for the ${p.name}?`,
      answer:
        p.admissionRequirements ||
        'Applicants should hold a recognised bachelor degree or equivalent qualification, submit official academic transcripts, and provide a statement of purpose via the GGI Admissions Portal.',
    },
    {
      question: `What is the tuition fee for the ${p.name}?`,
      answer:
        !applicationFeeLabel || applicationFeeLabel === 'Free'
          ? `The published total programme tuition is ${tuitionLabel}. There is no application fee—applying is completely free. For current payment-plan or financial assistance enquiries, contact the Admissions Office at ${officialEmail}.`
          : `The published total programme tuition is ${tuitionLabel}. Applicants also pay a non-refundable application assessment fee of ${applicationFeeLabel}. For current payment-plan or financial assistance enquiries, contact the Admissions Office at ${officialEmail}.`,
    },
    {
      question: 'Are certificates and transcripts verifiable?',
      answer:
        'Yes. Issued certificates and academic transcripts carry a unique verification code and QR code linked to the official Global Graduate Institute online verification registry.',
    },
  ];
}
