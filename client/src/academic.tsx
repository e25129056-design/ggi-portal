import { useEffect, useState, FormEvent } from 'react';
type Api = (url: string, body?: unknown) => Promise<any>;
import { Results, Awards } from './awards';
type Field = [name: string, label: string, type?: string, options?: [string, string][]];

export function Form({ title, fields, save }: { title: string; fields: Field[]; save: (v: any) => Promise<unknown> }) {
  const [message, setMessage] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try { await save(Object.fromEntries(new FormData(e.currentTarget))); setMessage('Saved'); }
    catch (x) { setMessage((x as Error).message); }
  }
  return <><h2>{title}</h2><form className="row" onSubmit={submit}>
    {fields.map(([name, label, type = 'text', options]) => <label key={name}>{label}
      {options ? <select name={name} required>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        : type === 'area' ? <textarea name={name} rows={4} required /> : <input name={name} type={type} required />}
    </label>)}
    <button>Save</button></form><p role="status">{message}</p></>;
}

export function Academic({ api, role }: { api: Api; role: string }) {
  const [schools, setSchools] = useState<any[]>([]);
  const [programmes, setProgrammes] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [student, setStudent] = useState<any>();
  const [history, setHistory] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const fail = (x: Error) => setError(x.message);
  const load = () => { api('/schools').then(setSchools).catch(fail); api('/programmes').then(setProgrammes).catch(fail); };
  const find = () => api(`/students?page=${page}&q=${encodeURIComponent(query)}`).then(setStudents).catch(fail);
  const open = (s: any) => { setStudent(s); setHistory([]); api(`/students/${s._id}/semesters`).then(setHistory).catch(fail); };
  useEffect(load, []);
  useEffect(() => { find(); }, [query, page]);
  const post = async (url: string, v: unknown) => { await api(url, v); load(); find(); };
  const admin = role === 'Super Administrator';
  const registry = admin || role === 'Registrar';
  const director = admin || role === 'Academic Director';
  const options = (list: any[]): [string, string][] => list.map(x => [x._id, x.name]);

  return <>
    <p role="alert">{error}</p>
    {admin && <Form title="Set the grading scale (sample values: replace with your approved policy)" save={v => post('/grade-scale', { ...v, bands: v.bands.split('\n').filter((l: string) => l.trim()).map((l: string) => { const [letter, min, points] = l.split(';'); return { letter: letter.trim(), min, points }; }) })}
      fields={[['assignmentWeight', 'Assignment weighting %', 'number'], ['passMark', 'Pass mark', 'number'], ['bands', 'Sample: A;70;4 then B;60;3, C;50;2, F;0;0 (one per line)', 'area']]} />}
    {director && <>
      <Form title="Add a school" fields={[['name', 'School name']]} save={v => post('/schools', v)} />
      <Form title="Add a programme" save={v => post('/programmes', v)}
        fields={[['name', 'Programme name'], ['school', 'School', '', options(schools)], ['semesters', 'Semesters', 'number'], ['credits', 'Required credits', 'number']]} />
    </>}
    {admin && <Form title="Record a programme approval" save={({ programme, ...v }) => post(`/programmes/${programme}/approval`, v)}
      fields={[['programme', 'Programme', '', options(programmes)], ['approvalReference', 'Approval reference']]} />}
    {registry && <Form title="Enrol a student" save={v => post('/students', v)}
      fields={[['name', 'Full legal name'], ['email', 'Email', 'email'], ['dob', 'Date of birth', 'date'], ['nationality', 'Nationality'],
        ['programme', 'Programme', '', options(programmes.filter(p => p.approvalReference))], ['admissionYear', 'Admission year', 'number'], ['expectedYear', 'Expected completion year', 'number']]} />}
    <h2>Students</h2>
    <label>Search by name or student ID<input value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} /></label>
    <ul>{students.map(s => <li key={s._id}><button onClick={() => open(s)}>{s.studentId}</button> {s.name}</li>)}</ul>
    {!students.length && <p>No students found.</p>}
    <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button> <button disabled={students.length < 20} onClick={() => setPage(page + 1)}>Next</button>
    {student && <>
      <h2>Academic history: {student.name}</h2>
      {history.map(h => <div key={h._id} className="scroll"><h3>Semester {h.number}, {h.academicYear} ({h.status})</h3><p>{h.institution}, {h.startDate} to {h.endDate}</p>
        <table><tbody>{h.modules.map((m: any) => <tr key={m.code}><td>{m.code}</td><td>{m.title}</td><td>{m.credits} credits</td></tr>)}</tbody></table><Results api={api} role={role} semester={h} done={() => open(student)} /></div>)}
      {registry && <button onClick={() => api(`/students/${student._id}/invite`, {}).then(r => prompt('Send this one-time link to the student privately. It expires in 24 hours.', r.link)).catch(fail)}>Create student login link</button>}
      <Awards key={'a' + student._id} api={api} role={role} student={student} />
      {!history.length && <p>No semesters recorded yet.</p>}
      {registry && <Form key={student._id} title="Add or update a draft semester"
        fields={[['institution', 'Institution that taught it'], ['number', 'Semester number', 'number'], ['academicYear', 'Academic year'], ['startDate', 'Start date', 'date'], ['endDate', 'End date', 'date'], ['modules', 'Modules, one per line: code; title; credits', 'area']]}
        save={async v => {
          const modules = v.modules.split('\n').filter((l: string) => l.trim()).map((l: string) => { const [code, title, credits] = l.split(';'); return { code, title, credits }; });
          await api(`/students/${student._id}/semesters`, { ...v, modules }); open(student);
        }} />}
    </>}
  </>;
}
