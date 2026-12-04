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
  signout: <path d="M8 3H4.5A1.5 1.5 0 0 0 3 4.5v11A1.5 1.5 0 0 0 4.5 17H8M13 6l4 4-4 4M17 10H8" />,
  chevron: <path d="M8 5l5 5-5 5" />,
};
export const Icon = ({ d, className = 'rl-ico' }: { d: keyof typeof I; className?: string }) => (
  <svg className={className} viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{I[d]}</svg>
);

/* The rail's main links. Applicants opens out into the five stages, each with its count. */
export function AdminNav({ counts }: { counts: Record<string, number> }) {
  const path = usePathname();
  const status = useSearchParams().get('status') || '';
  const inApplicants = path.startsWith('/administrator/applicants');
  const onList = path === '/administrator/applicants';
  const [open, setOpen] = useState(true);
  const cur = (yes: boolean) => (yes ? 'page' : undefined);

  return (
    <nav className="rl-nav" aria-label="Admin">
      <Link className="rl-item" href="/administrator" aria-current={cur(path === '/administrator')}>
        <Icon d="overview" /><span>Overview</span><Icon d="chevron" className="rl-chev" />
      </Link>

      <div className="rl-branch" data-open={open || undefined}>
        <div className="rl-item rl-item--split" data-current={inApplicants || undefined}>
          <Link href="/administrator/applicants" aria-current={cur((onList && !status) || (inApplicants && !onList))}>
            <Icon d="people" /><span>Applicants</span><em>{counts.all}</em>
          </Link>
          <button type="button" aria-expanded={open} aria-controls="rl-stages" onClick={() => setOpen((o) => !o)}>
            <span className="sr-only">{open ? 'Hide the stages' : 'Show the stages'}</span>
            <Icon d="chevron" className="rl-chev" />
          </button>
        </div>
        <div className="rl-sub" id="rl-stages">
          <div>
            {STATUSES.map((s) => (
              <Link key={s} className="rl-item rl-item--sub" href={`/administrator/applicants?status=${s}`} aria-current={cur(onList && status === s)}>
                <i className={`dot c-${s}`} aria-hidden="true" /><span>{STATUS_INFO[s].label}</span><em>{counts[s]}</em>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <a className="rl-item" href="/administrator/export">
        <Icon d="excel" /><span>Export to Excel</span><Icon d="chevron" className="rl-chev" />
      </a>
    </nav>
  );
}

/* The rail and the page. On phones and tablets the rail is a drawer behind a menu button. */
export function AdminShell({ nav, foot, children }: { nav: React.ReactNode; foot: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const brand = (
    <Link href="/administrator" className="rl-brand">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assets/Frame-46-1.png" alt="The Hope Nation Church" />
      <span>Scholarship admin</span>
    </Link>
  );

  return (
    <div className="rl-shell" data-open={open || undefined}>
      <header className="rl-bar">
        {brand}
        <button type="button" className="rl-menu" aria-expanded={open} aria-controls="admin-rail" onClick={() => setOpen((o) => !o)}>
          <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
          <svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
          </svg>
        </button>
      </header>

      {/* following a link closes the drawer */}
      <aside className="rl" id="admin-rail" onClick={(e) => (e.target as HTMLElement).closest('a') && setOpen(false)}>
        <div className="rl__top">{brand}</div>
        <div className="rl__scroll">{nav}</div>
        <div className="rl__foot">{foot}</div>
      </aside>
      <div className="rl-scrim" onClick={() => setOpen(false)} aria-hidden="true" />

      <main className="ad-main">{children}</main>
    </div>
  );
}
