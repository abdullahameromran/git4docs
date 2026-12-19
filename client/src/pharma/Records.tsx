import { useEffect, useState } from 'react';
import { ShieldCheck, Download } from 'lucide-react';
import { api, Empty, full, Person, type Run, type State } from './common';
type Event = {
  id: number;
  at: string;
  action: string;
  info: string;
  doc: string;
  version: number;
  name: string;
  email: string;
  hash: string;
  digest: string;
  status: string;
};
export function Audit({ id }: { id?: string }) {
  const [data, set] = useState<{ verified: boolean; events: Event[] }>(),
    [query, search] = useState(''),
    [limit, more] = useState(30),
    [error, fail] = useState('');
  const path = 'audit?' + (id ? 'doc=' + id : '');
  useEffect(() => {
    api(path)
      .then(set)
      .catch((e) => fail(e.message));
  }, [path]);
  if (!data) return <p>{error || 'Loading audit events…'}</p>;
  const rows = data.events
    .filter((e) =>
      JSON.stringify(e).toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  return (
    <section className="panel pad">
      <div className="between">
        <h3 className={data.verified ? 'good' : 'bad'}>
          <ShieldCheck />
          {data.verified ? 'Audit chain verified' : 'Audit chain failed'}
        </h3>
        <a className="btn" href={'/api/' + path + '&export=1'}>
          <Download />
          Export JSON
        </a>
      </div>
      <input
        value={query}
        placeholder="Search by event, user, document or date…"
        onChange={(e) => search(e.target.value)}
      />
      {rows.slice(0, limit).map((e) => (
        <details key={e.id} className="line">
          <summary>
            <b>{e.action}</b> {e.doc && e.doc + ' · v' + e.version + '.0'}
            <small>
              {e.name} · {full(e.at)} · #{e.id}
            </small>
          </summary>
          <p>
            {e.email} {e.status && ' · ' + e.status}
          </p>
          <p>{e.info}</p>
          {e.hash && (
            <small className="mono">Document SHA-256 · {e.hash}</small>
          )}
          <small className="mono">Event SHA-256 · {e.digest}</small>
        </details>
      ))}
      {limit < rows.length && (
        <button className="btn" onClick={() => more(limit + 50)}>
          Show more
        </button>
      )}
      {!rows.length && <Empty text="No matching events" />}
    </section>
  );
}
export function Accounts({
  s,
  run,
  refresh,
}: {
  s: State;
  run: Run;
  refresh: () => Promise<State>;
}) {
  const rights: Record<string, string> = {
    Author: 'Create, revise and route owned documents',
    Reviewer: 'Sign assigned parallel reviews',
    Approver: 'Authorize final release and retirement',
    Auditor: 'Inspect records, signatures and audit history',
    Administrator: 'Enable and disable user access',
  };
  return (
    <section className="panel pad">
      <p>
        All roles can read documents and export audit history. Signing requires
        a new identity check.
      </p>
      {s.users.map((u) => {
        const disabled = s.disabled.includes(u.email);
        return (
          <div className="line between" key={u.email}>
            <span>
              <Person u={u} />
              <small>{u.email}</small>
            </span>
            <p>{rights[u.role]}</p>
            {s.user.role === 'Administrator' && s.user.email !== u.email ? (
              <button
                className="btn"
                onClick={() =>
                  run(async () => {
                    await api('account', { email: u.email });
                    await refresh();
                  })
                }
              >
                {disabled ? 'Enable' : 'Disable'}
              </button>
            ) : (
              <span className={disabled ? 'bad' : 'good'}>
                {disabled ? 'Disabled' : 'Active'}
              </span>
            )}
          </div>
        );
      })}
    </section>
  );
}
