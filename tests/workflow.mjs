// Run after building. Uses a fresh, private database outside the demo instance.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import Database from 'better-sqlite3';
import { Document, Packer, Paragraph } from 'docx';

const dir = await mkdtemp(join(tmpdir(), 'qualis-test-'));
const port = process.env.TEST_PORT || '39171';
const app = spawn(process.execPath, ['dist/server/pharma/index.js'], {
  env: { ...process.env, QUALIS_HOME: dir, PORT: port, QUALIS_DEMO: '1' },
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'inherit'],
});
const base = 'http://127.0.0.1:' + port + '/api/';
const test = async (path, body, cookie = '', status = 200) => {
  const r = await fetch(base + path, {
    headers: { cookie, 'Content-Type': 'application/json' },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status !== status)
    assert.fail(
      path +
        ' expected ' +
        status +
        ', got ' +
        r.status +
        ' ' +
        (await r.text()).slice(0, 130),
    );
  return r;
};
try {
  await Promise.race([
    once(app.stdout, 'data'),
    once(app, 'exit').then(() => {
      throw Error('Service exited');
    }),
  ]);
  await test('state', null, '', 401);
  const { credentials: accounts } = await (await test('access')).json();
  const login = async (i) =>
    (await test('login', accounts[i])).headers.get('set-cookie').split(';')[0];
  const [a, b, c, f, other] = await Promise.all([0, 1, 2, 3, 4].map(login));
  const state = async () => (await test('state', null, a)).json();
  const params = {
    title: 'Workflow test',
    department: 'Manufacturing',
    type: 'WI',
  };
  await test('docs', params, b, 403);
  await test('docs', { ...params, file: 'AAAA' }, a, 400);
  const { id } = await (await test('docs', params, a)).json();
  const path = 'docs/' + id;
  const latest = async () =>
    (await state()).docs.find((d) => d.id === id).versions.at(-1);
  const v1 = await latest();
  const submit = {
    action: 'submit',
    commit: v1.commit,
    reviewers: accounts.slice(1, 3).map((u) => u.email),
    approver: accounts[3].email,
  };
  const signature = (i, action = 'review', v = v1) => ({
    ...accounts[i],
    action,
    commit: v.commit,
    reason: 'Test sign-off',
  });
  await test(
    path,
    { ...submit, reviewers: [accounts[1].email, accounts[1].email] },
    a,
    400,
  );
  await test(path, submit, a);
  await test(path, signature(3, 'approve'), f, 403);
  await test(path, signature(4), other, 403);
  await test(path, { ...signature(2), password: 'wrong' }, c, 403);
  await test(
    path,
    { action: 'save', commit: v1.commit, reason: 'Changed', file: 'AAAA' },
    a,
    409,
  );
  await Promise.all([test(path, signature(2), c), test(path, signature(1), b)]);
  assert.equal((await latest()).status, 'Pending approval');
  await test(path, signature(1), b, 403);
  await test(path, signature(3, 'approve'), f);
  const approved = await latest();
  assert.equal(approved.status, 'Effective');
  assert.equal(approved.signatures.length, 3);
  for (const sig of approved.signatures) assert.equal(sig.hash, v1.hash);
  const file = await Packer.toBuffer(
    new Document({
      sections: [
        { children: [new Paragraph('New requirement for this test.')] },
      ],
    }),
  );
  const save = {
    action: 'save',
    commit: v1.commit,
    file: file.toString('base64'),
    reason: 'Updated instructions',
  };
  await test(path, save, a);
  await test(path, save, a, 409);
  const v2 = await latest();
  assert.equal(v2.signatures.length, 0);
  const raw = await (await test(path + '/2/download', null, c)).arrayBuffer();
  assert.deepEqual(Buffer.from(raw), file);
  assert.equal(createHash('sha256').update(file).digest('hex'), v2.hash);
  assert.ok(
    (await (await test(path + '/2/compare', null, c)).json()).text.includes(
      'New requirement',
    ),
  );
  await test(path, { ...submit, commit: v2.commit }, a);
  await test(path, signature(1, 'return', v2), b);
  assert.equal((await latest()).status, 'Changes requested');
  await test(path, signature(2, 'review', v2), c, 403);
  await test(path, { ...save, commit: v2.commit }, a);
  const v3 = await latest();
  await test(path, { ...submit, commit: v3.commit }, a);
  await test(path, signature(1, 'review', v3), b);
  await test(path, signature(3, 'approve', v3), f, 403);
  await test(path, signature(2, 'review', v3), c);
  await test(path, signature(3, 'approve', v3), f);
  await test(path, signature(3, 'archive', v3), f);
  assert.equal((await latest()).status, 'Archived');
  const log = await (await test('audit', null, f)).json();
  assert.ok(log.verified);
  assert.ok(
    log.events.some((e) => e.action === 'Signature authentication failed'),
  );
  for (let i = 0; i < 5; i++)
    await test('login', { ...accounts[4], password: 'invalid' }, '', 403);
  await test('login', accounts[4], '', 429);
  await test('state', null, other, 401);
  const database = new Database(join(dir, 'records.db'));
  assert.throws(() => database.exec('DELETE FROM audit_log'), /Append only/);
  database.close();
  console.log(
    'Workflow, file integrity, access, concurrency and audit tests passed',
  );
} finally {
  app.kill();
}
