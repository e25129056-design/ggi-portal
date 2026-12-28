import { FormEvent, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, setAuthToken, User } from './lib/api';
import { AuthPage } from './pages/AuthPage';
import { PublicPage, PublicSite } from './pages/PublicSite';
import { StudentPortal } from './pages/StudentPortal';
import { LecturerPortal } from './pages/LecturerPortal';
import { AdminPortal } from './pages/AdminPortal';
import { GGILogo } from './components/Shell';
import { applySeo, PUBLIC_PAGE_SEO } from './lib/seo';
import './style.css';

function SetPasswordPage({ onDone }: { onDone: () => void }) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setMessage('');
    const password = String(new FormData(e.currentTarget).get('password') || '');
    try {
      await api('/set-password', { token: location.hash.slice(1), password });
      setDone(true);
      setMessage('Password saved. You can now sign in.');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="min-h-screen bg-[#fbf8ef] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-8 space-y-5">
        <div className="flex items-center gap-3">
          <GGILogo size={36} />
          <div>
            <h1 className="text-2xl font-bold text-[#0b1f4b]">Set Your Password</h1>
            <p className="text-xs text-slate-500">Global Graduate Institute</p>
          </div>
        </div>
        {done ? (
          <div className="space-y-4">
            <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-3">{message}</p>
            <button type="button" onClick={onDone} className="w-full py-2.5 rounded bg-[#0b1f4b] text-white text-sm font-semibold">
              Go to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <label className="block text-sm font-medium text-slate-700">
              Choose New Password (8 or more characters)
              <input name="password" type="password" minLength={8} maxLength={72} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button className="w-full py-2.5 rounded bg-[#0b1f4b] text-white text-sm font-semibold">Save Password</button>
          </form>
        )}
      </div>
    </div>
  );
}

function getInitialRoute(): {
  view: 'public' | 'auth' | 'set-password';
  publicPage: PublicPage;
  verifyCode?: string;
  programmeSlug?: string;
} {
  const rawPath = location.pathname === '/' ? '/' : location.pathname.replace(/\/+$/, '');
  let p = rawPath;
  try {
    p = decodeURIComponent(rawPath);
  } catch {
    p = rawPath;
  }
  const vMatch = p.match(/^\/verify(?:\/([^/]*))?$/);
  const progMatch = p.match(/^\/programmes\/([a-z0-9-]+)$/i);
  if (p === '/') return { view: 'public', publicPage: 'home' };
  if (p === '/set-password') return { view: 'set-password', publicPage: 'home' };
  if (p === '/login') return { view: 'auth', publicPage: 'home' };
  if (vMatch) return { view: 'public', publicPage: 'verify', verifyCode: vMatch[1] };
  if (progMatch) return { view: 'public', publicPage: 'programme', programmeSlug: progMatch[1].toLowerCase() };
  if (p === '/about') return { view: 'public', publicPage: 'about' };
  if (p === '/vision-mission') return { view: 'public', publicPage: 'vision-mission' };
  if (p === '/governance') return { view: 'public', publicPage: 'governance' };
  if (p === '/schools') return { view: 'public', publicPage: 'schools' };
  if (p === '/programmes') return { view: 'public', publicPage: 'programmes' };
  if (p === '/admissions' || p === '/apply') return { view: 'public', publicPage: 'admissions' };
  if (p === '/entry-requirements') return { view: 'public', publicPage: 'entry-requirements' };
  if (p === '/tuition-fees') return { view: 'public', publicPage: 'tuition-fees' };
  if (p === '/scholarships') return { view: 'public', publicPage: 'scholarships' };
  if (p === '/academic-calendar') return { view: 'public', publicPage: 'academic-calendar' };
  if (p === '/learning-teaching') return { view: 'public', publicPage: 'learning-teaching' };
  if (p === '/student-services') return { view: 'public', publicPage: 'student-services' };
  if (p === '/library-resources') return { view: 'public', publicPage: 'library-resources' };
  if (p === '/research') return { view: 'public', publicPage: 'research' };
  if (p === '/news') return { view: 'public', publicPage: 'news' };
  if (p === '/faq') return { view: 'public', publicPage: 'faq' };
  if (p === '/contact') return { view: 'public', publicPage: 'contact' };
  if (p === '/policies') return { view: 'public', publicPage: 'policies' };
  if (p === '/privacy') return { view: 'public', publicPage: 'privacy' };
  if (p === '/terms') return { view: 'public', publicPage: 'terms' };
  return { view: 'public', publicPage: 'notfound' };
}

function App() {
  const init = getInitialRoute();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [view, setView] = useState<'public' | 'auth' | 'portal' | 'set-password'>(
    init.view === 'set-password' ? 'set-password' : init.view === 'auth' ? 'auth' : 'public'
  );
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [publicPage, setPublicPage] = useState<PublicPage>(init.publicPage);
  const [verifyCode, setVerifyCode] = useState<string | undefined>(init.verifyCode);
  const [activeProgSlug, setActiveProgSlug] = useState<string | undefined>(init.programmeSlug);

  useEffect(() => {
    const onPop = () => {
      const r = getInitialRoute();
      setPublicPage(r.publicPage);
      setVerifyCode(r.verifyCode);
      setActiveProgSlug(r.programmeSlug);
      setView(r.view === 'set-password' ? 'set-password' : r.view === 'auth' ? 'auth' : 'public');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (view === 'portal') {
      applySeo({
        title: 'GGI Institutional Portal',
        description: 'Private authenticated portal for Global Graduate Institute.',
        path: location.pathname,
        robots: 'noindex, nofollow, noarchive',
      });
      return;
    }
    if (view === 'auth') {
      applySeo({
        title: 'Portal Sign In | Global Graduate Institute',
        description: 'Sign in to the Global Graduate Institute student, lecturer, applicant, or administrator portal.',
        path: '/login',
        robots: 'noindex, nofollow, noarchive',
      });
      return;
    }
    if (view === 'set-password') {
      applySeo({
        title: 'Set Password | Global Graduate Institute',
        description: 'Activate your Global Graduate Institute portal password.',
        path: '/set-password',
        robots: 'noindex, nofollow, noarchive',
      });
      return;
    }
    if (publicPage === 'programme') {
      // Dedicated programme SEO is refined inside PublicSite once programme data loads
      const slug = activeProgSlug || '';
      applySeo({
        title: 'Postgraduate Programme | Global Graduate Institute (GGI)',
        description: 'Explore curriculum, duration, entry requirements, and published tuition at Global Graduate Institute (GGI).',
        path: slug ? `/programmes/${slug}` : '/programmes',
        robots: 'index, follow',
        breadcrumbs: [
          { name: 'Home', path: '/' },
          { name: 'Postgraduate Programmes', path: '/programmes' },
        ],
      });
      return;
    }
    const meta = PUBLIC_PAGE_SEO[publicPage] || PUBLIC_PAGE_SEO.home;
    const path =
      publicPage === 'home'
        ? '/'
        : publicPage === 'verify' && verifyCode
          ? `/verify/${encodeURIComponent(verifyCode)}`
          : publicPage === 'notfound'
            ? location.pathname
            : `/${publicPage}`;
    applySeo({ ...meta, path });
  }, [view, publicPage, verifyCode, activeProgSlug]);

  useEffect(() => {
    api<User>('/me')
      .then((u) => {
        setUser(u);
        if (init.view === 'public' && init.publicPage === 'home' && u.role !== 'Applicant') {
          setView('portal');
        }
      })
      .catch(() => setUser(null));
  }, []);

  const signOut = async () => {
    await api('/logout', {}).catch(() => {});
    setAuthToken(null);
    setUser(null);
    setView('public');
    setPublicPage('home');
    setActiveProgSlug(undefined);
    history.pushState(null, '', '/');
  };

  const navigatePublic = (p: PublicPage, codeOrSlug?: string) => {
    setPublicPage(p);
    if (p === 'verify') {
      setVerifyCode(codeOrSlug);
      setActiveProgSlug(undefined);
    } else if (p === 'programme') {
      setActiveProgSlug(codeOrSlug);
      setVerifyCode(undefined);
    } else {
      setVerifyCode(undefined);
      setActiveProgSlug(undefined);
    }
    setView('public');
    const url =
      p === 'home'
        ? '/'
        : p === 'verify' && codeOrSlug
          ? `/verify/${encodeURIComponent(codeOrSlug)}`
          : p === 'programme' && codeOrSlug
            ? `/programmes/${encodeURIComponent(codeOrSlug)}`
            : `/${p}`;
    history.pushState(null, '', url);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (user === undefined && view === 'portal') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fbf8ef] text-sm text-[#0b1f4b]">
        Loading Global Graduate Institute…
      </div>
    );
  }

  if (view === 'set-password') {
    return (
      <SetPasswordPage
        onDone={() => {
          setAuthMode('login');
          setView('auth');
          history.pushState(null, '', '/login');
        }}
      />
    );
  }

  if (view === 'auth') {
    return (
      <AuthPage
        initialMode={authMode}
        onSuccess={(u) => {
          setUser(u);
          if (u.role === 'Applicant') {
            navigatePublic('admissions');
          } else {
            setView('portal');
          }
        }}
        onBack={() => navigatePublic('home')}
      />
    );
  }

  if (view === 'portal' && user) {
    if (user.role === 'Student') {
      return <StudentPortal user={user} onSignOut={signOut} onGoPublic={() => navigatePublic('home')} onUserUpdated={(u) => setUser(u)} />;
    }
    if (user.role === 'Lecturer' || user.role === 'Research Supervisor') {
      return <LecturerPortal user={user} onSignOut={signOut} onGoPublic={() => navigatePublic('home')} />;
    }
    if (user.role === 'Applicant') {
      return (
        <PublicSite
          page="admissions"
          user={user}
          onNavigate={navigatePublic}
          onOpenAuth={(m) => {
            setAuthMode(m);
            setView('auth');
          }}
          onSignOut={signOut}
        />
      );
    }
    return <AdminPortal user={user} onSignOut={signOut} onGoPublic={() => navigatePublic('home')} />;
  }

  return (
    <PublicSite
      page={publicPage}
      verifyCode={verifyCode}
      programmeSlugParam={activeProgSlug}
      user={user ?? null}
      onNavigate={navigatePublic}
      onOpenAuth={(m) => {
        setAuthMode(m);
        setView('auth');
      }}
      onSignOut={signOut}
    />
  );
}

createRoot(document.getElementById('root')!).render(<App />);
