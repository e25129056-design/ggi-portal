import { useEffect, useState } from 'react';
import { Form } from './academic';

export function Results({ api, role, semester: s, done }: any) {
  const [error, setError] = useState('');
  const registry = role === 'Super Administrator' || role === 'Registrar';
  if (s.status === 'Draft' && registry && s.institution === 'Global Graduate Institute') return <Form title="Enter scores out of 100"
    fields={s.modules.flatMap((m: any, i: number) => [[`a${i}`, `${m.code} assignment`, 'number'], [`e${i}`, `${m.code} exam`, 'number']])}
    save={async v => { await api(`/semesters/${s._id}/scores`, { scores: s.modules.map((m: any, i: number) => ({ code: m.code, assignment: v[`a${i}`], exam: v[`e${i}`] })) }); done(); }} />;
  if (s.status === 'Draft') return null;
  return <p>GPA {s.gpa}. {s.status === 'Submitted' && ['Examination Officer', 'Academic Director'].includes(role) &&
    <button onClick={() => api(`/semesters/${s._id}/approve`, {}).then(done).catch((e: Error) => setError(e.message))}>Approve results</button>} {error}</p>;
}

export function Awards({ api, role, student }: any) {
  const [list, setList] = useState<any[]>([]);
  const [error, setError] = useState('');
  const registry = role === 'Super Administrator' || role === 'Registrar';
  const load = () => { if (registry) api(`/students/${student._id}/credentials`).then(setList); };
  useEffect(load, [student._id]);
  return <>
    {role === 'Academic Director' && <Form title="Approve graduation" fields={[['confirmed', 'Dissertation, integrity and finance checks are complete', '', [['no', 'No'], ['yes', 'Yes']]]]}
      save={v => api(`/students/${student._id}/graduate`, v)} />}
    {registry && <>
      <Form title="Issue a document" fields={[['type', 'Type', '', [['Transcript', 'Transcript'], ['Certificate', 'Certificate']]]]}
        save={async v => { await api(`/students/${student._id}/credentials`, v); load(); }} />
      <ul>{list.map(c => <li key={c.code}>{c.type} {c.code}: {c.revoked ? 'revoked' : <>
        <a href={`/api/credentials/${c.code}/pdf`}>Download PDF</a> <button onClick={() => confirm('Revoke this document?') && api(`/credentials/${c.code}/revoke`, {}).then(load).catch((e: Error) => setError(e.message))}>Revoke</button></>}</li>)}</ul>
      <p role="alert">{error}</p>
    </>}
  </>;
}

export function Verify({ api, code }: any) {
  const [r, setR] = useState<any>();
  const [error, setError] = useState('');
  useEffect(() => { if (code) api(`/verify/${encodeURIComponent(code)}`).then(setR).catch((e: Error) => setError(e.message)); }, []);
  return <main><h1>Verify a GGI document</h1>
    <form className="row" onSubmit={e => { e.preventDefault(); location.href = '/verify/' + encodeURIComponent(String(new FormData(e.currentTarget).get('code')).trim()); }}>
      <label>Verification code<input name="code" required /></label><button>Verify</button></form>
    <p role="alert">{error}</p>
    {r && <><h2>{r.status}</h2>{r.name && <><p>{r.type} issued by {r.institution}</p><p>{r.name}{r.programme && `, ${r.programme}`}</p><p>Number {r.number}, issued {r.issued}</p></>}</>}
  </main>;
}
