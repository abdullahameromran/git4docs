import { lazy, Suspense, useEffect, useState } from 'react';
import { diffWordsWithSpace } from 'diff';
import {
  Star,
  Download,
  Printer,
  Upload,
  PenLine,
  Send,
  Signature as Sign,
  Archive,
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  Clock3,
} from 'lucide-react';
import {
  api,
  encode,
  maxMB,
  last,
  Status,
  Modal,
  WordIcon,
  full,
  Person,
  pending,
  type Run,
  type Doc,
  type State,
  type Open,
  type Version,
} from './common';
import { Audit } from './Records';
const Editor = lazy(() => import('./Editor'));
export function Creation({
  s,
  mode,
  close,
  run,
  refresh,
  open,
  section,
}: {
  s: State;
  mode: string;
  close: () => void;
  run: Run;
  refresh: () => Promise<State>;
  open: Open;
  section: string;
}) {
  const upload = mode.startsWith('Upload');
  const [title, setTitle] = useState('');
  return (
    <Modal title={mode} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(async () => {
            const { id } = await api('docs', {
              title,
              department: f.get('department'),
              type: f.get('type'),
              file: upload ? await encode(f.get('file') as File) : undefined,
            });
            const data = await refresh();
            close();
            open(
              data.docs.find((d) => d.id === id)!,
              upload ? 'Overview' : 'Edit',
            );
          });
        }}
      >
        {upload && (
          <label>
            Microsoft Word file (.docx, up to {maxMB} MB)
            <input
              required
              type="file"
              accept=".docx"
              name="file"
              onChange={(e) =>
                setTitle(
                  e.target.files?.[0]?.name.replace(/\.docx$/i, '') || '',
                )
              }
            />
          </label>
        )}
        <label>
          Document title
          <input
            required
            minLength={3}
            maxLength={140}
            autoFocus
            placeholder="Enter a document title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Document type
          <select name="type">
            {Object.entries(s.types).map(([k, v]) => (
              <option key={k} value={k}>
                {k} · {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Department
          <select name="department" defaultValue={section}>
            {s.departments.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <p>
          {upload
            ? 'Your original file will be preserved as version 1.0.'
            : 'A Word draft will open in the editor. Each save creates a new version.'}
        </p>
        <button className="btn primary">
          {upload ? 'Upload draft' : 'Create and edit'}
        </button>
      </form>
    </Modal>
  );
}

function SignatureList({ v }: { v: Version }) {
  return (
    <div className="signatures">
      <h3>
        <ShieldCheck />
        Electronic signatures
      </h3>
      {!v.signatures.length && <p>No signatures on this version.</p>}
      {v.signatures.map((sig, i) => (
        <article key={i}>
          <b>
            {sig.meaning} · {sig.name}
          </b>
          <small>
            {sig.role} · {sig.email} · {full(sig.at)}
          </small>
          <p>{sig.reason}</p>
        </article>
      ))}
      <small className="mono">Word file SHA-256 · {v.hash}</small>
      <small className="mono">Git revision · {v.commit}</small>
    </div>
  );
}

export default function Detail({
  s,
  d,
  mode,
  back,
  run,
  refresh,
  fav,
  credentials,
}: {
  s: State;
  d: Doc;
  mode: string;
  back: () => void;
  run: Run;
  refresh: () => Promise<State>;
  fav: (d: Doc) => void;
  credentials: string;
}) {
  const current = last(d),
    [n, version] = useState(current.n),
    [from, base] = useState(Math.max(1, current.n - 1)),
    [tab, show] = useState(mode === 'Edit' ? 'Overview' : mode);
  const [dialog, set] = useState(mode === 'Edit' ? 'Edit' : ''),
    [preview, view] = useState(''),
    [before, old] = useState('');
  const v = d.versions[n - 1],
    u = s.user,
    root = 'docs/' + d.id,
    path = root + '/' + v.n + '/',
    isCurrent = v === current;
  const edit =
    isCurrent &&
    d.owner === u.email &&
    ['Effective', 'Draft', 'Changes requested'].includes(v.status);
  const canSign = isCurrent && pending(d, u) && !edit,
    archive = isCurrent && v.approver === u.email && v.status === 'Effective';
  const active = s.users.filter((x) => !s.disabled.includes(x.email));
  const other = d.versions.find(
    (x) => x !== current && x.status === 'Effective',
  );
  const person = (e: string) => s.users.find((x) => x.email === e)!;
  const close = () => set('');
  useEffect(() => {
    let valid = true;
    if (tab === 'Overview' || tab === 'Compare') {
      view('Loading…');
      old('');
      Promise.all([
        api(path + (tab === 'Compare' ? 'compare' : 'preview')),
        tab === 'Compare'
          ? api(root + '/' + from + '/compare')
          : Promise.resolve({ text: '' }),
      ])
        .then(([a, b]) => {
          if (valid) {
            view(a.text);
            old(b.text);
          }
        })
        .catch((e) => {
          if (valid) view(e.message);
        });
    }
    return () => {
      valid = false;
    };
  }, [path, tab, from, root]);
  async function post(data: object) {
    await api(root, { commit: v.commit, ...data });
    const latest = last((await refresh()).docs.find((x) => x.id === d.id)!);
    version(latest.n);
    base(Math.max(1, latest.n - 1));
    close();
    show('Workflow');
  }
  const options = d.versions.map((x) => (
    <option key={x.n} value={x.n}>
      Version {x.n}.0 · {x.status}
    </option>
  ));
  const diff =
    tab === 'Compare'
      ? diffWordsWithSpace(before, preview, {
          maxEditLength: 5000,
          timeout: 600,
        })
      : [];
  const action =
    dialog === 'Archive document'
      ? 'archive'
      : dialog === 'Request changes'
        ? 'return'
        : u.role === 'Approver'
          ? 'approve'
          : 'review';
  const entry = (email: string) => {
    const sig = v.signatures.find((x) => x.email === email);
    const Icon = sig ? CheckCircle2 : Clock3;
    return (
      <div key={email} className="between assignee">
        <Person u={person(email)} />
        <span className={'flex ' + (sig ? 'good' : '')}>
          <Icon />
          {sig?.meaning ||
            (['Changes requested', 'Superseded'].includes(v.status)
              ? 'Closed'
              : 'Waiting')}
        </span>
      </div>
    );
  };
  return (
    <>
      <button className="back flex" onClick={back}>
        <ArrowLeft />
        Back to list
      </button>
      <div className="heading dochead">
        <WordIcon />
        <div>
          <h1>{d.title}</h1>
          <div className="flex subtitle">
            {d.id} · {d.department} · v{n}.0 <Status value={v.status} />
          </div>
        </div>
        <button
          title="Favorite"
          onClick={() => fav(d)}
          className={'icon ' + (s.favorites.includes(d.id) ? 'gold' : '')}
        >
          <Star />
        </button>
      </div>
      <div className="flex actions">
        {edit && v.status === 'Draft' && (
          <button
            className="btn primary"
            onClick={() => set('Submit for review')}
          >
            <Send />
            Submit for review
          </button>
        )}
        {edit && (
          <>
            <button className="btn" onClick={() => set('Edit')}>
              <PenLine />
              {v.status === 'Draft' ? 'Edit DOCX' : 'Create revision'}
            </button>
            <button className="btn" onClick={() => set('Upload revision')}>
              <Upload />
              Upload revision
            </button>
          </>
        )}
        {canSign && (
          <>
            <button
              className="btn primary"
              onClick={() =>
                set(u.role === 'Reviewer' ? 'Approve review' : 'Final approval')
              }
            >
              <Sign />
              {u.role === 'Reviewer' ? 'Approve review' : 'Final approval'}
            </button>
            <button className="btn" onClick={() => set('Request changes')}>
              Request changes
            </button>
          </>
        )}
        {archive && (
          <button className="btn" onClick={() => set('Archive document')}>
            <Archive />
            Archive document
          </button>
        )}
        <a className="btn" href={'/api/' + path + 'download'}>
          <Download />
          Download DOCX
        </a>
        {tab === 'Overview' && (
          <button
            className="btn"
            disabled={preview === 'Loading…'}
            onClick={() =>
              run(async () => {
                await api(path + 'print');
                window.print();
              })
            }
          >
            <Printer />
            Print record
          </button>
        )}
      </div>
      {other && (
        <div className="note">
          Version {other.n}.0 remains effective during revision.{' '}
          <button
            onClick={() => {
              version(other.n);
              show('Overview');
            }}
          >
            View effective version
          </button>
        </div>
      )}
      <div className="tabs">
        {['Overview', 'Workflow', 'Versions', 'Compare', 'Audit trail'].map(
          (x) => (
            <button
              key={x}
              className={tab === x ? 'active' : ''}
              onClick={() => {
                if (x === 'Compare' && n === from && current.n > 1)
                  base(n === 1 ? 2 : n - 1);
                show(x);
              }}
            >
              {x}
            </button>
          ),
        )}
      </div>
      {tab === 'Audit trail' ? (
        <Audit id={d.id} />
      ) : tab === 'Versions' ? (
        <section className="panel pad">
          {d.versions
            .slice()
            .reverse()
            .map((x) => (
              <div className="line between" key={x.n}>
                <span>
                  <b>Version {x.n}.0</b> <Status value={x.status} />
                  <p>{x.change}</p>
                  <small>
                    {person(d.owner).name} · {full(x.at)}
                  </small>
                </span>
                <button
                  className="btn"
                  onClick={() => {
                    version(x.n);
                    show('Overview');
                  }}
                >
                  Open version
                </button>
              </div>
            ))}
        </section>
      ) : (
        <>
          {tab === 'Compare' &&
            (current.n === 1 ? (
              <p>Save a second version to compare changes.</p>
            ) : (
              <section className="panel pad">
                <div className="flex controls">
                  <select
                    aria-label="Original"
                    value={from}
                    onChange={(e) => base(+e.target.value)}
                  >
                    {options}
                  </select>
                  to
                  <select
                    aria-label="Revised"
                    value={n}
                    onChange={(e) => version(+e.target.value)}
                  >
                    {options}
                  </select>
                </div>
                <p>
                  Body text only · <del>Removed</del> <ins>Added</ins> ·
                  Download each DOCX to check formatting and images.
                </p>
                {before === preview && (
                  <div className="note">No text differences found.</div>
                )}
                <div className="paper">
                  {diff?.map((part, i) =>
                    part.added ? (
                      <ins key={i}>{part.value}</ins>
                    ) : part.removed ? (
                      <del key={i}>{part.value}</del>
                    ) : (
                      part.value
                    ),
                  )}
                  {!diff &&
                    'Too many changes to display. Download both versions to compare.'}
                </div>
              </section>
            ))}
          {['Overview', 'Workflow'].includes(tab) && (
            <div className="details">
              <section className="panel pad">
                {tab === 'Overview' ? (
                  <>
                    <h3>Word document · text preview</h3>
                    <p className="muted">
                      Use the original DOCX to review formatting, tables and
                      images before signing.
                    </p>
                    <div className="paper">
                      {preview || 'No readable body text.'}
                    </div>
                  </>
                ) : (
                  <>
                    <h2>Approval workflow</h2>
                    <p>
                      Every assigned reviewer must sign this version before
                      final approval.
                    </p>
                    <h3>1. Author</h3>
                    <Person u={person(d.owner)} />
                    <p>
                      {v.change} · {full(v.at)}
                    </p>
                    <h3>2. Parallel review</h3>
                    {v.reviewers.length ? (
                      v.reviewers.map(entry)
                    ) : (
                      <p>Choose at least two reviewers when submitting.</p>
                    )}
                    <h3>3. Final approval</h3>
                    {v.approver ? (
                      entry(v.approver)
                    ) : (
                      <p>Awaiting assignment</p>
                    )}
                    {v.released && (
                      <div className="note">Released {full(v.released)}</div>
                    )}
                  </>
                )}
              </section>
              <section className="panel pad summary">
                <h3>Version details</h3>
                <select value={n} onChange={(e) => version(+e.target.value)}>
                  {options}
                </select>
                <small>{s.types[d.id.split('-')[0]]}</small>
                <p>{v.change}</p>
                <Person u={person(d.owner)} />
                <SignatureList v={v} />
              </section>
            </div>
          )}
        </>
      )}
      {dialog === 'Edit' ? (
        <Suspense fallback={<p>Opening editor…</p>}>
          <Editor
            url={'/api/' + path + 'edit'}
            user={u}
            close={close}
            run={run}
            save={async (file, reason) => {
              await post({ action: 'save', file, reason });
              show('Overview');
            }}
          />
        </Suspense>
      ) : (
        dialog && (
          <Modal title={dialog} close={close}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget);
                run(async () => {
                  const reason = fields.get('reason');
                  if (dialog === 'Submit for review')
                    await post({
                      action: 'submit',
                      reviewers: fields.getAll('reviewer'),
                      approver: fields.get('approver'),
                    });
                  else if (dialog === 'Upload revision')
                    await post({
                      action: 'save',
                      reason,
                      file: await encode(fields.get('file') as File),
                    });
                  else
                    await post({
                      action,
                      email: fields.get('email'),
                      password: fields.get('password'),
                      reason,
                    });
                });
              }}
            >
              <p>
                {d.title} · {d.id} · v{n}.0
              </p>
              {dialog === 'Submit for review' ? (
                <>
                  <b>Parallel reviewers · select at least two</b>
                  {active
                    .filter((x) => x.role === 'Reviewer')
                    .map((x, i) => (
                      <label key={x.email} className="checkrow">
                        <input
                          type="checkbox"
                          defaultChecked={i < 2}
                          name="reviewer"
                          value={x.email}
                        />
                        {x.name}
                      </label>
                    ))}
                  <label>
                    Final approver
                    <select name="approver">
                      {active
                        .filter((x) => x.role === 'Approver')
                        .map((x) => (
                          <option value={x.email} key={x.email}>
                            {x.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <p>The draft will be locked until a decision is made.</p>
                  <button className="btn primary">Start review</button>
                </>
              ) : dialog === 'Upload revision' ? (
                <>
                  <label>
                    Revised Word document
                    <input type="file" name="file" required accept=".docx" />
                  </label>
                  <label>
                    Change reason
                    <input name="reason" minLength={3} required />
                  </label>
                  <button className="btn primary">Save version</button>
                </>
              ) : (
                <>
                  <div className="note">
                    <b>
                      {u.name} · {u.role}
                    </b>
                    <p>
                      {action === 'archive'
                        ? 'I authorize retirement of this document.'
                        : action === 'return'
                          ? 'I am returning this version to the author for changes.'
                          : action === 'approve'
                            ? 'I approve this version for immediate release.'
                            : 'I have reviewed this version and approve its content.'}
                    </p>
                    <small className="mono">SHA-256 · {v.hash}</small>
                  </div>
                  <label>
                    Decision reason
                    <input
                      name="reason"
                      required
                      minLength={3}
                      maxLength={500}
                    />
                  </label>
                  {s.demo && (
                    <small>
                      Demo credentials · {u.email} / {credentials}
                    </small>
                  )}
                  <label>
                    Confirm email
                    <input
                      name="email"
                      type="email"
                      required
                      autoComplete="off"
                    />
                  </label>
                  <label>
                    Password
                    <input
                      type="password"
                      name="password"
                      required
                      autoComplete="off"
                    />
                  </label>
                  <button className="btn primary">
                    <Sign />
                    Sign electronically
                  </button>
                </>
              )}
            </form>
          </Modal>
        )
      )}
    </>
  );
}
