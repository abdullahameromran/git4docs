// Package only application sources. Never include local data, environment files or dependencies.
import { zipSync } from 'fflate';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const files = {};
for (const dir of [
  'src',
  'tests',
  'hosting',
  'templates',
  'client/src',
  'client/public',
]) {
  for (const item of readdirSync(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (
      !item.isFile() ||
      !/[.](ts|tsx|js|mjs|css|svg|md|yaml)$/.test(item.name)
    )
      continue;
    const name = (item.parentPath + '/' + item.name).replaceAll('\\', '/');
    files[name] = readFileSync(name);
  }
}
for (const file of [
  'bundle.mjs',
  'README.md',
  'LICENSE',
  'CONTRIBUTING.md',
  '.gitignore',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vitest.config.ts',
  'client/index.html',
  'client/vite.config.ts',
  'client/tsconfig.json',
  'client/tsconfig.app.json',
  'client/tsconfig.node.json',
  'client/package.json',
  'client/package-lock.json',
  'client/eslint.config.js',
])
  files[file] = readFileSync(file);
writeFileSync('client/dist/qualis-source.zip', zipSync(files));
