export const ROLES = [
  'Super Administrator',
  'Administrator',
  'President',
  'Academic Registrar',
  'Registrar',
  'Academic Director',
  'Dean',
  'Head of Department',
  'Lecturer',
  'Examination Officer',
  'Finance Officer',
  'Admissions Officer',
  'Quality Assurance Officer',
  'Research Supervisor',
  'Student',
  'Applicant',
] as const;

export const STAFF_ROLES = [
  'Super Administrator',
  'Administrator',
  'President',
  'Academic Registrar',
  'Registrar',
  'Academic Director',
  'Dean',
  'Head of Department',
  'Examination Officer',
  'Finance Officer',
  'Admissions Officer',
  'Quality Assurance Officer',
] as const;

export const AWARD_LEVELS = [
  'Postgraduate Certificate',
  'Postgraduate Diploma',
  'Master of Arts',
  'Master of Science',
  'Master of Business Administration',
  'Master of Education',
  'Doctor of Philosophy',
] as const;

export const STUDY_MODES = ['Online Full-Time', 'Online Part-Time', 'Blended Executive', 'Research'] as const;

export type AcademicEvent = {
  title: string;
  date: string;
  type: string;
  description?: string;
};

export type AcademicYearRecord = {
  _id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  current?: boolean;
  events?: Array<AcademicEvent | string>;
};

export function normalizeAcademicEvent(ev: AcademicEvent | string | null | undefined): AcademicEvent {
  if (typeof ev === 'string') {
    return { title: ev, date: '', type: 'Academic Event', description: '' };
  }
  return {
    title: String(ev?.title || 'Academic Event'),
    date: String(ev?.date || ''),
    type: String(ev?.type || 'Academic Event'),
    description: String(ev?.description || ''),
  };
}

export type User = {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  mustChangePassword?: boolean;
  phone?: string;
  bio?: string;
  avatarUrl?: string;
  department?: string;
  qualifications?: string;
  officeHours?: string;
};

// In-memory session token (never persisted to localStorage/sessionStorage)
let memoryToken: string | null = null;
export function setAuthToken(t: string | null) {
  memoryToken = t;
}
export function getAuthHeaders(): Record<string, string> {
  return memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {};
}

function resolveApiOrigin(): string {
  const raw = String(import.meta.env.VITE_API_URL || '').trim();
  if (!raw) return '';
  return raw.replace(/\/+$/, '').replace(/\/api$/i, '');
}

export const API_ORIGIN = resolveApiOrigin();

/** Resolve an API endpoint path (with or without leading /api) against VITE_API_URL. */
export function apiUrl(path: string): string {
  const clean = path.startsWith('/api/') || path === '/api' ? path : `/api${path.startsWith('/') ? '' : '/'}${path}`;
  return `${API_ORIGIN}${clean}`;
}

/** Resolve an uploaded/backend asset URL against VITE_API_URL while leaving static /assets/ and external URLs intact. */
export function resolveAssetUrl(url?: string): string {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (trimmed.startsWith('/api/')) return `${API_ORIGIN}${trimmed}`;
  return trimmed;
}

export async function api<T = any>(url: string, body?: unknown, method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'): Promise<T> {
  const m = method || (body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = {};
  if (m !== 'GET') {
    headers['Content-Type'] = 'application/json';
    headers['x-ggi'] = '1';
  }
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }
  const r = await fetch(apiUrl(url), {
    method: m,
    credentials: 'include',
    headers,
    ...(m !== 'GET' && body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data as T;
}

export async function uploadFile(file: File): Promise<{ url: string; originalName: string; size: number }> {
  const fd = new FormData();
  fd.append('file', file);
  const headers: Record<string, string> = { 'x-ggi': '1' };
  if (memoryToken) headers['Authorization'] = `Bearer ${memoryToken}`;
  const r = await fetch(apiUrl('/upload'), {
    method: 'POST',
    credentials: 'include',
    headers,
    body: fd,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'File upload failed');
  return data;
}

export async function downloadAuthenticatedPdf(url: string, filename: string) {
  const headers: Record<string, string> = {};
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }
  const target = /^https?:\/\//i.test(url) ? url : apiUrl(url);
  const r = await fetch(target, {
    method: 'GET',
    credentials: 'include',
    headers,
  });
  if (!r.ok) {
    const data = await r.json().catch(() => ({}));
    throw new Error(data.error || 'Unable to download document.');
  }
  const blob = await r.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export function formatMoney(amount: number | undefined, currency = 'USD') {
  const n = Number(amount || 0);
  return `${currency} ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDate(d?: string) {
  if (!d) return '—';
  return String(d).slice(0, 10);
}
