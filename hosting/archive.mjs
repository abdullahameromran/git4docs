import { zipSync, unzipSync } from 'fflate';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { relative, join, dirname } from 'node:path';

// Keep the Git object database and versioned workflow config. The working
// copies of DOCX files are redundant because reads always use a commit.
export function archive(root) {
  const contents = {};
  for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || f.name.endsWith('.docx') || f.name.endsWith('.lock'))
      continue;
    const path = join(f.parentPath, f.name);
    const name = relative(root, path).replaceAll('\\', '/');
    contents[name] = readFileSync(path);
  }
  return Buffer.from(zipSync(contents, { level: 0 }));
}
export function extract(bytes, root) {
  for (const [name, data] of Object.entries(unzipSync(bytes))) {
    if (
      !/^\.(git|git4docs)\/[a-zA-Z0-9_./-]+$/.test(name) ||
      name.includes('..')
    )
      throw Error('Unexpected Git path');
    const dest = join(root, name);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, data);
  }
}
