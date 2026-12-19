import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync, gunzipSync } from 'node:zlib';
import {
  get,
  put,
  head,
  BlobNotFoundError,
  BlobPreconditionFailedError,
} from '@vercel/blob';
import serverless from 'serverless-http';
import { archive, extract } from '../runtime/archive.mjs';

// Vercel instances are disposable. A private, versioned Git archive and a
// conditionally replaced SQLite snapshot are the durable source of truth.
const workspace = 'qualis/records.gz';
const home = mkdtempSync(join(tmpdir(), 'qualis-'));
process.env.QUALIS_HOME = home;
process.env.QUALIS_HOSTED = '1';
process.env.QUALIS_DEMO = '1';
let loadedGit, dispatch, lib;
let queue = Promise.resolve();
async function setup() {
  if (dispatch) return;
  lib = await import('../runtime/server/pharma/library.js');
  const { app } = await import('../runtime/server/pharma/index.js');
  dispatch = serverless(app, { binary: true });
}
async function read(name) {
  const result = await get(name, { access: 'private', useCache: false });
  if (!result) return null;
  if (result.statusCode !== 200 || !result.blob.etag)
    throw Error('Invalid snapshot response');
  return {
    etag: result.blob.etag,
    bytes: Buffer.from(await new Response(result.stream).arrayBuffer()),
  };
}
async function handle(event) {
  await setup();
  // Obtain the conditional-write tag from the storage API before the origin
  // read. HTTP representation tags from a CDN can differ from storage tags.
  const metadata = await head(workspace).catch((e) => {
    if (e instanceof BlobNotFoundError) return null;
    throw e;
  });
  const state = await read(workspace);
  if (metadata && !state) throw Error('Private snapshot missing');
  lib.restoreHostedDatabase(
    gunzipSync(state?.bytes ?? readFileSync('seed/metadata.gz')),
  );
  const { db } = lib;
  const pointer = db
    .prepare('SELECT pathname FROM archive_pointer')
    .pluck()
    .get();
  const needsGit = event.path.startsWith('/api/docs');
  const root = join(home, 'library');
  if (needsGit && loadedGit !== pointer) {
    loadedGit = undefined;
    const bytes =
      pointer === 'seed'
        ? readFileSync('seed/library.zip')
        : (await read(pointer))?.bytes;
    if (!bytes) throw Error('Missing Git archive');
    extract(bytes, root);
    loadedGit = pointer;
  }
  const writing =
    event.httpMethod === 'POST' &&
    (event.path === '/api/docs' || event.body?.action === 'save');
  // A failed or conflicting revision must never leave a cached HEAD behind.
  if (writing) loadedGit = undefined;
  const result = await dispatch(structuredClone(event), {});
  const saveSeed = pointer === 'seed' && event.path !== '/api/access';
  if ((writing || saveSeed) && result.statusCode === 200) {
    // Persist the exact seed commits with the first workspace snapshot.
    // Subsequent deploys can safely carry a new set of fixtures.
    const data = writing ? archive(root) : readFileSync('seed/library.zip');
    if (data.length > 32 * 1024 * 1024)
      throw Error('Demo storage limit reached');
    const git = await put('qualis/library.zip', data, {
      access: 'private',
      addRandomSuffix: true,
    });
    db.prepare('UPDATE archive_pointer SET pathname=?').run(git.pathname);
    if (writing || loadedGit === 'seed') loadedGit = git.pathname;
  }
  // Never acknowledge an action before its audit entry and data are durable.
  if (event.path !== '/api/access' && result.statusCode !== 401) {
    db.pragma('journal_mode = DELETE');
    const bytes = gzipSync(db.serialize(), { level: 3 });
    await put(workspace, bytes, {
      access: 'private',
      contentType: 'application/octet-stream',
      addRandomSuffix: false,
      allowOverwrite: !!metadata,
      ...(metadata ? { ifMatch: metadata.etag } : {}),
    });
  }
  return result;
}
async function commit(event) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await handle(event);
    } catch (e) {
      if (
        attempt >= 3 ||
        (!(e instanceof BlobPreconditionFailedError) &&
          !e.message?.includes('already exists'))
      )
        throw e;
      await new Promise((resolve) =>
        setTimeout(resolve, 50 + Math.random() * 100),
      );
    }
  }
}
const mac = (code, s) => createHmac('sha256', code).update(s).digest('hex');
const same = (a, b) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const json = (res, status, value) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(value));
};
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const code = process.env.QUALIS_ACCESS_CODE?.trim();
  if (!code || code.length < 20)
    return json(res, 503, { error: 'Demo access is not configured.' });
  try {
    const url = new URL(req.url, 'https://qualis.invalid');
    const path =
      url.pathname === '/qualis-source.zip'
        ? '/api/source'
        : url.pathname === '/api/qualis'
          ? '/api/' + (url.searchParams.get('route') || '')
          : url.pathname;
    url.searchParams.delete('route');
    if (
      !['POST', 'GET'].includes(req.method) ||
      !/^\/api\/[a-zA-Z0-9/-]+$/.test(path)
    )
      return json(res, 404, { error: 'Unknown request.' });
    if (
      req.method === 'POST' &&
      (!req.headers['content-type']?.startsWith('application/json') ||
        (req.headers.origin &&
          req.headers.origin !== 'https://' + req.headers.host))
    )
      return json(res, 403, { error: 'Invalid origin.' });
    let body = req.body;
    if (req.method === 'POST' && body === undefined) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      body = Buffer.concat(chunks).toString();
    }
    if (typeof body === 'string' && body) body = JSON.parse(body);
    if (req.method === 'POST' && path === '/api/unlock') {
      if (
        typeof body?.code !== 'string' ||
        !same(mac(code, body.code.trim()), mac(code, code))
      )
        return json(res, 403, { error: 'Check the demo access code.' });
      const until = String(Date.now() + 8 * 3600000);
      res.setHeader(
        'Set-Cookie',
        '__Host-qualisGate=' +
          until +
          '.' +
          mac(code, until) +
          '; Secure; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800',
      );
      return json(res, 200, { ok: true });
    }
    const gate = req.headers.cookie?.match(
      /(?:^|;\s*)__Host-qualisGate=(\d{13})\.([a-f0-9]{64})(?:;|$)/,
    );
    if (
      !gate ||
      Number(gate[1]) <= Date.now() ||
      !same(gate[2], mac(code, gate[1]))
    ) {
      if (path === '/api/access')
        return json(res, 200, {
          locked: true,
          credentials: [],
          signedIn: false,
        });
      return json(res, 401, { error: 'Open the demo with your access code.' });
    }
    if (path === '/api/source') {
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="qualis-source.zip"',
      );
      return res.end(readFileSync('seed/qualis-source.zip'));
    }
    if (body?.file?.length > 4194304)
      return json(res, 413, {
        error: 'The hosted demo supports DOCX files up to 3 MB.',
      });
    const headers = {
      host: req.headers.host,
      cookie: req.headers.cookie || '',
      'content-type': 'application/json',
    };
    const event = {
      httpMethod: req.method,
      path,
      headers,
      queryStringParameters: Object.fromEntries(url.searchParams),
      body: body || '',
      requestContext: { identity: { sourceIp: '127.0.0.1' } },
    };
    const running = queue.then(() => commit(event));
    queue = running.then(
      () => {},
      () => {},
    );
    const result = await running;
    res.statusCode = result.statusCode;
    for (const [k, v] of Object.entries({
      ...result.headers,
      ...result.multiValueHeaders,
    })) {
      if (
        ['content-type', 'set-cookie', 'content-disposition'].includes(
          k.toLowerCase(),
        )
      )
        res.setHeader(k, v);
    }
    res.end(
      Buffer.from(result.body, result.isBase64Encoded ? 'base64' : 'utf8'),
    );
  } catch (err) {
    console.error(
      'Hosted request failed:',
      err.name,
      String(err.message).slice(0, 160),
    );
    json(res, 503, {
      error: 'Could not synchronize the workspace. Refresh and try again.',
    });
  }
}
