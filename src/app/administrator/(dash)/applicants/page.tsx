import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { OPPORTUNITIES, SHORT_LEVEL, oppLabel } from '@/lib/form/rules';
import { redirect } from 'next/navigation';
import { listHref as href, PAGE_SIZE, pageNumbers, parseListQuery } from '@/lib/list-query';
import { formatDateTime } from '@/lib/format';
import { STATUSES, STATUS_INFO } from '@/lib/status';
import { store } from '@/lib/store';

export const metadata: Metadata = { title: 'Applicants' };

type SP = Record<string, string | string[] | undefined>;

export default async function ApplicantsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const q = parseListQuery(await searchParams);
  const s = store();
  /* the list, and a count for each status tab (the tabs follow the search and the other filters) */
  const tabs = ['', ...STATUSES] as const;
  const [{ rows, total }, counts, everything] = await Promise.all([
    s.listApplications(q),
    Promise.all(tabs.map((st) => s.listApplications({ ...q, status: st, page: 1, pageSize: 1 }).then((r) => r.total))),
    s.listApplications({ page: 1, pageSize: 1 }).then((r) => r.total),
  ]);
  const count = (st: string) => counts[tabs.indexOf(st as (typeof tabs)[number])];

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  /* a page past the end (an old link, or the list got shorter): go to the last page */
  if (q.page! > pages) redirect(`/administrator/applicants${href(q, { page: pages })}`);
  const from = total ? (q.page! - 1) * PAGE_SIZE + 1 : 0;
  const to = Math.min(total, q.page! * PAGE_SIZE);
  const filters = href(q);
  const exportHref = `/administrator/export${filters === '?' ? '' : filters}`;
  const filtered = !!(q.q || q.status || q.category || q.level);

  return (
    <>
      <div className="ad-head">
        <div>
          <h1>Applicants</h1>
          <p>{everything} {everything === 1 ? 'application' : 'applications'} in total{filtered ? ` · ${total} shown` : ''}</p>
        </div>
        <div className="ad-head__actions">
          <a className="btn btn--dark" href={exportHref}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            {filtered ? `Export these ${total} to Excel` : 'Export all to Excel'}
          </a>
        </div>
      </div>

      <nav className="ap-tabs" aria-label="Filter by status">
        <Link href={href(q, { status: '' })} aria-current={!q.status ? 'page' : undefined}>All <em>{count('')}</em></Link>
        {STATUSES.map((st) => (
          <Link key={st} href={href(q, { status: st })} aria-current={q.status === st ? 'page' : undefined}>{STATUS_INFO[st].label} <em>{count(st)}</em></Link>
        ))}
      </nav>

      <form className="ad-card ap-filters" role="search" action="/administrator/applicants">
        {q.status && <input type="hidden" name="status" value={q.status} />}
        <div className="search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <label htmlFor="q" className="sr-only">Search applicants</label>
          <input id="q" name="q" type="search" className="field-input" placeholder="Search name, email, phone, reference, matric or JAMB number" defaultValue={q.q} />
        </div>
        <label className="sr-only" htmlFor="category">Category</label>
        <select id="category" name="category" className="field-select" defaultValue={q.category}>
          <option value="">All categories</option>
          {OPPORTUNITIES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <label className="sr-only" htmlFor="level">Level</label>
        <select id="level" name="level" className="field-select" defaultValue={q.level}>
          <option value="">All levels</option>
          {Object.entries(SHORT_LEVEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <label className="sr-only" htmlFor="sort">Sort</label>
        <select id="sort" name="sort" className="field-select" defaultValue={q.sort}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="name">Name A–Z</option>
        </select>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn--primary" type="submit">Search</button>
          {filtered && <Link className="btn btn--ghost" href="/administrator/applicants">Clear</Link>}
        </div>
      </form>

      <section className="ad-card" aria-label="Applicants">
        {rows.length ? (
          <>
            <table className="ap-table">
              <thead>
                <tr><th>Applicant</th><th>Reference</th><th>Phone</th><th>Level</th><th>Applied for</th><th>Status</th><th>Submitted</th></tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link className="ap-name" href={`/administrator/applicants/${a.ref}`}>{a.fullName || 'No name'}</Link>
                      <span className="ap-sub">{a.email}</span>
                    </td>
                    <td><span className="ap-ref">{a.ref}</span></td>
                    <td>{a.phone}</td>
                    <td>{SHORT_LEVEL[a.level] || a.level}</td>
                    <td>
                      <span className="chips">
                        {a.opportunities.map((o, i) => (
                          <span key={o} className={`chip${i === 0 ? ' chip--first' : ''}`}>{a.opportunities.length > 1 && <b>{i + 1}</b>}{oppLabel(o)}</span>
                        ))}
                      </span>
                    </td>
                    <td><span className={`badge badge--${a.status}`}>{STATUS_INFO[a.status].short}</span></td>
                    <td><span className="ap-date">{formatDateTime(a.createdAt)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="ap-cards">
              {rows.map((a) => (
                <Link key={a.id} className="ap-card" href={`/administrator/applicants/${a.ref}`}>
                  <span className="ap-card__top">
                    <span><span className="ap-name">{a.fullName || 'No name'}</span><span className="ap-sub">{a.ref} · {SHORT_LEVEL[a.level] || a.level}</span></span>
                    <span className={`badge badge--${a.status}`}>{STATUS_INFO[a.status].short}</span>
                  </span>
                  <span className="chips">
                    {a.opportunities.map((o, i) => <span key={o} className={`chip${i === 0 ? ' chip--first' : ''}`}>{a.opportunities.length > 1 && <b>{i + 1}</b>}{oppLabel(o)}</span>)}
                  </span>
                  <span className="ap-date">{formatDateTime(a.createdAt)}</span>
                </Link>
              ))}
            </div>

            <div className="pager">
              <span>Showing {from}–{to} of {total}</span>
              {pages > 1 && (
                <nav className="pager__btns" aria-label="Pages">
                  {q.page! > 1 && <Link className="btn btn--outline btn--sm" href={href(q, { page: q.page! - 1 })}>Previous</Link>}
                  {pageNumbers(q.page!, pages).map((p, i) => p === null
                    ? <span key={`gap${i}`} className="pager__gap" aria-hidden="true">…</span>
                    : <Link key={p} className={`btn btn--sm pager__num ${p === q.page ? 'btn--dark' : 'btn--outline'}`} href={href(q, { page: p })} aria-current={p === q.page ? 'page' : undefined} aria-label={`Page ${p}`}>{p}</Link>)}
                  {q.page! < pages && <Link className="btn btn--outline btn--sm" href={href(q, { page: q.page! + 1 })}>Next</Link>}
                </nav>
              )}
            </div>
          </>
        ) : (
          <div className="ap-empty">
            <h2>{filtered ? 'No applicants match' : 'No applications yet'}</h2>
            <p>{filtered ? 'Try a different search or clear the filters.' : 'Applications will appear here as soon as they are submitted.'}</p>
          </div>
        )}
      </section>
    </>
  );
}
