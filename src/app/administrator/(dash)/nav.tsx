'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/administrator', label: 'Overview', match: (p: string) => p === '/administrator' },
  { href: '/administrator/applicants', label: 'Applicants', match: (p: string) => p.startsWith('/administrator/applicants') },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav className="ad-nav" aria-label="Admin">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.match(path) ? 'page' : undefined}>{l.label}</Link>
      ))}
    </nav>
  );
}
