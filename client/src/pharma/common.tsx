import { useEffect, type ReactNode } from 'react';
import { X, Check, FileText } from 'lucide-react';
export type User = {
  name: string;
  email: string;
  role: string;
  password?: string;
};
export type Signature = User & {
  meaning: string;
  at: string;
  reason: string;
  hash: string;
};
export type Version = {
  n: number;
  status: string;
  at: string;
  change: string;
  reviewers: string[];
  approver: string;
  signatures: Signature[];
  hash: string;
  commit: string;
  submitted?: string;
  released?: string;
};
export type Doc = {
  id: string;
  title: string;
  department: string;
  owner: string;
  updated: string;
  versions: Version[];
};
export type State = {
  user: User;
  users: User[];
  docs: Doc[];
  favorites: string[];
  disabled: string[];
  types: Record<string, string>;
  departments: string[];
  demo: boolean;
};
export type Run = (task: () => Promise<void>) => void;
export type Open = (d: Doc, mode?: string) => void;
export const last = (d: Doc) => d.versions.at(-1)!;
export const full = (s: string) =>
  new Date(s).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
export const ago = (s: string) => {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(s)) / 60000));
  return m < 1
    ? 'Just now'
    : m < 60
      ? m + ' min ago'
      : m < 120
        ? '1 hour ago'
        : m < 1440
          ? Math.floor(m / 60) + ' hours ago'
          : m < 2880
            ? 'Yesterday'
            : new Date(s).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              });
};
export const pending = (d: Doc, u: User) => {
  const v = last(d);
  return (
    (['Draft', 'Changes requested'].includes(v.status) &&
      d.owner === u.email) ||
    (v.status === 'In review' &&
      v.reviewers.includes(u.email) &&
      !v.signatures.some((s) => s.email === u.email)) ||
    (v.status === 'Pending approval' && v.approver === u.email)
  );
};
export async function api(path: string, body?: unknown) {
  const r = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (r.status === 401 && path !== 'state')
    window.dispatchEvent(new Event('expired'));
  const json = await r.json();
  if (!r.ok) throw Error(json.error);
  return json;
}
export const maxMB = import.meta.env.VITE_QUALIS_HOSTED === '1' ? 3 : 5;
export async function encode(file: Blob) {
  if (!file || file.size > maxMB * 1024 * 1024)
    throw Error('Choose a Word document up to ' + maxMB + ' MB.');
  return new Promise<string>((ok, no) => {
    const reader = new FileReader();
    reader.onload = () => ok(String(reader.result).split(',')[1]);
    reader.onerror = no;
    reader.readAsDataURL(file);
  });
}
export const tones = [
  '#d6e5ff',
  '#fce3cd',
  '#ebddff',
  '#d0f1e7',
  '#ffe2ef',
  '#d9e8ff',
  '#efe2ff',
  '#fbe4cd',
  '#d0eef6',
];
export function Person({ u, small = false }: { u: User; small?: boolean }) {
  const i = [
    'Sarah',
    'James',
    'Emily',
    'David',
    'Olivia',
    'Michael',
    'Priya',
    'Anna',
    'Daniel',
  ].indexOf(u.name.split(' ')[0]);
  return (
    <span className={'person ' + (small ? 'small' : '')}>
      <span
        className="avatar"
        style={{
          background: tones[i],
          color: [
            '#235ac2',
            '#985221',
            '#7d49b8',
            '#13715e',
            '#943969',
            '#2c5eaa',
            '#7845ab',
            '#a04422',
            '#15788a',
          ][i],
        }}
      >
        {u.name
          .split(' ')
          .map((x) => x[0])
          .join('')}
      </span>
      <span>
        {u.name}
        {!small && (
          <small>{u.role === 'Author' ? 'Document Author' : u.role}</small>
        )}
      </span>
    </span>
  );
}
export function WordIcon() {
  return (
    <svg
      className="wordicon"
      width="32"
      height="36"
      viewBox="0 0 32 36"
      fill="none"
      aria-label="Word document"
    >
      <path
        d="M8 1.5h14l8 8V32a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V3.5a2 2 0 0 1 2-2Z"
        fill="#edf4ff"
        stroke="#93b7f7"
        strokeWidth="1.2"
      />
      <path d="M22 2v6a2 2 0 0 0 2 2h6" fill="#b8d3ff" stroke="#93b7f7" />
      <path
        d="M12 14H25M12 18H25M12 22H25M12 26H25"
        stroke="#6999ec"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <rect y="12" width="18" height="18" rx="2.5" fill="#2563d9" />
      <path
        d="m3.7 16.7 2.2 8.6h1.9L9 19.9l1.4 5.4h1.8l2.1-8.6h-1.9l-1.2 5.9-1.4-5.9H8.3l-1.5 5.9-1.1-5.9Z"
        fill="white"
      />
    </svg>
  );
}
export function Status({ value }: { value: string }) {
  return <span className={'status s' + value.split(' ')[0]}>{value}</span>;
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [close]);
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-label={title}
        className={'modal ' + (wide ? 'wide' : '')}
      >
        <div className="between">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <FileText size={32} />
      {text}
    </div>
  );
}
export function Tick({ on }: { on: boolean }) {
  return (
    <span className={'tick ' + (on ? 'done' : '')}>
      {on && <Check size={14} />}
    </span>
  );
}
