import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { applicationWindow, windowState } from '@/lib/config';
import { OPPORTUNITIES, SHORT_LEVEL, oppLabel } from '@/lib/form/rules';
import { dayKey, formatDate, formatDateTime } from '@/lib/format';
import { PLACES, STATUSES, STATUS_INFO } from '@/lib/status';
import { store } from '@/lib/store';

export const metadata: Metadata = { title: 'Overview' };

const DAY = 864e5;
/* Read outside the component: the page is rendered fresh on every request. */
const now = () => Date.now();

function windowLabel() {
  const state = windowState();
  const w = applicationWindow();
  const fmt = (t: number) => formatDateTime(new Date(t).toISOString());
  if (state === 'upcoming') return { state, text: `Applications open ${fmt(w.opensAt)}` };
  if (state === 'closed') return { state, text: `Applications closed ${fmt(w.closesAt)}` };
  const days = Math.max(1, Math.ceil((w.closesAt - Date.now()) / DAY));
  return { state, text: `Applications open · ${days} ${days === 1 ? 'day' : 'days'} left` };
}

export default async function Overview() {
  await requireAdmin();
  const all = await store().allSummaries();
  const total = all.length;
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, all.filter((a) => a.status === s).length])) as Record<(typeof STATUSES)[number], number>;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const win = windowLabel();

  /* per category: chose it at all, chose it first, awarded */
  const cats = OPPORTUNITIES.map((o) => ({
    value: o.value,
    label: o.label,
    chose: all.filter((a) => a.opportunities.includes(o.value)).length,
    first: all.filter((a) => a.opportunities[0] === o.value).length,
    awarded: all.filter((a) => a.status === 'awarded' && a.awardedCategory === o.value).length,
    places: PLACES[o.value] || 0,
  }));
  const maxChose = Math.max(1, ...cats.map((c) => c.chose));

  const levels = Object.entries(SHORT_LEVEL).map(([value, label]) => ({ value, label, n: all.filter((a) => a.level === value).length }));

  /* applications per day, from the opening day (or the first application) to today, last 14 days at most */
  const w = applicationWindow();
  const start = Math.max(Math.min(w.opensAt, ...all.map((a) => Date.parse(a.createdAt))), now() - 13 * DAY);
  const end = Math.min(now(), Math.max(w.closesAt, start));
  const days: { key: string; label: string; n: number }[] = [];
  for (let t = start; dayKey(t) <= dayKey(end) && days.length < 14; t += DAY) {
    const key = dayKey(t);
    days.push({ key, label: formatDate(new Date(t).toISOString()), n: all.filter((a) => dayKey(a.createdAt) === key).length });
  }
  const maxDay = Math.max(1, ...days.map((d) => d.n));
  const latest = [...all].reverse().slice(0, 6);

  return (
    <>
      <div className="ad-head">
        <div>
          <h1>Overview</h1>
          <p>The Hope Nation Church Scholarship 2026/2027</p>
        </div>
        <div className="ad-head__actions">
          <span className="ov-window" data-state={win.state}>{win.text}</span>
          <a className="btn btn--dark" href="/administrator/export">Export to Excel</a>
        </div>
      </div>

      <section className="ov-stats" aria-label="Applications by status">
        <Link href="/administrator/applicants" className="ad-card ov-stat ov-stat--total">
          <span className="ov-stat__label">Total applications</span>
          <span className="ov-stat__value">{total}</span>
          <span className="ov-stat__sub">{byStatus.new} not looked at yet</span>
        </Link>
        {STATUSES.map((s) => (
          <Link key={s} href={`/administrator/applicants?status=${s}`} className="ad-card ov-stat">
            <span className="ov-stat__label"><i className={`dot c-${s}`} aria-hidden="true" />{STATUS_INFO[s].label}</span>
            <span className="ov-stat__value">{byStatus[s]}</span>
            <span className="ov-stat__sub">{pct(byStatus[s])}% of applications</span>
          </Link>
        ))}
      </section>

      <div className="ov-grid">
        <section className="ad-card ov-span-12" aria-labelledby="pipe-h">
          <div className="ad-card__head"><h2 id="pipe-h">Where applications are</h2></div>
          <div className="ad-card__body">
            {total ? (
              <>
                <div className="ov-pipe" role="img" aria-label={STATUSES.map((s) => `${STATUS_INFO[s].label}: ${byStatus[s]}`).join(', ')}>
                  {STATUSES.map((s) => byStatus[s] ? <span key={s} className={`c-${s}`} style={{ width: `${(byStatus[s] / total) * 100}%` }} /> : null)}
                </div>
                <div className="ov-legend">
                  {STATUSES.map((s) => <span key={s}><i className={`c-${s}`} />{STATUS_INFO[s].label} · {byStatus[s]}</span>)}
                </div>
              </>
            ) : <p className="ov-empty">No applications yet.</p>}
          </div>
        </section>

        <section className="ad-card ov-span-7" aria-labelledby="cat-h">
          <div className="ad-card__head"><h2 id="cat-h">Categories</h2><span className="ad-eyebrow">Applicants can choose more than one</span></div>
          <div className="ad-card__body ov-cat">
            {cats.map((c) => (
              <div className="ov-cat__row" key={c.value}>
                <div className="ov-cat__top">
                  <Link className="ov-cat__name" href={`/administrator/applicants?category=${c.value}`}>{c.label}</Link>
                  <span className="ov-cat__num">{c.chose}</span>
                </div>
                <div className="ov-cat__bar"><span style={{ width: `${(c.chose / maxChose) * 100}%` }} /></div>
                <div className="ov-cat__meta">
                  <span><strong>{c.first}</strong> as first choice</span>
                  <span><strong>{c.awarded}</strong> of {c.places} places awarded</span>
                  {c.places > 0 && c.chose > 0 && <span><strong>{(c.chose / c.places).toFixed(1)}</strong> applicants per place</span>}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="ad-card ov-span-5" aria-labelledby="lvl-h">
          <div className="ad-card__head"><h2 id="lvl-h">By level</h2></div>
          <div className="ad-card__body ov-levels">
            {levels.map((l) => (
              <div key={l.value}><span>{l.label}</span><strong>{l.n}</strong></div>
            ))}
          </div>
        </section>

        <section className="ad-card ov-span-7" aria-labelledby="day-h">
          <div className="ad-card__head"><h2 id="day-h">Applications per day</h2></div>
          <div className="ad-card__body">
            {total ? (
              <div className="ov-bars">
                {days.map((d) => (
                  <div className="ov-bars__col" key={d.key} title={`${d.label}: ${d.n}`}>
                    <span className="ov-bars__n">{d.n || ''}</span>
                    <span className="ov-bars__bar" style={{ height: `${(d.n / maxDay) * 100}%` }} />
                    <span className="ov-bars__d">{d.label}</span>
                  </div>
                ))}
              </div>
            ) : <p className="ov-empty">The chart starts with the first application.</p>}
          </div>
        </section>

        <section className="ad-card ov-span-5" aria-labelledby="new-h">
          <div className="ad-card__head"><h2 id="new-h">Latest applications</h2><Link className="ad-card__link" href="/administrator/applicants">See all</Link></div>
          {latest.length ? (
            <table className="ap-table">
              <tbody>
                {latest.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link className="ap-name" href={`/administrator/applicants/${a.ref}`}>{a.fullName || a.ref}</Link>
                      <span className="ap-sub">{a.ref} · {a.opportunities.map(oppLabel).join(', ')}</span>
                    </td>
                    <td style={{ textAlign: 'right' }}><span className={`badge badge--${a.status}`}>{STATUS_INFO[a.status].short}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="ov-empty">No applications yet.</p>}
        </section>
      </div>
    </>
  );
}
