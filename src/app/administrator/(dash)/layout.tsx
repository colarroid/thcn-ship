import { Suspense } from 'react';
import { requireAdmin } from '@/lib/auth';
import { STATUSES } from '@/lib/status';
import { store } from '@/lib/store';
import { logout } from '../actions';
import { AdminNav, AdminShell } from './nav';

/* The frame around every signed-in admin page: a sidebar on the left (a drawer on phones).
   Pages check the session themselves too (requireAdmin), because a layout isn't re-run
   on every navigation. The counts refresh whenever a decision is saved (revalidatePath). */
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
      account={
        <div className="sb-user">
          <span className="sb-user__avatar" aria-hidden="true">{(admin.name || admin.email).trim().charAt(0).toUpperCase()}</span>
          <div className="sb-user__name"><strong>{admin.name}</strong><span>{admin.email}</span></div>
          <form action={logout}><button className="sb-signout" type="submit" aria-label="Sign out" title="Sign out">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M8 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3M12 6l4 4-4 4M16 10H8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button></form>
        </div>
      }
    >
      {children}
    </AdminShell>
  );
}
