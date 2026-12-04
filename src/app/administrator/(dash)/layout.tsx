import { Suspense } from 'react';
import { requireAdmin } from '@/lib/auth';
import { STATUSES } from '@/lib/status';
import { store } from '@/lib/store';
import { logout } from '../actions';
import { AdminNav, AdminShell, Icon } from './nav';

/* The frame around every signed-in admin page: a navigation rail on the left (a drawer on
   phones). Pages check the session themselves too (requireAdmin), because a layout isn't
   re-run on every navigation. The counts refresh whenever a decision is saved (revalidatePath). */
export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const all = await store().allSummaries();
  const counts: Record<string, number> = { all: all.length };
  for (const s of STATUSES) counts[s] = all.filter((a) => a.status === s).length;

  return (
    <AdminShell
      nav={
        <Suspense fallback={null}>
          <AdminNav counts={counts} />
        </Suspense>
      }
      foot={
        <>
          <a className="rl-item" href="/" target="_blank" rel="noopener"><Icon d="site" /><span>View the site</span></a>
          <form action={logout}>
            <button className="rl-item" type="submit"><Icon d="signout" /><span>Sign out</span></button>
          </form>
          <div className="rl-user" title={admin.email}>
            <strong>{admin.name}</strong>
            <span>{admin.email}</span>
          </div>
        </>
      }
    >
      {children}
    </AdminShell>
  );
}
