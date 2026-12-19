import {
  mkdirSync,
  readFileSync,
  mkdtempSync,
  cpSync,
  writeFileSync,
  copyFileSync,
  existsSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { archive } from './archive.mjs';
const out = 'data/qualis-pharma-dms';
for (const sub of ['api', 'runtime', 'public', 'seed'])
  mkdirSync(join(out, sub), { recursive: true });
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const names = [
  '@vercel/blob',
  'bcryptjs',
  'better-sqlite3',
  'docx',
  'express',
  'fflate',
  'helmet',
  'isomorphic-git',
  'js-yaml',
  'mammoth',
  'serverless-http',
  'uuid',
];
const dependencies = Object.fromEntries(
  names.map((name) => [name, lock.packages['node_modules/' + name].version]),
);
writeFileSync(
  out + '/package.json',
  JSON.stringify(
    {
      name: 'qualis-pharma-dms',
      private: true,
      type: 'module',
      engines: { node: '24.x' },
      dependencies,
    },
    null,
    2,
  ),
);
writeFileSync(
  out + '/vercel.json',
  JSON.stringify(
    {
      framework: null,
      buildCommand: null,
      outputDirectory: 'public',
      regions: ['iad1'],
      functions: {
        'api/qualis.mjs': {
          includeFiles: '{runtime/**,seed/**}',
          maxDuration: 60,
        },
      },
      rewrites: [
        {
          source: '/qualis-source.zip',
          destination: '/api/qualis?route=source',
        },
        { source: '/api/:route*', destination: '/api/qualis?route=:route*' },
      ],
      headers: [
        {
          source: '/(.*)',
          headers: [
            { key: 'X-Content-Type-Options', value: 'nosniff' },
            { key: 'X-Frame-Options', value: 'DENY' },
            { key: 'Referrer-Policy', value: 'no-referrer' },
            {
              key: 'Content-Security-Policy',
              value:
                "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
            },
          ],
        },
      ],
    },
    null,
    2,
  ),
);
writeFileSync(out + '/.vercelignore', '.env*\nnode_modules\n.gitignore\n');
for (const name of [
  'server/pharma/index',
  'server/pharma/library',
  'server/pharma/word',
  'server/db/schema',
  'server/db/queries',
  'server/git/engine',
  'server/config/loader',
  'shared/types',
]) {
  const file = 'runtime/' + name + '.js';
  cpSync('dist/' + name + '.js', join(out, file));
}
copyFileSync('hosting/archive.mjs', out + '/runtime/archive.mjs');
copyFileSync('hosting/qualis.mjs', out + '/api/qualis.mjs');
cpSync('data/cloud-public', out + '/public', { recursive: true });
copyFileSync('client/dist/qualis-source.zip', out + '/seed/qualis-source.zip');
if (
  existsSync(out + '/seed/library.zip') &&
  existsSync(out + '/seed/metadata.gz')
) {
  console.log('Retained the existing synthetic seed.');
  process.exit(0);
}
// Never package the local application's live files or any previous data.
process.env.QUALIS_HOME = mkdtempSync(join(tmpdir(), 'qualis-synthetic-'));
process.env.QUALIS_DEMO = '1';
const lib = await import('../dist/server/pharma/library.js');
await lib.initialize();
lib.db.exec(
  "CREATE TABLE archive_pointer (pathname TEXT NOT NULL); INSERT INTO archive_pointer VALUES ('seed')",
);
lib.db.pragma('journal_mode = DELETE');
writeFileSync(out + '/seed/metadata.gz', gzipSync(lib.db.serialize()));
writeFileSync(out + '/seed/library.zip', archive(join(lib.base, 'library')));
lib.db.close();
console.log('Prepared synthetic workspace in ' + out);
