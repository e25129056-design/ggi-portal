import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  BookMarked,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  LayoutDashboard,
  Microscope,
  Printer,
  RefreshCw,
  ScrollText,
  UserCircle,
} from 'lucide-react';
import { api, downloadAuthenticatedPdf, formatDate, formatMoney, setAuthToken, uploadFile, User } from '../lib/api';
import { AvatarPhoto, EmptyState, Modal, NavItem, PortalLayout, StatCard, StatusText } from '../components/Shell';

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'profile', label: 'My Profile', icon: <UserCircle className="w-4 h-4" /> },
  { id: 'programme', label: 'My Programme', icon: <GraduationCap className="w-4 h-4" /> },
  { id: 'registration', label: 'Course Registration', icon: <ClipboardCheck className="w-4 h-4" /> },
  { id: 'courses', label: 'My Courses', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'materials', label: 'Learning Materials', icon: <BookMarked className="w-4 h-4" /> },
  { id: 'assignments', label: 'Assignments', icon: <FileText className="w-4 h-4" /> },
  { id: 'timetable', label: 'Timetable', icon: <CalendarClock className="w-4 h-4" /> },
  { id: 'exams', label: 'Examinations', icon: <FileSpreadsheet className="w-4 h-4" /> },
  { id: 'results', label: 'Grades and Results', icon: <Award className="w-4 h-4" /> },
  { id: 'gpa', label: 'GPA / CGPA', icon: <Award className="w-4 h-4" /> },
  { id: 'history', label: 'Academic History', icon: <History className="w-4 h-4" /> },
  { id: 'dissertation', label: 'Dissertation / Research', icon: <Microscope className="w-4 h-4" /> },
  { id: 'finance', label: 'Fees and Payments', icon: <CreditCard className="w-4 h-4" /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" /> },
  { id: 'support', label: 'Support', icon: <HelpCircle className="w-4 h-4" /> },
  { id: 'transcripts', label: 'Transcript Requests', icon: <ScrollText className="w-4 h-4" /> },
  { id: 'certificates', label: 'Certificates', icon: <FileCheck2 className="w-4 h-4" /> },
];

export function StudentPortal({
  user,
  onSignOut,
  onGoPublic,
  onUserUpdated,
}: {
  user: User;
  onSignOut: () => void;
  onGoPublic: () => void;
  onUserUpdated?: (u: User) => void;
}) {
  const [tab, setTab] = useState('dashboard');
  const [dash, setDash] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [regData, setRegData] = useState<any>(null);
  const [lmsData, setLmsData] = useState<any>(null);
  const [exams, setExams] = useState<any[]>([]);
  const [records, setRecords] = useState<any>(null);
  const [dissertation, setDissertation] = useState<any>(null);
  const [finData, setFinData] = useState<any>(null);
  const [notifs, setNotifs] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [trRequests, setTrRequests] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // LMS & Exam runner state
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [activeExam, setActiveExam] = useState<any>(null);
  const [examQuestions, setExamQuestions] = useState<any[]>([]);
  const [examAnswers, setExamAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [receiptModal, setReceiptModal] = useState<any>(null);
  const [payInvoiceId, setPayInvoiceId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'Bank Transfer' | 'Card Gateway' | 'Mobile Payment' | 'Institutional Grant'>('Bank Transfer');
  const [payRef, setPayRef] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payOutcome, setPayOutcome] = useState<
    | null
    | { kind: 'pending'; payment: any; message: string }
    | { kind: 'error'; error: string; attemptedAmount: string; attemptedRef: string; attemptedMethod: string }
  >(null);

  const loadAll = async () => {
    setErr('');
    try {
      const [d, p, r, l, ex, rec, dis, f, n, tk, tr] = await Promise.all([
        api('/student/dashboard'),
        api('/student/profile').catch(() => null),
        api('/student/courses/available').catch(() => null),
        api('/student/lms').catch(() => ({ courses: [] })),
        api<any[]>('/student/exams').catch(() => []),
        api('/my/records').catch(() => ({ semesters: [], documents: [] })),
        api('/student/dissertation').catch(() => null),
        api('/student/finance').catch(() => null),
        api<any[]>('/notifications').catch(() => []),
        api<any[]>('/support/tickets').catch(() => []),
        api<any[]>('/student/transcript-requests').catch(() => []),
      ]);
      setDash(d);
      setProfile(p);
      setRegData(r);
      setLmsData(l);
      if (l?.courses?.length && !selectedCourseId) setSelectedCourseId(String(l.courses[0]._id));
      setExams(ex);
      setRecords(rec);
      setDissertation(dis);
      setFinData(f);
      setNotifs(n);
      setTickets(tk);
      setTrRequests(tr);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  // Exam timer + periodic auto-save + auto-submit on expiry
  useEffect(() => {
    if (!activeExam || secondsLeft === null) return;
    if (secondsLeft <= 0) {
      handleSubmitExam(true);
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => (s !== null ? s - 1 : null)), 1000);
    return () => clearTimeout(timer);
  }, [activeExam, secondsLeft]);

  useEffect(() => {
    if (!activeExam) return;
    const saver = setInterval(() => {
      const answers = Object.entries(examAnswers).map(([questionId, answer]) => ({ questionId, answer }));
      api(`/student/exams/${activeExam._id}/save`, { answers }).catch(() => {});
    }, 20000);
    return () => clearInterval(saver);
  }, [activeExam, examAnswers]);

  async function startExam(exam: any) {
    setErr('');
    try {
      const res: any = await api(`/student/exams/${exam._id}/start`, {});
      const initial: Record<string, string> = {};
      for (const a of res.attempt.answers || []) initial[a.questionId] = a.answer;
      setExamAnswers(initial);
      setExamQuestions(res.questions || []);
      setActiveExam(exam);
      const msLeft = Math.max(0, Date.parse(res.attempt.expiresAt) - Date.now());
      setSecondsLeft(Math.floor(msLeft / 1000));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function handleSubmitExam(auto = false) {
    if (!activeExam) return;
    const answers = Object.entries(examAnswers).map(([questionId, answer]) => ({ questionId, answer }));
    try {
      await api(`/student/exams/${activeExam._id}/submit`, { answers });
      setMsg(auto ? 'Time expired: examination automatically submitted.' : 'Examination submitted successfully.');
      setActiveExam(null);
      setSecondsLeft(null);
      loadAll();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const runAction = async (fn: () => Promise<any>, okText: string): Promise<boolean> => {
    setErr('');
    setMsg('');
    try {
      await fn();
      setMsg(okText);
      await loadAll();
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    }
  };

  const enrolledCourses: any[] = lmsData?.courses ?? [];
  const selectedCourse = enrolledCourses.find((c) => String(c._id) === selectedCourseId) || enrolledCourses[0];
  const approvedSems: any[] = records?.semesters ?? [];
  const officialDocs: any[] = records?.documents ?? [];

  return (
    <PortalLayout
      portalName="Student Portal"
      user={user}
      navItems={NAV_ITEMS}
      activeId={tab}
      onSelect={(id) => {
        setTab(id);
        setMsg('');
        setErr('');
      }}
      onSignOut={onSignOut}
      onGoPublic={onGoPublic}
    >
      {msg && <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{msg}</div>}
      {err && <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{err}</div>}
      {user.mustChangePassword && (
        <div className="mb-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="text-sm text-amber-950">Set Your Personal Portal Password</strong>
              <p className="text-amber-900 mt-0.5">
                You signed in with your initial enrolment password. Please update it to a personal password (8+ characters) to secure your student account.
              </p>
            </div>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErr('');
              setMsg('');
              const fd = Object.fromEntries(new FormData(e.currentTarget));
              try {
                const res: any = await api('/me/change-password', fd);
                if (res.token) setAuthToken(res.token);
                if (res.user) onUserUpdated?.(res.user);
                e.currentTarget.reset();
                setMsg('Your personal password has been saved.');
              } catch (error) {
                setErr((error as Error).message);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center"
          >
            <input name="currentPassword" type="password" required placeholder="Current initial password" className="rounded border border-amber-300 bg-white px-3 py-2 text-xs" />
            <input name="newPassword" type="password" minLength={8} maxLength={72} required placeholder="New personal password (8+ chars)" className="rounded border border-amber-300 bg-white px-3 py-2 text-xs" />
            <button className="px-4 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Update Password</button>
          </form>
        </div>
      )}

      {/* 1. DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#0b1f4b]">Welcome back, {dash?.student?.name || user.name}</h1>
              <p className="mt-1 text-sm text-slate-600">
                Student ID: <span className="font-mono font-semibold text-[#0b1f4b]">{dash?.student?.studentId || 'Pending Assignment'}</span>
                {dash?.programme && ` · ${dash.programme.name}`}
                {dash?.school && ` · ${dash.school.name}`}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Academic Period: {dash?.activeSem ? `${dash.activeSem.academicYear} · ${dash.activeSem.name}` : '2026/2027 · Semester 1'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('registration')}
              className="px-4 py-2 rounded bg-[#0b1f4b] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
            >
              Course Registration
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Enrolled Courses" value={dash?.enrolledCoursesCount ?? 0} icon={<BookOpen className="w-5 h-5" />} />
            <StatCard label="Pending Assignments" value={dash?.pendingAssignments?.length ?? 0} icon={<FileText className="w-5 h-5" />} />
            <StatCard
              label="Latest Semester GPA"
              value={dash?.latestSemester?.gpa != null ? dash.latestSemester.gpa : '—'}
              sub={dash?.latestSemester ? `Sem ${dash.latestSemester.number}` : 'No approved results yet'}
              icon={<Award className="w-5 h-5" />}
            />
            <StatCard
              label="Cumulative GPA"
              value={dash?.cgpa ?? '0.00'}
              sub={`${dash?.earnedCredits ?? 0} / ${dash?.programme?.credits ?? 0} credits`}
              icon={<GraduationCap className="w-5 h-5" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-[#0b1f4b]">Upcoming Tasks &amp; Examinations</h2>
                <button type="button" onClick={() => setTab('assignments')} className="text-xs font-semibold text-[#2447a8] hover:underline">
                  View all
                </button>
              </div>
              <div className="divide-y divide-slate-100 text-sm">
                {(dash?.pendingAssignments || []).slice(0, 4).map((a: any) => (
                  <div key={a._id} className="py-2.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium text-[#0b1f4b]">{a.title}</div>
                      <div className="text-xs text-slate-500">Assignment · Due {a.dueDate}</div>
                    </div>
                    <button type="button" onClick={() => setTab('assignments')} className="text-xs font-semibold text-[#2447a8] hover:underline">
                      Open
                    </button>
                  </div>
                ))}
                {(dash?.upcomingExams || []).slice(0, 4).map((ex: any) => (
                  <div key={ex._id} className="py-2.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium text-[#0b1f4b]">{ex.title}</div>
                      <div className="text-xs text-slate-500">Examination · {ex.durationMinutes} mins · {ex.startTime}</div>
                    </div>
                    <button type="button" onClick={() => setTab('exams')} className="text-xs font-semibold text-[#2447a8] hover:underline">
                      Exam Hall
                    </button>
                  </div>
                ))}
                {!(dash?.pendingAssignments?.length || dash?.upcomingExams?.length) && (
                  <p className="py-4 text-xs text-slate-500">No upcoming assignments or scheduled examinations right now.</p>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white border border-slate-200 rounded-lg p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-[#0b1f4b]">Outstanding Fees</h2>
                  <button type="button" onClick={() => setTab('finance')} className="text-xs font-semibold text-[#2447a8] hover:underline">
                    Manage
                  </button>
                </div>
                <p className="mt-2 text-2xl font-bold text-[#0b1f4b] tabular-nums">
                  {formatMoney(dash?.outstandingFees ?? 0, dash?.programme?.currency || 'USD')}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-6">
                <h2 className="text-lg font-bold text-[#0b1f4b] mb-3">Recent Notifications</h2>
                <div className="divide-y divide-slate-100 text-xs">
                  {(dash?.notifications || []).slice(0, 4).map((n: any) => (
                    <div key={n._id} className="py-2">
                      <div className="font-semibold text-[#0b1f4b]">{n.title}</div>
                      <p className="text-slate-600 mt-0.5">{n.message}</p>
                    </div>
                  ))}
                  {!(dash?.notifications?.length) && <p className="text-slate-500">No recent notifications.</p>}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. MY PROFILE */}
      {tab === 'profile' && profile?.student && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() => api('/student/profile', Object.fromEntries(new FormData(e.currentTarget)), 'PATCH'), 'Personal contact details updated.');
            }}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Personal &amp; Emergency Contact Information</h2>
            <p className="text-xs text-slate-500">You may update your contact details, photograph, and emergency contact directly.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="font-medium text-slate-700">
                Phone Number
                <input name="phone" defaultValue={profile.student.phone} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="font-medium text-slate-700">
                Emergency Contact Name
                <input name="emergencyContactName" defaultValue={profile.student.emergencyContactName} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="font-medium text-slate-700">
                Emergency Phone
                <input name="emergencyContactPhone" defaultValue={profile.student.emergencyContactPhone} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="font-medium text-slate-700">
                Relationship
                <input name="emergencyContactRelation" defaultValue={profile.student.emergencyContactRelation} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="font-medium text-slate-700 sm:col-span-2">
                Residential Address
                <input name="address" defaultValue={profile.student.address} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </label>
            </div>
            <div className="flex items-center gap-4 border-t border-slate-100 pt-3">
              <AvatarPhoto
                url={profile.student.avatarUrl || user.avatarUrl}
                name={profile.student.name}
                className="w-16 h-20 rounded-md object-cover border-2 border-[#c9a227]"
                fallbackClassName="w-16 h-20 rounded-md bg-[#0b1f4b] text-[#e7cf82] text-sm font-bold flex items-center justify-center border-2 border-[#c9a227]"
              />
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Update Profile Photo (PNG or JPG — appears on Official Transcript)</label>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    await runAction(async () => {
                      const up = await uploadFile(f);
                      await api('/student/profile', { avatarUrl: up.url }, 'PATCH');
                      onUserUpdated?.({ ...user, avatarUrl: up.url });
                    }, 'Profile photograph uploaded.');
                  }}
                  className="text-xs"
                />
              </div>
            </div>
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white text-xs font-semibold">Save Personal Information</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div>
              <h2 className="text-xl font-bold text-[#0b1f4b]">Official Academic &amp; Identity Record</h2>
              <p className="text-xs text-slate-500">Sensitive fields require Academic Registry approval before taking effect.</p>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-xs bg-[#fbf8ef] p-4 rounded border border-slate-200">
                <div><dt className="text-slate-500">Full Legal Name</dt><dd className="font-semibold text-[#0b1f4b]">{profile.student.name}</dd></div>
                <div><dt className="text-slate-500">Student ID</dt><dd className="font-mono font-semibold">{profile.student.studentId}</dd></div>
                <div><dt className="text-slate-500">Date of Birth</dt><dd className="tabular-nums">{profile.student.dob}</dd></div>
                <div><dt className="text-slate-500">Nationality</dt><dd>{profile.student.nationality}</dd></div>
              </dl>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fd = Object.fromEntries(new FormData(e.currentTarget));
                const payload: any = { reason: fd.reason };
                if (fd.name) payload.name = fd.name;
                if (fd.dob) payload.dob = fd.dob;
                if (fd.nationality) payload.nationality = fd.nationality;
                runAction(() => api('/student/profile-change-request', payload), 'Change request submitted to Academic Registry.');
                e.currentTarget.reset();
              }}
              className="space-y-3 border-t border-slate-200 pt-4"
            >
              <h3 className="text-sm font-bold text-[#0b1f4b]">Request Sensitive Record Correction</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <input name="name" placeholder="New legal name (optional)" className="rounded border border-slate-300 px-2.5 py-2" />
                <input name="dob" type="date" className="rounded border border-slate-300 px-2.5 py-2" />
                <input name="nationality" placeholder="Nationality (optional)" className="rounded border border-slate-300 px-2.5 py-2" />
              </div>
              <input name="reason" required placeholder="Reason for change (required)" className="w-full rounded border border-slate-300 px-3 py-2 text-xs" />
              <button className="px-4 py-2 rounded bg-[#2447a8] text-white text-xs font-semibold">Submit Approval Request</button>
            </form>
            {profile.requests?.length > 0 && (
              <div className="text-xs space-y-1 border-t border-slate-200 pt-3">
                <div className="font-semibold text-slate-700">Recent Requests</div>
                {profile.requests.map((r: any) => (
                  <div key={r._id} className="flex justify-between py-1">
                    <span>{r.reason}</span>
                    <StatusText status={r.status} />
                  </div>
                ))}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErr('');
                setMsg('');
                const form = e.currentTarget;
                try {
                  const res: any = await api('/me/change-password', Object.fromEntries(new FormData(form)));
                  if (res.token) setAuthToken(res.token);
                  if (res.user) onUserUpdated?.(res.user);
                  form.reset();
                  setMsg('Password updated successfully.');
                } catch (error) {
                  setErr((error as Error).message);
                }
              }}
              className="space-y-2 border-t border-slate-200 pt-4 text-xs"
            >
              <h3 className="text-sm font-bold text-[#0b1f4b]">Change Portal Password</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input name="currentPassword" type="password" required placeholder="Current password" className="rounded border border-slate-300 px-3 py-2" />
                <input name="newPassword" type="password" minLength={8} maxLength={72} required placeholder="New password (8+ chars)" className="rounded border border-slate-300 px-3 py-2" />
              </div>
              <button className="px-4 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Change Password</button>
            </form>
          </div>
        </div>
      )}

      {/* 3. MY PROGRAMME */}
      {tab === 'programme' && profile?.programme && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <div className="text-xs text-slate-500">{profile.programme.awardLevel} · {profile.school?.name}</div>
            <h2 className="mt-1 text-2xl font-bold text-[#0b1f4b]">{profile.programme.name}</h2>
            <p className="mt-2 text-sm text-slate-600">{profile.programme.description}</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-slate-200 py-4 text-xs">
            <div><span className="text-slate-500 block">Duration</span><strong className="text-sm text-[#0b1f4b]">{profile.programme.duration}</strong></div>
            <div><span className="text-slate-500 block">Study Mode</span><strong className="text-sm text-[#0b1f4b]">{profile.programme.studyMode}</strong></div>
            <div><span className="text-slate-500 block">Required Credits</span><strong className="text-sm text-[#0b1f4b] tabular-nums">{profile.programme.credits}</strong></div>
            <div><span className="text-slate-500 block">Expected Completion</span><strong className="text-sm text-[#0b1f4b] tabular-nums">{profile.student.expectedYear}</strong></div>
          </div>
          {profile.programme.curriculum?.length > 0 && (
            <div>
              <h3 className="text-base font-bold text-[#0b1f4b] mb-2">Programme Curriculum</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <tr><th className="py-2 text-left">Code</th><th className="py-2 text-left">Module</th><th className="py-2 text-right">Semester</th><th className="py-2 text-right">Credits</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profile.programme.curriculum.map((m: any) => (
                      <tr key={m.code}><td className="py-2 font-mono text-xs whitespace-nowrap">{m.code}</td><td className="py-2">{m.title}</td><td className="py-2 text-right tabular-nums">{m.semesterNumber}</td><td className="py-2 text-right tabular-nums">{m.credits}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. COURSE REGISTRATION */}
      {tab === 'registration' && regData && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-xl font-bold text-[#0b1f4b]">Semester Course Registration</h2>
                <p className="text-xs text-slate-500">
                  {regData.activeSem ? `${regData.activeSem.academicYear} · ${regData.activeSem.name}` : 'Active Semester'} · Total Credits Selected:{' '}
                  <span className="font-mono font-semibold text-[#0b1f4b]">
                    {(regData.registrations || []).reduce((acc: number, r: any) => {
                      const c = (regData.courses || []).find((x: any) => String(x._id) === String(r.courseId));
                      return acc + Number(c?.credits || 0);
                    }, 0)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => runAction(() => api('/student/registrations/submit', {}), 'Course registration submitted for Registrar approval.')}
                className="px-4 py-2 rounded bg-[#c9a227] text-[#0b1f4b] text-xs font-semibold whitespace-nowrap"
              >
                Submit Draft Courses for Approval
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                  <tr><th className="py-2 text-left">Code</th><th className="py-2 text-left">Course Title</th><th className="py-2 text-left">Lecturer</th><th className="py-2 text-right">Credits</th><th className="py-2 text-left">Status</th><th className="py-2 text-right">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(regData.courses || []).map((c: any) => {
                    const reg = (regData.registrations || []).find((r: any) => String(r.courseId) === String(c._id));
                    return (
                      <tr key={c._id}>
                        <td className="py-2.5 font-mono text-xs whitespace-nowrap">{c.code}</td>
                        <td className="py-2.5 font-medium text-[#0b1f4b]">{c.title}</td>
                        <td className="py-2.5 text-xs text-slate-600">{c.lecturerName || 'Assigned Faculty'}</td>
                        <td className="py-2.5 text-right tabular-nums">{c.credits}</td>
                        <td className="py-2.5">{reg ? <StatusText status={reg.status} /> : <span className="text-xs text-slate-400">Available</span>}</td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          {!reg ? (
                            <button
                              type="button"
                              onClick={() => runAction(() => api('/student/registrations', { courseId: c._id }), `Added ${c.code} to draft registration.`)}
                              className="text-xs font-semibold text-[#2447a8] hover:underline"
                            >
                              Register
                            </button>
                          ) : reg.status === 'Draft' ? (
                            <button
                              type="button"
                              onClick={() => runAction(() => api(`/student/registrations/${reg._id}`, undefined, 'DELETE'), `Dropped ${c.code}.`)}
                              className="text-xs font-semibold text-red-700 hover:underline"
                            >
                              Drop Draft
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 5 & 6. MY COURSES & LEARNING MATERIALS (LMS) */}
      {(tab === 'courses' || tab === 'materials') && (
        <div className="space-y-6">
          {!enrolledCourses.length ? (
            <EmptyState
              title="No Approved Courses Yet"
              description="Register for courses and await Academic Registry approval to unlock lessons, lecture notes, and assignments."
              action={<button type="button" onClick={() => setTab('registration')} className="px-4 py-2 rounded bg-[#0b1f4b] text-white text-xs font-semibold">Go to Course Registration</button>}
            />
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {enrolledCourses.map((c) => (
                  <button
                    key={c._id}
                    type="button"
                    onClick={() => setSelectedCourseId(String(c._id))}
                    className={`px-4 py-2 rounded text-xs font-semibold border transition-colors ${
                      String(c._id) === String(selectedCourse?._id)
                        ? 'bg-[#0b1f4b] text-white border-[#0b1f4b]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-[#0b1f4b]'
                    }`}
                  >
                    {c.code}: {c.title}
                  </button>
                ))}
              </div>
              {selectedCourse && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-lg p-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-xs text-slate-500">{selectedCourse.code} · {selectedCourse.credits} Credits · Lecturer: {selectedCourse.lecturerName || 'Faculty'}</div>
                        <h2 className="mt-1 text-2xl font-bold text-[#0b1f4b]">{selectedCourse.title}</h2>
                        <p className="mt-1 text-sm text-slate-600">{selectedCourse.description}</p>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Course Progress</div>
                        <div className="text-xl font-bold text-[#0b1f4b] tabular-nums">{selectedCourse.progress}%</div>
                      </div>
                    </div>
                  </div>

                  {selectedCourse.announcements?.length > 0 && (
                    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
                      <h3 className="text-sm font-bold text-[#0b1f4b]">Course Announcements</h3>
                      {selectedCourse.announcements.map((a: any) => (
                        <div key={a._id} className="text-xs border-t border-slate-100 pt-2">
                          <span className="font-semibold">{a.title}</span> — {a.message}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
                      <h3 className="text-lg font-bold text-[#0b1f4b]">Weekly Lessons &amp; Topics</h3>
                      {selectedCourse.lessons?.length ? (
                        selectedCourse.lessons.map((l: any) => (
                          <div key={l._id} className="border border-slate-200 rounded p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-mono text-[#2447a8]">Week {l.weekNumber}</span>
                              <button
                                type="button"
                                onClick={() => runAction(() => api(`/student/lessons/${l._id}/complete`, {}), 'Lesson progress updated.')}
                                className={`text-xs font-semibold ${l.completed ? 'text-emerald-700' : 'text-slate-600 hover:text-[#0b1f4b]'}`}
                              >
                                {l.completed ? 'Completed ✓' : 'Mark Complete'}
                              </button>
                            </div>
                            <div className="font-semibold text-[#0b1f4b] text-sm">{l.title}</div>
                            {l.summary && <p className="text-xs text-slate-600">{l.summary}</p>}
                            <p className="text-xs text-slate-700 whitespace-pre-line">{l.content}</p>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-500">No weekly lessons published yet.</p>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
                      <h3 className="text-lg font-bold text-[#0b1f4b]">Learning Materials &amp; Resources</h3>
                      {selectedCourse.materials?.length ? (
                        selectedCourse.materials.map((m: any) => (
                          <div key={m._id} className="border border-slate-200 rounded p-4 flex items-start justify-between gap-3">
                            <div>
                              <div className="text-xs text-slate-500">{m.type}</div>
                              <div className="font-semibold text-sm text-[#0b1f4b]">{m.title}</div>
                              {m.description && <p className="text-xs text-slate-600 mt-1">{m.description}</p>}
                            </div>
                            <div className="shrink-0">
                              {m.fileUrl && (m.fileUrl.startsWith('/api/') ? (
                                <button type="button" onClick={() => downloadAuthenticatedPdf(m.fileUrl, m.title || 'material').catch((e) => setErr(e.message))} className="text-xs font-semibold text-[#2447a8] hover:underline">
                                  Download
                                </button>
                              ) : (
                                <a href={m.fileUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#2447a8] hover:underline">
                                  Download
                                </a>
                              ))}
                              {m.externalUrl && (
                                <a href={m.externalUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#2447a8] hover:underline ml-2">
                                  Open Video/Link
                                </a>
                              )}
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-500">No materials uploaded yet.</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 7. ASSIGNMENTS */}
      {tab === 'assignments' && (
        <div className="space-y-6">
          {!enrolledCourses.length ? (
            <EmptyState title="No Active Courses" description="Enrol and obtain approval in courses to view and submit assignments." />
          ) : (
            enrolledCourses.map((c) => (
              <div key={c._id} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <h2 className="text-xl font-bold text-[#0b1f4b]">{c.code} — {c.title}</h2>
                {c.assignments?.length ? (
                  c.assignments.map((a: any) => (
                    <div key={a._id} className="border border-slate-200 rounded p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-[#0b1f4b]">{a.title}</div>
                          <div className="text-xs text-slate-500">Due: {a.dueDate} · Max Marks: {a.maxMarks}</div>
                        </div>
                        {a.submission && <StatusText status={a.submission.status} />}
                      </div>
                      <p className="text-xs text-slate-700">{a.description}</p>
                      {a.submission?.status === 'Graded' && (
                        <div className="bg-[#fbf8ef] border border-slate-200 rounded p-3 text-xs">
                          <strong>Grade:</strong> <span className="font-mono">{a.submission.marks} / {a.maxMarks}</span>
                          {a.submission.feedback && <p className="mt-1 text-slate-600">Feedback: {a.submission.feedback}</p>}
                        </div>
                      )}
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const fd = new FormData(e.currentTarget);
                          const content = String(fd.get('content') || '');
                          const fileInput = e.currentTarget.querySelector('input[type="file"]') as HTMLInputElement | null;
                          await runAction(async () => {
                            let fileUrl = '';
                            if (fileInput?.files?.[0]) {
                              const up = await uploadFile(fileInput.files[0]);
                              fileUrl = up.url;
                            }
                            await api(`/student/assignments/${a._id}/submit`, { content, fileUrl });
                          }, `Submitted assignment "${a.title}".`);
                        }}
                        className="space-y-2 border-t border-slate-100 pt-3"
                      >
                        <textarea
                          name="content"
                          rows={2}
                          required
                          defaultValue={a.submission?.content || ''}
                          placeholder="Enter your assignment response or notes..."
                          className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <input type="file" accept=".pdf,.doc,.docx,.txt" className="text-xs" />
                          <button className="px-4 py-1.5 rounded bg-[#0b1f4b] text-white text-xs font-semibold">
                            {a.submission ? 'Resubmit Assignment' : 'Submit Assignment'}
                          </button>
                        </div>
                      </form>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500">No assignments posted for this course yet.</p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 8. TIMETABLE */}
      {tab === 'timetable' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Weekly Class &amp; Examination Timetable</h2>
          {enrolledCourses.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                  <tr><th className="py-2 text-left">Course</th><th className="py-2 text-left">Schedule</th><th className="py-2 text-left">Room / Virtual Link</th><th className="py-2 text-left">Lecturer</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {enrolledCourses.map((c) => (
                    <tr key={c._id}>
                      <td className="py-3 font-medium text-[#0b1f4b]">{c.code} — {c.title}</td>
                      <td className="py-3 text-xs text-slate-700">{c.schedule || 'Weekly Seminar'}</td>
                      <td className="py-3 text-xs text-slate-600">{c.roomOrLink || 'LMS Classroom'}</td>
                      <td className="py-3 text-xs text-slate-600">{c.lecturerName || 'Assigned Faculty'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Your timetable will populate once course registrations are approved.</p>
          )}
          {exams.length > 0 && (
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-base font-bold text-[#0b1f4b] mb-2">Examination Schedule</h3>
              <div className="divide-y divide-slate-100 text-sm">
                {exams.map((ex) => (
                  <div key={ex._id} className="py-2.5 flex justify-between">
                    <span>{ex.courseCode}: {ex.title}</span>
                    <span className="font-mono text-xs text-slate-600">{ex.startTime} ({ex.durationMinutes} mins)</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 9. EXAMINATIONS */}
      {tab === 'exams' && (
        <div className="space-y-6">
          {activeExam ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-2xl font-bold text-[#0b1f4b]">{activeExam.title}</h2>
                  <p className="text-xs text-slate-500">{activeExam.instructions || 'Answer all questions. Progress auto-saves every 20 seconds.'}</p>
                </div>
                <div className="px-4 py-2 rounded bg-[#0b1f4b] text-white font-mono text-sm font-semibold tabular-nums">
                  Time Remaining: {Math.floor((secondsLeft ?? 0) / 60)}:{String((secondsLeft ?? 0) % 60).padStart(2, '0')}
                </div>
              </div>
              <div className="space-y-5">
                {examQuestions.map((q, idx) => (
                  <div key={q.id} className="border border-slate-200 rounded p-4 space-y-2">
                    <div className="flex justify-between text-xs text-slate-500">
                      <span>Question {idx + 1} ({q.type === 'objective' ? 'Multiple Choice' : 'Theory'})</span>
                      <span className="font-mono">{q.marks} marks</span>
                    </div>
                    <p className="text-sm font-semibold text-[#0b1f4b]">{q.prompt}</p>
                    {q.type === 'objective' && Array.isArray(q.options) ? (
                      <div className="space-y-1.5 pt-1">
                        {q.options.map((opt: string) => (
                          <label key={opt} className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                            <input
                              type="radio"
                              name={`q-${q.id}`}
                              checked={examAnswers[q.id] === opt}
                              onChange={() => setExamAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                    ) : (
                      <textarea
                        rows={4}
                        value={examAnswers[q.id] || ''}
                        onChange={(e) => setExamAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Write your essay / theory answer..."
                        className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => handleSubmitExam(false)}
                  className="px-6 py-2.5 rounded bg-[#0b1f4b] text-white text-sm font-semibold"
                >
                  Submit Examination
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <h2 className="text-2xl font-bold text-[#0b1f4b]">Scheduled Online Examinations</h2>
              {exams.length ? (
                <div className="divide-y divide-slate-100">
                  {exams.map((ex) => (
                    <div key={ex._id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="text-xs text-slate-500">{ex.courseCode} · {ex.courseTitle}</div>
                        <div className="font-bold text-[#0b1f4b]">{ex.title}</div>
                        <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                          Window: {ex.startTime} to {ex.endTime} · Duration: {ex.durationMinutes} mins · {ex.questionCount} Questions ({ex.maxMarks} marks)
                        </div>
                        {ex.attempt && (
                          <div className="mt-1 text-xs">
                            Attempt Status: <StatusText status={ex.attempt.status} />
                            {ex.resultsReleased && ex.attempt.totalScore != null && (
                              <span className="ml-3 font-mono font-semibold text-[#0b1f4b]">
                                Score: {ex.attempt.totalScore} / {ex.maxMarks}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div>
                        {!ex.attempt || ex.attempt.status === 'In Progress' ? (
                          <button
                            type="button"
                            onClick={() => startExam(ex)}
                            className="px-4 py-2 rounded bg-[#c9a227] text-[#0b1f4b] text-xs font-semibold whitespace-nowrap"
                          >
                            {ex.attempt?.status === 'In Progress' ? 'Resume Exam' : 'Start Exam'}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500">
                            {ex.resultsReleased ? 'Results Released' : 'Awaiting Result Release'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">No published examinations are scheduled for your enrolled courses.</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* 10, 11, 12. GRADES, GPA/CGPA, ACADEMIC HISTORY */}
      {(tab === 'results' || tab === 'gpa' || tab === 'history') && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-2xl font-bold text-[#0b1f4b]">
                {tab === 'gpa' ? 'GPA & CGPA Summary' : tab === 'history' ? 'Official Academic History' : 'Approved Grades & Results'}
              </h2>
              <p className="text-xs text-slate-500">Only officially approved semester records appear here.</p>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Cumulative GPA</div>
              <div className="text-2xl font-bold text-[#0b1f4b] tabular-nums">{dash?.cgpa ?? '0.00'}</div>
            </div>
          </div>
          {approvedSems.length ? (
            approvedSems.map((s) => (
              <div key={s._id} className="space-y-2">
                <div className="flex items-center justify-between bg-[#fbf8ef] px-4 py-2 rounded border border-slate-200">
                  <span className="font-semibold text-sm text-[#0b1f4b]">
                    Semester {s.number} · {s.academicYear} ({s.institution})
                  </span>
                  <span className="font-mono text-sm font-semibold text-[#0b1f4b] tabular-nums">Semester GPA: {s.gpa ?? '—'}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                      <tr>
                        <th className="py-2 text-left">Code</th>
                        <th className="py-2 text-left">Course Title</th>
                        <th className="py-2 text-right">Credits</th>
                        <th className="py-2 text-right">Final Mark</th>
                        <th className="py-2 text-center">Grade</th>
                        <th className="py-2 text-right">Points</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(s.modules || []).map((m: any) => (
                        <tr key={m.code}>
                          <td className="py-2 font-mono text-xs">{m.code}</td>
                          <td className="py-2">{m.title}</td>
                          <td className="py-2 text-right tabular-nums">{m.credits}</td>
                          <td className="py-2 text-right tabular-nums">{m.final ?? '—'}</td>
                          <td className="py-2 text-center font-semibold">{m.letter ?? '—'}</td>
                          <td className="py-2 text-right tabular-nums">{m.points ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          ) : (
            <EmptyState title="No Approved Results Yet" description="Official results appear once marked by faculty and approved by Examination Officers." />
          )}
        </div>
      )}

      {/* 13. DISSERTATION / RESEARCH */}
      {tab === 'dissertation' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() => api('/student/dissertation', Object.fromEntries(new FormData(e.currentTarget))), 'Dissertation topic saved.');
            }}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-2xl font-bold text-[#0b1f4b]">Dissertation &amp; Research Portal</h2>
              {dissertation && <StatusText status={dissertation.status} />}
            </div>
            {dissertation?.supervisorName && (
              <p className="text-xs text-slate-600">Assigned Research Supervisor: <strong className="text-[#0b1f4b]">{dissertation.supervisorName}</strong></p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="font-medium text-slate-700">
                Dissertation Title
                <input name="title" required defaultValue={dissertation?.title || ''} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="font-medium text-slate-700">
                Area of Research
                <input name="areaOfResearch" required defaultValue={dissertation?.areaOfResearch || ''} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </label>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Proposal Summary
              <textarea name="proposalSummary" rows={3} required minLength={20} defaultValue={dissertation?.proposalSummary || ''} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white text-xs font-semibold">
              {dissertation ? 'Update Topic & Proposal' : 'Submit Dissertation Topic'}
            </button>
          </form>

          {dissertation && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
                <h3 className="text-lg font-bold text-[#0b1f4b]">Research Milestones</h3>
                {(dissertation.milestones || []).map((m: any) => (
                  <div key={m.id} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm">
                    <span>{m.title}</span>
                    <StatusText status={m.status} />
                  </div>
                ))}
                <h3 className="text-lg font-bold text-[#0b1f4b] pt-3">Supervisor Feedback</h3>
                {(dissertation.feedback || []).length ? (
                  dissertation.feedback.map((f: any, idx: number) => (
                    <div key={idx} className="p-3 bg-[#fbf8ef] rounded border border-slate-200 text-xs">
                      <div className="font-semibold text-[#0b1f4b]">{f.authorName} · {formatDate(f.createdAt)}</div>
                      <p className="mt-1 text-slate-700">{f.message}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500">No supervisor feedback posted yet.</p>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <h3 className="text-lg font-bold text-[#0b1f4b]">Draft &amp; Final Thesis Uploads</h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const fd = new FormData(e.currentTarget);
                    const title = String(fd.get('title') || '');
                    const isFinal = fd.get('isFinal') === 'on';
                    const fileInput = e.currentTarget.querySelector('input[type="file"]') as HTMLInputElement | null;
                    if (!fileInput?.files?.[0]) return void setErr('Select a document file to upload.');
                    await runAction(async () => {
                      const up = await uploadFile(fileInput.files![0]);
                      await api('/student/dissertation/document', { title, url: up.url, isFinal });
                    }, 'Dissertation document uploaded.');
                    e.currentTarget.reset();
                  }}
                  className="space-y-3 text-xs"
                >
                  <input name="title" required placeholder="Document title (e.g. Chapter 2 Draft)" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  <input type="file" accept=".pdf,.doc,.docx" required className="block" />
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="isFinal" />
                    <span>Mark as Final Dissertation Submission</span>
                  </label>
                  <button className="px-4 py-2 rounded bg-[#2447a8] text-white font-semibold">Upload Document</button>
                </form>
                <div className="divide-y divide-slate-100 text-xs pt-2">
                  {(dissertation.documents || []).map((d: any, i: number) => (
                    <div key={i} className="py-2 flex justify-between">
                      <span>{d.title} ({formatDate(d.uploadedAt)})</span>
                      {d.url?.startsWith('/api/') ? (
                        <button type="button" onClick={() => downloadAuthenticatedPdf(d.url, d.title || 'document').catch((e) => setErr(e.message))} className="font-semibold text-[#2447a8] hover:underline">Download</button>
                      ) : (
                        <a href={d.url} target="_blank" rel="noreferrer" className="font-semibold text-[#2447a8] hover:underline">Download</a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 14. FEES AND PAYMENTS */}
      {tab === 'finance' && finData && (() => {
        const invoices: any[] = finData.invoices || [];
        const payments: any[] = finData.payments || [];
        const payableInvoices = invoices.filter((i) => i.status !== 'Paid' && i.status !== 'Waived');
        const activeInvId = payInvoiceId && payableInvoices.some((i) => String(i._id) === payInvoiceId)
          ? payInvoiceId
          : String(payableInvoices[0]?._id || '');
        const selectedInv = payableInvoices.find((i) => String(i._id) === activeInvId) || null;
        const remainingForSelected = selectedInv
          ? Math.max(0, Number(selectedInv.amount || 0) - Number(selectedInv.amountPaid || 0))
          : 0;
        const pendingForSelected = selectedInv ? Number(selectedInv.pendingAmount || 0) : 0;
        const maxSubmittable = Math.max(0, Math.round((remainingForSelected - pendingForSelected) * 100) / 100);
        const invCurrency = selectedInv?.currency || 'USD';
        const METHODS: Array<{ value: typeof payMethod; label: string; desc: string }> = [
          { value: 'Bank Transfer', label: 'Bank Transfer', desc: 'Wire / ACH reference' },
          { value: 'Card Gateway', label: 'Card Gateway', desc: 'Online card receipt' },
          { value: 'Mobile Payment', label: 'Mobile Payment', desc: 'Mobile money ref' },
          { value: 'Institutional Grant', label: 'Institutional Grant', desc: 'Sponsor / scholarship' },
        ];

        const handlePaySubmit = async (e: FormEvent) => {
          e.preventDefault();
          if (!selectedInv || paySubmitting) return;
          const numericAmount = Number(payAmount);
          if (!Number.isFinite(numericAmount) || numericAmount < 0.01) {
            setPayOutcome({
              kind: 'error',
              error: 'Please enter a valid payment amount greater than zero.',
              attemptedAmount: payAmount,
              attemptedRef: payRef,
              attemptedMethod: payMethod,
            });
            return;
          }
          if (numericAmount > maxSubmittable) {
            setPayOutcome({
              kind: 'error',
              error:
                maxSubmittable <= 0
                  ? `Your full remaining balance (${formatMoney(remainingForSelected, invCurrency)}) is already pending Finance Office verification.`
                  : `Entered amount exceeds the maximum amount available to submit (${formatMoney(maxSubmittable, invCurrency)}).`,
              attemptedAmount: payAmount,
              attemptedRef: payRef,
              attemptedMethod: payMethod,
            });
            return;
          }
          setPaySubmitting(true);
          setErr('');
          setMsg('');
          try {
            const res: any = await api('/student/payments', {
              invoiceId: activeInvId,
              amount: numericAmount,
              method: payMethod,
              transactionRef: payRef.trim(),
            });
            setPayOutcome({
              kind: 'pending',
              payment: res.payment,
              message: res.message || 'Your payment reference has been received and is awaiting Finance Office verification.',
            });
            setPayAmount('');
            setPayRef('');
            await loadAll();
          } catch (error) {
            setPayOutcome({
              kind: 'error',
              error: (error as Error).message || 'We could not submit your payment reference. Please check your details and try again.',
              attemptedAmount: payAmount,
              attemptedRef: payRef,
              attemptedMethod: payMethod,
            });
          } finally {
            setPaySubmitting(false);
          }
        };

        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard label="Total Billed" value={formatMoney(finData.summary?.totalBilled)} />
              <StatCard
                label="Verified Paid"
                value={formatMoney(finData.summary?.totalPaid)}
                sub={`${finData.summary?.verifiedCount || 0} confirmed`}
              />
              <StatCard
                label="Pending Review"
                value={formatMoney(finData.summary?.totalPending || 0)}
                sub={`${finData.summary?.pendingCount || 0} awaiting verification`}
              />
              <StatCard label="Outstanding Balance" value={formatMoney(finData.summary?.outstanding)} />
            </div>

            {payOutcome?.kind === 'pending' && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <Clock className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold text-[#0b1f4b]">Payment Submitted — Pending Verification</h3>
                    <p className="text-sm text-slate-700 mt-1">{payOutcome.message}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-white border border-amber-200 rounded-md p-4 text-xs">
                  <div>
                    <div className="text-slate-500">Receipt Reference</div>
                    <div className="font-mono font-semibold text-[#0b1f4b] mt-0.5">{payOutcome.payment?.receiptNumber}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Amount Submitted</div>
                    <div className="font-bold text-[#0b1f4b] tabular-nums mt-0.5">
                      {formatMoney(payOutcome.payment?.amount, payOutcome.payment?.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Payment Method</div>
                    <div className="font-medium text-slate-800 mt-0.5">{payOutcome.payment?.method}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Transaction Reference</div>
                    <div className="font-mono text-slate-800 mt-0.5 break-all">{payOutcome.payment?.transactionRef}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setReceiptModal(payOutcome.payment)}
                    className="px-4 py-2 rounded bg-[#0b1f4b] text-white text-xs font-semibold hover:bg-[#14306e]"
                  >
                    View Submission Summary
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayOutcome(null)}
                    className="px-4 py-2 rounded border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}

            {payOutcome?.kind === 'error' && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-6 space-y-3">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold text-red-900">Payment Submission Unsuccessful</h3>
                    <p className="text-sm text-red-800 mt-1">{payOutcome.error}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setPayOutcome(null)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-red-700 text-white font-semibold hover:bg-red-800"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Review &amp; Retry
                  </button>
                  <span className="text-slate-600">Your entered details have been kept in the form below.</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-3">
                <div>
                  <h2 className="text-xl font-bold text-[#0b1f4b]">Fee Invoices</h2>
                  <p className="text-xs text-slate-500">All tuition and academic fee invoices assigned to your account.</p>
                </div>
                {invoices.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                        <tr>
                          <th className="py-2 text-left">Invoice</th>
                          <th className="py-2 text-left">Fee Type</th>
                          <th className="py-2 text-right">Amount</th>
                          <th className="py-2 text-right">Paid</th>
                          <th className="py-2 text-left">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {invoices.map((inv: any) => (
                          <tr key={inv._id}>
                            <td className="py-2.5 font-mono text-xs whitespace-nowrap">
                              {inv.invoiceNumber}
                              {inv.dueDate && <div className="text-[11px] font-sans text-slate-500">Due {formatDate(inv.dueDate)}</div>}
                            </td>
                            <td className="py-2.5">
                              <div className="font-medium text-[#0b1f4b]">{inv.feeType}</div>
                              <div className="text-xs text-slate-500">{inv.description}</div>
                            </td>
                            <td className="py-2.5 text-right tabular-nums whitespace-nowrap">{formatMoney(inv.amount, inv.currency)}</td>
                            <td className="py-2.5 text-right tabular-nums whitespace-nowrap">
                              {formatMoney(inv.amountPaid, inv.currency)}
                              {Number(inv.pendingAmount || 0) > 0 && (
                                <div className="text-[11px] text-amber-700">+{formatMoney(inv.pendingAmount, inv.currency)} pending</div>
                              )}
                            </td>
                            <td className="py-2.5"><StatusText status={inv.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState
                    title="No Invoices Issued Yet"
                    description="Your tuition and fee invoices will appear here once issued by the Finance Office."
                  />
                )}
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4 self-start">
                <div>
                  <h2 className="text-xl font-bold text-[#0b1f4b]">Submit Fee Payment</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Online payment references are verified by the Finance Office before your invoice balance is updated.
                  </p>
                </div>

                {!payableInvoices.length ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="text-xs text-emerald-900">
                      <div className="font-semibold text-sm">No Outstanding Invoices</div>
                      <p className="mt-1 text-emerald-800">
                        {invoices.length
                          ? 'All issued invoices on your account have been settled or waived.'
                          : 'There are currently no fee invoices requiring payment.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handlePaySubmit} className="space-y-4">
                    <label className="block text-xs font-medium text-slate-700">
                      Select Invoice
                      <select
                        name="invoiceId"
                        required
                        value={activeInvId}
                        onChange={(e) => {
                          setPayInvoiceId(e.target.value);
                          setPayOutcome(null);
                        }}
                        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm bg-white"
                      >
                        {payableInvoices.map((i: any) => {
                          const rem = Math.max(0, Number(i.amount || 0) - Number(i.amountPaid || 0));
                          return (
                            <option key={i._id} value={i._id}>
                              {i.invoiceNumber} — {i.feeType} (Balance {formatMoney(rem, i.currency)})
                            </option>
                          );
                        })}
                      </select>
                    </label>

                    {selectedInv && (
                      <div className="bg-[#fbf8ef] border border-[#e6dcc0] rounded p-3 text-xs space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Invoice Total</span>
                          <span className="font-semibold tabular-nums">{formatMoney(selectedInv.amount, invCurrency)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Remaining Balance</span>
                          <span className="font-semibold text-[#0b1f4b] tabular-nums">{formatMoney(remainingForSelected, invCurrency)}</span>
                        </div>
                        {pendingForSelected > 0 && (
                          <div className="flex justify-between text-amber-800">
                            <span>Already Pending Review</span>
                            <span className="font-semibold tabular-nums">{formatMoney(pendingForSelected, invCurrency)}</span>
                          </div>
                        )}
                        <div className="flex justify-between border-t border-[#e6dcc0] pt-1">
                          <span className="text-slate-700 font-medium">Available to Submit</span>
                          <span className="font-bold text-[#0b1f4b] tabular-nums">{formatMoney(maxSubmittable, invCurrency)}</span>
                        </div>
                      </div>
                    )}

                    <label className="block text-xs font-medium text-slate-700">
                      Amount ({invCurrency})
                      <div className="mt-1 flex gap-2">
                        <input
                          name="amount"
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={maxSubmittable > 0 ? maxSubmittable : undefined}
                          required
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          placeholder="0.00"
                          className="flex-1 rounded border border-slate-300 px-3 py-2 text-sm tabular-nums"
                        />
                        {maxSubmittable > 0 && (
                          <button
                            type="button"
                            onClick={() => setPayAmount(maxSubmittable.toFixed(2))}
                            className="px-3 py-2 rounded border border-slate-300 text-xs font-semibold text-[#0b1f4b] hover:bg-slate-50 whitespace-nowrap"
                          >
                            Pay Full
                          </button>
                        )}
                      </div>
                    </label>

                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-slate-700">Payment Method</div>
                      <div className="grid grid-cols-2 gap-2">
                        {METHODS.map((m) => {
                          const active = payMethod === m.value;
                          return (
                            <button
                              key={m.value}
                              type="button"
                              onClick={() => setPayMethod(m.value)}
                              className={`text-left p-2.5 rounded border text-xs transition-colors ${
                                active
                                  ? 'border-[#0b1f4b] bg-[#0b1f4b] text-white'
                                  : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400'
                              }`}
                            >
                              <div className="font-semibold leading-tight">{m.label}</div>
                              <div className={`text-[11px] mt-0.5 ${active ? 'text-slate-200' : 'text-slate-500'}`}>{m.desc}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="block text-xs font-medium text-slate-700">
                      Bank / Gateway Transaction Reference
                      <input
                        name="transactionRef"
                        required
                        minLength={2}
                        maxLength={200}
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder="e.g. TXN-2026-884920"
                        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={paySubmitting || maxSubmittable <= 0}
                      className="w-full py-2.5 rounded bg-[#0b1f4b] text-white text-xs font-semibold hover:bg-[#14306e] disabled:opacity-50"
                    >
                      {paySubmitting
                        ? 'Submitting Payment Reference...'
                        : maxSubmittable <= 0
                          ? 'Full Balance Pending Verification'
                          : 'Submit Payment for Verification'}
                    </button>
                  </form>
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <div>
                <h2 className="text-xl font-bold text-[#0b1f4b]">Payment History &amp; Receipts</h2>
                <p className="text-xs text-slate-500">Track submitted payments, Finance Office review outcomes, and printable receipts.</p>
              </div>
              {payments.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                      <tr>
                        <th className="py-2 text-left">Receipt No.</th>
                        <th className="py-2 text-left">Date</th>
                        <th className="py-2 text-left">Reference</th>
                        <th className="py-2 text-left">Method</th>
                        <th className="py-2 text-right">Amount</th>
                        <th className="py-2 text-left">Status</th>
                        <th className="py-2 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payments.map((p: any) => (
                        <tr key={p._id}>
                          <td className="py-2.5 font-mono text-xs whitespace-nowrap">{p.receiptNumber}</td>
                          <td className="py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(p.createdAt)}</td>
                          <td className="py-2.5 font-mono text-xs break-all">
                            {p.transactionRef}
                            {p.status === 'Failed' && p.notes && (
                              <div className="font-sans text-[11px] text-red-700 mt-0.5">{p.notes}</div>
                            )}
                          </td>
                          <td className="py-2.5 text-xs whitespace-nowrap">{p.method}</td>
                          <td className="py-2.5 text-right tabular-nums whitespace-nowrap font-medium">{formatMoney(p.amount, p.currency)}</td>
                          <td className="py-2.5"><StatusText status={p.status} /></td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setReceiptModal(p)}
                              className="text-xs font-semibold text-[#2447a8] hover:underline"
                            >
                              {p.status === 'Verified' ? 'View Receipt' : 'View Details'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title="No Payments Submitted"
                  description="When you submit a fee payment reference, its status and receipt will appear here."
                />
              )}
            </div>

            <Modal
              open={Boolean(receiptModal)}
              title={receiptModal?.status === 'Verified' ? 'Official GGI Payment Receipt' : 'Payment Transaction Summary'}
              onClose={() => setReceiptModal(null)}
            >
              {receiptModal && (() => {
                const inv = invoices.find((i) => String(i._id) === String(receiptModal.invoiceId));
                return (
                  <div className="space-y-4 text-sm">
                    <div className="border-b-2 border-[#c9a227] pb-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-serif text-lg font-bold text-[#0b1f4b]">Global Graduate Institute (GGI)</div>
                        <div className="text-xs text-slate-500">Finance Office · Official Transaction Record</div>
                      </div>
                      <StatusText status={receiptModal.status} />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#fbf8ef] border border-[#e6dcc0] rounded-lg p-4">
                      <div>
                        <div className="text-slate-500">Receipt Number</div>
                        <div className="font-mono font-semibold text-[#0b1f4b] mt-0.5">{receiptModal.receiptNumber}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Amount ({receiptModal.currency || 'USD'})</div>
                        <div className="text-base font-bold text-[#0b1f4b] tabular-nums">{formatMoney(receiptModal.amount, receiptModal.currency)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Invoice Number</div>
                        <div className="font-mono text-slate-800 mt-0.5">{inv?.invoiceNumber || '—'}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Fee Category</div>
                        <div className="text-slate-800 mt-0.5">{inv?.feeType || '—'}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Payment Method</div>
                        <div className="text-slate-800 mt-0.5">{receiptModal.method}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Transaction Reference</div>
                        <div className="font-mono text-slate-800 mt-0.5 break-all">{receiptModal.transactionRef}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Submitted Date</div>
                        <div className="text-slate-800 mt-0.5">{formatDate(receiptModal.createdAt)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Verified Date</div>
                        <div className="text-slate-800 mt-0.5">{receiptModal.verifiedAt ? formatDate(receiptModal.verifiedAt) : 'Pending Finance Review'}</div>
                      </div>
                    </div>
                    {receiptModal.notes && (
                      <div className="border border-slate-200 rounded p-3 text-xs">
                        <div className="font-semibold text-slate-700 mb-1">Finance Office Notes</div>
                        <p className="text-slate-600">{receiptModal.notes}</p>
                      </div>
                    )}
                    <div className="flex justify-end gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#0b1f4b] text-white text-xs font-semibold hover:bg-[#14306e]"
                      >
                        <Printer className="w-3.5 h-3.5" /> Print Receipt
                      </button>
                    </div>
                  </div>
                );
              })()}
            </Modal>
          </div>
        );
      })()}

      {/* 15. NOTIFICATIONS */}
      {tab === 'notifications' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold text-[#0b1f4b]">Notifications</h2>
            <button
              type="button"
              onClick={() => runAction(() => api('/notifications/read', {}), 'All notifications marked as read.')}
              className="text-xs font-semibold text-[#2447a8] hover:underline"
            >
              Mark all read
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {notifs.map((n) => (
              <div key={n._id} className="py-3 flex justify-between gap-4">
                <div>
                  <div className="font-semibold text-sm text-[#0b1f4b]">{n.title}</div>
                  <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                </div>
                <span className="text-xs text-slate-400 tabular-nums shrink-0">{formatDate(n.createdAt)}</span>
              </div>
            ))}
            {!notifs.length && <p className="text-sm text-slate-500">No notifications.</p>}
          </div>
        </div>
      )}

      {/* 16. SUPPORT */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const ok = await runAction(
                () => api('/support/tickets', Object.fromEntries(new FormData(form))),
                'Support ticket created.'
              );
              if (ok) form.reset();
            }}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Create Support Ticket</h2>
            <input name="subject" required placeholder="Subject" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <select name="category" className="w-full rounded border border-slate-300 px-3 py-2 text-sm">
              <option>Academic Registry</option>
              <option>LMS &amp; Technical</option>
              <option>Finance &amp; Billing</option>
              <option>Examinations</option>
            </select>
            <textarea name="message" rows={4} required placeholder="Describe your request..." className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white text-xs font-semibold">Submit Ticket</button>
          </form>
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h2 className="text-xl font-bold text-[#0b1f4b]">My Support Tickets</h2>
            {tickets.map((t) => (
              <div key={t._id} className="border border-slate-200 rounded p-4 space-y-2">
                <div className="flex justify-between">
                  <strong className="text-sm text-[#0b1f4b]">{t.subject}</strong>
                  <StatusText status={t.status} />
                </div>
                <p className="text-xs text-slate-600">{t.message}</p>
                {(t.replies || []).map((r: any, idx: number) => (
                  <div key={idx} className="bg-[#fbf8ef] p-2 rounded text-xs">
                    <strong>{r.senderName} ({r.senderRole}):</strong> {r.message}
                  </div>
                ))}
              </div>
            ))}
            {!tickets.length && <p className="text-xs text-slate-500">No support tickets submitted.</p>}
          </div>
        </div>
      )}

      {/* 17. TRANSCRIPT REQUESTS */}
      {tab === 'transcripts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const ok = await runAction(
                () => api('/student/transcript-requests', Object.fromEntries(new FormData(form))),
                'Transcript request submitted to Academic Registry.'
              );
              if (ok) form.reset();
            }}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Request Official Transcript</h2>
            <input name="purpose" required placeholder="Purpose (e.g. Employer Verification / Doctoral Application)" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <select name="deliveryType" className="w-full rounded border border-slate-300 px-3 py-2 text-sm">
              <option>Digital PDF</option>
              <option>Official Seal Copy</option>
            </select>
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white text-xs font-semibold">Submit Request</button>
          </form>
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h2 className="text-xl font-bold text-[#0b1f4b]">Issued Transcripts &amp; Requests</h2>
            {officialDocs.filter((d) => d.type === 'Transcript').map((d) => (
              <div key={d.code} className="border border-slate-200 rounded p-3 flex items-center justify-between text-xs">
                <div>
                  <strong className="text-[#0b1f4b]">Official Transcript · {d.code}</strong>
                  <div className="text-slate-500">Issued {formatDate(d.issuedAt || d.createdAt)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadAuthenticatedPdf(`/api/my/credentials/${d.code}/pdf`, `Transcript-${d.code}.pdf`).catch((e) => setErr(e.message))}
                  className="font-semibold text-[#2447a8] hover:underline"
                >
                  Download PDF
                </button>
              </div>
            ))}
            {trRequests.map((r) => (
              <div key={r._id} className="border-t border-slate-100 pt-2 flex justify-between text-xs">
                <span>{r.purpose} ({r.deliveryType})</span>
                <StatusText status={r.status} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 18. CERTIFICATES */}
      {tab === 'certificates' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Award Certificates</h2>
          {officialDocs.filter((d) => d.type === 'Certificate').length ? (
            <div className="space-y-3">
              {officialDocs
                .filter((d) => d.type === 'Certificate')
                .map((d) => (
                  <div key={d.code} className="border border-slate-200 rounded p-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="font-bold text-[#0b1f4b]">Graduation Certificate · {d.code}</div>
                      <div className="text-xs text-slate-500">Issued {formatDate(d.issuedAt || d.createdAt)}</div>
                    </div>
                    <div className="flex gap-4 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => downloadAuthenticatedPdf(`/api/my/credentials/${d.code}/pdf`, `Certificate-${d.code}.pdf`).catch((e) => setErr(e.message))}
                        className="text-[#2447a8] hover:underline"
                      >
                        Download Official PDF
                      </button>
                      <a href={`/verify/${d.code}`} target="_blank" rel="noreferrer" className="text-[#0b1f4b] hover:underline">
                        Public Verification Link
                      </a>
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <EmptyState
              title="No Certificates Issued Yet"
              description="Graduation certificates are issued by the Academic Registry following Senate graduation approval."
            />
          )}
        </div>
      )}
    </PortalLayout>
  );
}
