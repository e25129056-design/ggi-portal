import { FormEvent, useEffect, useState } from 'react';
import { api, setAuthToken, User } from '../lib/api';
import { GGILogo } from '../components/Shell';

export function AuthPage({
  initialMode = 'login',
  onSuccess,
  onBack,
}: {
  initialMode?: 'login' | 'register';
  onSuccess: (u: User) => void;
  onBack: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ needsAdminSetup: boolean }>('/auth/setup-status')
      .then((r) => setNeedsAdminSetup(r.needsAdminSetup))
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  async function submitAdminSetup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const res: any = await api('/auth/setup-admin', body);
      if (res.token) setAuthToken(res.token);
      onSuccess(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setStatus('');
    setBusy(true);
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const res: any = await api('/login', body);
      if (res.token) setAuthToken(res.token);
      onSuccess(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitApplicantRegister(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setStatus('');
    setBusy(true);
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    try {
      const res: any = await api('/auth/register-applicant', body);
      form.reset();
      setStatus(res.message || 'Account created. Please sign in.');
      setMode('login');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-[#fbf8ef]">
      <section className="relative bg-[#0b1f4b] text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between border-b-4 lg:border-b-0 lg:border-r-4 border-[#c9a227]">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#e7cf82] hover:text-white transition-colors"
          >
            &larr; Return to University Website
          </button>
        </div>
        <div className="my-12 max-w-lg">
          <div className="flex items-center gap-4 mb-6">
            <GGILogo light size={56} />
            <div>
              <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e7cf82]">Institutional Portal</span>
              <h1 className="text-3xl sm:text-4xl font-bold text-white leading-tight mt-1">Global Graduate Institute</h1>
            </div>
          </div>
          <p className="text-lg text-slate-200 font-serif italic">Knowledge, Leadership and Excellence</p>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed">
            Unified academic access for postgraduate students, applicants, faculty lecturers, and institutional administrators.
          </p>
        </div>
        <div className="text-xs text-slate-300 border-t border-white/15 pt-4">
          Protected by role-based access control, encrypted password hashing, and audit logging.
        </div>
      </section>

      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 sm:p-8">
          {checking ? (
            <p className="text-sm text-slate-600">Checking portal status…</p>
          ) : needsAdminSetup ? (
            <form onSubmit={submitAdminSetup} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-[#0b1f4b]">Initial Super Administrator Setup</h2>
                <p className="mt-1 text-sm text-slate-600">
                  No Super Administrator account exists yet. Create the primary institutional administrator account to initialise the platform.
                </p>
              </div>
              <label className="block text-sm font-medium text-slate-700">
                Full Name
                <input name="name" required minLength={2} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" placeholder="Dr. Academic Administrator" />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Administrator Email
                <input name="email" type="email" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" placeholder="admin@ggi.edu" />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Password (12+ characters)
                <input name="password" type="password" required minLength={12} maxLength={72} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </label>
              {error && (
                <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                  {error}
                </p>
              )}
              <button
                disabled={busy}
                className="w-full py-2.5 px-4 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {busy ? 'Creating Administrator…' : 'Create Super Administrator'}
              </button>
            </form>
          ) : (
            <>
              <div className="flex gap-1 p-1 bg-slate-100 rounded-md mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className={`flex-1 py-2 text-xs font-semibold rounded transition-colors ${
                    mode === 'login' ? 'bg-white text-[#0b1f4b] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Portal Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className={`flex-1 py-2 text-xs font-semibold rounded transition-colors ${
                    mode === 'register' ? 'bg-white text-[#0b1f4b] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create Applicant Account
                </button>
              </div>

              {status && (
                <p role="status" className="mb-4 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-3 py-2">
                  {status}
                </p>
              )}

              {mode === 'login' ? (
                <form onSubmit={submitLogin} className="space-y-4">
                  <div>
                    <h2 className="text-2xl font-bold text-[#0b1f4b]">Sign in to GGI Portal</h2>
                    <p className="mt-1 text-xs text-slate-500">Use your student, applicant, lecturer, or staff credentials.</p>
                  </div>
                  <label className="block text-sm font-medium text-slate-700">
                    Email Address
                    <input name="email" type="email" autoComplete="username" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Password
                    <input name="password" type="password" autoComplete="current-password" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  {error && (
                    <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                      {error}
                    </p>
                  )}
                  <button
                    disabled={busy}
                    className="w-full py-2.5 px-4 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {busy ? 'Signing in…' : 'Sign In'}
                  </button>
                </form>
              ) : (
                <form onSubmit={submitApplicantRegister} className="space-y-4">
                  <div>
                    <h2 className="text-2xl font-bold text-[#0b1f4b]">Register as an Applicant</h2>
                    <p className="mt-1 text-xs text-slate-500">Create an applicant account to submit and track postgraduate applications.</p>
                  </div>
                  <label className="block text-sm font-medium text-slate-700">
                    Full Legal Name
                    <input name="name" required minLength={2} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Email Address
                    <input name="email" type="email" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Phone Number
                    <input name="phone" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Password (12+ characters)
                    <input name="password" type="password" required minLength={12} maxLength={72} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  {error && (
                    <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                      {error}
                    </p>
                  )}
                  <button
                    disabled={busy}
                    className="w-full py-2.5 px-4 rounded bg-[#2447a8] hover:bg-[#1c3787] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {busy ? 'Creating Account…' : 'Create Applicant Account'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
