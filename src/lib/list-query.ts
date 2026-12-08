import { OPPORTUNITIES, SHORT_LEVEL } from '@/lib/form/rules';
import { isStatus } from '@/lib/status';
import type { ListQuery } from '@/lib/store/types';

/* The applicants list's filters, read from the address bar (shared by the list and the export). */
type SP = Record<string, string | string[] | undefined> | URLSearchParams;
export const PAGE_SIZE = 15;

/* The page numbers to show in the pager: the first, the last, and two either side of the current one; null marks a gap. */
export function pageNumbers(current: number, pages: number): (number | null)[] {
  const out: (number | null)[] = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - current) <= 2) out.push(p);
    else if (out[out.length - 1] !== null) out.push(null);
  }
  return out;
}

export function parseListQuery(sp: SP): ListQuery {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    return (Array.isArray(v) ? v[0] : v) || '';
  };
  const status = get('status'), category = get('category'), level = get('level'), sort = get('sort');
  return {
    q: get('q').trim().slice(0, 80),
    status: isStatus(status) ? status : '',
    category: OPPORTUNITIES.some((o) => o.value === category) ? category : '',
    level: level in SHORT_LEVEL ? level : '',
    sort: sort === 'oldest' || sort === 'name' ? sort : 'newest',
    page: Math.max(1, parseInt(get('page'), 10) || 1),
    pageSize: PAGE_SIZE,
  };
}

export function listHref(q: ListQuery, change: Partial<ListQuery> = {}) {
  const next = { ...q, page: 1, ...change };
  const p = new URLSearchParams();
  if (next.q) p.set('q', next.q);
  if (next.status) p.set('status', next.status);
  if (next.category) p.set('category', next.category);
  if (next.level) p.set('level', next.level);
  if (next.sort && next.sort !== 'newest') p.set('sort', next.sort);
  if (next.page && next.page > 1) p.set('page', String(next.page));
  const s = p.toString();
  return `?${s}`;  /* '?' alone still clears the current filters */
}
