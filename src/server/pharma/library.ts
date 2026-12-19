import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { GitEngine } from '../git/engine.js';
import { ConfigLoader } from '../config/loader.js';
import { closeDatabase, getDatabase } from '../db/schema.js';
import * as q from '../db/queries.js';
import type { PlatformUser, PlatformRole } from '../../shared/types.js';
import { check, inspect, word } from './word.js';

export const demo = process.env.QUALIS_DEMO !== '0';
export const base = path.resolve(
  process.env.QUALIS_HOME || (demo ? 'data/demo' : 'data/manual'),
);
const repoDir = path.join(base, 'library');
export let db: import('better-sqlite3').Database = getDatabase(
  path.join(base, 'records.db'),
);
const engine = new GitEngine();
const config = new ConfigLoader(repoDir);
export let company =
  q.listCompanies()[0] || q.createCompany('Nova Therapeutics', repoDir);
export const accounts: [string, PlatformRole, string][] = [
  ['Sarah Mitchell', 'Author', 'Draft!Meadow42'],
  ['James Wilson', 'Reviewer', 'Check!River54'],
  ['Emily Chen', 'Reviewer', 'Check!Grove72'],
  ['David Park', 'Approver', 'Release!Oak81'],
  ['Olivia Carter', 'Reviewer', 'Check!Lake59'],
  ['Michael Torres', 'Author', 'Draft!Sky29'],
  ['Priya Sharma', 'Author', 'Draft!Fern96'],
  ['Anna Brooks', 'Auditor', 'Audit!Stone63'],
  ['Daniel Reed', 'Administrator', 'Admin!Elm67'],
];
export const emailFor = (name: string) =>
  name.split(' ')[0].toLowerCase() + '@nova.test';
export const departments = [
  'Quality Assurance',
  'Manufacturing',
  'Quality Control',
  'Regulatory Affairs',
  'Engineering',
];
export const types: Record<string, string> = {
  SOP: 'Standard operating procedure',
  WI: 'Work instruction',
  FRM: 'Form',
  SPEC: 'Specification',
  POL: 'Policy',
  VAL: 'Validation protocol',
  BMR: 'Batch manufacturing record',
};
export const sha = (b: string | Buffer) =>
  createHash('sha256').update(b).digest('hex');
export type User = Pick<PlatformUser, 'email' | 'name' | 'role'>;
export const users = () =>
  q
    .listPlatformUsers(company.id)
    .map(({ email, name, role }) => ({ email, name, role }));
export type Signature = User & {
  meaning: string;
  reason: string;
  at: string;
  hash: string;
  commit: string;
};
export type Revision = {
  n: number;
  at: string;
  commit: string;
  hash: string;
  change: string;
  cr: string;
  author: string;
  status:
    | 'Draft'
    | 'In review'
    | 'Pending approval'
    | 'Effective'
    | 'Superseded'
    | 'Archived'
    | 'Changes requested';
  reviewers: string[];
  approver: string;
  signatures: Signature[];
  submitted?: string;
  released?: string;
};
export type RecordDoc = {
  id: string;
  title: string;
  department: string;
  owner: string;
  updated: string;
  versions: Revision[];
};
export const latest = (d: RecordDoc) => d.versions.at(-1)!;
export const now = () => new Date().toISOString();
db.exec(`
 CREATE TABLE IF NOT EXISTS controlled(id TEXT PRIMARY KEY, record TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS favorites(email TEXT, doc TEXT, PRIMARY KEY(email,doc));
 CREATE TABLE IF NOT EXISTS failures(email TEXT PRIMARY KEY, count INTEGER, untilTime INTEGER);
 CREATE TABLE IF NOT EXISTS disabled(email TEXT PRIMARY KEY);
 CREATE TRIGGER IF NOT EXISTS no_audit_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT,'Append only'); END;
 CREATE TRIGGER IF NOT EXISTS no_audit_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT,'Append only'); END;
 CREATE UNIQUE INDEX IF NOT EXISTS once_per_stage ON approval_actions(change_request_id, acted_by_email,step_number);
`);
export const disabled = () =>
  db.prepare('SELECT email from disabled').pluck().all() as string[];
interface EventRow {
  id: number;
  actor_name: string;
  actor_email: string;
  action: string;
  resource: string | null;
  details: string;
  created_at: string;
}
export function audit(
  user: Pick<User, 'email' | 'name'>,
  action: string,
  doc?: RecordDoc,
  info = '',
  at = now(),
  revision = doc && latest(doc),
) {
  const prev = db
    .prepare('SELECT details FROM audit_log ORDER BY id DESC LIMIT 1')
    .pluck()
    .get() as string | undefined;
  const details = {
    previous: prev ? JSON.parse(prev).digest : '',
    at,
    info,
    version: revision?.n || 0,
    hash: revision?.hash || '',
    state: doc ? sha(JSON.stringify(doc)) : '',
    status: revision?.status || '',
  };
  const digest = sha(
    JSON.stringify([user.email, user.name, action, doc?.id || null, details]),
  );
  q.logAuditEvent(company.id, user.email, user.name, action, doc?.id, {
    ...details,
    digest,
  });
}
export function events() {
  return (q.getAuditLog(company.id, -1) as EventRow[]).map((e) => ({
    id: e.id,
    email: e.actor_email,
    name: e.actor_name,
    action: e.action,
    doc: e.resource,
    ...JSON.parse(e.details),
  }));
}
export function verify() {
  let last = '';
  for (const row of (q.getAuditLog(company.id, -1) as EventRow[]).reverse()) {
    const { digest, ...details } = JSON.parse(row.details);
    if (
      details.previous !== last ||
      sha(
        JSON.stringify([
          row.actor_email,
          row.actor_name,
          row.action,
          row.resource,
          details,
        ]),
      ) !== digest
    )
      return false;
    last = digest;
  }
  return true;
}
export function allDocs() {
  return (db.prepare('SELECT record FROM controlled').pluck().all() as string[])
    .map((s) => JSON.parse(s) as RecordDoc)
    .sort((a, b) => b.updated.localeCompare(a.updated));
}
export function getDoc(id: string) {
  const value = db
    .prepare('SELECT record FROM controlled WHERE id=?')
    .pluck()
    .get(id) as string;
  check(value, 'Document not found.', 404);
  const details = db
    .prepare(
      'SELECT details FROM audit_log WHERE resource=? ORDER BY id DESC LIMIT 1',
    )
    .pluck()
    .get(id) as string;
  check(
    details && JSON.parse(details).state === sha(value),
    'Record integrity check failed.',
    409,
  );
  return JSON.parse(value) as RecordDoc;
}
// Called only under the hosted handler's exclusive request lock.
export function restoreHostedDatabase(snapshot: Buffer) {
  if (process.env.QUALIS_HOSTED !== '1')
    throw Error('Local database is not replaceable');
  closeDatabase();
  const filename = path.join(base, 'records.db');
  fs.writeFileSync(filename, snapshot);
  db = getDatabase(filename);
  company = q.listCompanies()[0];
  if (!company) throw Error('Invalid workspace snapshot');
}
function save(
  d: RecordDoc,
  user: User,
  action: string,
  info: string,
  at: string,
) {
  d.updated = at;
  db.prepare(
    'INSERT INTO controlled VALUES(?,?) ON CONFLICT(id) DO UPDATE SET record=excluded.record',
  ).run(d.id, JSON.stringify(d));
  audit(user, action, d, info, at);
}
function file(d: RecordDoc) {
  return d.id.split('-')[0] + '/' + d.id + '.docx';
}
export async function bytes(d: RecordDoc, v: Revision) {
  const b = await engine.readBinary(repoDir, file(d), v.commit);
  check(sha(b) === v.hash, 'Stored file failed verification.', 409);
  return b;
}
export async function revise(
  d: RecordDoc,
  user: User,
  change: string,
  buffer: Buffer,
  at = now(),
) {
  check(
    d.owner === user.email && user.role === 'Author',
    'Only the owning author can edit.',
    403,
  );
  const old = latest(d);
  check(
    !old || ['Draft', 'Changes requested', 'Effective'].includes(old.status),
    'This version is locked.',
    409,
  );
  check(
    change.length > 2 && change.length <= 500,
    'Enter a change reason (3–500 characters).',
  );
  await inspect(buffer);
  const hash = sha(buffer);
  check(
    !old || hash !== old.hash || old.status === 'Changes requested',
    'The file has not changed.',
  );
  const { id: commit } = await engine.saveBinary(
    { repoDir, paths: [file(d)], message: d.id + ' • ' + change, author: user },
    buffer,
  );
  db.transaction(() => {
    const cr = q.createChangeRequest(
      company.id,
      d.title,
      change,
      'rev-' + commit,
      d.id.split('-')[0],
      user.email,
      user.name,
      file(d),
    );
    if (old?.status === 'Draft') {
      old.status = 'Superseded';
      q.updateChangeRequestStatus(old.cr, 'superseded');
    }
    d.versions.push({
      n: d.versions.length + 1,
      at,
      commit,
      hash,
      change,
      cr: cr.id,
      author: user.email,
      status: 'Draft',
      reviewers: [],
      approver: '',
      signatures: [],
    });
    save(
      d,
      user,
      old ? 'Version saved' : 'Document created',
      change + ' • ' + commit,
      at,
    );
  })();
}
export function submit(
  d: RecordDoc,
  user: User,
  reviewers: string[],
  approver: string,
  at = now(),
) {
  const v = latest(d);
  const policy = config.loadWorkflow('quality');
  const minimum = (policy.steps[0] as { minimum?: number }).minimum || 2;
  check(
    v.status === 'Draft' && d.owner === user.email && user.role === 'Author',
    'Only the draft owner can submit.',
    403,
  );
  const active = users().filter(
    (u) => u.email !== user.email && !disabled().includes(u.email),
  );
  check(
    Array.isArray(reviewers) &&
      new Set(reviewers).size === reviewers.length &&
      reviewers.length >= minimum &&
      reviewers.every((e) =>
        active.some((u) => u.email === e && u.role === policy.steps[0].role),
      ),
    'Select at least two distinct active reviewers.',
  );
  check(
    active.some((u) => u.email === approver && u.role === policy.steps[1].role),
    'Select an independent final approver.',
  );
  db.transaction(() => {
    v.reviewers = reviewers;
    v.approver = approver;
    v.status = 'In review';
    v.submitted = at;
    q.updateChangeRequestStatus(v.cr, 'in_review', 0);
    q.updateChangeRequestReviewSha(v.cr, v.commit);
    save(
      d,
      user,
      'Submitted for review',
      reviewers.join(', ') + ' → ' + approver,
      at,
    );
  })();
}
export function sign(
  d: RecordDoc,
  user: User,
  action: string,
  reason: string,
  at = now(),
) {
  const v = latest(d);
  const review =
    v.status === 'In review' &&
    user.role === 'Reviewer' &&
    v.reviewers.includes(user.email);
  const final =
    v.status === 'Pending approval' &&
    user.role === 'Approver' &&
    user.email === v.approver &&
    v.reviewers.every((e) =>
      v.signatures.some(
        (s) =>
          s.email === e && s.hash === v.hash && s.meaning === 'Review approved',
      ),
    );
  const archive =
    v.status === 'Effective' &&
    user.role === 'Approver' &&
    user.email === v.approver &&
    action === 'archive';
  check(
    (review || final || archive) && user.email !== d.owner,
    'You cannot sign at this stage.',
    403,
  );
  check(
    archive || !v.signatures.some((s) => s.email === user.email),
    'Already signed.',
    409,
  );
  check(
    archive ||
      action === 'return' ||
      action === (review ? 'review' : 'approve'),
    'Invalid decision.',
  );
  check(
    reason.length >= 3 && reason.length <= 500,
    'Enter a reason (3–500 characters).',
  );
  const returned = action === 'return';
  const meaning = archive
    ? 'Archived'
    : returned
      ? 'Changes requested'
      : review
        ? 'Review approved'
        : 'Final approval';
  db.transaction(() => {
    const step = archive ? 2 : review ? 0 : 1;
    q.createApprovalAction(
      v.cr,
      user.email,
      user.name,
      returned ? 'request_changes' : review ? 'review' : 'approve',
      step,
      meaning + ' • ' + reason,
      v.commit,
    );
    v.signatures.push({
      email: user.email,
      name: user.name,
      role: user.role,
      at,
      meaning,
      reason,
      hash: v.hash,
      commit: v.commit,
    });
    if (archive) v.status = 'Archived';
    else if (returned) v.status = 'Changes requested';
    else if (review) {
      if (v.reviewers.every((e) => v.signatures.some((s) => s.email === e)))
        v.status = 'Pending approval';
    } else {
      for (const prior of d.versions)
        if (prior.status === 'Effective') {
          prior.status = 'Superseded';
          q.updateChangeRequestStatus(prior.cr, 'superseded');
        }
      v.status = 'Effective';
      v.released = at;
    }
    q.updateChangeRequestStatus(
      v.cr,
      v.status.toLowerCase().replaceAll(' ', '_'),
      v.status === 'Pending approval' ? 1 : step,
    );
    save(d, user, meaning, reason + ' • ' + v.status, at);
  })();
}

const titles = [
  'SOP Equipment Cleaning and Sanitization',
  'BMR Batch Manufacturing Record',
  'WI Environmental Monitoring Procedure',
  'SPEC Raw Material Specifications',
  'SOP Deviation and CAPA Management',
  'VAL Process Validation Protocol',
  'FRM Change Control Request Form',
  'SOP Good Documentation Practices',
  'SOP Calibration of Analytical Balances',
  'WI Packaging Line Clearance',
  'POL Quality Risk Management',
  'SOP Handling of Out-of-Specification Results',
  'SOP Supplier Qualification',
  'FRM Training Attendance Record',
  'VAL Cleaning Validation Protocol',
  'WI Label Reconciliation',
  'SOP Product Quality Review',
  'SPEC Purified Water Specifications',
  'SOP Sample Receipt and Storage',
  'FRM Equipment Maintenance Log',
  'POL Data Integrity Policy',
  'WI Controlled Area Entry',
  'VAL HVAC Qualification Protocol',
  'SOP Stability Study Management',
  'WI Material Dispensing',
  'FRM Batch Release Checklist',
  'SPEC Packaging Material Standards',
  'SOP Warehouse Temperature Mapping',
  'SOP Regulatory Submission Management',
  'POL Record Retention Policy',
  'WI Routine Instrument Checks',
  'SOP Internal Audit Program',
  'SOP Complaint Handling',
  'FRM Laboratory Investigation Form',
  'WI Electronic Logbook Entry',
  'SOP Corrective Action Follow-up',
  'WI Document Distribution',
  'VAL Computer System Validation Plan',
  'SOP Preventive Maintenance',
  'SPEC Finished Product Specifications',
  'SOP Returned Goods Handling',
  'FRM Risk Assessment Worksheet',
  'POL Site Quality Manual',
  'BMR Tablet Packaging Record',
  'WI Glassware Cleaning',
  'SOP Document Archival and Retrieval',
  'FRM Audit Observation Report',
  'SOP Annual Training Review',
];
export async function initialize() {
  db.exec('CREATE TABLE IF NOT EXISTS access_mode (mode INTEGER PRIMARY KEY)');
  const mode = db.prepare('SELECT mode FROM access_mode').pluck().get();
  if (mode === undefined)
    db.prepare('INSERT INTO access_mode VALUES(?)').run(Number(demo));
  else
    check(
      mode === Number(demo),
      'Use a separate QUALIS_HOME for manual login.',
    );
  const passwords = JSON.parse(process.env.QUALIS_PASSWORDS || '{}');
  if (!demo && !users().length) {
    const entries = accounts.map(([name]) => passwords[emailFor(name)]);
    check(
      new Set(entries).size === accounts.length &&
        entries.every(
          (p) =>
            typeof p === 'string' &&
            p.length >= 14 &&
            Buffer.byteLength(p) <= 72,
        ),
      'Set QUALIS_PASSWORDS to a JSON map of all nine demo emails to unique passwords of 14 or more characters, up to 72 bytes.',
    );
  }
  if (!fs.existsSync(path.join(repoDir, '.git', 'refs', 'heads', 'main'))) {
    check(!allDocs().length, 'Document library is missing.');
    await engine.createLibrary({
      storagePath: base,
      companyId: 'library',
      templatePath: 'templates/pharma',
      companyName: company.name,
      author: { name: 'Demo setup', email: 'demo@nova.test' },
    });
  }
  for (const [name, role, password] of accounts)
    if (!q.getPlatformUserByEmail(emailFor(name))) {
      q.createPlatformUser(
        emailFor(name),
        name,
        company.id,
        role,
        bcrypt.hashSync(demo ? password : passwords[emailFor(name)], 11),
      );
      audit(
        { email: 'demo@nova.test', name: 'Demo setup' },
        'Account created',
        undefined,
        name + ' • ' + role,
      );
    }
  if (db.pragma('user_version', { simple: true }) === 1) return;
  const us = accounts.map(([name, role]) => ({
    name,
    role,
    email: emailFor(name),
  }));
  const start = Date.now();
  for (const [i, line] of titles.entries()) {
    const [type, ...rest] = line.split(' ');
    const id = type + '-' + (1048 - i);
    if (allDocs().some((d) => d.id === id)) continue;
    const owner = us[[0, 5, 0, 6, 5, 6, 0, 5][i % 8]];
    const department =
      departments[[0, 1, 2, 2, 0, 4, 3, 0, 2, 1, 3, 4][i % 12]];
    const d: RecordDoc = {
      id,
      title: rest.join(' '),
      owner: owner.email,
      department,
      updated: '',
      versions: [],
    };
    const status = [1, 0, 2, 0, 3, 1, 2, 0, 0, 0, 1, 0][i % 12];
    const versions = [3, 2, 1, 4, 2, 1, 1, 3][i % 8];
    const offset =
      [3, 18, 46, 95, 181, 298, 875, 1220][i] ??
      (i - 5) * 960 + Math.sin(i) * 320;
    for (let n = 1; n <= versions; n++) {
      const time = start - offset * 60000 - (versions - n) * 864000000;
      const date = (back: number) =>
        new Date(time - back * 60000).toISOString();
      const stage = n === versions ? status : 0;
      const reason = [
        '',
        'Initial draft',
        'Updated discrepancy reporting',
        'Added batch traceability',
        'Periodic document review',
      ][n];
      const b = await word(d.title, id, department, n);
      await revise(d, owner, reason, b, date(stage === 2 ? 0 : 810));
      if (stage !== 2) {
        submit(d, owner, [us[1].email, us[2].email], us[3].email, date(600));
        sign(
          d,
          us[2],
          'review',
          'Content checked against the quality manual.',
          date(stage === 1 ? 0 : 320),
        );
        if (stage !== 1) {
          sign(
            d,
            us[1],
            'review',
            'Reviewed for operational accuracy.',
            date(stage === 3 ? 0 : 120),
          );
          if (stage === 0)
            sign(
              d,
              us[3],
              'approve',
              'Approved for use in the demo facility.',
              date(0),
            );
        }
      }
    }
    if ([0, 3, 7, 11].includes(i))
      db.prepare('INSERT OR IGNORE INTO favorites VALUES(?,?)').run(
        us[0].email,
        id,
      );
  }
  db.pragma('user_version = 1');
}
