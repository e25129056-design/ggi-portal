import { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  History,
  Layers,
  LayoutDashboard,
  Lock,
  Pencil,
  Plus,
  Scale,
  ScrollText,
  Settings,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { AcademicYearRecord, api, AWARD_LEVELS, downloadAuthenticatedPdf, formatDate, formatMoney, normalizeAcademicEvent, ROLES, STUDY_MODES, uploadFile, User } from '../lib/api';
import { AvatarPhoto, Modal, NavItem, PortalLayout, StatCard, StatusText } from '../components/Shell';
import { EditCourseModal, EditCredentialModal, EditProgrammeModal, EditStudentModal } from '../components/AdminEditModals';
import { FinanceViews, GovernanceViews } from './AdminOpsViews';

type CourseEntryRow = {
  code: string;
  title: string;
  credits: string;
  assignment: string;
  exam: string;
  final: string;
  letter: string;
};

const blankCourseRow = (): CourseEntryRow => ({
  code: '',
  title: '',
  credits: '15',
  assignment: '',
  exam: '',
  final: '',
  letter: '',
});

const ALL_ADMIN_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'users', label: 'Users and Roles', icon: <Users className="w-4 h-4" /> },
  { id: 'admissions', label: 'Admissions', icon: <UserPlus className="w-4 h-4" /> },
  { id: 'students', label: 'Students', icon: <UserCheck className="w-4 h-4" /> },
  { id: 'lecturers', label: 'Lecturers', icon: <Users className="w-4 h-4" /> },
  { id: 'schools', label: 'Schools / Faculties', icon: <Building2 className="w-4 h-4" /> },
  { id: 'programmes', label: 'Programmes', icon: <GraduationCap className="w-4 h-4" /> },
  { id: 'calendar', label: 'Academic Calendar', icon: <CalendarDays className="w-4 h-4" /> },
  { id: 'semesters', label: 'Semesters', icon: <Layers className="w-4 h-4" /> },
  { id: 'coursereg', label: 'Course Registration', icon: <ClipboardList className="w-4 h-4" /> },
  { id: 'lms', label: 'LMS Content', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'exams', label: 'Examinations', icon: <FileSpreadsheet className="w-4 h-4" /> },
  { id: 'gradescale', label: 'Grading Scale', icon: <Scale className="w-4 h-4" /> },
  { id: 'resultsapproval', label: 'Results Approval', icon: <CheckSquare className="w-4 h-4" /> },
  { id: 'gparules', label: 'GPA Rules', icon: <Award className="w-4 h-4" /> },
  { id: 'academichistory', label: 'Academic History', icon: <History className="w-4 h-4" /> },
  { id: 'graduation', label: 'Graduation Approval', icon: <GraduationCap className="w-4 h-4" /> },
  { id: 'certificates', label: 'Certificates', icon: <FileCheck2 className="w-4 h-4" /> },
  { id: 'transcripts', label: 'Transcripts', icon: <ScrollText className="w-4 h-4" /> },
  { id: 'finance', label: 'Finance and Payments', icon: <CreditCard className="w-4 h-4" /> },
  { id: 'finreports', label: 'Finance Reports', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'cms', label: 'CMS and Content', icon: <FileText className="w-4 h-4" /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" /> },
  { id: 'reports', label: 'Reports', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'security', label: 'Security', icon: <Lock className="w-4 h-4" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  { id: 'audit', label: 'Audit Logs', icon: <ShieldAlert className="w-4 h-4" /> },
];

export function AdminPortal({
  user,
  onSignOut,
  onGoPublic,
}: {
  user: User;
  onSignOut: () => void;
  onGoPublic: () => void;
}) {
  const role = user.role;
  const isSuper = role === 'Super Administrator';
  const isAdmin = isSuper || role === 'Administrator';
  const isRegistry = isAdmin || role === 'Registrar' || role === 'Academic Registrar';
  const isDirector = isAdmin || role === 'Academic Director';
  const isAdmissions = isAdmin || isRegistry || role === 'Admissions Officer';
  const isFinance = isAdmin || role === 'Finance Officer';
  const isExamOfficer = isDirector || role === 'Examination Officer';

  const visibleNav = ALL_ADMIN_NAV.filter((item) => {
    if (isAdmin) return true;
    if (['dashboard', 'notifications', 'reports'].includes(item.id)) return true;
    if (item.id === 'admissions') return isAdmissions;
    if (['students', 'coursereg', 'academichistory', 'certificates', 'transcripts'].includes(item.id)) return isRegistry;
    if (['schools', 'programmes', 'calendar', 'semesters', 'lecturers', 'lms', 'gparules', 'graduation'].includes(item.id)) return isDirector;
    if (['exams', 'resultsapproval'].includes(item.id)) return isExamOfficer;
    if (['finance', 'finreports'].includes(item.id)) return isFinance;
    return false;
  });

  const [tab, setTab] = useState('dashboard');
  const [dash, setDash] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [lecturers, setLecturers] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [allStudents, setAllStudents] = useState<any[]>([]);
  const [stuTotal, setStuTotal] = useState(0);
  const [stuQuery, setStuQuery] = useState('');
  const [stuPage, setStuPage] = useState(1);
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [stuSemesters, setStuSemesters] = useState<any[]>([]);
  const [gradCheck, setGradCheck] = useState<any>(null);
  const [profileRequests, setProfileRequests] = useState<any[]>([]);
  const [schools, setSchools] = useState<any[]>([]);
  const [programmes, setProgrammes] = useState<any[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYearRecord[]>([]);
  const [semesterConfigs, setSemesterConfigs] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [lmsOverview, setLmsOverview] = useState<any[]>([]);
  const [adminExams, setAdminExams] = useState<any[]>([]);
  const [pendingSemesters, setPendingSemesters] = useState<any[]>([]);
  const [gradeScale, setGradeScale] = useState<any>(null);
  const [gpaRules, setGpaRules] = useState<any>(null);
  const [credentials, setCredentials] = useState<any[]>([]);
  const [transcriptRequests, setTranscriptRequests] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [finReport, setFinReport] = useState<any>(null);
  const [cmsItems, setCmsItems] = useState<any[]>([]);
  const [instSettings, setInstSettings] = useState<any>(null);
  const [integrations, setIntegrations] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditQuery, setAuditQuery] = useState('');
  const [reports, setReports] = useState<any>(null);
  const [tickets, setTickets] = useState<any[]>([]);
  const [contactMsgs, setContactMsgs] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [portalCredModal, setPortalCredModal] = useState<{
    studentMongoId: string;
    studentName: string;
    studentCode: string;
    email: string;
    initialPassword?: string;
    suggestedInitialPassword?: string;
    passwordApplied?: boolean;
    loginUrl: string;
    link: string;
  } | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);
  const [stuCredentials, setStuCredentials] = useState<any[]>([]);
  const [histIsHistorical, setHistIsHistorical] = useState(true);
  const [histInstitution, setHistInstitution] = useState('Global Graduate Institute');
  const [histNumber, setHistNumber] = useState('1');
  const [histAcademicYear, setHistAcademicYear] = useState('2024/2025');
  const [histStartDate, setHistStartDate] = useState('2024-09-02');
  const [histEndDate, setHistEndDate] = useState('2024-12-20');
  const [histGradeMode, setHistGradeMode] = useState<'final' | 'split' | 'letter'>('final');
  const [histModules, setHistModules] = useState<CourseEntryRow[]>([blankCourseRow()]);
  const [histEditingId, setHistEditingId] = useState<string | null>(null);
  const [copiedDocCode, setCopiedDocCode] = useState<string | null>(null);
  const [lastIssuedDoc, setLastIssuedDoc] = useState<{ code: string; type: string; verificationUrl: string } | null>(null);
  const [docIssueDate, setDocIssueDate] = useState('');
  const [editingProgramme, setEditingProgramme] = useState<any>(null);
  const [editingCourse, setEditingCourse] = useState<any>(null);
  const [editingStudent, setEditingStudent] = useState<any>(null);
  const [editingCredential, setEditingCredential] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadAll = async () => {
    setErr('');
    try {
      const [
        d,
        sc,
        pr,
        st,
        ay,
        scfg,
        crs,
        regs,
        pend,
        gs,
        gr,
        tr,
        rep,
        notifs,
        tks,
        cmsgs,
      ] = await Promise.all([
        api('/admin/dashboard').catch(() => null),
        api<any[]>('/schools').catch(() => []),
        api<any[]>('/programmes').catch(() => []),
        api<any[]>(`/students?page=${stuPage}&limit=50&q=${encodeURIComponent(stuQuery)}`).catch((e) => {
          setErr((prev) => prev || `Could not load students: ${(e as Error).message}`);
          return null;
        }),
        api<AcademicYearRecord[]>('/academic-years').catch(() => []),
        api<any[]>('/semester-configs').catch(() => []),
        api<any[]>('/courses').catch(() => []),
        api<any[]>('/registrations').catch(() => []),
        api<any[]>('/results/pending').catch(() => []),
        api('/grade-scale').catch(() => null),
        api('/gpa-rules').catch(() => null),
        api<any[]>('/transcript-requests').catch(() => []),
        api('/admin/reports').catch(() => null),
        api<any[]>('/notifications').catch(() => []),
        api<any[]>('/support/tickets').catch(() => []),
        api<any[]>('/admin/contact-messages').catch(() => []),
      ]);
      setDash(d);
      setSchools(sc);
      setProgrammes(pr);
      if (st !== null) setStudents(st);
      // Load full directory (up to 200) so dropdowns never lose students past page 1
      api<any[]>('/students?limit=200')
        .then((full) => {
          setAllStudents(full);
          setStuTotal(Math.max(full.length, d?.totalStudents ?? full.length));
        })
        .catch(() => {});
      setAcademicYears(ay);
      setSemesterConfigs(scfg);
      setCourses(crs);
      setRegistrations(regs);
      setPendingSemesters(pend);
      setGradeScale(gs);
      setGpaRules(gr);
      setTranscriptRequests(tr);
      setReports(rep);
      setNotifications(notifs);
      setTickets(tks);
      setContactMsgs(cmsgs);

      if (isAdmin) {
        const [u, c, inst, integ, aud] = await Promise.all([
          api<any[]>('/users').catch(() => []),
          api<any[]>('/cms').catch(() => []),
          api('/settings/institutional').catch(() => null),
          api('/settings/integrations').catch(() => null),
          api<any[]>(`/audit-logs?q=${encodeURIComponent(auditQuery)}`).catch(() => []),
        ]);
        setUsers(u);
        setCmsItems(c);
        setInstSettings(inst);
        setIntegrations(integ);
        setAuditLogs(aud);
      }
      if (isAdmissions) setApplications(await api<any[]>('/admissions').catch(() => []));
      if (isDirector) {
        const [lecs, lms] = await Promise.all([
          api<any[]>('/lecturers').catch(() => []),
          api<any[]>('/admin/lms-overview').catch(() => []),
        ]);
        setLecturers(lecs);
        setLmsOverview(lms);
      }
      if (isExamOfficer) setAdminExams(await api<any[]>('/admin/exams').catch(() => []));
      if (isRegistry) {
        const [prs, creds] = await Promise.all([
          api<any[]>('/profile-requests').catch(() => []),
          api<any[]>('/credentials').catch((e) => {
            setErr((prev) => prev || `Could not load issued credentials: ${(e as Error).message}`);
            return null;
          }),
        ]);
        setProfileRequests(prs);
        if (creds !== null) setCredentials(creds);
      }
      if (isFinance) {
        const [invs, pays, frep] = await Promise.all([
          api<any[]>('/finance/invoices').catch(() => []),
          api<any[]>('/finance/payments').catch(() => []),
          api('/finance/reports').catch(() => null),
        ]);
        setInvoices(invs);
        setPayments(pays);
        setFinReport(frep);
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  useEffect(() => {
    loadAll();
  }, [stuQuery, stuPage, auditQuery]);

  const openStudentRecord = async (s: any) => {
    const switched = String(selectedStudent?._id || '') !== String(s._id || '');
    setSelectedStudent(s);
    if (switched) {
      setHistEditingId(null);
      setLastIssuedDoc(null);
      setHistModules([blankCourseRow()]);
    }
    const [freshStu, sems, chk, creds] = await Promise.all([
      api(`/students/${s._id}`).catch(() => s),
      api<any[]>(`/students/${s._id}/semesters`).catch(() => []),
      api(`/students/${s._id}/graduation-check`).catch(() => null),
      api<any[]>(`/students/${s._id}/credentials`).catch(() => []),
    ]);
    setSelectedStudent(freshStu || s);
    setStuSemesters(sems);
    setGradCheck(chk);
    setStuCredentials(creds);
    if (switched) {
      const maxSem = sems.reduce((mx: number, item: any) => Math.max(mx, Number(item.number || 0)), 0);
      setHistNumber(String(maxSem + 1));
    }
  };

  const populateSemesterForEdit = (sem: any) => {
    setHistEditingId(sem._id);
    setHistIsHistorical(Boolean(sem.isHistorical));
    setHistInstitution(sem.institution || 'Global Graduate Institute');
    setHistNumber(String(sem.number || 1));
    setHistAcademicYear(sem.academicYear || '2024/2025');
    setHistStartDate(sem.startDate || '2024-09-02');
    setHistEndDate(sem.endDate || '2024-12-20');
    const mods: CourseEntryRow[] = (sem.modules || []).map((m: any) => ({
      code: m.code || '',
      title: m.title || '',
      credits: String(m.credits ?? 15),
      assignment: m.assignment !== undefined ? String(m.assignment) : '',
      exam: m.exam !== undefined ? String(m.exam) : '',
      final: m.final !== undefined ? String(m.final) : '',
      letter: m.letter || '',
    }));
    setHistModules(mods.length ? mods : [blankCourseRow()]);
    if (mods.some((m) => m.assignment !== '' && m.exam !== '' && m.assignment !== m.final)) {
      setHistGradeMode('split');
    } else if (mods.some((m) => m.final !== '')) {
      setHistGradeMode('final');
    } else if (mods.some((m) => m.letter !== '')) {
      setHistGradeMode('letter');
    }
  };

  const submitHistoricalSemester = async (action: 'draft' | 'submit' | 'approve') => {
    if (!selectedStudent) return;
    const cleanedModules = histModules
      .filter((r) => r.code.trim() && r.title.trim())
      .map((r) => {
        const base: any = {
          code: r.code.trim().toUpperCase(),
          title: r.title.trim(),
          credits: Number(r.credits || 0),
        };
        if (histGradeMode === 'split') {
          if (r.assignment !== '' && r.exam !== '') {
            base.assignment = Number(r.assignment);
            base.exam = Number(r.exam);
          }
        } else if (histGradeMode === 'final') {
          if (r.final !== '') {
            base.final = Number(r.final);
          }
        } else if (histGradeMode === 'letter') {
          if (r.letter.trim()) {
            base.letter = r.letter.trim();
          }
        }
        return base;
      });
    if (!cleanedModules.length) {
      setErr('Add at least one course with code, title, and credits.');
      return;
    }
    const nextSemNum = String(Number(histNumber || 0) + 1);
    await runAction(
      async () => {
        await api(`/students/${selectedStudent._id}/semesters`, {
          ...(histEditingId ? { semId: histEditingId } : {}),
          number: Number(histNumber),
          academicYear: histAcademicYear,
          startDate: histStartDate,
          endDate: histEndDate,
          institution: histInstitution,
          isHistorical: histIsHistorical,
          action,
          modules: cleanedModules,
        });
        setHistEditingId(null);
        setHistModules([blankCourseRow()]);
        setHistNumber(nextSemNum);
      },
      action === 'approve'
        ? 'Semester record saved and officially approved.'
        : action === 'submit'
          ? 'Semester courses and grades submitted for approval.'
          : 'Draft semester saved.'
    );
  };

  const runAction = async (fn: () => Promise<any>, okText: string): Promise<boolean> => {
    setErr('');
    setMsg('');
    try {
      await fn();
      setMsg(okText);
      await loadAll();
      if (selectedStudent) await openStudentRecord(selectedStudent);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    }
  };

  const saveEdit = async (fn: () => Promise<any>, okText: string) => {
    setErr('');
    setMsg('');
    try {
      await fn();
      setMsg(okText);
      await loadAll();
      if (selectedStudent) await openStudentRecord(selectedStudent);
    } catch (e) {
      setErr((e as Error).message);
      throw e;
    }
  };

  return (
    <PortalLayout
      portalName={isSuper ? 'Super Admin Console' : 'Administration Console'}
      user={user}
      navItems={visibleNav}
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

      {/* 1. DASHBOARD */}
      {tab === 'dashboard' && dash && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0b1f4b]">Administration Overview</h1>
            <p className="mt-1 text-sm text-slate-600">Live institutional metrics aggregated directly from platform records.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Students" value={dash.totalStudents} sub={`${dash.graduationCandidates} with results`} icon={<UserCheck className="w-5 h-5" />} />
            <StatCard label="Total Applications" value={dash.totalApplications} sub={`${dash.approvedAdmissions} approved/enrolled`} icon={<UserPlus className="w-5 h-5" />} />
            <StatCard label="Active Programmes" value={dash.activeProgrammes} sub={`${dash.totalLecturers} faculty lecturers`} icon={<GraduationCap className="w-5 h-5" />} />
            <StatCard label="Verified Revenue" value={formatMoney(dash.totalRevenue)} sub={`${formatMoney(dash.outstandingBalances)} outstanding`} icon={<CreditCard className="w-5 h-5" />} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard label="Approved Course Enrolments" value={dash.registeredCourses} />
            <StatCard label="Pending Results Approvals" value={dash.pendingResultApprovals} />
            <StatCard label="Conferred Graduations" value={dash.graduatedCount} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-bold text-[#0b1f4b]">Recent Administrative Activities</h2>
                {isAdmin && <button type="button" onClick={() => setTab('audit')} className="text-xs font-semibold text-[#2447a8] hover:underline">Full Audit Log</button>}
              </div>
              <table className="w-full text-xs">
                <thead className="border-b border-slate-200 text-slate-500 uppercase">
                  <tr><th className="py-2 text-left">Date</th><th className="py-2 text-left">Action</th><th className="py-2 text-left">User</th><th className="py-2 text-left">Details</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(dash.recentAudits || []).map((a: any) => (
                    <tr key={a._id}>
                      <td className="py-2 font-mono tabular-nums">{formatDate(a.createdAt)}</td>
                      <td className="py-2 font-mono">{a.action}</td>
                      <td className="py-2 font-medium text-[#0b1f4b]">{a.actorName || 'System'}</td>
                      <td className="py-2 text-slate-600">{a.details || a.target || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-lg font-bold text-[#0b1f4b]">Quick Links</h2>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {visibleNav.filter((v) => ['admissions', 'resultsapproval', 'graduation', 'finance', 'cms', 'settings', 'security', 'reports'].includes(v.id)).map((v) => (
                  <button key={v.id} type="button" onClick={() => setTab(v.id)} className="p-3 rounded border border-slate-200 hover:border-[#0b1f4b] font-semibold text-[#0b1f4b] text-left">
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. USERS AND ROLES */}
      {tab === 'users' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() => api('/users', Object.fromEntries(new FormData(e.currentTarget))), 'User account created.');
              e.currentTarget.reset();
            }}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 text-xs"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Create Institutional Account</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input name="name" required placeholder="Full Name" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="email" type="email" required placeholder="Email" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="password" type="password" minLength={12} required placeholder="Temp Password (12+ chars)" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <select name="role" className="rounded border border-slate-300 px-3 py-2 text-sm">
                {ROLES.filter((r) => isSuper || r !== 'Super Administrator').map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <button className="rounded bg-[#0b1f4b] text-white font-semibold px-4 py-2">Create Account</button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
            <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">All Platform Accounts ({users.length})</h2>
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                <tr><th className="py-2 text-left">Name</th><th className="py-2 text-left">Email</th><th className="py-2 text-left">Role</th><th className="py-2 text-left">Status</th><th className="py-2 text-right">Controls</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 font-medium text-[#0b1f4b]">{u.name}</td>
                    <td className="py-2.5 text-xs text-slate-600">{u.email}</td>
                    <td className="py-2.5 text-xs">{u.role}</td>
                    <td className="py-2.5"><StatusText status={u.active ? 'Active' : 'Suspended'} /></td>
                    <td className="py-2.5 text-right space-x-3 text-xs">
                      <button
                        type="button"
                        onClick={() => runAction(() => api(`/users/${u.id}`, { active: !u.active }, 'PATCH'), `Updated account status for ${u.name}.`)}
                        className="font-semibold text-[#2447a8] hover:underline"
                      >
                        {u.active ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => runAction(() => api(`/users/${u.id}`, { invalidateSessions: true }, 'PATCH'), `Revoked active sessions for ${u.name}.`)}
                        className="font-semibold text-slate-600 hover:underline"
                      >
                        Reset Sessions
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. ADMISSIONS */}
      {tab === 'admissions' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 overflow-x-auto">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Admissions Review &amp; Enrolment Queue</h2>
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr><th className="py-2 text-left">App No.</th><th className="py-2 text-left">Applicant</th><th className="py-2 text-left">Programme</th><th className="py-2 text-left">Qualification</th><th className="py-2 text-left">Status</th><th className="py-2 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {applications.map((a) => (
                <tr key={a._id}>
                  <td className="py-3 font-mono text-xs">{a.applicationNumber}</td>
                  <td className="py-3">
                    <div className="font-medium text-[#0b1f4b]">{a.applicantName}</div>
                    <div className="text-xs text-slate-500">{a.email}</div>
                  </td>
                  <td className="py-3 text-xs">{a.programmeName} ({a.studyMode})</td>
                  <td className="py-3 text-xs">{a.qualification} · {a.previousInstitution} (GPA {a.gpaScore})</td>
                  <td className="py-3"><StatusText status={a.status} /></td>
                  <td className="py-3 text-right space-x-2 text-xs whitespace-nowrap">
                    {!['Enrolled', 'Rejected'].includes(a.status) && (
                      <>
                        <button type="button" onClick={() => runAction(() => api(`/admissions/${a._id}/decision`, { status: 'Approved', decisionNotes: 'Offer granted by Admissions Committee' }), `Approved ${a.applicationNumber} and issued Offer Letter.`)} className="font-semibold text-emerald-700 hover:underline">Approve &amp; Offer</button>
                        <button type="button" onClick={() => runAction(() => api(`/admissions/${a._id}/decision`, { status: 'Waitlisted' }), `Waitlisted ${a.applicationNumber}.`)} className="font-semibold text-amber-700 hover:underline">Waitlist</button>
                        <button type="button" onClick={() => runAction(() => api(`/admissions/${a._id}/decision`, { status: 'Rejected' }), `Rejected ${a.applicationNumber}.`)} className="font-semibold text-red-700 hover:underline">Reject</button>
                      </>
                    )}
                    {a.status === 'Approved' && (
                      <button type="button" onClick={() => runAction(() => api(`/admissions/${a._id}/enrol`, {}), `Enrolled ${a.applicantName} as a GGI Student.`)} className="px-2.5 py-1 rounded bg-[#0b1f4b] text-white font-semibold">Enrol Student</button>
                    )}
                    {a.offerLetterCode && (
                      <button
                        type="button"
                        onClick={() => downloadAuthenticatedPdf(`/api/applicant/offer/${a.offerLetterCode}/pdf`, `Offer-${a.applicationNumber}.pdf`).catch((e) => setErr(e.message))}
                        className="text-[#2447a8] hover:underline ml-1"
                      >
                        Offer PDF
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!applications.length && <p className="text-sm text-slate-500">No applications submitted yet.</p>}
        </div>
      )}

      {/* 4. STUDENTS */}
      {tab === 'students' && (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              setErr('');
              setMsg('');
              try {
                const res: any = await api('/students', Object.fromEntries(new FormData(form)));
                form.reset();
                setMsg(`Student ${res.studentId || ''} enrolled and portal login created.`);
                if (res.portalCredentials) {
                  setCopiedCred(false);
                  setPortalCredModal({
                    studentMongoId: res._id,
                    studentName: res.name,
                    studentCode: res.studentId,
                    ...res.portalCredentials,
                  });
                }
                await loadAll();
              } catch (error) {
                setErr((error as Error).message);
              }
            }}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Direct Student Enrolment</h2>
            <p className="text-xs text-slate-500">
              Enrolling a student automatically creates their portal login using their email and an easy-to-remember initial password (first name + admission year, e.g. <span className="font-mono">john2026</span>).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input name="name" required placeholder="Full Legal Name" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="email" type="email" required placeholder="Email" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="dob" type="date" required className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="nationality" required placeholder="Nationality" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <select name="programme" required className="rounded border border-slate-300 px-3 py-2 text-sm lg:col-span-2">
                {programmes.filter((p) => p.approvalReference).map((p) => (
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
              <input name="admissionYear" type="number" defaultValue={new Date().getFullYear()} required placeholder="Admission Year" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="expectedYear" type="number" defaultValue={new Date().getFullYear() + 2} required placeholder="Expected Completion" className="rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Enrol Student</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-[#0b1f4b]">Student Directory ({stuTotal || students.length})</h2>
              <input value={stuQuery} onChange={(e) => { setStuQuery(e.target.value); setStuPage(1); }} placeholder="Search name, email, or GGI ID..." className="rounded border border-slate-300 px-3 py-1.5 text-sm w-64" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                  <tr><th className="py-2 text-left">Student ID</th><th className="py-2 text-left">Name</th><th className="py-2 text-left">Email</th><th className="py-2 text-left">Status</th><th className="py-2 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.map((s) => (
                    <tr key={s._id}>
                      <td className="py-2.5 font-mono text-xs whitespace-nowrap">{s.studentId}</td>
                      <td className="py-2.5 font-medium text-[#0b1f4b]">{s.name}</td>
                      <td className="py-2.5 text-xs text-slate-600">{s.email}</td>
                      <td className="py-2.5"><StatusText status={s.status} /></td>
                      <td className="py-2.5 text-right space-x-3 text-xs whitespace-nowrap">
                        <button type="button" onClick={() => setEditingStudent(s)} className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:underline">
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                        <button type="button" onClick={() => { openStudentRecord(s); setTab('academichistory'); }} className="font-semibold text-[#2447a8] hover:underline">Academic Record</button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              setCopiedCred(false);
                              const r: any = await api(`/students/${s._id}/invite`, {});
                              setPortalCredModal({
                                studentMongoId: s._id,
                                studentName: s.name,
                                studentCode: s.studentId,
                                ...r,
                              });
                            } catch (e) { setErr((e as Error).message); }
                          }}
                          className="font-semibold text-[#0b1f4b] hover:underline"
                        >
                          Portal Access
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!students.length && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-sm text-slate-500">No students match your current search.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
              <span>Showing page {stuPage} ({students.length} of {stuTotal || students.length})</span>
              <div className="flex gap-2">
                <button type="button" disabled={stuPage === 1} onClick={() => setStuPage((p) => p - 1)} className="px-3 py-1 rounded border border-slate-300 text-xs disabled:opacity-50">Previous</button>
                <button type="button" disabled={students.length < 50} onClick={() => setStuPage((p) => p + 1)} className="px-3 py-1 rounded border border-slate-300 text-xs disabled:opacity-50">Next</button>
              </div>
            </div>
          </div>

          {profileRequests.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-xl font-bold text-[#0b1f4b]">Sensitive Profile Change Requests</h2>
              {profileRequests.map((pr) => {
                const labels: Record<string, string> = {
                  name: 'Legal Name',
                  dob: 'Date of Birth',
                  nationality: 'Nationality',
                  gender: 'Gender',
                  email: 'Email Address',
                  phone: 'Phone',
                };
                const requestedEntries = Object.entries(pr.requestedFields || {}).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');
                return (
                <div key={pr._id} className="border border-slate-200 rounded p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div>
                      <strong className="text-[#0b1f4b]">{pr.studentName}</strong>
                      {requestedEntries.length > 0 ? (
                        <span className="ml-2 text-slate-700">
                          {requestedEntries.map(([k, v]) => `${labels[k] || k}: ${String(v)}`).join(' · ')}
                        </span>
                      ) : (
                        <span className="ml-2 text-slate-500">No field changes specified</span>
                      )}
                    </div>
                    <div className="text-slate-500">Reason: {pr.reason || '—'}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusText status={pr.status} />
                    {pr.status === 'Pending' && (
                      <>
                        <button type="button" onClick={() => runAction(() => api(`/profile-requests/${pr._id}/decision`, { status: 'Approved' }), 'Profile change approved.')} className="font-semibold text-emerald-700 hover:underline">Approve</button>
                        <button type="button" onClick={() => runAction(() => api(`/profile-requests/${pr._id}/decision`, { status: 'Rejected' }), 'Profile change rejected.')} className="font-semibold text-red-700 hover:underline">Reject</button>
                      </>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}

          <Modal open={Boolean(portalCredModal)} title="Student Portal Login Credentials" onClose={() => setPortalCredModal(null)}>
            {portalCredModal && (
              <div className="space-y-4 text-xs">
                <div className="bg-[#fbf8ef] border border-slate-200 rounded p-4 space-y-2">
                  <div><span className="text-slate-500">Student:</span> <strong className="text-[#0b1f4b]">{portalCredModal.studentName}</strong> ({portalCredModal.studentCode})</div>
                  <div><span className="text-slate-500">Sign-In Page:</span> <span className="font-mono text-[#0b1f4b] break-all">{portalCredModal.loginUrl}</span></div>
                  <div><span className="text-slate-500">Email:</span> <span className="font-mono font-semibold text-[#0b1f4b]">{portalCredModal.email}</span></div>
                  {portalCredModal.passwordApplied && portalCredModal.initialPassword ? (
                    <div>
                      <span className="text-slate-500">Initial Password:</span>{' '}
                      <span className="font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5">
                        {portalCredModal.initialPassword}
                      </span>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Generated from first name + admission year. The student will be prompted to set a personal password after signing in.
                      </p>
                    </div>
                  ) : (
                    <div className="pt-1 space-y-2">
                      <p className="text-slate-600">This student has already set a custom password.</p>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const r: any = await api(`/students/${portalCredModal.studentMongoId}/invite`, { setInitialPassword: true });
                            setPortalCredModal({
                              studentMongoId: portalCredModal.studentMongoId,
                              studentName: portalCredModal.studentName,
                              studentCode: portalCredModal.studentCode,
                              ...r,
                            });
                            setCopiedCred(false);
                          } catch (e) { setErr((e as Error).message); }
                        }}
                        className="px-3 py-1.5 rounded bg-[#0b1f4b] text-white font-semibold"
                      >
                        Reset Password to {portalCredModal.suggestedInitialPassword}
                      </button>
                    </div>
                  )}
                </div>

                {portalCredModal.passwordApplied && portalCredModal.initialPassword && (
                  <button
                    type="button"
                    onClick={() => {
                      const text = `Global Graduate Institute Student Portal\nSign in at: ${portalCredModal.loginUrl}\nEmail: ${portalCredModal.email}\nInitial Password: ${portalCredModal.initialPassword}\nPlease change your password after your first sign-in.`;
                      navigator.clipboard?.writeText(text).then(() => setCopiedCred(true)).catch(() => {});
                    }}
                    className="px-4 py-2 rounded bg-[#2447a8] text-white font-semibold"
                  >
                    {copiedCred ? 'Copied Login Instructions' : 'Copy Student Login Instructions'}
                  </button>
                )}

                <div className="border-t border-slate-200 pt-3 space-y-1.5">
                  <div className="font-semibold text-slate-700">Optional 24-Hour One-Time Password Setup Link</div>
                  <input readOnly value={portalCredModal.link} className="w-full rounded border border-slate-300 px-3 py-2 text-xs font-mono bg-slate-50" />
                </div>
              </div>
            )}
          </Modal>
        </div>
      )}

      {/* 5. LECTURERS */}
      {tab === 'lecturers' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Faculty Lecturers &amp; Research Supervisors</h2>
          <p className="text-xs text-slate-500">Create new Lecturer or Research Supervisor accounts under Users and Roles, then assign them to courses below.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                <tr><th className="py-2 text-left">Name</th><th className="py-2 text-left">Email</th><th className="py-2 text-left">Role</th><th className="py-2 text-left">Department</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lecturers.map((l) => (
                  <tr key={l.id}><td className="py-2.5 font-medium text-[#0b1f4b]">{l.name}</td><td className="py-2.5 text-xs">{l.email}</td><td className="py-2.5 text-xs">{l.role}</td><td className="py-2.5 text-xs">{l.department || '—'}</td></tr>
                ))}
                {!lecturers.length && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-sm text-slate-500">No lecturers or research supervisors have been added yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. SCHOOLS / FACULTIES */}
      {tab === 'schools' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() => api('/schools', Object.fromEntries(new FormData(e.currentTarget))), 'School created.');
              e.currentTarget.reset();
            }}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs self-start"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Add School / Faculty</h2>
            <input name="name" required placeholder="School Name" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <input name="code" placeholder="Short Code (e.g. SCDS)" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <input name="deanName" placeholder="Dean Name" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <textarea name="description" rows={3} placeholder="Description" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Save School</button>
          </form>
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h2 className="text-xl font-bold text-[#0b1f4b]">Academic Schools</h2>
            {schools.map((s) => (
              <div key={s._id} className="border border-slate-200 rounded p-4 text-xs">
                <div className="font-bold text-sm text-[#0b1f4b]">{s.name} ({s.code || 'GGI'})</div>
                <p className="text-slate-600 mt-1">{s.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. PROGRAMMES */}
      {tab === 'programmes' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() => api('/programmes', Object.fromEntries(new FormData(e.currentTarget))), 'Programme created.');
              e.currentTarget.reset();
            }}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Create Postgraduate Programme</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input name="name" required placeholder="Programme Title" className="rounded border border-slate-300 px-3 py-2 text-sm lg:col-span-2" />
              <select name="school" required className="rounded border border-slate-300 px-3 py-2 text-sm">
                {schools.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
              <select name="awardLevel" className="rounded border border-slate-300 px-3 py-2 text-sm">
                {AWARD_LEVELS.map((l) => <option key={l}>{l}</option>)}
              </select>
              <select name="studyMode" className="rounded border border-slate-300 px-3 py-2 text-sm">
                {STUDY_MODES.map((m) => <option key={m}>{m}</option>)}
              </select>
              <input name="duration" defaultValue="24 Months" placeholder="Duration" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="semesters" type="number" defaultValue="4" required placeholder="Semesters" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="credits" type="number" defaultValue="120" required placeholder="Required Credits" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="tuitionFee" type="number" defaultValue="7500" placeholder="Tuition Fee" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="description" placeholder="Programme Description" className="rounded border border-slate-300 px-3 py-2 text-sm lg:col-span-3" />
            </div>
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Create Programme</button>
          </form>

          {isSuper && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fd = Object.fromEntries(new FormData(e.currentTarget));
                runAction(() => api(`/programmes/${fd.programme}/approval`, { approvalReference: fd.approvalReference }), 'Programme approval recorded.');
                e.currentTarget.reset();
              }}
              className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap items-end gap-3 text-xs"
            >
              <label className="flex-1 min-w-[220px] font-medium text-slate-700">
                Record Super Admin Programme Approval
                <select name="programme" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                  {programmes.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                </select>
              </label>
              <label className="flex-1 min-w-[200px] font-medium text-slate-700">
                Approval Reference
                <input name="approvalReference" required placeholder="SEN-2026-..." className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" />
              </label>
              <button className="px-5 py-2 rounded bg-[#c9a227] text-[#0b1f4b] font-semibold">Record Approval</button>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                <tr><th className="py-2 text-left">Programme</th><th className="py-2 text-left">Level</th><th className="py-2 text-right">Credits</th><th className="py-2 text-right">Tuition</th><th className="py-2 text-left">Approval Ref</th><th className="py-2 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {programmes.map((p) => (
                  <tr key={p._id}>
                    <td className="py-2.5 font-medium text-[#0b1f4b]">{p.name}</td>
                    <td className="py-2.5 text-xs">{p.awardLevel}</td>
                    <td className="py-2.5 text-right tabular-nums">{p.credits} ({p.semesters} Sem)</td>
                    <td className="py-2.5 text-right tabular-nums">{formatMoney(p.tuitionFee, p.currency)}</td>
                    <td className="py-2.5 font-mono text-xs">{p.approvalReference || 'Unapproved'}</td>
                    <td className="py-2.5 text-right text-xs">
                      <button
                        type="button"
                        onClick={() => setEditingProgramme(p)}
                        className="inline-flex items-center gap-1 font-semibold text-[#2447a8] hover:underline"
                      >
                        <Pencil className="w-3 h-3" /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 8. ACADEMIC CALENDAR */}
      {tab === 'calendar' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(() => api('/academic-years', { ...Object.fromEntries(new FormData(e.currentTarget)), current: true }), 'Academic year added.');
                e.currentTarget.reset();
              }}
              className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
            >
              <h2 className="text-xl font-bold text-[#0b1f4b]">Create Academic Year</h2>
              <input name="name" required placeholder="e.g. 2027/2028" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <div className="grid grid-cols-2 gap-2">
                <input name="startDate" type="date" required className="rounded border border-slate-300 px-3 py-2 text-sm" />
                <input name="endDate" type="date" required className="rounded border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Create Academic Year</button>
            </form>
            {academicYears[0] && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = Object.fromEntries(new FormData(e.currentTarget));
                  runAction(() => api(`/academic-years/${fd.ayId}/events`, fd), 'Calendar event added.');
                  e.currentTarget.reset();
                }}
                className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
              >
                <h2 className="text-xl font-bold text-[#0b1f4b]">Add Calendar Event</h2>
                <select name="ayId" className="w-full rounded border border-slate-300 px-3 py-2 text-sm">
                  {academicYears.map((ay) => <option key={ay._id} value={ay._id}>{ay.name}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input name="title" required placeholder="Event title" className="rounded border border-slate-300 px-3 py-2 text-sm" />
                  <input name="date" type="date" required className="rounded border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <input name="type" required placeholder="Category (e.g. Examinations)" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                <input name="description" placeholder="Event description (optional)" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                <button className="px-5 py-2 rounded bg-[#2447a8] text-white font-semibold">Add Event</button>
              </form>
            )}
          </div>
          {academicYears.map((ay) => (
            <div key={ay._id} className="bg-white border border-slate-200 rounded-lg p-6 space-y-2 text-xs">
              <div className="font-bold text-base text-[#0b1f4b]">{ay.name} ({ay.startDate} to {ay.endDate}) {ay.current && '· Current'}</div>
              {(ay.events || []).map((rawEv, idx: number) => {
                const ev = normalizeAcademicEvent(rawEv);
                return (
                  <div key={idx} className="flex justify-between gap-4 border-t border-slate-100 pt-2">
                    <div>
                      <span><strong>{ev.title}</strong> ({ev.type})</span>
                      {ev.description && <p className="text-slate-600 mt-0.5">{ev.description}</p>}
                    </div>
                    <span className="font-mono shrink-0">{ev.date || '—'}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* 9. SEMESTERS */}
      {tab === 'semesters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() => api('/semester-configs', { ...Object.fromEntries(new FormData(e.currentTarget)), registrationOpen: true }), 'Semester configured.');
              e.currentTarget.reset();
            }}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs self-start"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Create Institutional Semester</h2>
            <input name="academicYear" defaultValue="2026/2027" required placeholder="Academic Year" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <input name="number" type="number" defaultValue="2" required placeholder="Semester #" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="name" required placeholder="e.g. Semester 2 (Spring)" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="startDate" type="date" required className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="endDate" type="date" required className="rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Create Semester</button>
          </form>
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs">
            <h2 className="text-xl font-bold text-[#0b1f4b]">Configured Semesters</h2>
            {semesterConfigs.map((sc) => (
              <div key={sc._id} className="border border-slate-200 rounded p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-[#0b1f4b]">{sc.academicYear} — {sc.name}</div>
                  <div className="text-slate-500">{sc.startDate} to {sc.endDate} · Registration: {sc.registrationOpen ? 'Open' : 'Closed'} {sc.current && '· Active Semester'}</div>
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => runAction(() => api(`/semester-configs/${sc._id}`, { registrationOpen: !sc.registrationOpen }, 'PATCH'), 'Updated registration window.')} className="font-semibold text-[#2447a8] hover:underline">
                    {sc.registrationOpen ? 'Close Registration' : 'Open Registration'}
                  </button>
                  {!sc.current && (
                    <button type="button" onClick={() => runAction(() => api(`/semester-configs/${sc._id}`, { current: true }, 'PATCH'), 'Set active semester.')} className="font-semibold text-[#0b1f4b] hover:underline">
                      Set Current
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 10. COURSE REGISTRATION & COURSES */}
      {tab === 'coursereg' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() => api('/courses', Object.fromEntries(new FormData(e.currentTarget))), 'Course created and assigned.');
              e.currentTarget.reset();
            }}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Create Course &amp; Assign Lecturer</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input name="code" required placeholder="Code (e.g. CS720)" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="title" required placeholder="Course Title" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="credits" type="number" defaultValue="15" required placeholder="Credits" className="rounded border border-slate-300 px-3 py-2 text-sm" />
              <select name="lecturerId" className="rounded border border-slate-300 px-3 py-2 text-sm">
                <option value="">Select Lecturer (Optional)</option>
                {lecturers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Create Course</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
            <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">Courses &amp; Lecturer Assignments</h2>
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                <tr><th className="py-2 text-left">Code</th><th className="py-2 text-left">Title</th><th className="py-2 text-right">Credits</th><th className="py-2 text-left">Assigned Lecturer</th><th className="py-2 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {courses.map((c) => (
                  <tr key={c._id}>
                    <td className="py-2 font-mono text-xs">{c.code}</td>
                    <td className="py-2 font-medium text-[#0b1f4b]">{c.title}</td>
                    <td className="py-2 text-right tabular-nums">{c.credits}</td>
                    <td className="py-2 text-xs">
                      <select
                        value={c.lecturerId || ''}
                        onChange={(e) => runAction(() => api(`/courses/${c._id}`, { lecturerId: e.target.value }, 'PATCH'), `Assigned lecturer to ${c.code}.`)}
                        className="rounded border border-slate-300 px-2 py-1"
                      >
                        <option value="">Unassigned</option>
                        {lecturers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </select>
                    </td>
                    <td className="py-2 text-right text-xs">
                      <button
                        type="button"
                        onClick={() => setEditingCourse(c)}
                        className="inline-flex items-center gap-1 font-semibold text-[#2447a8] hover:underline"
                      >
                        <Pencil className="w-3 h-3" /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
            <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">Student Course Registrations</h2>
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                <tr><th className="py-2 text-left">Student</th><th className="py-2 text-left">Course</th><th className="py-2 text-right">Credits</th><th className="py-2 text-left">Status</th><th className="py-2 text-right">Decision</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {registrations.map((r) => (
                  <tr key={r._id}>
                    <td className="py-2 text-xs">{r.studentName} ({r.studentCode})</td>
                    <td className="py-2 text-xs font-medium text-[#0b1f4b]">{r.courseCode} — {r.courseTitle}</td>
                    <td className="py-2 text-right tabular-nums">{r.credits}</td>
                    <td className="py-2"><StatusText status={r.status} /></td>
                    <td className="py-2 text-right space-x-2 text-xs">
                      {r.status === 'Submitted' && (
                        <>
                          <button type="button" onClick={() => runAction(() => api(`/registrations/${r._id}/decision`, { status: 'Approved' }), 'Course registration approved.')} className="font-semibold text-emerald-700 hover:underline">Approve</button>
                          <button type="button" onClick={() => runAction(() => api(`/registrations/${r._id}/decision`, { status: 'Rejected' }), 'Course registration rejected.')} className="font-semibold text-red-700 hover:underline">Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 11. LMS CONTENT */}
      {tab === 'lms' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
          <h2 className="text-2xl font-bold text-[#0b1f4b] mb-4">LMS Content Oversight</h2>
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr><th className="py-2 text-left">Course</th><th className="py-2 text-left">Lecturer</th><th className="py-2 text-right">Lessons</th><th className="py-2 text-right">Materials</th><th className="py-2 text-right">Assignments</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lmsOverview.map((c) => (
                <tr key={c._id}>
                  <td className="py-2.5 font-medium text-[#0b1f4b]">{c.code} — {c.title}</td>
                  <td className="py-2.5 text-xs">{c.lecturerName || 'Unassigned'}</td>
                  <td className="py-2.5 text-right tabular-nums">{c.lessonsCount}</td>
                  <td className="py-2.5 text-right tabular-nums">{c.materialsCount}</td>
                  <td className="py-2.5 text-right tabular-nums">{c.assignmentsCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 12. EXAMINATIONS */}
      {tab === 'exams' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
          <h2 className="text-2xl font-bold text-[#0b1f4b] mb-4">Examination Oversight &amp; Result Release</h2>
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr><th className="py-2 text-left">Course</th><th className="py-2 text-left">Exam Title</th><th className="py-2 text-right">Duration</th><th className="py-2 text-left">Released</th><th className="py-2 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {adminExams.map((ex) => (
                <tr key={ex._id}>
                  <td className="py-2.5 font-mono text-xs">{ex.courseCode}</td>
                  <td className="py-2.5 font-medium text-[#0b1f4b]">{ex.title}</td>
                  <td className="py-2.5 text-right tabular-nums">{ex.durationMinutes} mins</td>
                  <td className="py-2.5"><StatusText status={ex.resultsReleased ? 'Released' : 'Withheld'} /></td>
                  <td className="py-2.5 text-right">
                    {!ex.resultsReleased && (
                      <button type="button" onClick={() => runAction(() => api(`/admin/exams/${ex._id}/release-results`, {}), `Released results for ${ex.title}.`)} className="text-xs font-semibold text-[#2447a8] hover:underline">
                        Release Results
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 13. GRADING SCALE */}
      {tab === 'gradescale' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fd = Object.fromEntries(new FormData(e.currentTarget));
            const bands = String(fd.bands || '')
              .split('\n')
              .filter((l) => l.trim())
              .map((l) => {
                const [letter, min, points] = l.split(';');
                return { letter: letter.trim(), min, points };
              });
            runAction(() => api('/grade-scale', { assignmentWeight: fd.assignmentWeight, passMark: fd.passMark, bands }), 'Grading scale saved.');
          }}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 max-w-2xl text-xs"
        >
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Institutional Grading Scale</h2>
          <div className="grid grid-cols-2 gap-4">
            <label className="font-medium text-slate-700">Assignment Weighting (%)<input name="assignmentWeight" type="number" defaultValue={gradeScale?.assignmentWeight ?? 40} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="font-medium text-slate-700">Pass Mark<input name="passMark" type="number" defaultValue={gradeScale?.passMark ?? 50} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          </div>
          <label className="block font-medium text-slate-700">
            Grade Bands (one per line: letter; min; points — one band must start at 0)
            <textarea
              name="bands"
              rows={6}
              required
              defaultValue={(gradeScale?.bands || [{ letter: 'A', min: 75, points: 4 }, { letter: 'B', min: 65, points: 3 }, { letter: 'C', min: 50, points: 2 }, { letter: 'F', min: 0, points: 0 }])
                .map((b: any) => `${b.letter};${b.min};${b.points}`)
                .join('\n')}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </label>
          <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Save Grading Scale</button>
        </form>
      )}

      {/* 14. RESULTS APPROVAL */}
      {tab === 'resultsapproval' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div>
            <h2 className="text-2xl font-bold text-[#0b1f4b]">Results Review &amp; Official Approval</h2>
            <p className="text-xs text-slate-500">Enforces separation of duties: results submitted by a user cannot be approved by the same user.</p>
          </div>
          {pendingSemesters.map((s) => (
            <div key={s._id} className="border border-slate-200 rounded p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-sm text-[#0b1f4b]">{s.studentName} ({s.studentCode})</strong> — Semester {s.number}, {s.academicYear} · GPA: <span className="font-mono font-bold">{s.gpa ?? '—'}</span>
                </div>
                <StatusText status={s.status} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <tbody>
                    {(s.modules || []).map((m: any) => (
                      <tr key={m.code} className="border-t border-slate-100">
                        <td className="py-1 font-mono whitespace-nowrap">{m.code}</td>
                        <td className="py-1">{m.title}</td>
                        <td className="py-1 text-right tabular-nums whitespace-nowrap">Asg: {m.assignment ?? '—'} | Exam: {m.exam ?? '—'} | Final: {m.final ?? '—'} ({m.letter ?? '—'})</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {s.status === 'Submitted' && (
                <div className="flex flex-wrap gap-3 pt-2">
                  <button type="button" onClick={() => runAction(() => api(`/semesters/${s._id}/approve`, {}), `Officially approved Semester ${s.number} for ${s.studentName}.`)} className="px-3 py-1.5 rounded bg-emerald-700 text-white font-semibold">Approve Official Results</button>
                  <button type="button" onClick={() => runAction(() => api(`/semesters/${s._id}/reject`, { reason: 'Returned for verification by Examination Officer' }), 'Returned results to Draft.')} className="px-3 py-1.5 rounded border border-red-300 text-red-700 font-semibold">Return to Draft</button>
                </div>
              )}
            </div>
          ))}
          {!pendingSemesters.length && <p className="text-sm text-slate-500 py-4 text-center">No semester results are awaiting approval.</p>}
        </div>
      )}

      {/* 15. GPA RULES */}
      {tab === 'gparules' && gpaRules && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fd = Object.fromEntries(new FormData(e.currentTarget));
            runAction(
              () =>
                api('/gpa-rules', {
                  minGraduationCgpa: fd.minGraduationCgpa,
                  roundingDecimals: fd.roundingDecimals,
                  requireFinancialClearance: fd.requireFinancialClearance === 'on',
                  allowRetakeReplacement: fd.allowRetakeReplacement === 'on',
                }),
              'GPA & graduation rules updated.'
            );
          }}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 max-w-xl text-xs"
        >
          <h2 className="text-2xl font-bold text-[#0b1f4b]">GPA &amp; Graduation Eligibility Rules</h2>
          <label className="block font-medium text-slate-700">Minimum Graduation CGPA<input name="minGraduationCgpa" type="number" step="0.1" defaultValue={gpaRules.minGraduationCgpa} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="block font-medium text-slate-700">GPA Rounding Decimals<input name="roundingDecimals" type="number" min="1" max="3" defaultValue={gpaRules.roundingDecimals} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="flex items-center gap-2"><input type="checkbox" name="requireFinancialClearance" defaultChecked={gpaRules.requireFinancialClearance} /> Require Financial Clearance before Graduation Approval</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="allowRetakeReplacement" defaultChecked={gpaRules.allowRetakeReplacement} /> Allow Retake Grade Replacement</label>
          <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Save GPA Rules</button>
        </form>
      )}

      {/* 16. ACADEMIC HISTORY & DIGITAL DOCUMENTS */}
      {tab === 'academichistory' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {selectedStudent && (
                <AvatarPhoto
                  url={selectedStudent.avatarUrl}
                  name={selectedStudent.name}
                  className="w-14 h-16 rounded-md object-cover border-2 border-[#c9a227] shrink-0"
                  fallbackClassName="w-14 h-16 rounded-md bg-[#0b1f4b] text-[#e7cf82] text-sm font-bold flex items-center justify-center border-2 border-[#c9a227] shrink-0"
                />
              )}
              <div>
                <h1 className="text-xl font-bold text-[#0b1f4b]">Previous Academic Records &amp; Digital Document Issuance</h1>
                <p className="text-xs text-slate-600 mt-0.5">
                  {selectedStudent
                    ? `Managing records for ${selectedStudent.name} (${selectedStudent.studentId}) — Status: ${selectedStudent.status}`
                    : 'Select an enrolled student to enter previous semester results and generate official transcripts or certificates.'}
                </p>
                {selectedStudent && isRegistry && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#2447a8] hover:underline cursor-pointer">
                      <span>{selectedStudent.avatarUrl ? 'Update Transcript Photo (PNG/JPG)' : 'Upload Student Profile Photo (PNG/JPG)'}</span>
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg"
                        className="sr-only"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          await runAction(async () => {
                            const up = await uploadFile(f);
                            await api(`/students/${selectedStudent._id}`, { avatarUrl: up.url }, 'PATCH');
                          }, 'Student profile photo updated (will appear on Official Academic Transcript).');
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditingStudent(selectedStudent)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0b1f4b] hover:underline"
                    >
                      <Pencil className="w-3 h-3" /> Edit Student Name / Details
                    </button>
                  </div>
                )}
              </div>
            </div>
            <select
              value={selectedStudent?._id || ''}
              onChange={(e) => {
                const st = (allStudents.length ? allStudents : students).find((x) => x._id === e.target.value);
                if (st) openStudentRecord(st);
              }}
              className="rounded border border-slate-300 px-3 py-2 text-sm min-w-[260px]"
            >
              <option value="">Choose Student…</option>
              {(allStudents.length ? allStudents : students).map((s) => (
                <option key={s._id} value={s._id}>
                  {s.studentId} — {s.name} ({s.status})
                </option>
              ))}
            </select>
          </div>

          {selectedStudent && (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column: Enter / Edit Previous Semester & Course Grades */}
                <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6 space-y-4 text-xs self-start">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-[#0b1f4b]">
                      {histEditingId ? `Edit Semester ${histNumber} Record` : 'Enter Semester Courses & Grades'}
                    </h2>
                    {histEditingId && (
                      <button
                        type="button"
                        onClick={() => {
                          setHistEditingId(null);
                          setHistModules([blankCourseRow()]);
                        }}
                        className="text-xs font-semibold text-slate-600 hover:underline"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>

                  <label className="flex items-center gap-2 rounded border border-slate-200 bg-[#fbf8ef] px-3 py-2 font-medium text-[#0b1f4b]">
                    <input
                      type="checkbox"
                      checked={histIsHistorical}
                      onChange={(e) => setHistIsHistorical(e.target.checked)}
                    />
                    <span>Pre-system / Previous Academic Record (Historical migration)</span>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="font-medium text-slate-700 sm:col-span-2">
                      Institution
                      <input
                        value={histInstitution}
                        onChange={(e) => setHistInstitution(e.target.value)}
                        required
                        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="font-medium text-slate-700">
                      Semester Number
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={histNumber}
                        onChange={(e) => setHistNumber(e.target.value)}
                        required
                        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm tabular-nums"
                      />
                    </label>
                    <label className="font-medium text-slate-700">
                      Academic Year
                      <input
                        value={histAcademicYear}
                        onChange={(e) => setHistAcademicYear(e.target.value)}
                        placeholder="e.g. 2023/2024"
                        required
                        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="font-medium text-slate-700">
                      Start Date
                      <input
                        type="date"
                        value={histStartDate}
                        onChange={(e) => setHistStartDate(e.target.value)}
                        required
                        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="font-medium text-slate-700">
                      End Date
                      <input
                        type="date"
                        value={histEndDate}
                        onChange={(e) => setHistEndDate(e.target.value)}
                        required
                        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                  </div>

                  {/* Grade Entry Mode */}
                  <div className="space-y-1.5 border-t border-slate-200 pt-3">
                    <div className="font-semibold text-[#0b1f4b]">Grade Input Method</div>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'final', label: 'Final Mark (0–100)' },
                          { id: 'split', label: 'Assignment + Exam' },
                          { id: 'letter', label: 'Letter Grade' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setHistGradeMode(m.id)}
                          className={`px-3 py-1.5 rounded border text-xs font-semibold ${
                            histGradeMode === m.id
                              ? 'bg-[#0b1f4b] text-white border-[#0b1f4b]'
                              : 'bg-white text-slate-700 border-slate-300 hover:border-[#0b1f4b]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Dynamic Courses & Grades Table */}
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#0b1f4b]">Courses &amp; Grades ({histModules.length})</span>
                      <button
                        type="button"
                        onClick={() => setHistModules((rows) => [...rows, blankCourseRow()])}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#0b1f4b] text-[#0b1f4b] font-semibold hover:bg-slate-50"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Course
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {histModules.map((row, idx) => (
                        <div key={idx} className="p-3 rounded border border-slate-200 bg-slate-50 space-y-2">
                          <div className="grid grid-cols-12 gap-2 items-center">
                            <input
                              value={row.code}
                              onChange={(e) =>
                                setHistModules((rows) => rows.map((r, i) => (i === idx ? { ...r, code: e.target.value } : r)))
                              }
                              placeholder="Code (e.g. MBA701)"
                              className="col-span-4 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs uppercase"
                            />
                            <input
                              value={row.title}
                              onChange={(e) =>
                                setHistModules((rows) => rows.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)))
                              }
                              placeholder="Course Title"
                              className="col-span-5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                            <input
                              type="number"
                              min={1}
                              max={120}
                              value={row.credits}
                              onChange={(e) =>
                                setHistModules((rows) => rows.map((r, i) => (i === idx ? { ...r, credits: e.target.value } : r)))
                              }
                              placeholder="Credits"
                              className="col-span-2 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums"
                            />
                            <button
                              type="button"
                              disabled={histModules.length <= 1}
                              onClick={() => setHistModules((rows) => rows.filter((_, i) => i !== idx))}
                              aria-label="Remove course row"
                              className="col-span-1 p-1 text-red-600 hover:bg-red-50 rounded disabled:opacity-30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            {histGradeMode === 'final' && (
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={row.final}
                                onChange={(e) =>
                                  setHistModules((rows) => rows.map((r, i) => (i === idx ? { ...r, final: e.target.value } : r)))
                                }
                                placeholder="Final Mark (0–100)"
                                className="col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                              />
                            )}
                            {histGradeMode === 'split' && (
                              <>
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={row.assignment}
                                  onChange={(e) =>
                                    setHistModules((rows) =>
                                      rows.map((r, i) => (i === idx ? { ...r, assignment: e.target.value } : r))
                                    )
                                  }
                                  placeholder="Assignment (0–100)"
                                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={row.exam}
                                  onChange={(e) =>
                                    setHistModules((rows) => rows.map((r, i) => (i === idx ? { ...r, exam: e.target.value } : r)))
                                  }
                                  placeholder="Exam (0–100)"
                                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                                />
                              </>
                            )}
                            {histGradeMode === 'letter' && (
                              <select
                                value={row.letter}
                                onChange={(e) =>
                                  setHistModules((rows) => rows.map((r, i) => (i === idx ? { ...r, letter: e.target.value } : r)))
                                }
                                className="col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              >
                                <option value="">Select Grade…</option>
                                {(gradeScale?.bands
                                  ? [...gradeScale.bands].sort((a: any, b: any) => b.min - a.min)
                                  : [
                                      { letter: 'A', min: 75, points: 4 },
                                      { letter: 'B+', min: 70, points: 3.5 },
                                      { letter: 'B', min: 65, points: 3 },
                                      { letter: 'C+', min: 58, points: 2.5 },
                                      { letter: 'C', min: 50, points: 2 },
                                      { letter: 'F', min: 0, points: 0 },
                                    ]
                                ).map((b: any) => (
                                  <option key={b.letter} value={b.letter}>
                                    {b.letter} ({b.min}%+, {b.points} pts)
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => submitHistoricalSemester('draft')}
                      className="px-4 py-2 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => submitHistoricalSemester('submit')}
                      className="px-4 py-2 rounded bg-[#2447a8] hover:bg-[#1b3682] text-white font-semibold"
                    >
                      Submit for Approval
                    </button>
                    {((isSuper && histIsHistorical) ||
                      (isAdmin && histEditingId && stuSemesters.find((s) => s._id === histEditingId)?.status === 'Approved')) && (
                      <button
                        type="button"
                        onClick={() => submitHistoricalSemester('approve')}
                        className="px-4 py-2 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                      >
                        {histEditingId && stuSemesters.find((s) => s._id === histEditingId)?.status === 'Approved'
                          ? 'Save & Keep Approved'
                          : 'Save & Approve Historical Record'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Right Column: Recorded Semesters + Graduation & Digital Document Generation */}
                <div className="lg:col-span-6 space-y-6">
                  {/* Graduation Eligibility & Digital Document Generation Panel */}
                  <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-bold text-[#0b1f4b]">Digital Transcript &amp; Certificate Generation</h2>
                        <p className="text-xs text-slate-500">
                          Generate tamper-evident official PDFs with unique verification codes and QR verification.
                        </p>
                      </div>
                      {gradCheck && (
                        <StatusText
                          status={gradCheck.alreadyGraduated ? 'Graduated' : gradCheck.eligible ? 'Eligible' : 'Not Eligible'}
                        />
                      )}
                    </div>

                    {gradCheck && (
                      <div className="rounded border border-slate-200 bg-[#fbf8ef] p-4 space-y-3 text-xs">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <span className="text-slate-500 block">Semesters</span>
                            <strong className="text-sm text-[#0b1f4b] tabular-nums">
                              {gradCheck.semestersCompleted} / {gradCheck.semestersRequired}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500 block">Credits Earned</span>
                            <strong className="text-sm text-[#0b1f4b] tabular-nums">
                              {gradCheck.creditsEarned} / {gradCheck.creditsRequired}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500 block">Cumulative GPA</span>
                            <strong className="text-sm text-[#0b1f4b] tabular-nums">
                              {gradCheck.cgpa} (Min {gradCheck.minCgpa})
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500 block">Balance</span>
                            <strong className="text-sm text-[#0b1f4b] tabular-nums">
                              {formatMoney(gradCheck.outstandingBalance)}
                            </strong>
                          </div>
                        </div>

                        {gradCheck.reasons?.length > 0 && !gradCheck.alreadyGraduated && (
                          <ul className="text-red-700 list-disc pl-4 space-y-0.5">
                            {gradCheck.reasons.map((r: string, i: number) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    <div className="space-y-3">
                      <label className="block text-xs font-medium text-slate-700 max-w-xs">
                        Custom Issue Date (optional — leave blank for today)
                        <input
                          type="date"
                          value={docIssueDate}
                          onChange={(e) => setDocIssueDate(e.target.value)}
                          className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2.5 text-xs">
                        {gradCheck?.eligible && !gradCheck?.alreadyGraduated && isDirector && (
                          <button
                            type="button"
                            onClick={() =>
                              runAction(
                                () => api(`/students/${selectedStudent._id}/graduate`, { confirmed: 'yes' }),
                                `Graduation approved for ${selectedStudent.name}.`
                              )
                            }
                            className="px-4 py-2 rounded bg-[#c9a227] hover:bg-[#b5901f] text-[#0b1f4b] font-semibold"
                          >
                            Approve Graduation Award
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={!stuSemesters.some((s) => s.status === 'Approved' && s.institution === 'Global Graduate Institute')}
                          onClick={() =>
                            runAction(async () => {
                              const res: any = await api(`/students/${selectedStudent._id}/credentials`, {
                                type: 'Transcript',
                                ...(docIssueDate ? { issuedAt: docIssueDate } : {}),
                              });
                              setLastIssuedDoc(res);
                            }, 'Official Digital Transcript generated with QR verification.')
                          }
                          className="px-4 py-2 rounded bg-[#0b1f4b] hover:bg-[#163475] text-white font-semibold disabled:opacity-40"
                        >
                          Generate Digital Transcript
                        </button>

                        <button
                          type="button"
                          disabled={!gradCheck?.alreadyGraduated}
                          onClick={() =>
                            runAction(async () => {
                              const res: any = await api(`/students/${selectedStudent._id}/credentials`, {
                                type: 'Certificate',
                                ...(docIssueDate ? { issuedAt: docIssueDate } : {}),
                              });
                              setLastIssuedDoc(res);
                            }, 'Official Digital Certificate generated with QR verification.')
                          }
                          className="px-4 py-2 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold disabled:opacity-40"
                        >
                          Generate Digital Certificate
                        </button>
                      </div>
                    </div>

                    {lastIssuedDoc && (
                      <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs space-y-2">
                        <div className="font-semibold text-emerald-900">
                          Generated {lastIssuedDoc.type} · Verification Code:{' '}
                          <span className="font-mono">{lastIssuedDoc.code}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              downloadAuthenticatedPdf(
                                `/api/credentials/${lastIssuedDoc.code}/pdf`,
                                `${lastIssuedDoc.type}-${lastIssuedDoc.code}.pdf`
                              ).catch((e) => setErr(e.message))
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#0b1f4b] text-white font-semibold"
                          >
                            <Download className="w-3.5 h-3.5" /> Download PDF
                          </button>
                          <a
                            href={`/verify/${lastIssuedDoc.code}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#2447a8] hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Verify Online
                          </a>
                        </div>
                      </div>
                    )}

                    {/* Issued Documents for Selected Student */}
                    {stuCredentials.length > 0 && (
                      <div className="border-t border-slate-200 pt-3 space-y-2 text-xs">
                        <div className="font-semibold text-[#0b1f4b]">Issued Documents for {selectedStudent.name}</div>
                        {stuCredentials.map((c) => (
                          <div key={c.code} className="border border-slate-200 rounded p-3 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold text-[#0b1f4b]">
                                {c.type} · <span className="font-mono">{c.code}</span>
                              </div>
                              <div className="text-slate-500">Issued {formatDate(c.issuedAt || c.createdAt)}</div>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                              <StatusText status={c.revoked ? 'Revoked' : 'Valid'} />
                              {!c.revoked && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setEditingCredential(c)}
                                    className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:underline"
                                  >
                                    <Pencil className="w-3.5 h-3.5" /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      downloadAuthenticatedPdf(`/api/credentials/${c.code}/pdf`, `${c.type}-${c.code}.pdf`).catch((e) =>
                                        setErr(e.message)
                                      )
                                    }
                                    className="inline-flex items-center gap-1 font-semibold text-[#2447a8] hover:underline"
                                  >
                                    <Download className="w-3.5 h-3.5" /> PDF
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const link = `${window.location.origin}/verify/${c.code}`;
                                      navigator.clipboard?.writeText(link).then(() => setCopiedDocCode(c.code)).catch(() => {});
                                    }}
                                    className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:underline"
                                  >
                                    <Copy className="w-3.5 h-3.5" /> {copiedDocCode === c.code ? 'Copied' : 'Copy Link'}
                                  </button>
                                  <a
                                    href={`/verify/${c.code}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-[#0b1f4b] hover:underline"
                                  >
                                    Verify
                                  </a>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Recorded Semesters List */}
                  <div className="space-y-4">
                    <h2 className="text-lg font-bold text-[#0b1f4b]">Recorded Semesters ({stuSemesters.length})</h2>
                    {!stuSemesters.length && (
                      <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-500">
                        No semester records yet for this student. Use the form on the left to add previous semesters and grades.
                      </div>
                    )}
                    {stuSemesters.map((sem) => (
                      <div key={sem._id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
                        <div className="flex flex-wrap justify-between items-center gap-2">
                          <div>
                            <strong className="text-sm text-[#0b1f4b]">
                              Semester {sem.number} · {sem.academicYear} — {sem.institution}
                            </strong>
                            <div className="text-slate-500 mt-0.5 tabular-nums">
                              {sem.startDate} to {sem.endDate} · GPA: <strong className="text-[#0b1f4b]">{sem.gpa ?? '—'}</strong>
                              {sem.isHistorical ? ' · Historical Record' : ''}
                            </div>
                          </div>
                          <StatusText status={sem.status} />
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full">
                            <thead className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                              <tr>
                                <th className="py-1.5 text-left">Code</th>
                                <th className="py-1.5 text-left">Course</th>
                                <th className="py-1.5 text-right">Cr</th>
                                <th className="py-1.5 text-right">Mark</th>
                                <th className="py-1.5 text-center">Grade</th>
                                <th className="py-1.5 text-right">Pts</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {(sem.modules || []).map((m: any) => (
                                <tr key={m.code}>
                                  <td className="py-1.5 font-mono">{m.code}</td>
                                  <td className="py-1.5">{m.title}</td>
                                  <td className="py-1.5 text-right tabular-nums">{m.credits}</td>
                                  <td className="py-1.5 text-right tabular-nums">{m.final ?? '—'}</td>
                                  <td className="py-1.5 text-center font-semibold">{m.letter ?? 'Draft'}</td>
                                  <td className="py-1.5 text-right tabular-nums">{m.points ?? '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {(sem.status !== 'Approved' || isAdmin) && (
                          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2.5">
                            <button
                              type="button"
                              onClick={() => populateSemesterForEdit(sem)}
                              className="font-semibold text-[#2447a8] hover:underline"
                            >
                              {sem.status === 'Approved' ? 'Edit Approved Courses & Grades' : 'Edit Semester & Grades'}
                            </button>
                            {sem.status === 'Submitted' && (isExamOfficer || (isSuper && sem.isHistorical)) && (
                              <button
                                type="button"
                                onClick={() =>
                                  runAction(
                                    () => api(`/semesters/${sem._id}/approve`, {}),
                                    `Officially approved Semester ${sem.number} for ${selectedStudent.name}.`
                                  )
                                }
                                className="px-3 py-1 rounded bg-emerald-700 text-white font-semibold"
                              >
                                Approve Official Record
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                runAction(
                                  () => api(`/students/${selectedStudent._id}/semesters/${sem._id}`, undefined, 'DELETE'),
                                  `Deleted Semester ${sem.number}.`
                                )
                              }
                              className="font-semibold text-red-700 hover:underline ml-auto"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 17. GRADUATION APPROVAL */}
      {tab === 'graduation' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Graduation Eligibility &amp; Senate Approval</h2>
          <select
            value={selectedStudent?._id || ''}
            onChange={(e) => {
              const st = (allStudents.length ? allStudents : students).find((x) => x._id === e.target.value);
              if (st) openStudentRecord(st);
            }}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select Student Candidate…</option>
            {(allStudents.length ? allStudents : students).map((s) => <option key={s._id} value={s._id}>{s.studentId} — {s.name} ({s.status})</option>)}
          </select>
          {selectedStudent && gradCheck && (
            <div className="border border-slate-200 rounded-lg p-5 bg-[#fbf8ef] space-y-3 text-sm">
              <div className="flex justify-between items-center">
                <strong className="text-[#0b1f4b]">{selectedStudent.name} ({selectedStudent.studentId})</strong>
                <StatusText status={gradCheck.alreadyGraduated ? 'Graduated' : gradCheck.eligible ? 'Eligible' : 'Not Eligible'} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>Semesters: <strong className="tabular-nums">{gradCheck.semestersCompleted} / {gradCheck.semestersRequired}</strong></div>
                <div>Credits: <strong className="tabular-nums">{gradCheck.creditsEarned} / {gradCheck.creditsRequired}</strong></div>
                <div>CGPA: <strong className="tabular-nums">{gradCheck.cgpa} (Min {gradCheck.minCgpa})</strong></div>
                <div>Outstanding Fee: <strong className="tabular-nums">{formatMoney(gradCheck.outstandingBalance)}</strong></div>
              </div>
              {gradCheck.reasons?.length > 0 && (
                <ul className="text-xs text-red-700 list-disc pl-5">
                  {gradCheck.reasons.map((r: string, i: number) => <li key={i}>{r}</li>)}
                </ul>
              )}
              {gradCheck.eligible && !gradCheck.alreadyGraduated && isDirector && (
                <button
                  type="button"
                  onClick={() => runAction(() => api(`/students/${selectedStudent._id}/graduate`, { confirmed: 'yes' }), `Graduation approved for ${selectedStudent.name}.`)}
                  className="px-5 py-2 rounded bg-[#0b1f4b] text-white text-xs font-semibold"
                >
                  Approve Graduation Award
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 18 & 19. CERTIFICATES & TRANSCRIPTS */}
      {(tab === 'certificates' || tab === 'transcripts') && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fd = Object.fromEntries(new FormData(e.currentTarget));
              runAction(
                () =>
                  api(`/students/${fd.studentId}/credentials`, {
                    type: fd.type,
                    ...(fd.issuedAt ? { issuedAt: fd.issuedAt } : {}),
                  }),
                `Official ${fd.type} issued with QR verification.`
              );
            }}
            className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap items-end gap-3 text-xs"
          >
            <label className="flex-1 min-w-[220px] font-medium text-slate-700">
              Student
              <select name="studentId" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                {(allStudents.length ? allStudents : students).map((s) => <option key={s._id} value={s._id}>{s.studentId} — {s.name}</option>)}
              </select>
            </label>
            <label className="w-44 font-medium text-slate-700">
              Document Type
              <select name="type" defaultValue={tab === 'certificates' ? 'Certificate' : 'Transcript'} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                <option value="Transcript">Transcript</option>
                <option value="Certificate">Certificate</option>
              </select>
            </label>
            <label className="w-44 font-medium text-slate-700">
              Issue Date (Optional)
              <input name="issuedAt" type="date" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Issue Document</button>
          </form>

          {tab === 'transcripts' && transcriptRequests.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-xl font-bold text-[#0b1f4b]">Student Transcript Requests</h2>
              {transcriptRequests.map((tr) => (
                <div key={tr._id} className="border border-slate-200 rounded p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <strong className="text-[#0b1f4b]">{tr.studentName} ({tr.studentCode})</strong> — {tr.purpose} ({tr.deliveryType})
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusText status={tr.status} />
                    {tr.status === 'Pending' && (
                      <button type="button" onClick={() => runAction(() => api(`/transcript-requests/${tr._id}/issue`, {}), 'Transcript issued.')} className="font-semibold text-emerald-700 hover:underline">Issue PDF</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
            <h2 className="text-xl font-bold text-[#0b1f4b] mb-3">Issued Credentials Registry</h2>
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                <tr><th className="py-2 text-left">Code</th><th className="py-2 text-left">Type</th><th className="py-2 text-left">Student</th><th className="py-2 text-left">Issued</th><th className="py-2 text-left">Status</th><th className="py-2 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {credentials.map((c) => (
                  <tr key={c.code}>
                    <td className="py-2.5 font-mono text-xs">{c.code}</td>
                    <td className="py-2.5 text-xs">{c.type}</td>
                    <td className="py-2.5 text-xs font-medium text-[#0b1f4b]">{c.data?.name} ({c.data?.studentId})</td>
                    <td className="py-2.5 text-xs tabular-nums">{formatDate(c.issuedAt || c.createdAt)}</td>
                    <td className="py-2.5"><StatusText status={c.revoked ? 'Revoked' : 'Valid'} /></td>
                    <td className="py-2.5 text-right space-x-3 text-xs whitespace-nowrap">
                      {!c.revoked && (
                        <>
                          <button type="button" onClick={() => setEditingCredential(c)} className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:underline">
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadAuthenticatedPdf(`/api/credentials/${c.code}/pdf`, `${c.type}-${c.code}.pdf`).catch((e) => setErr(e.message))}
                            className="font-semibold text-[#2447a8] hover:underline"
                          >
                            Download PDF
                          </button>
                          <a href={`/verify/${c.code}`} target="_blank" rel="noreferrer" className="font-semibold text-[#0b1f4b] hover:underline">
                            Verify
                          </a>
                          <button type="button" onClick={() => runAction(() => api(`/credentials/${c.code}/revoke`, {}), `Revoked ${c.code}.`)} className="font-semibold text-red-700 hover:underline">Revoke</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {!credentials.length && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-sm text-slate-500">No transcripts or certificates have been issued yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 20 & 21. FINANCE */}
      {(tab === 'finance' || tab === 'finreports') && (
        <FinanceViews mode={tab} invoices={invoices} payments={payments} students={allStudents.length ? allStudents : students} finReport={finReport} runAction={runAction} />
      )}

      {/* 22-27. CMS, NOTIFICATIONS, REPORTS, SECURITY, SETTINGS, AUDIT */}
      {(['cms', 'notifications', 'reports', 'security', 'settings', 'audit'] as const).includes(tab as any) && (
        <GovernanceViews
          mode={tab as any}
          cmsItems={cmsItems}
          instSettings={instSettings}
          integrations={integrations}
          auditLogs={auditLogs}
          auditQuery={auditQuery}
          setAuditQuery={setAuditQuery}
          reports={reports}
          tickets={tickets}
          contactMessages={contactMsgs}
          notifications={notifications}
          runAction={runAction}
        />
      )}

      <EditProgrammeModal
        programme={editingProgramme}
        schools={schools}
        onClose={() => setEditingProgramme(null)}
        onSave={(id, payload) => saveEdit(() => api(`/programmes/${id}`, payload, 'PATCH'), 'Programme updated.')}
      />
      <EditCourseModal
        course={editingCourse}
        schools={schools}
        programmes={programmes}
        lecturers={lecturers}
        onClose={() => setEditingCourse(null)}
        onSave={(id, payload) => saveEdit(() => api(`/courses/${id}`, payload, 'PATCH'), 'Course updated.')}
      />
      <EditStudentModal
        student={editingStudent}
        programmes={programmes}
        onClose={() => setEditingStudent(null)}
        onSave={(id, payload) => saveEdit(() => api(`/students/${id}`, payload, 'PATCH'), 'Student details updated.')}
      />
      <EditCredentialModal
        credential={editingCredential}
        onClose={() => setEditingCredential(null)}
        onSave={(code, payload) => saveEdit(() => api(`/credentials/${code}`, payload, 'PATCH'), `Updated document ${code}.`)}
      />
    </PortalLayout>
  );
}
