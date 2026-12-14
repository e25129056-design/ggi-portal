import { useEffect, useState, FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Academic } from './academic';
import { Verify } from './awards';
import { Portal, SetPassword } from './portal';
import './style.css';

type User = { id: string; name: string; email: string; role: string; active: boolean };
const ROLES = ['Registrar','President','Academic Director','Dean','Head of Department','Lecturer','Examination Officer','Finance Officer','Admissions Officer','Quality Assurance Officer','Research Supervisor','Student'];

async function api(url: string, body?: unknown) {
  const r = await fetch('/api' + url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-ggi': '1' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}
const values = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)); };

function Users() {
  const [users, setUsers] = useState<User[]>([]);
  const [message, setMessage] = useState('');
  const load = () => api('/users').then(setUsers).catch(e => setMessage(e.message));
  useEffect(() => { load(); }, []);
  async function add(e: FormEvent<HTMLFormElement>) {
    const form = e.currentTarget;
    try { await api('/users', values(e)); form.reset(); setMessage('Account created'); load(); }
    catch (err) { setMessage((err as Error).message); }
  }
  return <>
    <h2>Create an account</h2>
    <form onSubmit={add} className="row">
      <label>Full name<input name="name" required /></label>
      <label>Email<input name="email" type="email" required /></label>
      <label>Temporary password<input name="password" type="password" minLength={12} required /></label>
      <label>Role<select name="role">{ROLES.map(r => <option key={r}>{r}</option>)}</select></label>
      <button>Create account</button>
    </form>
    <p role="status">{message}</p>
    <h2>Accounts</h2>
    <div className="scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
      <tbody>{users.map(u => <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td></tr>)}</tbody></table></div>
  </>;
}

function App() {
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState('');
  useEffect(() => { api('/me').then(setUser).catch(() => setUser(null)); }, []);
  if (user === undefined) return <p className="wait">Loading…</p>;
  if (!user) return <div className="login">
    <section><h1>Global Graduate Institute</h1><p>Knowledge, Leadership and Excellence</p></section>
    <form onSubmit={e => api('/login', values(e)).then(u => { setError(''); setUser(u); }).catch(x => setError(x.message))}>
      <h2>Sign in</h2>
      <label>Email<input name="email" type="email" autoComplete="username" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      <p role="alert">{error}</p>
      <button>Sign in</button>
    </form>
  </div>;
  return <>
    <header><strong>Global Graduate Institute</strong><button onClick={() => api('/logout', {}).then(() => setUser(null))}>Sign out</button></header>
    <main><h1>Welcome, {user.name}</h1><p>Signed in as {user.role}</p>
      {user.role === 'Super Administrator' && <Users />}
      {['Super Administrator', 'Registrar', 'Academic Director', 'Examination Officer'].includes(user.role) ? <Academic api={api} role={user.role} /> : user.role === 'Student' ? <Portal api={api} /> : <p>Your portal features will appear here as they are released.</p>}
    </main>
  </>;
}
const path = location.pathname.match(/^\/verify(?:\/([^/]*))?$/);
createRoot(document.getElementById('root')!).render(location.pathname === '/set-password' ? <SetPassword api={api} /> : path ? <Verify api={api} code={path[1]} /> : <App />);
