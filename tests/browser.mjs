import puppeteer from 'puppeteer';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = await mkdtemp(join(tmpdir(), 'qualis-browser-test-'));
const port = '39173';
const server = spawn(process.execPath, ['dist/server/pharma/index.js'], {
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, PORT: port, QUALIS_HOME: dir, QUALIS_DEMO: '1' },
});
let browser;
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Test server exited');
    }),
  ]);
  browser = await puppeteer.launch({ headless: true });
  const p = await browser.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const click = async (text) =>
    p
      .locator('::-p-text(' + text + ')')
      .setTimeout(10000)
      .click();
  const see = (text) =>
    p.waitForFunction(
      (t) => document.body.innerText.includes(t),
      { timeout: 15000 },
      text,
    );
  await p.setViewport({ width: 1360, height: 900 });
  await p.goto('http://127.0.0.1:' + port, { waitUntil: 'networkidle2' });
  await click('New document');
  await p.type(
    '[placeholder="Enter a document title"]',
    'Electronic lab records',
  );
  await click('Create and edit');
  const editable = await p.waitForSelector('[contenteditable=true]');
  await p.waitForFunction(() => !document.querySelector('.edit > p'));
  await editable.focus();
  await p.keyboard.press('End');
  await p.keyboard.type(' Verify archived lab entries.');
  await p.type('.edit input[placeholder]', 'Added verification');
  await click('Save version');
  await p.waitForSelector('.edit', { hidden: true });
  await see('Verify archived lab entries.');
  await click('Compare');
  await p.waitForSelector('ins');
  await p.waitForFunction(() =>
    document
      .querySelector('.paper ins')
      ?.textContent.includes('Verify archived'),
  );
  await click('Submit for review');
  await click('Start review');
  await see('Parallel review');
  const { credentials } = await p.evaluate(() =>
    fetch('/api/access').then((r) => r.json()),
  );
  for (const i of [1, 2, 3]) {
    await p.click('.profile');
    await click('Switch account');
    await p.select('form select', credentials[i].email);
    await click('Sign in');
    await p.waitForSelector('.modal', { hidden: true });
    await p.waitForSelector('.record');
    await click('Electronic lab records');
    await click(i === 3 ? 'Final approval' : 'Approve review');
    await p.type('[name=reason]', 'Checked record for accuracy');
    await p.type('[name=email]', credentials[i].email);
    await p.type('[name=password]', credentials[i].password);
    await click('Sign electronically');
    await p.waitForSelector('.modal', { hidden: true });
    await p.waitForFunction(
      (status) =>
        document.querySelector('.subtitle .status')?.innerText === status,
      {},
      ['', 'In review', 'Pending approval', 'Effective'][i],
    );
  }
  assert.equal(await p.$$eval('.signatures article', (els) => els.length), 3);
  await p.click('nav button:nth-of-type(5)');
  await see('Audit chain verified');
  assert.deepEqual(errors, []);
  console.log(
    'DOCX creation, revision, comparison, signatures and audit screens verified',
  );
} finally {
  await browser?.close();
  server.kill();
}
