import express, {
  type Request,
  type Response,
  type NextFunction,
} from 'express';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import * as q from '../db/queries.js';
import {
  accounts,
  allDocs,
  audit,
  bytes,
  db,
  demo,
  departments,
  disabled,
  emailFor,
  events,
  getDoc,
  initialize,
  latest,
  now,
  revise,
  sha,
  sign,
  submit,
  types,
  users,
  verify,
  type User,
  type RecordDoc,
} from './library.js';
import { Problem, check, word, inspect } from './word.js';

const hosted = process.env.QUALIS_HOSTED === '1';
if (!hosted) await initialize();
export const app = express();
const port = Number(process.env.PORT || 3001);
const credentials = demo
  ? accounts.map(([name, role, password]) => ({
      email: emailFor(name),
      name,
      role,
      password,
    }))
  : [];
const mime =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const duration = 30 * 60 * 1000;
const token = (r: Request) =>
  sha(r.headers.cookie?.match(/(?:^|; )qualis=([a-f0-9]{64})/)?.[1] || '');
const clean = (x: unknown) => (typeof x === 'string' ? x.trim() : '');
const current = (res: Response): User => res.locals.user;
function authenticate(email: string, password: string, actor?: User) {
  const u = q.getPlatformUserByEmail(email);
  const known = u ? { email: u.email, name: u.name, role: u.role } : undefined;
  const who = actor ||
    known || { email: email.slice(0, 120), name: 'Unknown account' };
  const locked = db
    .prepare('SELECT * FROM failures WHERE email=?')
    .get(email) as { count: number; untilTime: number } | undefined;
  if (locked && locked.count >= 5 && locked.untilTime > Date.now()) {
    audit(who, 'Access denied', undefined, 'Account locked');
    throw new Problem('Account locked for 15 minutes.', 429);
  }
  const match = bcrypt.compareSync(
    password.slice(0, 200),
    u?.password_hash ||
      q.getPlatformUserByEmail(
        credentials[0]?.email || emailFor(accounts[0][0]),
      )!.password_hash!,
  );
  if (
    !known ||
    !match ||
    Buffer.byteLength(password) > 72 ||
    disabled().includes(email) ||
    (actor && email !== actor.email)
  ) {
    if (known && (!actor || actor.email === email)) {
      const count =
        locked && locked.untilTime > Date.now() ? locked.count + 1 : 1;
      db.prepare('INSERT OR REPLACE INTO failures VALUES (?,?,?)').run(
        email,
        count,
        Date.now() + 900000,
      );
      if (count >= 5) {
        db.prepare('DELETE FROM sessions WHERE platform_user_id=?').run(u!.id);
        audit(who, 'Account locked', undefined, 'Five unsuccessful attempts');
      }
    }
    audit(who, actor ? 'Signature authentication failed' : 'Sign-in failed');
    throw new Problem('Check your email, password and account access.', 403);
  }
  db.prepare('DELETE FROM failures WHERE email=?').run(email);
  return { ...known, id: u!.id };
}
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        'upgrade-insecure-requests': null,
        'img-src': ["'self'", 'blob:', 'data:'],
        'worker-src': ["'self'", 'blob:'],
        'font-src': ["'self'", 'data:', 'blob:'],
      },
    },
  }),
);
app.use(
  '/api',
  (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.headers.origin;
    const localDev =
      process.execArgv.includes('--conditions=development') &&
      ['http://localhost:5173', 'http://127.0.0.1:5173'].includes(origin || '');
    if (
      (!hosted &&
        !['localhost:' + port, '127.0.0.1:' + port].includes(
          req.headers.host || '',
        )) ||
      (origin &&
        origin !== (hosted ? 'https://' : 'http://') + req.headers.host &&
        !localDev) ||
      (req.method === 'POST' && !req.is('application/json'))
    )
      return res.status(403).json({ error: 'Use the Qualis site origin.' });
    next();
  },
  express.json({ limit: '8mb' }),
);
// One writer for Git + SQLite. Every posted decision rechecks the current revision inside the queue.
let tail = Promise.resolve();
app.use('/api', (req, res, next) => {
  const ready = tail;
  tail = new Promise<void>((resolve) => {
    ready.then(() => {
      if (res.destroyed) return resolve();
      // Hold the queue through an in-flight commit even if the browser disconnects.
      res.locals.release = resolve;
      res.once('close', () => {
        if (!res.locals.writing) resolve();
      });
      res.once('finish', resolve);
      next();
    });
  });
});
app.get('/api/access', (req, res) => {
  const signedIn = !!db
    .prepare('SELECT 1 FROM sessions WHERE token=? AND expires_at>?')
    .get(token(req), now());
  res.json({ credentials, signedIn });
});
app.post('/api/login', (req, res) => {
  const u = authenticate(
    clean(req.body.email).toLowerCase(),
    String(req.body.password || ''),
  );
  const key = randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE token=? OR expires_at<=?').run(
    token(req),
    now(),
  );
  db.prepare(
    'INSERT INTO sessions (id, platform_user_id, token, expires_at) VALUES (?,?,?,?)',
  ).run(
    randomUUID(),
    u.id,
    sha(key),
    new Date(Date.now() + duration).toISOString(),
  );
  audit(u, 'Signed in', undefined, req.body.preview ? 'Demo' : 'Password');
  res
    .cookie('qualis', key, {
      sameSite: 'strict',
      httpOnly: true,
      secure: hosted,
      path: '/',
    })
    .json({ ok: true });
});
app.use('/api', (req, res, next) => {
  const row = db
    .prepare(
      'SELECT platform_user_id FROM sessions WHERE token=? AND expires_at>?',
    )
    .get(token(req), now()) as { platform_user_id: string } | undefined;
  const user = row && q.getPlatformUser(row.platform_user_id);
  if (!user || disabled().includes(user.email))
    return res.status(401).json({ error: 'Sign in to continue.' });
  res.locals.user = { email: user.email, name: user.name, role: user.role };
  db.prepare('UPDATE sessions SET expires_at=? WHERE token=?').run(
    new Date(Date.now() + duration).toISOString(),
    token(req),
  );
  next();
});
app.post('/api/logout', (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token=?').run(token(req));
  audit(current(res), 'Signed out');
  res.clearCookie('qualis').json({ ok: true });
});
app.get('/api/state', (_req, res) => {
  const u = current(res);
  const favorites = db
    .prepare('SELECT doc FROM favorites WHERE email=?')
    .pluck()
    .all(u.email);
  const docs = allDocs();
  audit(u, 'Workspace opened');
  res.json({
    user: u,
    users: users(),
    docs,
    favorites,
    departments,
    types,
    disabled: disabled(),
    demo,
  });
});
app.post('/api/account', (req, res) => {
  const u = current(res),
    email = clean(req.body.email);
  check(
    u.role === 'Administrator' &&
      email !== u.email &&
      users().some((a) => a.email === email),
    'Administrator access required.',
    403,
  );
  const enable = disabled().includes(email);
  if (!enable)
    check(
      !allDocs().some((d) => {
        const v = latest(d);
        return (
          v.status !== 'Archived' &&
          (d.owner === email ||
            v.approver === email ||
            (v.status === 'In review' && v.reviewers.includes(email)))
        );
      }),
      'Reassign or complete open responsibilities before disabling this account.',
    );
  db.transaction(() => {
    db.prepare(
      enable
        ? 'DELETE FROM disabled WHERE email=?'
        : 'INSERT INTO disabled VALUES(?)',
    ).run(email);
    db.prepare('DELETE FROM sessions WHERE platform_user_id=?').run(
      q.getPlatformUserByEmail(email)!.id,
    );
    audit(u, enable ? 'Account enabled' : 'Account disabled', undefined, email);
  })();
  res.json({ ok: true });
});
app.get('/api/audit', (req, res) => {
  const u = current(res);
  const doc = req.query.doc ? getDoc(String(req.query.doc)) : undefined;
  audit(
    u,
    req.query.export ? 'Audit trail exported' : 'Audit trail viewed',
    doc,
  );
  const list = events().filter((e) => !doc || e.doc === doc.id);
  if (req.query.export) res.attachment('Qualis-audit.json');
  res.json({ verified: verify(), events: list });
});
function upload(body: Record<string, unknown>) {
  check(
    typeof body.file === 'string' && body.file.length > 0,
    'Choose a DOCX file.',
  );
  return Buffer.from(body.file, 'base64');
}
app.post('/api/docs', async (req, res) => {
  const u = current(res),
    { type, department } = req.body,
    title = clean(req.body.title);
  check(u.role === 'Author', 'Author access required.', 403);
  check(
    typeof type === 'string' &&
      Object.hasOwn(types, type) &&
      departments.includes(department) &&
      title.length >= 3 &&
      title.length <= 140,
    'Provide a title (3–140 characters), department and type.',
  );
  const id = type + '-' + (1049 + Math.max(0, allDocs().length - 48));
  const d: RecordDoc = {
    id,
    title,
    owner: u.email,
    department,
    updated: now(),
    versions: [],
  };
  res.locals.writing = true;
  try {
    const buffer = req.body.file
      ? upload(req.body)
      : await word(title, id, department);
    await revise(
      d,
      u,
      req.body.file ? 'Imported Word document' : 'Created from Word template',
      buffer,
    );
  } finally {
    res.locals.writing = false;
    if (res.destroyed) res.locals.release();
  }
  res.json({ id });
});
app.get('/api/docs/:id/:n/:mode', async (req, res) => {
  const u = current(res),
    d = getDoc(req.params.id),
    v = d.versions[Number(req.params.n) - 1];
  check(v, 'Version not found.', 404);
  const buffer = await bytes(d, v);
  const mode = req.params.mode;
  const actions: Record<string, string> = {
    edit: 'Editor opened',
    download: 'Word file downloaded',
    preview: 'Version viewed',
    compare: 'Version compared',
    print: 'Print view opened',
  };
  check(Object.hasOwn(actions, mode), 'Unknown operation.');
  audit(u, actions[mode], d, 'v' + v.n + ' • ' + v.hash, now(), v);
  if (['edit', 'download'].includes(mode)) {
    if (mode === 'download') res.attachment(d.id + '-v' + v.n + '.docx');
    res.type(mime).send(buffer);
  } else res.json({ text: await inspect(buffer) });
});
app.post('/api/docs/:id', async (req, res) => {
  const d = getDoc(req.params.id),
    u = current(res),
    v = latest(d);
  const { action, commit, reviewers, approver } = req.body,
    reason = clean(req.body.reason);
  if (action === 'favorite') {
    const removed = db
      .prepare('DELETE FROM favorites WHERE email=? AND doc=?')
      .run(u.email, d.id).changes;
    if (!removed)
      db.prepare('INSERT INTO favorites VALUES(?,?)').run(u.email, d.id);
    audit(u, removed ? 'Favorite removed' : 'Favorite added', d);
  } else {
    check(
      v.commit === commit,
      'The version has changed. Refresh before continuing.',
      409,
    );
    res.locals.writing = true;
    try {
      await bytes(d, v);
      if (action === 'save') await revise(d, u, reason, upload(req.body));
      else if (action === 'submit') submit(d, u, reviewers, approver);
      else {
        authenticate(
          clean(req.body.email).toLowerCase(),
          String(req.body.password || ''),
          u,
        );
        sign(d, u, action, reason);
      }
    } finally {
      res.locals.writing = false;
      if (res.destroyed) res.locals.release();
    }
  }
  res.json({ id: d.id });
});
app.use(
  '/api',
  (err: Error, req: Request, res: Response, _next: NextFunction) => {
    const status =
      err instanceof Problem
        ? err.status
        : err instanceof SyntaxError
          ? 400
          : 'status' in err && err.status === 413
            ? 413
            : 500;
    if (status === 500) console.error(err);
    const message =
      err instanceof Problem
        ? err.message
        : status === 413
          ? 'Upload limit exceeded.'
          : 'Unable to process this request.';
    if (current(res))
      audit(
        current(res),
        'Request denied',
        undefined,
        req.path.slice(0, 160) + ' • ' + message,
      );
    res.status(status).json({ error: message });
  },
);
if (!hosted) {
  app.use(express.static(path.resolve('client/dist')));
  app.listen(port, '127.0.0.1', () =>
    console.log('Qualis local demo http://127.0.0.1:' + port),
  );
}
