import { strict as assert } from 'node:assert';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';

const accounts = [
  'sarah',
  'james',
  'emily',
  'david',
  'olivia',
  'michael',
  'priya',
  'anna',
  'daniel',
];
const fixture = Object.fromEntries(
  accounts.map((name) => [name + '@nova.test', randomUUID()]),
);
const port = '39172';
const dir = await mkdtemp(join(tmpdir(), 'qualis-manual-test-'));
const server = spawn(process.execPath, ['dist/server/pharma/index.js'], {
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'inherit'],
  env: {
    ...process.env,
    PORT: port,
    QUALIS_HOME: dir,
    QUALIS_DEMO: '0',
    QUALIS_PASSWORDS: JSON.stringify(fixture),
  },
});
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Initialization failed');
    }),
  ]);
  const base = 'http://127.0.0.1:' + port + '/api/';
  assert.deepEqual(await (await fetch(base + 'access')).json(), {
    credentials: [],
    signedIn: false,
  });
  const email = 'sarah@nova.test';
  const response = await fetch(base + 'login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: fixture[email] }),
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  const state = await (
    await fetch(base + 'state', { headers: { cookie } })
  ).json();
  assert.equal(state.demo, false);
  assert.equal(state.docs.length, 48);
  assert.equal(state.user.email, email);
  console.log('Manual login verified with isolated test accounts');
} finally {
  server.kill();
}
