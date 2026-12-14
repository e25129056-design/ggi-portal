import { useEffect, useState } from 'react';
import { Form } from './academic';

export function Portal({ api }: any) {
  const [data, setData] = useState<any>();
  const [error, setError] = useState('');
  useEffect(() => { api('/my/records').then(setData).catch((e: Error) => setError(e.message)); }, []);
  if (!data) return <p>{error || 'Loading your records…'}</p>;
  return <>
    <h2>My documents</h2>
    <ul>{data.documents.map((d: any) => <li key={d.code}>{d.type}: <a href={`/api/my/credentials/${d.code}/pdf`}>Download PDF</a>. Verification link: <a href={`/verify/${d.code}`}>{location.origin}/verify/{d.code}</a></li>)}</ul>
    {!data.documents.length && <p>No documents have been issued yet.</p>}
    <h2>My results</h2>
    {data.semesters.map((s: any) => <div key={s._id} className="scroll"><h3>Semester {s.number}, {s.academicYear}{s.gpa != null && `, GPA ${s.gpa}`}</h3>
      <table><tbody>{s.modules.map((m: any) => <tr key={m.code}><td>{m.code}</td><td>{m.title}</td><td>{m.letter}</td></tr>)}</tbody></table></div>)}
    {!data.semesters.length && <p>No approved results yet.</p>}
  </>;
}

export function SetPassword({ api }: any) {
  const [done, setDone] = useState(false);
  return <main><h1>Set your password</h1>
    {done ? <p>Password saved. <a href="/">Sign in</a></p> : <Form title="Choose 12 or more characters" fields={[['password', 'New password', 'password']]}
      save={async v => { await api('/set-password', { token: location.hash.slice(1), password: v.password }); setDone(true); }} />}
  </main>;
}
