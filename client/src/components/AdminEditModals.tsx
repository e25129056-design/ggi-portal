import { useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { AWARD_LEVELS, STUDY_MODES } from '../lib/api';
import { Modal } from './Shell';

export function EditProgrammeModal({
  programme,
  schools,
  onClose,
  onSave,
}: {
  programme: any | null;
  schools: any[];
  onClose: () => void;
  onSave: (id: string, payload: any) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [school, setSchool] = useState('');
  const [awardLevel, setAwardLevel] = useState<string>(AWARD_LEVELS[0]);
  const [studyMode, setStudyMode] = useState<string>(STUDY_MODES[0]);
  const [duration, setDuration] = useState('24 Months');
  const [semesters, setSemesters] = useState('4');
  const [credits, setCredits] = useState('120');
  const [tuitionFee, setTuitionFee] = useState('0');
  const [currency, setCurrency] = useState('USD');
  const [description, setDescription] = useState('');
  const [admissionRequirements, setAdmissionRequirements] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!programme) return;
    setName(programme.name || '');
    setSchool(String(programme.school || schools[0]?._id || ''));
    setAwardLevel(programme.awardLevel || AWARD_LEVELS[0]);
    setStudyMode(programme.studyMode || STUDY_MODES[0]);
    setDuration(programme.duration || '24 Months');
    setSemesters(String(programme.semesters ?? 4));
    setCredits(String(programme.credits ?? 120));
    setTuitionFee(String(programme.tuitionFee ?? 0));
    setCurrency(programme.currency || 'USD');
    setDescription(programme.description || '');
    setAdmissionRequirements(programme.admissionRequirements || '');
    setActive(programme.active !== false);
  }, [programme, schools]);

  return (
    <Modal open={Boolean(programme)} title="Edit Postgraduate Programme" onClose={onClose}>
      {programme && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await onSave(programme._id, {
                name,
                school,
                awardLevel,
                studyMode,
                duration,
                semesters: Number(semesters),
                credits: Number(credits),
                tuitionFee: Number(tuitionFee || 0),
                currency,
                description,
                admissionRequirements,
                active,
              });
              onClose();
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="sm:col-span-2 font-medium text-slate-700">
              Programme Name
              <input value={name} onChange={(e) => setName(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              School / Faculty
              <select value={school} onChange={(e) => setSchool(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                {schools.map((s) => (
                  <option key={s._id} value={s._id}>{s.name}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Award Level
              <select value={awardLevel} onChange={(e) => setAwardLevel(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                {AWARD_LEVELS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Study Mode
              <select value={studyMode} onChange={(e) => setStudyMode(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                {STUDY_MODES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Duration
              <input value={duration} onChange={(e) => setDuration(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Required Credits
              <input type="number" min={1} max={500} value={credits} onChange={(e) => setCredits(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm tabular-nums" />
            </label>
            <label className="font-medium text-slate-700">
              Required Semesters
              <input type="number" min={1} max={30} value={semesters} onChange={(e) => setSemesters(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm tabular-nums" />
            </label>
            <label className="font-medium text-slate-700">
              Tuition Fee
              <input type="number" min={0} value={tuitionFee} onChange={(e) => setTuitionFee(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm tabular-nums" />
            </label>
            <label className="font-medium text-slate-700">
              Currency
              <input value={currency} onChange={(e) => setCurrency(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
          </div>
          <label className="block font-medium text-slate-700">
            Description
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="block font-medium text-slate-700">
            Admission Requirements
            <textarea rows={2} value={admissionRequirements} onChange={(e) => setAdmissionRequirements(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="flex items-center gap-2 font-medium text-slate-700">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            <span>Programme open for applications and enrolment</span>
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded border border-slate-300 text-slate-700 font-semibold">Cancel</button>
            <button disabled={saving} className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Programme Changes'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function EditCourseModal({
  course,
  schools,
  programmes,
  lecturers,
  onClose,
  onSave,
}: {
  course: any | null;
  schools: any[];
  programmes: any[];
  lecturers: any[];
  onClose: () => void;
  onSave: (id: string, payload: any) => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [credits, setCredits] = useState('15');
  const [semesterNumber, setSemesterNumber] = useState('1');
  const [school, setSchool] = useState('');
  const [programme, setProgramme] = useState('');
  const [lecturerId, setLecturerId] = useState('');
  const [schedule, setSchedule] = useState('');
  const [roomOrLink, setRoomOrLink] = useState('');
  const [maxCapacity, setMaxCapacity] = useState('100');
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!course) return;
    setCode(course.code || '');
    setTitle(course.title || '');
    setCredits(String(course.credits ?? 15));
    setSemesterNumber(String(course.semesterNumber ?? 1));
    setSchool(String(course.school || ''));
    setProgramme(String(course.programme || ''));
    setLecturerId(String(course.lecturerId || ''));
    setSchedule(course.schedule || '');
    setRoomOrLink(course.roomOrLink || '');
    setMaxCapacity(String(course.maxCapacity ?? 100));
    setDescription(course.description || '');
    setActive(course.active !== false);
  }, [course]);

  return (
    <Modal open={Boolean(course)} title="Edit Course Details" onClose={onClose}>
      {course && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await onSave(course._id, {
                code,
                title,
                credits: Number(credits),
                semesterNumber: Number(semesterNumber || 1),
                school,
                programme,
                lecturerId,
                schedule,
                roomOrLink,
                maxCapacity: Number(maxCapacity || 100),
                description,
                active,
              });
              onClose();
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="font-medium text-slate-700">
              Course Code
              <input value={code} onChange={(e) => setCode(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono uppercase" />
            </label>
            <label className="font-medium text-slate-700">
              Credits
              <input type="number" min={1} max={120} value={credits} onChange={(e) => setCredits(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm tabular-nums" />
            </label>
            <label className="sm:col-span-2 font-medium text-slate-700">
              Course Title
              <input value={title} onChange={(e) => setTitle(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Programme (Optional)
              <select value={programme} onChange={(e) => setProgramme(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                <option value="">All / Unlinked</option>
                {programmes.map((p) => (
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              School / Faculty (Optional)
              <select value={school} onChange={(e) => setSchool(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                <option value="">All / Unlinked</option>
                {schools.map((s) => (
                  <option key={s._id} value={s._id}>{s.name}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Semester #
              <input type="number" min={1} max={20} value={semesterNumber} onChange={(e) => setSemesterNumber(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm tabular-nums" />
            </label>
            <label className="font-medium text-slate-700">
              Assigned Lecturer
              <select value={lecturerId} onChange={(e) => setLecturerId(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                <option value="">Unassigned</option>
                {lecturers.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Schedule
              <input value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="e.g. Tue 18:00 GMT" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Room or Online Link
              <input value={roomOrLink} onChange={(e) => setRoomOrLink(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
          </div>
          <label className="block font-medium text-slate-700">
            Description
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="flex items-center gap-2 font-medium text-slate-700">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            <span>Course active for student registration</span>
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded border border-slate-300 text-slate-700 font-semibold">Cancel</button>
            <button disabled={saving} className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Course Changes'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function EditStudentModal({
  student,
  programmes,
  onClose,
  onSave,
}: {
  student: any | null;
  programmes: any[];
  onClose: () => void;
  onSave: (id: string, payload: any) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [email, setEmail] = useState('');
  const [dob, setDob] = useState('');
  const [nationality, setNationality] = useState('');
  const [programme, setProgramme] = useState('');
  const [admissionYear, setAdmissionYear] = useState('');
  const [expectedYear, setExpectedYear] = useState('');
  const [status, setStatus] = useState('Active');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!student) return;
    setName(student.name || '');
    setStudentId(student.studentId || '');
    setEmail(student.email || '');
    setDob(student.dob || '');
    setNationality(student.nationality || '');
    setProgramme(String(student.programme || programmes[0]?._id || ''));
    setAdmissionYear(String(student.admissionYear ?? new Date().getFullYear()));
    setExpectedYear(String(student.expectedYear ?? new Date().getFullYear() + 2));
    setStatus(student.status || 'Active');
    setPhone(student.phone || '');
    setAddress(student.address || '');
  }, [student, programmes]);

  return (
    <Modal open={Boolean(student)} title="Edit Student Profile & Enrolment" onClose={onClose}>
      {student && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await onSave(student._id, {
                name,
                studentId,
                email,
                dob: dob || undefined,
                nationality,
                programme,
                admissionYear: Number(admissionYear),
                expectedYear: Number(expectedYear),
                status,
                phone,
                address,
              });
              onClose();
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="sm:col-span-2 font-medium text-slate-700">
              Full Legal Name
              <input value={name} onChange={(e) => setName(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Student ID
              <input value={studentId} onChange={(e) => setStudentId(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" />
            </label>
            <label className="font-medium text-slate-700">
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                {['Active', 'Graduated', 'Deferred', 'Suspended', 'Withdrawn'].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Date of Birth
              <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="sm:col-span-2 font-medium text-slate-700">
              Programme
              <select value={programme} onChange={(e) => setProgramme(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                {programmes.map((p) => (
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Admission Year
              <input type="number" min={1990} max={2100} value={admissionYear} onChange={(e) => setAdmissionYear(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm tabular-nums" />
            </label>
            <label className="font-medium text-slate-700">
              Expected Completion Year
              <input type="number" min={1990} max={2100} value={expectedYear} onChange={(e) => setExpectedYear(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm tabular-nums" />
            </label>
            <label className="font-medium text-slate-700">
              Nationality
              <input value={nationality} onChange={(e) => setNationality(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Phone
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="sm:col-span-2 font-medium text-slate-700">
              Address
              <input value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded border border-slate-300 text-slate-700 font-semibold">Cancel</button>
            <button disabled={saving} className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Student Changes'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function EditCredentialModal({
  credential,
  onClose,
  onSave,
}: {
  credential: any | null;
  onClose: () => void;
  onSave: (code: string, payload: any) => Promise<void>;
}) {
  const [issuedAt, setIssuedAt] = useState('');
  const [name, setName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [programme, setProgramme] = useState('');
  const [awardLevel, setAwardLevel] = useState('');
  const [graduated, setGraduated] = useState(false);
  const [cgpa, setCgpa] = useState('');
  const [semesters, setSemesters] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!credential) return;
    const d = credential.data || {};
    const fallbackIso = credential.createdAt ? String(credential.createdAt).slice(0, 10) : new Date().toISOString().slice(0, 10);
    setIssuedAt(credential.issuedAt || fallbackIso);
    setName(d.name || '');
    setStudentId(d.studentId || '');
    setProgramme(d.programme || '');
    setAwardLevel(d.awardLevel || '');
    setGraduated(Boolean(d.graduated));
    setCgpa(d.cgpa !== undefined ? String(d.cgpa) : '');
    setSemesters(
      Array.isArray(d.semesters)
        ? d.semesters.map((s: any) => ({
            number: s.number,
            academicYear: s.academicYear || '',
            modules: (s.modules || []).map((m: any) => ({
              code: m.code || '',
              title: m.title || '',
              credits: String(m.credits ?? 3),
              final: m.final !== undefined && m.final !== null ? String(m.final) : '',
              letter: m.letter || '',
              points: m.points !== undefined && m.points !== null ? String(m.points) : '',
            })),
          }))
        : []
    );
  }, [credential]);

  const updateModule = (sIdx: number, mIdx: number, field: string, value: string) => {
    setSemesters((prev) =>
      prev.map((s, si) =>
        si !== sIdx
          ? s
          : {
              ...s,
              modules: s.modules.map((m: any, mi: number) => (mi !== mIdx ? m : { ...m, [field]: value })),
            }
      )
    );
  };

  return (
    <Modal open={Boolean(credential)} title={credential ? `Edit ${credential.type} (${credential.code})` : 'Edit Document'} onClose={onClose}>
      {credential && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              const payload: any = {
                issuedAt: issuedAt || undefined,
                name,
                studentId,
                programme,
                awardLevel,
                graduated,
              };
              if (credential.type === 'Transcript' && semesters.length > 0) {
                payload.semesters = semesters.map((s) => ({
                  number: Number(s.number),
                  academicYear: s.academicYear,
                  modules: s.modules
                    .filter((m: any) => m.code.trim() && m.title.trim())
                    .map((m: any) => ({
                      code: m.code.trim().toUpperCase(),
                      title: m.title.trim(),
                      credits: Number(m.credits || 3),
                      ...(m.final !== '' ? { final: Number(m.final) } : {}),
                      ...(m.letter.trim() ? { letter: m.letter.trim() } : {}),
                      ...(m.points !== '' ? { points: Number(m.points) } : {}),
                    })),
                }));
              } else if (cgpa !== '') {
                payload.cgpa = Number(cgpa);
              }
              await onSave(credential.code, payload);
              onClose();
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-[#fbf8ef] p-3">
            <span className="text-slate-700">Need to pull updated student name or semester edits into this document?</span>
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await onSave(credential.code, { issuedAt: issuedAt || undefined, syncFromRecords: true });
                  onClose();
                } finally {
                  setSaving(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#2447a8] text-white font-semibold disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Sync from Live Student Records
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="font-medium text-slate-700">
              Official Issue Date (can be backdated)
              <input type="date" value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Student Name on Document
              <input value={name} onChange={(e) => setName(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Student ID
              <input value={studentId} onChange={(e) => setStudentId(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" />
            </label>
            <label className="font-medium text-slate-700">
              Programme Title
              <input value={programme} onChange={(e) => setProgramme(e.target.value)} required className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-slate-700">
              Qualification / Award Level
              <input value={awardLevel} onChange={(e) => setAwardLevel(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </label>
            {credential.type === 'Certificate' ? (
              <label className="flex items-center gap-2 font-medium text-slate-700 pt-5">
                <input type="checkbox" checked={graduated} onChange={(e) => setGraduated(e.target.checked)} />
                <span>Graduated / Conferred</span>
              </label>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <label className="font-medium text-slate-700">
                  Award Status
                  <select value={graduated ? 'grad' : 'active'} onChange={(e) => setGraduated(e.target.value === 'grad')} className="mt-1 w-full rounded border border-slate-300 px-2 py-2 text-sm">
                    <option value="active">Active / In Progress</option>
                    <option value="grad">Graduated / Conferred</option>
                  </select>
                </label>
                <label className="font-medium text-slate-700">
                  CGPA (auto if courses edited)
                  <input type="number" step="0.01" min={0} max={10} value={cgpa} onChange={(e) => setCgpa(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-2 text-sm tabular-nums" />
                </label>
              </div>
            )}
          </div>

          {credential.type === 'Transcript' && semesters.length > 0 && (
            <div className="space-y-3 border-t border-slate-200 pt-3">
              <div className="font-bold text-[#0b1f4b]">Transcript Semesters &amp; Course Lines</div>
              {semesters.map((sem, sIdx) => (
                <div key={sIdx} className="border border-slate-200 rounded p-3 space-y-2 bg-slate-50">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="font-medium text-slate-700">
                      Sem #
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={sem.number}
                        onChange={(e) =>
                          setSemesters((prev) => prev.map((s, si) => (si === sIdx ? { ...s, number: e.target.value } : s)))
                        }
                        className="ml-1.5 w-16 rounded border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums"
                      />
                    </label>
                    <label className="font-medium text-slate-700 flex-1">
                      Academic Year
                      <input
                        value={sem.academicYear}
                        onChange={(e) =>
                          setSemesters((prev) => prev.map((s, si) => (si === sIdx ? { ...s, academicYear: e.target.value } : s)))
                        }
                        className="ml-1.5 w-36 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setSemesters((prev) =>
                          prev.map((s, si) =>
                            si === sIdx
                              ? { ...s, modules: [...s.modules, { code: '', title: '', credits: '3', final: '', letter: '', points: '' }] }
                              : s
                          )
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#0b1f4b] text-[#0b1f4b] font-semibold bg-white"
                    >
                      <Plus className="w-3 h-3" /> Add Course
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {sem.modules.map((m: any, mIdx: number) => (
                      <div key={mIdx} className="grid grid-cols-12 gap-1.5 items-center">
                        <input
                          value={m.code}
                          onChange={(e) => updateModule(sIdx, mIdx, 'code', e.target.value)}
                          placeholder="Code"
                          className="col-span-2 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono uppercase"
                        />
                        <input
                          value={m.title}
                          onChange={(e) => updateModule(sIdx, mIdx, 'title', e.target.value)}
                          placeholder="Course Title"
                          className="col-span-4 rounded border border-slate-300 bg-white px-1.5 py-1"
                        />
                        <input
                          type="number"
                          min={1}
                          value={m.credits}
                          onChange={(e) => updateModule(sIdx, mIdx, 'credits', e.target.value)}
                          placeholder="Cr"
                          className="col-span-1 rounded border border-slate-300 bg-white px-1 py-1 text-center tabular-nums"
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={m.final}
                          onChange={(e) => updateModule(sIdx, mIdx, 'final', e.target.value)}
                          placeholder="Mark"
                          className="col-span-2 rounded border border-slate-300 bg-white px-1.5 py-1 text-center tabular-nums"
                        />
                        <input
                          value={m.letter}
                          onChange={(e) => updateModule(sIdx, mIdx, 'letter', e.target.value)}
                          placeholder="Gr"
                          className="col-span-1 rounded border border-slate-300 bg-white px-1 py-1 text-center"
                        />
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={10}
                          value={m.points}
                          onChange={(e) => updateModule(sIdx, mIdx, 'points', e.target.value)}
                          placeholder="Pts"
                          className="col-span-1 rounded border border-slate-300 bg-white px-1 py-1 text-center tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={sem.modules.length <= 1}
                          onClick={() =>
                            setSemesters((prev) =>
                              prev.map((s, si) =>
                                si === sIdx ? { ...s, modules: s.modules.filter((_: any, mi: number) => mi !== mIdx) } : s
                              )
                            )
                          }
                          aria-label="Remove module"
                          className="col-span-1 p-1 text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded border border-slate-300 text-slate-700 font-semibold">Cancel</button>
            <button disabled={saving} className="px-5 py-2 rounded bg-[#0b1f4b] text-white font-semibold disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Document Changes'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
