import { useState, useEffect, useRef } from 'react';
import {
  Files,
  ClipboardCheck,
  Workflow,
  Star,
  ScrollText,
  Folder,
  Users,
  PanelLeft,
  ChevronRight,
  ChevronDown,
  Bell,
  CircleHelp,
  LogOut,
  ArrowRightLeft,
  BookOpen,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  api,
  pending,
  Person,
  Modal,
  type User,
  type State,
  type Doc,
  type Run,
} from './common';
import Library from './Library';
import Detail, { Creation } from './Detail';
import { Audit, Accounts } from './Records';
const links = [
  'Documents',
  'My tasks',
  'Workflows',
  'Favorites',
  'Audit trail',
];
function Logo() {
  return (
    <div className="brand">
      <img src="/qualis.svg" alt="" />
      Qualis<span>DMS</span>
    </div>
  );
}
function Helix() {
  const x = (i: number, j: number) =>
    40 + 1.45 * i + (j ? 1 : -1) * 54 * Math.sin(i * 0.086);
  const y = (i: number, j: number) =>
    191 - 1.12 * i + (j ? 1 : -1) * 64 * Math.sin(i * 0.086);
  return (
    <svg className="helix" viewBox="0 0 240 215" aria-hidden>
      {Array.from({ length: 170 }, (_, i) => (
        <g key={i}>
          {i % 4 === 0 && (
            <line
              x1={x(i, 0)}
              x2={x(i, 1)}
              y1={y(i, 0)}
              y2={y(i, 1)}
              stroke="#769dfa"
              strokeWidth=".7"
            />
          )}
          {[0, 1].map((j) => (
            <circle
              key={j}
              cx={x(i, j)}
              cy={y(i, j)}
              r={1.8 + Math.cos(i * 0.086 + j * 3)}
              fill="#689dff"
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
export default function App() {
  const [locked, lock] = useState(false);
  const [s, store] = useState<State>(),
    [accounts, access] = useState<User[]>([]),
    [loading, load] = useState(true),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  const [page, setPage] = useState('Documents'),
    [item, choose] = useState(''),
    [mode, setMode] = useState('Overview'),
    [modal, pop] = useState(''),
    [side, collapse] = useState(false);
  const [email, who] = useState(''),
    [password, secret] = useState('');
  const timer = useRef(0);
  const close = () => pop('');
  function go(name: string) {
    setPage(name);
    choose('');
    close();
    collapse(false);
    window.scrollTo(0, 0);
  }
  function open(d: Doc, tab = 'Overview') {
    choose(d.id);
    setMode(tab);
    close();
    window.scrollTo(0, 0);
  }
  function expired() {
    store(undefined);
    sessionStorage.setItem('manual', 'yes');
    go('Documents');
    secret('');
  }
  function warn(e: Error) {
    fail(e.message);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => fail(''), 5500);
  }
  const run: Run = async (fn) => {
    wait(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      warn(e as Error);
    } finally {
      wait(false);
    }
  };
  async function refresh(): Promise<State> {
    const data = await api('state');
    store(data);
    return data;
  }
  useEffect(() => {
    window.addEventListener('expired', expired);
    async function boot() {
      try {
        const { credentials: users, signedIn, locked } = await api('access');
        if (locked) {
          lock(true);
          return;
        }
        access(users);
        if (signedIn) await refresh();
        else if (users.length && !sessionStorage.manual) {
          await api('login', { ...users[0], preview: true });
          await refresh();
        }
      } catch (e) {
        warn(e as Error);
      } finally {
        load(false);
      }
    }
    boot();
    const focus = () => {
      if (
        document.visibilityState === 'visible' &&
        !document.querySelector('form,.edit')
      )
        refresh().catch(expired);
    };
    document.addEventListener('visibilitychange', focus);
    return () => {
      window.removeEventListener('expired', expired);
      document.removeEventListener('visibilitychange', focus);
    };
  }, []);
  const overlay = (
    <>
      {error && (
        <div className="toast" role="alert">
          {error}
          <button onClick={() => fail('')}>
            <X />
          </button>
        </div>
      )}
      {busy && <div className="busy" />}
    </>
  );
  if (loading)
    return (
      <div className="login">
        <Logo />
      </div>
    );
  if (locked)
    return (
      <main className="login">
        {overlay}
        <Logo />
        <section className="modal">
          <h2>Private demonstration</h2>
          <p>
            This shared workspace contains fictional records. Use sample
            documents only.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const code = new FormData(e.currentTarget).get('code');
              run(async () => {
                await api('unlock', { code });
                location.reload();
              });
            }}
          >
            <label>
              Demo access code
              <input
                name="code"
                type="password"
                required
                autoFocus
                autoComplete="off"
              />
            </label>
            <button className="btn primary">Open demo</button>
          </form>
        </section>
      </main>
    );
  const login = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await api('login', { email, password });
          await refresh();
          secret('');
          who('');
          go('Documents');
        });
      }}
    >
      {accounts.length > 0 && (
        <label>
          Demo account
          <select
            aria-label="Demo account"
            defaultValue=""
            onChange={(e) => {
              const a = accounts.find((x) => x.email === e.target.value);
              who(a?.email || '');
              secret(a?.password || '');
            }}
          >
            <option value="">Select a role to fill credentials</option>
            {accounts.map((x) => (
              <option value={x.email} key={x.email}>
                {x.name} · {x.role}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Email
        <input
          required
          type="email"
          value={email}
          autoComplete="username"
          onChange={(e) => who(e.target.value)}
        />
      </label>
      <label>
        Password
        <input
          required
          type="password"
          value={password}
          autoComplete="current-password"
          onChange={(e) => secret(e.target.value)}
        />
      </label>
      <button className="btn primary">Sign in</button>
    </form>
  );
  if (!s)
    return (
      <main className="login">
        {overlay}
        <Logo />
        <section className="modal">
          <h2>Sign in to Qualis</h2>
          {login}
        </section>
      </main>
    );
  const u = s.user,
    tasks = s.docs.filter((d) => pending(d, u)),
    d = s.docs.find((x) => x.id === item);
  const fav = (doc: Doc) =>
    run(async () => {
      await api('docs/' + doc.id, { action: 'favorite' });
      await refresh();
    });
  const nav = (name: string, Icon: typeof Files, color?: string) => (
    <button
      key={name}
      className={name === page ? 'active' : ''}
      onClick={() => go(name)}
    >
      <Icon color={color} />
      {name}
      {name === 'My tasks' && tasks.length > 0 && <span>{tasks.length}</span>}
    </button>
  );
  return (
    <div className={'shell ' + (side ? 'toggle' : '')}>
      {overlay}
      <div className="shade" onClick={() => collapse(false)} />
      <aside>
        <Logo />
        <nav>
          <small>Workspace</small>
          {links.map((x, i) =>
            nav(x, [Files, ClipboardCheck, Workflow, Star, ScrollText][i]),
          )}
          <hr />
          <small>Departments</small>
          {s.departments.map((x, i) =>
            nav(
              x,
              Folder,
              ['#7eacff', '#ba96ff', '#4cd8bb', '#ffbe67', '#ee8ea4'][i],
            ),
          )}
        </nav>
        <div className="space">
          <Helix />
        </div>
        <nav className="bottom">
          {nav('Users & roles', Users)}
          <button onClick={() => pop('Demo guide')}>
            <BookOpen />
            Demo guide
          </button>
        </nav>
      </aside>
      <div className="surface">
        <header>
          <div className="flex">
            <button
              className="icon"
              title="Toggle navigation"
              onClick={() => collapse(!side)}
            >
              <PanelLeft />
            </button>
            <span className="divider" />
            <span className="crumb">Workspace</span>
            <ChevronRight className="crumb" size={15} />
            <button onClick={() => go(page)}>{page}</button>
            {d && (
              <>
                <ChevronRight size={15} />
                {d.id}
              </>
            )}
          </div>
          <div className="flex headright">
            <button
              className="icon help"
              title="Help"
              onClick={() => pop('Demo guide')}
            >
              <CircleHelp />
            </button>
            <button
              className="icon bell"
              title="Notifications"
              onClick={() => pop('Notifications')}
            >
              <Bell />
              {tasks.length > 0 && <i />}
            </button>
            <span className="divider" />
            <button className="profile" onClick={() => pop('Account')}>
              <Person u={u} />
              <ChevronDown size={16} />
            </button>
          </div>
        </header>
        <main className="content">
          {d ? (
            <Detail
              key={d.id}
              {...{ s, d, mode, run, refresh, fav }}
              back={() => choose('')}
              credentials={
                accounts.find((x) => x.email === u.email)?.password || ''
              }
            />
          ) : ['Users & roles', 'Audit trail'].includes(page) ? (
            <>
              <div className="heading">
                <h1>{page}</h1>
              </div>
              {page === 'Audit trail' ? (
                <Audit />
              ) : (
                <Accounts {...{ s, run, refresh }} />
              )}
            </>
          ) : (
            <Library
              key={page + u.email}
              {...{ s, page, open, go, fav }}
              create={pop}
            />
          )}
        </main>
      </div>
      {['New document', 'Upload document'].includes(modal) ? (
        <Creation
          {...{ s, open, run, refresh, close }}
          mode={modal}
          section={page}
        />
      ) : (
        modal && (
          <Modal title={modal} close={close}>
            {modal === 'Account' ? (
              <div className="stack">
                <Person u={u} />
                <small>
                  {u.email} · {s.demo ? 'Demo' : 'Local session'}
                </small>
                <button className="btn" onClick={() => pop('Switch account')}>
                  <ArrowRightLeft />
                  Switch account
                </button>
                <button
                  className="btn"
                  onClick={() =>
                    run(async () => {
                      await api('logout', {});
                      expired();
                    })
                  }
                >
                  <LogOut />
                  Sign out
                </button>
              </div>
            ) : modal === 'Switch account' ? (
              login
            ) : modal === 'Notifications' ? (
              <div className="stack">
                <p>{tasks.length} items need your attention.</p>
                {tasks.map((x) => (
                  <button
                    className="line"
                    key={x.id}
                    onClick={() => open(x, 'Workflow')}
                  >
                    {x.title}
                    <small>{x.id}</small>
                  </button>
                ))}
                <button className="btn" onClick={() => go('My tasks')}>
                  View my tasks
                </button>
              </div>
            ) : (
              <>
                <p>
                  Fictional records for demonstration. Do not use regulated or
                  confidential data.
                </p>
                <h3>Try the approval workflow</h3>
                <ol>
                  <li>
                    As Sarah Mitchell, create a Word document or open a draft.
                    Save a revision and compare versions.
                  </li>
                  <li>
                    Submit to James Wilson and Emily Chen in parallel. Switch
                    accounts and sign separately under My tasks.
                  </li>
                  <li>
                    As David Park, sign final approval. Inspect the effective
                    record, signatures and audit trail.
                  </li>
                </ol>
                <button
                  className="btn primary"
                  onClick={() => pop('Switch account')}
                >
                  Switch account
                </button>
                <h3>
                  <ShieldCheck />
                  Part 11 demonstration
                </h3>
                <p>
                  These controls require validation, operating procedures and
                  qualified infrastructure before regulated use.
                </p>
                <small>
                  Qualis adapts git4docs with SuperDoc · AGPL-3.0 ·{' '}
                  <a href="/qualis-source.zip" download>
                    Source code
                  </a>
                </small>
              </>
            )}
          </Modal>
        )
      )}
    </div>
  );
}
