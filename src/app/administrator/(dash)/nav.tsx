'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { STATUSES, STATUS_INFO } from '@/lib/status';

const I = {
  overview: <path d="M3 3h6v8H3zM11 3h6v5h-6zM11 10h6v7h-6zM3 13h6v4H3z" />,
  people: <path d="M7.5 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 17c0-3 2.5-5 5.5-5s5.5 2 5.5 5M13 3.3a3 3 0 0 1 0 5.4M15 12.3c1.8.6 3 2.3 3 4.7" />,
  excel: <path d="M5 2h7l4 4v12H5zM12 2v4h4M8 10l4 5M12 10l-4 5" />,
  site: <path d="M11 3h6v6M17 3l-8 8M15 12v5H3V5h5" />,
};
const Icon = ({ d }: { d: React.ReactNode }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);

/* The links, grouped: the dashboard, the applicants by where they are in the process, and tools. */
export function AdminNav({ counts }: { counts: Record<string, number> }) {
  const path = usePathname();
  const status = useSearchParams().get('status') || '';
  const onList = path === '/administrator/applicants';
  const cur = (yes: boolean) => (yes ? 'page' : undefined);

  return (
    <nav className="sb-nav" aria-label="Admin">
      <div className="sb-group">
        <Link href="/administrator" aria-current={cur(path === '/administrator')}><Icon d={I.overview} />Overview</Link>
      </div>

      <div className="sb-group">
        <p className="sb-group__title">Applicants</p>
        <Link href="/administrator/applicants" aria-current={cur((onList && !status) || path.startsWith('/administrator/applicants/'))}>
          <Icon d={I.people} />All applicants<em>{counts.all}</em>
        </Link>
        <div className="sb-sub">
          {STATUSES.map((s) => (
            <Link key={s} href={`/administrator/applicants?status=${s}`} aria-current={cur(onList && status === s)}>
              <i className={`dot c-${s}`} aria-hidden="true" />{STATUS_INFO[s].label}<em>{counts[s]}</em>
            </Link>
          ))}
        </div>
      </div>

      <div className="sb-group">
        <p className="sb-group__title">Tools</p>
        <a href="/administrator/export"><Icon d={I.excel} />Export to Excel</a>
        <a href="/" target="_blank" rel="noopener"><Icon d={I.site} />View the site</a>
      </div>
    </nav>
  );
}

/* The sidebar and page. On phones the sidebar is a drawer behind a menu button. */
export function AdminShell({ nav, account, children }: { nav: React.ReactNode; account: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const brand = (
    <Link href="/administrator" className="sb-brand">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assets/Frame-46-1.png" alt="The Hope Nation Church" />
      <span>Scholarship admin</span>
    </Link>
  );

  return (
    <div className="sb-shell" data-open={open || undefined}>
      <header className="sb-bar">
        {brand}
        <button type="button" className="sb-menu" aria-expanded={open} aria-controls="admin-sidebar" onClick={() => setOpen((o) => !o)}>
          <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
          <svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
          </svg>
        </button>
      </header>

      {/* following a link closes the drawer */}
      <aside className="sb" id="admin-sidebar" onClick={(e) => (e.target as HTMLElement).closest('a') && setOpen(false)}>
        <div className="sb__top">{brand}</div>
        <div className="sb__scroll">{nav}</div>
        <div className="sb__foot">{account}</div>
      </aside>
      <div className="sb-scrim" onClick={() => setOpen(false)} aria-hidden="true" />

      <main className="ad-main">{children}</main>
    </div>
  );
}
