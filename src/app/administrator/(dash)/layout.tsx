import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { logout } from '../actions';
import { AdminNav } from './nav';

/* The frame around every signed-in admin page. Pages check the session themselves too
   (requireAdmin), because a layout isn't re-run on every navigation. */
export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <>
      <header className="ad-top">
        <div className="ad-top__in">
          <Link href="/administrator" className="ad-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/Frame-46-1.png" alt="The Hope Nation Church" />
            <span>Scholarship<br />admin</span>
          </Link>
          <AdminNav />
          <div className="ad-user">
            <a className="ad-site-link" href="/" target="_blank" rel="noopener">View site ↗</a>
            <div className="ad-user__name"><strong>{admin.name}</strong>{admin.email}</div>
            <form action={logout}><button className="ad-signout" type="submit">Sign out</button></form>
          </div>
        </div>
      </header>
      <main className="ad-main">{children}</main>
    </>
  );
}
