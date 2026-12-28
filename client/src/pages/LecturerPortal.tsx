import { FormEvent, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck,
  ClipboardEdit,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  Microscope,
  Upload,
  UserCircle,
  Users,
} from 'lucide-react';
import { api, downloadAuthenticatedPdf, formatDate, uploadFile, User } from '../lib/api';
import { EmptyState, NavItem, PortalLayout, StatCard, StatusText } from '../components/Shell';

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'profile', label: 'My Profile', icon: <UserCircle className="w-4 h-4" /> },
  { id: 'courses', label: 'My Courses', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'classlists', label: 'Class Lists', icon: <Users className="w-4 h-4" /> },
  { id: 'materials', label: 'Upload Materials', icon: <Upload className="w-4 h-4" /> },
  { id: 'lessons', label: 'Lessons', icon: <FilePlus2 className="w-4 h-4" /> },
  { id: 'assignments', label: 'Assignments', icon: <FileText className="w-4 h-4" /> },
  { id: 'attendance', label: 'Attendance', icon: <CalendarCheck className="w-4 h-4" /> },
  { id: 'assessments', label: 'Assessments', icon: <FileSpreadsheet className="w-4 h-4" /> },
  { id: 'markentry', label: 'Mark Entry', icon: <ClipboardEdit className="w-4 h-4" /> },
  { id: 'grades', label: 'Grades', icon: <Award className="w-4 h-4" /> },
  { id: 'feedback', label: 'Feedback', icon: <MessageSquare className="w-4 h-4" /> },
  { id: 'dissertations', label: 'Supervise Dissertations', icon: <Microscope className="w-4 h-4" /> },
  { id: 'announcements', label: 'Announcements', icon: <Megaphone className="w-4 h-4" /> },
  { id: 'progress', label: 'Student Progress', icon: <BarChart3 className="w-4 h-4" /> },
];

export function LecturerPortal({
  user,
  onSignOut,
  onGoPublic,
}: {
  user: User;
  onSignOut: () => void;
  onGoPublic: () => void;
}) {
  const [tab, setTab] = useState('dashboard');
  const [dash, setDash] = useState<any>(null);
  const [courses, setCourses] = useState<any[]>([]);
  const [courseId, setCourseId] = useState('');
  const [students, setStudents] = useState<any[]>([]);
  const [attendanceList, setAttendanceList] = useState<any[]>([]);
  const [dissertations, setDissertations] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [selectedAsgId, setSelectedAsgId] = useState('');
  const [examAttemptsData, setExamAttemptsData] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Exam builder questions
  const [questions, setQuestions] = useState<any[]>([
    { type: 'objective', prompt: '', options: ['Option A', 'Option B', 'Option C', 'Option D'], correctAnswer: 'Option A', marks: 10 },
  ]);

  const loadAll = async () => {
    setErr('');
    try {
      const [d, c, diss] = await Promise.all([
        api('/lecturer/dashboard'),
        api<any[]>('/lecturer/courses'),
        api<any[]>('/lecturer/dissertations'),
      ]);
      setDash(d);
      setCourses(c);
      setDissertations(diss);
      const cid = courseId || (c[0]?._id ? String(c[0]._id) : '');
      if (cid) {
        setCourseId(cid);
        const [st, att] = await Promise.all([
          api<any[]>(`/lecturer/courses/${cid}/students`).catch(() => []),
          api<any[]>(`/lecturer/courses/${cid}/attendance`).catch(() => []),
        ]);
        setStudents(st);
        setAttendanceList(att);
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const switchCourse = async (cid: string) => {
    setCourseId(cid);
    setSubmissions([]);
    setSelectedAsgId('');
    setExamAttemptsData(null);
    const [st, att] = await Promise.all([
      api<any[]>(`/lecturer/courses/${cid}/students`).catch(() => []),
      api<any[]>(`/lecturer/courses/${cid}/attendance`).catch(() => []),
    ]);
    setStudents(st);
    setAttendanceList(att);
  };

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

  const currentCourse = courses.find((c) => String(c._id) === courseId) || courses[0];

  const CoursePicker = () => (
    <div className="bg-white border border-slate-200 rounded-lg p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
      <div className="text-sm font-semibold text-[#0b1f4b]">
        Active Course:{' '}
        {currentCourse ? `${currentCourse.code} — ${currentCourse.title}` : 'No assigned courses yet'}
      </div>
      {courses.length > 0 && (
        <select
          value={courseId}
          onChange={(e) => switchCourse(e.target.value)}
          className="rounded border border-slate-300 px-3 py-1.5 text-sm bg-white"
        >
          {courses.map((c) => (
            <option key={c._id} value={c._id}>{c.code} — {c.title}</option>
          ))}
        </select>
      )}
    </div>
  );

  return (
    <PortalLayout
      portalName="Lecturer Portal"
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

      {/* 1. DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0b1f4b]">Lecturer Dashboard</h1>
            <p className="mt-1 text-sm text-slate-600">Manage your assigned postgraduate courses, assessments, marking, and dissertation supervision.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="My Courses" value={dash?.courses?.length ?? 0} icon={<BookOpen className="w-5 h-5" />} />
            <StatCard label="Registered Students" value={dash?.totalStudents ?? 0} icon={<Users className="w-5 h-5" />} />
            <StatCard label="Outstanding Marking" value={dash?.pendingMarkingCount ?? 0} icon={<ClipboardEdit className="w-5 h-5" />} />
            <StatCard label="Avg Assignment Score" value={dash?.avgScore ? `${dash.avgScore}%` : '—'} icon={<Award className="w-5 h-5" />} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
              <h2 className="text-lg font-bold text-[#0b1f4b] mb-3">Assigned Courses</h2>
              {courses.length ? (
                <div className="divide-y divide-slate-100 text-sm">
                  {courses.map((c) => (
                    <div key={c._id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="font-semibold text-[#0b1f4b]">{c.code} — {c.title}</div>
                        <div className="text-xs text-slate-500">Sem {c.semesterNumber} · {c.studentCount} Students · {c.schedule || 'Weekly'}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          switchCourse(String(c._id));
                          setTab('courses');
                        }}
                        className="px-3 py-1.5 rounded bg-[#0b1f4b] text-white text-xs font-semibold"
                      >
                        Manage
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">No courses have been assigned to your lecturer profile yet.</p>
              )}
            </div>
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-lg font-bold text-[#0b1f4b]">Quick Actions</h2>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <button type="button" onClick={() => setTab('materials')} className="p-3 rounded border border-slate-200 hover:border-[#0b1f4b] font-semibold text-[#0b1f4b] text-left">Upload Materials</button>
                <button type="button" onClick={() => setTab('assignments')} className="p-3 rounded border border-slate-200 hover:border-[#0b1f4b] font-semibold text-[#0b1f4b] text-left">Create Assignment</button>
                <button type="button" onClick={() => setTab('attendance')} className="p-3 rounded border border-slate-200 hover:border-[#0b1f4b] font-semibold text-[#0b1f4b] text-left">Record Attendance</button>
                <button type="button" onClick={() => setTab('markentry')} className="p-3 rounded border border-slate-200 hover:border-[#0b1f4b] font-semibold text-[#0b1f4b] text-left">Enter Marks</button>
              </div>
              <div className="pt-3 border-t border-slate-100">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Notifications</h3>
                {(dash?.notifications || []).slice(0, 3).map((n: any) => (
                  <div key={n._id} className="text-xs py-1">
                    <span className="font-semibold text-[#0b1f4b]">{n.title}</span> — {n.message}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. MY PROFILE */}
      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() => api('/me/profile', Object.fromEntries(new FormData(e.currentTarget)), 'PATCH'), 'Lecturer profile updated.');
            }}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Faculty Profile</h2>
            <label className="block font-medium text-slate-700">Full Name<input name="name" defaultValue={user.name} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="block font-medium text-slate-700">Department<input name="department" defaultValue={user.department} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="block font-medium text-slate-700">Qualifications<input name="qualifications" defaultValue={user.qualifications} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="block font-medium text-slate-700">Office Hours<input name="officeHours" defaultValue={user.officeHours} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="block font-medium text-slate-700">Academic Bio<textarea name="bio" rows={3} defaultValue={user.bio} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Save Profile</button>
          </form>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() => api('/me/change-password', Object.fromEntries(new FormData(e.currentTarget))), 'Password updated.');
              e.currentTarget.reset();
            }}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs self-start"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Change Password</h2>
            <label className="block font-medium text-slate-700">Current Password<input name="currentPassword" type="password" required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="block font-medium text-slate-700">New Password (12+ chars)<input name="newPassword" type="password" minLength={12} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></label>
            <button className="px-5 py-2 rounded bg-[#2447a8] text-white font-semibold">Update Password</button>
          </form>
        </div>
      )}

      {/* 3. MY COURSES */}
      {tab === 'courses' && (
        <div className="space-y-4">
          {courses.length ? (
            courses.map((c) => (
              <div key={c._id} className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-mono text-[#2447a8]">{c.code} · {c.credits} Credits</div>
                  <h2 className="text-xl font-bold text-[#0b1f4b]">{c.title}</h2>
                  <p className="text-xs text-slate-600 mt-1">{c.description}</p>
                  <div className="text-xs text-slate-500 mt-2">
                    Enrolled: {c.studentCount} · Lessons: {c.lessons?.length || 0} · Materials: {c.materials?.length || 0} · Assignments: {c.assignments?.length || 0}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <button type="button" onClick={() => { switchCourse(String(c._id)); setTab('classlists'); }} className="px-3 py-1.5 rounded border border-slate-300 font-semibold">Class List</button>
                  <button type="button" onClick={() => { switchCourse(String(c._id)); setTab('markentry'); }} className="px-3 py-1.5 rounded bg-[#0b1f4b] text-white font-semibold">Mark Entry</button>
                </div>
              </div>
            ))
          ) : (
            <EmptyState title="No Assigned Courses" description="Ask an Academic Director or Administrator to assign you to courses." />
          )}
        </div>
      )}

      {/* 4. CLASS LISTS */}
      {tab === 'classlists' && (
        <>
          <CoursePicker />
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <h2 className="text-xl font-bold text-[#0b1f4b] mb-4">Registered Students</h2>
            {students.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <tr><th className="py-2 text-left">Student ID</th><th className="py-2 text-left">Name</th><th className="py-2 text-left">Email</th><th className="py-2 text-left">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((s) => (
                      <tr key={s._id}>
                        <td className="py-2.5 font-mono text-xs whitespace-nowrap">{s.studentId}</td>
                        <td className="py-2.5 font-medium text-[#0b1f4b]">{s.name}</td>
                        <td className="py-2.5 text-xs text-slate-600">{s.email}</td>
                        <td className="py-2.5"><StatusText status={s.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No students have approved registrations in this course yet.</p>
            )}
          </div>
        </>
      )}

      {/* 5. UPLOAD MATERIALS */}
      {tab === 'materials' && currentCourse && (
        <>
          <CoursePicker />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const fd = new FormData(form);
                const fileInput = form.querySelector('input[type="file"]') as HTMLInputElement | null;
                await runAction(async () => {
                  let fileUrl = '';
                  if (fileInput?.files?.[0]) {
                    const up = await uploadFile(fileInput.files[0]);
                    fileUrl = up.url;
                  }
                  await api(`/lecturer/courses/${currentCourse._id}/materials`, {
                    title: fd.get('title'),
                    type: fd.get('type'),
                    description: fd.get('description'),
                    externalUrl: fd.get('externalUrl'),
                    fileUrl,
                  });
                }, 'Course material published.');
                form.reset();
              }}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
            >
              <h2 className="text-xl font-bold text-[#0b1f4b]">Upload Course Material</h2>
              <input name="title" required placeholder="Material title" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <select name="type" className="w-full rounded border border-slate-300 px-3 py-2 text-sm">
                <option>PDF</option>
                <option>Lecture Notes</option>
                <option>Video</option>
                <option>Resource</option>
              </select>
              <textarea name="description" rows={2} placeholder="Brief description" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="externalUrl" placeholder="External video/resource URL (optional)" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <div>
                <label className="block font-medium text-slate-700 mb-1">Attach File (PDF/DOC/Image, max 5 MB)</label>
                <input type="file" accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg" />
              </div>
              <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Publish Material</button>
            </form>
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-xl font-bold text-[#0b1f4b]">Course Materials</h2>
              {(currentCourse.materials || []).map((m: any) => (
                <div key={m._id} className="border border-slate-200 rounded p-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[#0b1f4b]">{m.title} ({m.type})</div>
                    <div className="text-slate-500">{m.description}</div>
                  </div>
                  <div className="flex gap-3">
                    {m.fileUrl && (m.fileUrl.startsWith('/api/') ? (
                      <button type="button" onClick={() => downloadAuthenticatedPdf(m.fileUrl, m.title || 'material').catch((e) => setErr(e.message))} className="text-[#2447a8] hover:underline font-semibold">File</button>
                    ) : (
                      <a href={m.fileUrl} target="_blank" rel="noreferrer" className="text-[#2447a8] hover:underline font-semibold">File</a>
                    ))}
                    <button type="button" onClick={() => runAction(() => api(`/lecturer/materials/${m._id}`, undefined, 'DELETE'), 'Material removed.')} className="text-red-700 hover:underline">Delete</button>
                  </div>
                </div>
              ))}
              {!(currentCourse.materials?.length) && <p className="text-xs text-slate-500">No materials uploaded yet.</p>}
            </div>
          </div>
        </>
      )}

      {/* 6. LESSONS */}
      {tab === 'lessons' && currentCourse && (
        <>
          <CoursePicker />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(() => api(`/lecturer/courses/${currentCourse._id}/lessons`, Object.fromEntries(new FormData(e.currentTarget))), 'Weekly lesson added.');
                e.currentTarget.reset();
              }}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
            >
              <h2 className="text-xl font-bold text-[#0b1f4b]">Add Weekly Lesson</h2>
              <input name="weekNumber" type="number" min="1" defaultValue="1" required placeholder="Week #" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="title" required placeholder="Lesson topic title" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <input name="summary" placeholder="Short summary" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <textarea name="content" rows={4} required placeholder="Full lecture notes & reading instructions..." className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Save Lesson</button>
            </form>
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-xl font-bold text-[#0b1f4b]">Published Lessons</h2>
              {(currentCourse.lessons || []).map((l: any) => (
                <div key={l._id} className="border border-slate-200 rounded p-3 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <div className="font-mono text-[#2447a8]">Week {l.weekNumber}</div>
                    <div className="font-semibold text-sm text-[#0b1f4b]">{l.title}</div>
                    <p className="text-slate-600 mt-1">{l.content}</p>
                  </div>
                  <button type="button" onClick={() => runAction(() => api(`/lecturer/lessons/${l._id}`, undefined, 'DELETE'), 'Lesson deleted.')} className="text-red-700 hover:underline shrink-0">Delete</button>
                </div>
              ))}
              {!(currentCourse.lessons?.length) && <p className="text-xs text-slate-500">No lessons created yet.</p>}
            </div>
          </div>
        </>
      )}

      {/* 7 & 12. ASSIGNMENTS & FEEDBACK */}
      {(tab === 'assignments' || tab === 'feedback') && currentCourse && (
        <>
          <CoursePicker />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {tab === 'assignments' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(() => api(`/lecturer/courses/${currentCourse._id}/assignments`, Object.fromEntries(new FormData(e.currentTarget))), 'Assignment created.');
                  e.currentTarget.reset();
                }}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-xs"
              >
                <h2 className="text-xl font-bold text-[#0b1f4b]">Create Assignment</h2>
                <input name="title" required placeholder="Assignment title" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                <textarea name="description" rows={3} required placeholder="Instructions & rubric" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                <div className="grid grid-cols-2 gap-2">
                  <label className="font-medium text-slate-700">Due Date<input name="dueDate" type="date" required className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm" /></label>
                  <label className="font-medium text-slate-700">Max Marks<input name="maxMarks" type="number" defaultValue="100" required className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm" /></label>
                </div>
                <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Publish Assignment</button>
              </form>
            )}
            <div className={`${tab === 'assignments' ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-lg p-6 space-y-4`}>
              <h2 className="text-xl font-bold text-[#0b1f4b]">Assignments &amp; Student Submissions</h2>
              <div className="flex flex-wrap gap-2">
                {(currentCourse.assignments || []).map((a: any) => (
                  <button
                    key={a._id}
                    type="button"
                    onClick={async () => {
                      setSelectedAsgId(String(a._id));
                      const subs = await api<any[]>(`/lecturer/assignments/${a._id}/submissions`).catch(() => []);
                      setSubmissions(subs);
                    }}
                    className={`px-3 py-1.5 rounded text-xs font-semibold border ${selectedAsgId === String(a._id) ? 'bg-[#0b1f4b] text-white border-[#0b1f4b]' : 'bg-[#fbf8ef] border-slate-200'}`}
                  >
                    {a.title} (Due {a.dueDate})
                  </button>
                ))}
              </div>
              {selectedAsgId && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  {submissions.map((s) => (
                    <form
                      key={s._id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const fd = Object.fromEntries(new FormData(e.currentTarget));
                        runAction(async () => {
                          await api(`/lecturer/submissions/${s._id}/grade`, fd);
                          const refreshed = await api<any[]>(`/lecturer/assignments/${selectedAsgId}/submissions`);
                          setSubmissions(refreshed);
                        }, `Graded submission for ${s.studentName}.`);
                      }}
                      className="border border-slate-200 rounded p-4 space-y-2 text-xs"
                    >
                      <div className="flex justify-between">
                        <strong className="text-sm text-[#0b1f4b]">{s.studentName} ({s.studentCode})</strong>
                        <StatusText status={s.status} />
                      </div>
                      <p className="text-slate-700 bg-slate-50 p-2 rounded">{s.content}</p>
                      {s.fileUrl && (s.fileUrl.startsWith('/api/') ? (
                        <button type="button" onClick={() => downloadAuthenticatedPdf(s.fileUrl, `submission-${s.studentCode || 'file'}`).catch((e) => setErr(e.message))} className="text-[#2447a8] hover:underline font-semibold block">Download Attached Submission</button>
                      ) : (
                        <a href={s.fileUrl} target="_blank" rel="noreferrer" className="text-[#2447a8] hover:underline font-semibold block">Download Attached Submission</a>
                      ))}
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                        <input name="marks" type="number" min="0" defaultValue={s.marks ?? ''} required placeholder="Marks" className="rounded border border-slate-300 px-2.5 py-1.5" />
                        <input name="feedback" defaultValue={s.feedback ?? ''} placeholder="Feedback to student" className="sm:col-span-2 rounded border border-slate-300 px-2.5 py-1.5" />
                        <button className="px-3 py-1.5 rounded bg-[#2447a8] text-white font-semibold">Save Grade</button>
                      </div>
                    </form>
                  ))}
                  {!submissions.length && <p className="text-xs text-slate-500">No student submissions for this assignment yet.</p>}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* 8. ATTENDANCE */}
      {tab === 'attendance' && currentCourse && (
        <>
          <CoursePicker />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const records = students.map((st) => ({
                  studentId: st._id,
                  studentName: st.name,
                  status: String(fd.get(`att_${st._id}`) || 'Present'),
                }));
                runAction(() => api(`/lecturer/courses/${currentCourse._id}/attendance`, { date: fd.get('date'), topic: fd.get('topic'), records }), 'Attendance session recorded.');
              }}
              className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6 space-y-4 text-xs"
            >
              <h2 className="text-xl font-bold text-[#0b1f4b]">Record Class Attendance</h2>
              <div className="grid grid-cols-2 gap-3">
                <label className="font-medium text-slate-700">Date<input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm" /></label>
                <label className="font-medium text-slate-700">Seminar Topic<input name="topic" required placeholder="Week topic" className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm" /></label>
              </div>
              <div className="divide-y divide-slate-100">
                {students.map((st) => (
                  <div key={st._id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-[#0b1f4b]">{st.name} ({st.studentId})</span>
                    <select name={`att_${st._id}`} className="rounded border border-slate-300 px-2 py-1">
                      <option>Present</option>
                      <option>Late</option>
                      <option>Excused</option>
                      <option>Absent</option>
                    </select>
                  </div>
                ))}
              </div>
              {students.length > 0 && <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Save Attendance</button>}
            </form>
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-xl font-bold text-[#0b1f4b]">Attendance Sessions</h2>
              {attendanceList.map((a) => (
                <div key={a._id} className="border-b border-slate-100 py-2 text-xs">
                  <div className="font-semibold text-[#0b1f4b]">{a.date} — {a.topic}</div>
                  <div className="text-slate-500 mt-0.5">
                    Present: {(a.records || []).filter((r: any) => r.status === 'Present').length} / {(a.records || []).length}
                  </div>
                </div>
              ))}
              {!attendanceList.length && <p className="text-xs text-slate-500">No attendance sessions logged yet.</p>}
            </div>
          </div>
        </>
      )}

      {/* 9. ASSESSMENTS (ONLINE EXAMS) */}
      {tab === 'assessments' && currentCourse && (
        <>
          <CoursePicker />
          <div className="space-y-6">
            <form
              onSubmit={(e: FormEvent<HTMLFormElement>) => {
                e.preventDefault();
                const fd = Object.fromEntries(new FormData(e.currentTarget));
                runAction(
                  () =>
                    api(`/lecturer/courses/${currentCourse._id}/exams`, {
                      ...fd,
                      published: true,
                      questions,
                    }),
                  'Online examination created and published.'
                );
              }}
              className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 text-xs"
            >
              <h2 className="text-xl font-bold text-[#0b1f4b]">Create Online Examination</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input name="title" required placeholder="Exam title" className="rounded border border-slate-300 px-3 py-2 text-sm" />
                <input name="durationMinutes" type="number" defaultValue="60" min="5" required placeholder="Duration (mins)" className="rounded border border-slate-300 px-3 py-2 text-sm" />
                <input name="startTime" type="datetime-local" required className="rounded border border-slate-300 px-3 py-2 text-sm" />
                <input name="endTime" type="datetime-local" required className="rounded border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <input name="instructions" placeholder="Exam instructions for candidates" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />

              <div className="space-y-3 border-t border-slate-200 pt-3">
                <div className="flex items-center justify-between">
                  <strong className="text-sm text-[#0b1f4b]">Questions ({questions.length})</strong>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setQuestions((q) => [...q, { type: 'objective', prompt: '', options: ['A', 'B', 'C', 'D'], correctAnswer: 'A', marks: 10 }])}
                      className="px-3 py-1 rounded border border-slate-300 font-semibold"
                    >
                      + Objective Question
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuestions((q) => [...q, { type: 'theory', prompt: '', marks: 20 }])}
                      className="px-3 py-1 rounded border border-slate-300 font-semibold"
                    >
                      + Theory Question
                    </button>
                  </div>
                </div>
                {questions.map((q, idx) => (
                  <div key={idx} className="border border-slate-200 rounded p-3 space-y-2 bg-[#fbf8ef]">
                    <div className="flex justify-between font-semibold">
                      <span>Q{idx + 1} ({q.type})</span>
                      <input
                        type="number"
                        value={q.marks}
                        min={1}
                        onChange={(e) => setQuestions((arr) => arr.map((x, i) => (i === idx ? { ...x, marks: Number(e.target.value) } : x)))}
                        className="w-20 rounded border border-slate-300 px-2 py-0.5 bg-white"
                      />
                    </div>
                    <input
                      value={q.prompt}
                      required
                      placeholder="Question prompt..."
                      onChange={(e) => setQuestions((arr) => arr.map((x, i) => (i === idx ? { ...x, prompt: e.target.value } : x)))}
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 bg-white"
                    />
                    {q.type === 'objective' && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {(q.options || []).map((opt: string, oi: number) => (
                          <input
                            key={oi}
                            value={opt}
                            onChange={(e) =>
                              setQuestions((arr) =>
                                arr.map((x, i) =>
                                  i === idx ? { ...x, options: x.options.map((o: string, j: number) => (j === oi ? e.target.value : o)) } : x
                                )
                              )
                            }
                            className="rounded border border-slate-300 px-2 py-1 bg-white"
                          />
                        ))}
                        <input
                          value={q.correctAnswer}
                          placeholder="Exact correct option"
                          onChange={(e) => setQuestions((arr) => arr.map((x, i) => (i === idx ? { ...x, correctAnswer: e.target.value } : x)))}
                          className="rounded border border-emerald-400 px-2 py-1 bg-white"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Publish Exam</button>
            </form>

            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <h2 className="text-xl font-bold text-[#0b1f4b]">Published Exams &amp; Theory Marking</h2>
              {(currentCourse.exams || []).map((ex: any) => (
                <div key={ex._id} className="border border-slate-200 rounded p-4 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-sm text-[#0b1f4b]">{ex.title}</div>
                    <div className="text-slate-500">{ex.durationMinutes} mins · Max {ex.maxMarks} marks · Results Released: {ex.resultsReleased ? 'Yes' : 'No'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => setExamAttemptsData(await api(`/lecturer/exams/${ex._id}/attempts`))}
                    className="px-3 py-1.5 rounded bg-[#2447a8] text-white font-semibold"
                  >
                    Review Attempts
                  </button>
                </div>
              ))}
              {examAttemptsData && (
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <h3 className="font-bold text-[#0b1f4b]">Attempts for {examAttemptsData.exam.title}</h3>
                  {(examAttemptsData.attempts || []).map((att: any) => (
                    <form
                      key={att._id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const fd = Object.fromEntries(new FormData(e.currentTarget));
                        runAction(() => api(`/lecturer/exam-attempts/${att._id}/grade`, fd), `Graded exam attempt for ${att.studentName}.`);
                      }}
                      className="border border-slate-200 rounded p-3 space-y-2 text-xs"
                    >
                      <div className="flex justify-between">
                        <strong>{att.studentName} ({att.studentCode})</strong>
                        <span className="font-mono">Objective: {att.objectiveScore} · Total: {att.totalScore}</span>
                      </div>
                      {(att.answers || []).map((a: any) => (
                        <div key={a.questionId} className="bg-slate-50 p-2 rounded">
                          <span className="font-mono text-[11px] text-slate-500">Q {a.questionId}:</span> {a.answer}
                        </div>
                      ))}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input name="theoryScore" type="number" min="0" defaultValue={att.theoryScore || 0} required placeholder="Theory score" className="rounded border border-slate-300 px-2 py-1.5" />
                        <input name="feedback" defaultValue={att.feedback || ''} placeholder="Marker feedback" className="rounded border border-slate-300 px-2 py-1.5" />
                        <button className="px-3 py-1.5 rounded bg-[#0b1f4b] text-white font-semibold">Save Theory Score</button>
                      </div>
                    </form>
                  ))}
                  {!(examAttemptsData.attempts?.length) && <p className="text-xs text-slate-500">No attempts submitted yet.</p>}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* 10 & 11. MARK ENTRY & GRADES */}
      {(tab === 'markentry' || tab === 'grades') && currentCourse && (
        <>
          <CoursePicker />
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div>
              <h2 className="text-xl font-bold text-[#0b1f4b]">Course Mark Entry &amp; Results Submission</h2>
              <p className="text-xs text-slate-500">
                Lecturers enter marks and submit results for review. Independent Examination Officers or Academic Directors must approve results before release.
              </p>
            </div>
            {students.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <tr><th className="py-2 text-left">Student</th><th className="py-2 text-left">Assignment (0–100)</th><th className="py-2 text-left">Exam (0–100)</th><th className="py-2 text-left">Current Grade</th><th className="py-2 text-left">Status</th><th className="py-2 text-right">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((st) => (
                      <tr key={st._id}>
                        <td className="py-2.5">
                          <div className="font-medium text-[#0b1f4b]">{st.name}</div>
                          <div className="font-mono text-xs text-slate-500">{st.studentId}</div>
                        </td>
                        <td className="py-2.5">
                          <input
                            id={`asg_${st._id}`}
                            type="number"
                            min="0"
                            max="100"
                            defaultValue={st.moduleResult?.assignment ?? ''}
                            className="w-24 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                          />
                        </td>
                        <td className="py-2.5">
                          <input
                            id={`exm_${st._id}`}
                            type="number"
                            min="0"
                            max="100"
                            defaultValue={st.moduleResult?.exam ?? ''}
                            className="w-24 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                          />
                        </td>
                        <td className="py-2.5 font-mono text-xs">
                          {st.moduleResult ? `${st.moduleResult.final}% (${st.moduleResult.letter})` : '—'}
                        </td>
                        <td className="py-2.5"><StatusText status={st.semesterStatus} /></td>
                        <td className="py-2.5 text-right">
                          {st.semesterStatus !== 'Approved' ? (
                            <button
                              type="button"
                              onClick={() => {
                                const a = (document.getElementById(`asg_${st._id}`) as HTMLInputElement).value;
                                const ex = (document.getElementById(`exm_${st._id}`) as HTMLInputElement).value;
                                runAction(
                                  () => api(`/lecturer/courses/${currentCourse._id}/results`, { studentId: st._id, assignment: a, exam: ex, submitForApproval: true }),
                                  `Submitted marks for ${st.name} to Academic Approval queue.`
                                );
                              }}
                              className="px-3 py-1.5 rounded bg-[#0b1f4b] text-white text-xs font-semibold"
                            >
                              Submit for Approval
                            </button>
                          ) : (
                            <span className="text-xs text-emerald-700 font-semibold">Officially Approved</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No students enrolled in this course.</p>
            )}
          </div>
        </>
      )}

      {/* 13. SUPERVISE DISSERTATIONS */}
      {tab === 'dissertations' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-2xl font-bold text-[#0b1f4b]">Supervised Dissertations</h2>
          {dissertations.length ? (
            dissertations.map((d) => (
              <form
                key={d._id}
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(() => api(`/lecturer/dissertations/${d._id}/review`, Object.fromEntries(new FormData(e.currentTarget))), `Updated dissertation review for ${d.studentName}.`);
                }}
                className="border border-slate-200 rounded p-5 space-y-3 text-xs"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <div className="font-bold text-base text-[#0b1f4b]">{d.title}</div>
                    <div className="text-slate-500">{d.studentName} ({d.studentCode}) · {d.areaOfResearch}</div>
                  </div>
                  <StatusText status={d.status} />
                </div>
                <p className="text-slate-700">{d.proposalSummary}</p>
                {(d.documents || []).length > 0 && (
                  <div className="flex flex-wrap gap-3">
                    {d.documents.map((doc: any, idx: number) =>
                      doc.url?.startsWith('/api/') ? (
                        <button key={idx} type="button" onClick={() => downloadAuthenticatedPdf(doc.url, doc.title || 'dissertation-document').catch((e) => setErr(e.message))} className="text-[#2447a8] hover:underline font-semibold">
                          Download: {doc.title}
                        </button>
                      ) : (
                        <a key={idx} href={doc.url} target="_blank" rel="noreferrer" className="text-[#2447a8] hover:underline font-semibold">
                          Download: {doc.title}
                        </a>
                      )
                    )}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                  <select name="status" defaultValue={d.status} className="rounded border border-slate-300 px-2.5 py-2">
                    <option>Topic Submitted</option>
                    <option>Approved</option>
                    <option>In Progress</option>
                    <option>Revision Required</option>
                    <option>Final Submitted</option>
                    <option>Completed</option>
                  </select>
                  <input name="feedbackMessage" placeholder="Supervisor feedback note..." className="sm:col-span-2 rounded border border-slate-300 px-2.5 py-2" />
                </div>
                <button className="px-4 py-1.5 rounded bg-[#0b1f4b] text-white font-semibold">Save Supervision Review</button>
              </form>
            ))
          ) : (
            <EmptyState title="No Assigned Dissertations" description="Dissertations assigned to you for supervision will appear here." />
          )}
        </div>
      )}

      {/* 14. ANNOUNCEMENTS */}
      {tab === 'announcements' && currentCourse && (
        <>
          <CoursePicker />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const ok = await runAction(
                () => api(`/lecturer/courses/${currentCourse._id}/announcements`, Object.fromEntries(new FormData(form))),
                'Course announcement published to enrolled students.'
              );
              if (ok) form.reset();
            }}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 max-w-2xl text-xs"
          >
            <h2 className="text-xl font-bold text-[#0b1f4b]">Publish Course Announcement ({currentCourse.code})</h2>
            <input name="title" required placeholder="Announcement subject" className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <textarea name="message" rows={4} required placeholder="Message to all registered students..." className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            <button className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold">Send Announcement</button>
          </form>
        </>
      )}

      {/* 15. STUDENT PROGRESS */}
      {tab === 'progress' && (
        <>
          <CoursePicker />
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <h2 className="text-xl font-bold text-[#0b1f4b] mb-4">Student Learning &amp; Attendance Progress</h2>
            {students.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <tr><th className="py-2 text-left">Student</th><th className="py-2 text-right">Lesson Progress</th><th className="py-2 text-right">Attendance</th><th className="py-2 text-right">Submissions</th><th className="py-2 text-right">Avg Assignment</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((st) => (
                      <tr key={st._id}>
                        <td className="py-2.5 font-medium text-[#0b1f4b]">{st.name} <span className="font-mono text-xs text-slate-500">({st.studentId})</span></td>
                        <td className="py-2.5 text-right tabular-nums">{st.lessonProgress}%</td>
                        <td className="py-2.5 text-right tabular-nums">{st.attendanceRate}%</td>
                        <td className="py-2.5 text-right tabular-nums">{st.submissionsCount}</td>
                        <td className="py-2.5 text-right tabular-nums">{st.avgAssignmentScore != null ? `${st.avgAssignmentScore}%` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No enrolled students to track in this course yet.</p>
            )}
          </div>
        </>
      )}
    </PortalLayout>
  );
}
