import { useState, useRef, useEffect } from 'react';
import {
  Search,
  Upload,
  Plus,
  List,
  LayoutGrid,
  ChevronDown,
  SlidersHorizontal,
  ArrowUpDown,
  ArrowDown,
  ArrowUp,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  Star,
  Download,
  Files,
  CheckCircle2,
  Clock3,
  FilePenLine,
  Eye,
  GitCompareArrows,
  X,
  Workflow,
} from 'lucide-react';
import {
  last,
  ago,
  full,
  Status,
  WordIcon,
  Person,
  Empty,
  Tick,
  Modal,
  pending,
  type State,
  type Doc,
  type Open,
} from './common';

function MiniChart({ values, index }: { values: number[]; index: number }) {
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [
    (i * 104) / (values.length - 1),
    35 - (31 * v) / max,
  ]);
  let path = 'M' + pts[0].join(' ');
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i],
      prev = pts[i - 1],
      a = pts[i - 2] || prev,
      b = pts[i + 1] || pts[i];
    path +=
      ' C' +
      (prev[0] + 3) +
      ' ' +
      (prev[1] + (y - a[1]) / 6) +
      ' ' +
      (x - 3) +
      ' ' +
      (y - (b[1] - prev[1]) / 6) +
      ' ' +
      x +
      ' ' +
      y;
  }
  const id = 'fade' + index;
  return (
    <svg
      className="spark"
      viewBox="-2 -2 108 49"
      aria-label="Revision activity over the last 14 days"
      role="img"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + ' V46 H0Z'} fill={'url(#' + id + ')'} />
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}
const statuses = [
  'Effective',
  'In review',
  'Draft',
  'Pending approval',
  'Changes requested',
  'Archived',
];
const category = (status: string) =>
  status === 'Pending approval'
    ? 'In review'
    : status === 'Changes requested'
      ? 'Draft'
      : status;
export default function Library({
  s,
  page,
  open,
  create,
  fav,
  go,
}: {
  s: State;
  page: string;
  open: Open;
  create: (a: string) => void;
  fav: (d: Doc) => void;
  go: (p: string) => void;
}) {
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState(''),
    [type, setType] = useState(''),
    [department, setDepartment] = useState(''),
    [owner, setOwner] = useState(''),
    [card, setCard] = useState(''),
    [menu, setMenu] = useState(''),
    [grid, setGrid] = useState(false),
    [checked, select] = useState<string[]>([]),
    [sort, setSort] = useState('updated'),
    [desc, setDesc] = useState(true),
    [num, setNum] = useState(1);
  const input = useRef<HTMLInputElement>(null);
  const isMain = page === 'Documents';
  const mine = page === 'My tasks',
    flow = page === 'Workflows',
    departmentPage = s.departments.includes(page);
  const person = (d: Doc) => s.users.find((u) => u.email === d.owner)!;
  const list = s.docs.filter(
    (d) =>
      isMain ||
      d.department === page ||
      (page === 'Favorites' && s.favorites.includes(d.id)) ||
      (mine && pending(d, s.user)) ||
      (flow &&
        ['In review', 'Pending approval', 'Changes requested'].includes(
          last(d).status,
        )),
  );
  const key = (d: Doc) =>
    sort === 'title'
      ? d.title
      : sort === 'owner'
        ? person(d).name
        : sort === 'status'
          ? last(d).status
          : d.updated;
  const results = list
    .filter(
      (d) =>
        (!filter || last(d).status === filter) &&
        (!card || card === category(last(d).status)) &&
        (!type || d.id.startsWith(type + '-')) &&
        (!department || department === d.department) &&
        (!owner || d.owner === owner) &&
        [d.title, d.id, person(d).name, d.department]
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => key(a).localeCompare(key(b)) * (desc ? -1 : 1));
  const pages = Math.max(1, Math.ceil(results.length / 10)),
    p = Math.min(num, pages),
    slice = results.slice(10 * p - 10, 10 * p);
  const reset = () => {
    setFilter('');
    setType('');
    setOwner('');
    setCard('');
    setDepartment('');
    setSearch('');
    setNum(1);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu('');
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    const close = () => setMenu('');
    document.addEventListener('keydown', key);
    window.addEventListener('click', close);
    return () => {
      document.removeEventListener('keydown', key);
      window.removeEventListener('click', close);
    };
  }, []);
  function head(label: string, id: string) {
    const Icon = sort !== id ? ArrowUpDown : desc ? ArrowDown : ArrowUp;
    return (
      <button
        onClick={() => {
          setSort(id);
          setDesc(id === sort ? !desc : false);
        }}
      >
        {label}
        <Icon size={14} />
      </button>
    );
  }
  const chart = (i: number) => {
    const a = Array(14).fill(0);
    for (const d of list)
      for (const v of d.versions) {
        const t = [
          d.versions[0] === v ? v.at : null,
          v.released,
          v.submitted,
          v.at,
        ][i];
        if (t) {
          const day = 13 - Math.floor((Date.now() - Date.parse(t)) / 86400000);
          if (day >= 0 && day < 14) a[day]++;
        }
      }
    return a.map(
      (val, i) => val + (a[i - 1] || 0) * 0.58 + (a[i - 2] || 0) * 0.25,
    );
  };
  const pick = (id: string) =>
    select(
      checked.includes(id) ? checked.filter((x) => x !== id) : [...checked, id],
    );
  const toggle = (id: string) => setMenu(menu === id ? '' : id);
  const author = s.user.role === 'Author';
  const [filters, setFilters] = useState(false);
  const allChecked =
    slice.length > 0 && slice.every((d) => checked.includes(d.id));
  const rows = slice.map((d, i) => {
    const v = last(d),
      marked = s.favorites.includes(d.id);
    return (
      <div
        className={
          'record columns ' + (checked.includes(d.id) ? 'selected' : '')
        }
        key={d.id}
        onClick={() => open(d, flow ? 'Workflow' : 'Overview')}
      >
        <button
          aria-label={'Select ' + d.id}
          className="pick"
          onClick={(e) => {
            e.stopPropagation();
            pick(d.id);
          }}
        >
          <Tick on={checked.includes(d.id)} />
        </button>
        <button className="titlecell">
          <WordIcon />
          <span>
            <b>{d.title}</b>
            <small>{d.id}</small>
          </span>
        </button>
        <div>
          <Status value={v.status} />
        </div>
        <span className="ver">v{v.n}.0</span>
        <span className="dept">{d.department}</span>
        {flow ? (
          <span className="progress">
            {v.signatures.filter((x) => x.meaning === 'Review approved').length}{' '}
            of {v.reviewers.length} reviewed
          </span>
        ) : (
          <Person small u={person(d)} />
        )}
        <span className="updated" title={full(d.updated)}>
          {ago(d.updated)}
        </span>
        <div className="rowmenu" onClick={(e) => e.stopPropagation()}>
          <button
            aria-label={'Actions for ' + d.id}
            className="icon"
            onClick={() => toggle(d.id)}
          >
            <MoreHorizontal />
          </button>
          {menu === d.id && (
            <div
              className={'popup ' + (i >= 6 ? 'up' : '')}
              onClick={() => setMenu('')}
            >
              <button onClick={() => open(d)}>
                <Eye />
                View document
              </button>
              <button onClick={() => open(d, 'Workflow')}>
                <Workflow />
                Workflow
              </button>
              {v.n > 1 && (
                <button onClick={() => open(d, 'Compare')}>
                  <GitCompareArrows />
                  Compare versions
                </button>
              )}
              <button onClick={() => fav(d)}>
                <Star />
                {marked ? 'Remove favorite' : 'Add to favorites'}
              </button>
              <a href={'/api/docs/' + d.id + '/' + v.n + '/download'}>
                <Download />
                Download DOCX
              </a>
            </div>
          )}
        </div>
      </div>
    );
  });
  return (
    <>
      <div className="heading between">
        <div>
          <h1>{page}</h1>
          <p>
            {isMain
              ? 'Manage controlled documents and track their lifecycle.'
              : mine
                ? 'Drafts and decisions assigned to you.'
                : flow
                  ? 'Track parallel reviews and final approvals.'
                  : departmentPage
                    ? 'Controlled documents in this department.'
                    : 'Documents you’ve starred for quick access.'}
          </p>
        </div>
        {author && (isMain || departmentPage) && (
          <div className="flex">
            <button className="btn" onClick={() => create('Upload document')}>
              <Upload />
              Upload
            </button>
            <button
              className="btn primary"
              onClick={() => create('New document')}
            >
              <Plus />
              New document
            </button>
          </div>
        )}
      </div>
      {isMain && (
        <div className="stats">
          {['Total documents', 'Effective', 'In review', 'Drafts'].map(
            (label, i) => {
              const Icon = [Files, CheckCircle2, Clock3, FilePenLine][i],
                value = ['', 'Effective', 'In review', 'Draft'][i];
              return (
                <button
                  className={
                    'stat c' + i + (card && card === value ? ' active' : '')
                  }
                  key={label}
                  onClick={() => {
                    reset();
                    setCard(card === value ? '' : value);
                  }}
                  title={
                    [
                      'New documents',
                      'Effective releases',
                      'Submissions including pending approval',
                      'Saved drafts including changes requested',
                    ][i] + ' • activity over 14 days'
                  }
                >
                  <span className="statLabel">
                    <span>
                      <Icon />
                    </span>
                    {label}
                  </span>
                  <strong>
                    {i
                      ? list.filter((d) => category(last(d).status) === value)
                          .length
                      : list.length}
                  </strong>
                  <MiniChart values={chart(i)} index={i} />
                </button>
              );
            },
          )}
        </div>
      )}
      <section className="panel">
        <div className="toolbar between">
          <div className="search">
            <Search />
            <input
              ref={input}
              placeholder="Search documents..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setNum(1);
              }}
            />
            {search ? (
              <button className="icon" onClick={() => setSearch('')}>
                <X />
              </button>
            ) : (
              <kbd>Ctrl K</kbd>
            )}
          </div>
          <div className="controls flex">
            <label className="dropdown">
              {filter || card || 'All statuses'}
              <ChevronDown />
              <select
                aria-label="Status"
                value={filter}
                onChange={(e) => {
                  setCard('');
                  setFilter(e.target.value);
                  setNum(1);
                }}
              >
                <option value="">All statuses</option>
                {statuses.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="dropdown">
              {type || 'All types'}
              <ChevronDown />
              <select
                aria-label="Document type"
                value={type}
                onChange={(e) => {
                  setType(e.target.value);
                  setNum(1);
                }}
              >
                <option value="">All types</option>
                {Object.keys(s.types).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <button
              className={'btn ' + (department || owner ? 'highlight' : '')}
              onClick={() => setFilters(true)}
            >
              <SlidersHorizontal />
              Filters
            </button>
            <div className="views">
              <button
                title="List view"
                onClick={() => setGrid(false)}
                className={!grid ? 'on' : ''}
              >
                <List />
              </button>
              <button
                title="Grid view"
                onClick={() => setGrid(true)}
                className={grid ? 'on' : ''}
              >
                <LayoutGrid />
              </button>
            </div>
          </div>
        </div>
        {(checked.length > 0 ||
          filter ||
          card ||
          type ||
          department ||
          owner) && (
          <div className="chips flex">
            {checked.length > 0 && (
              <>
                <b>{checked.length} selected</b>
                <button
                  onClick={() => {
                    for (const d of s.docs.filter(
                      (d) =>
                        checked.includes(d.id) && !s.favorites.includes(d.id),
                    ))
                      fav(d);
                    select([]);
                  }}
                >
                  <Star />
                  Add to favorites
                </button>
                <button onClick={() => select([])}>Deselect</button>
              </>
            )}
            {[filter, card, type, department, owner]
              .filter(Boolean)
              .map((x) => (
                <span key={x}>{x}</span>
              ))}
            {(filter || card || type || department || owner) && (
              <button onClick={reset}>Clear filters</button>
            )}
          </div>
        )}
        {!grid && (
          <div className="thead columns">
            <button
              className="pick"
              aria-label="Select page"
              onClick={() => select(allChecked ? [] : slice.map((d) => d.id))}
            >
              <Tick on={allChecked} />
            </button>
            {head('Document name', 'title')}
            {head('Status', 'status')}
            <span>Version</span>
            <span className="dept">Department</span>
            {flow ? 'Review progress' : head('Owner', 'owner')}
            {head('Last updated', 'updated')}
            <span />
          </div>
        )}
        {slice.length ? (
          <div className={grid ? 'cards' : ''}>{rows}</div>
        ) : (
          <Empty text={'No matching ' + (mine ? 'tasks' : 'documents')} />
        )}
        <footer className="between">
          <span>
            {results.length
              ? 10 * p - 9 + '–' + (10 * p - 10 + slice.length)
              : 0}{' '}
            of {results.length} documents
          </span>
          <div className="flex">
            <button disabled={p === 1} onClick={() => setNum(p - 1)}>
              <ChevronLeft />
            </button>
            {Array.from({ length: pages }, (_, i) => (
              <button
                key={i}
                className={p === i + 1 ? 'on' : ''}
                onClick={() => setNum(i + 1)}
              >
                {i + 1}
              </button>
            ))}
            <button disabled={p === pages} onClick={() => setNum(p + 1)}>
              <ChevronRight />
            </button>
          </div>
        </footer>
      </section>
      {filters && (
        <Modal title="Filter documents" close={() => setFilters(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              setDepartment(String(data.get('department') || ''));
              setOwner(String(data.get('owner')));
              setFilters(false);
              setNum(1);
            }}
          >
            {!departmentPage && (
              <label>
                Department
                <select name="department" defaultValue={department}>
                  <option value="">All departments</option>
                  {s.departments.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Document owner
              <select name="owner" defaultValue={owner}>
                <option value="">All owners</option>
                {s.users
                  .filter((u) => u.role === 'Author')
                  .map((u) => (
                    <option key={u.email} value={u.email}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </label>
            <div className="between">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  reset();
                  setFilters(false);
                }}
              >
                Reset
              </button>
              <button className="btn primary">Apply filters</button>
            </div>
          </form>
        </Modal>
      )}
      {mine && !list.length && (
        <button className="btn" onClick={() => go('Documents')}>
          Browse documents
        </button>
      )}
    </>
  );
}
