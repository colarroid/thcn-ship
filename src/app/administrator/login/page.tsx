import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/auth';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await currentAdmin()) redirect('/administrator');
  const { next } = await searchParams;
  return (
    <div className="lg">
      <div className="lg__art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/Frame-46-1.png" alt="The Hope Nation Church" />
        <div>
          <h2 className="lg__title">Scholarship<br /><span>2026/2027</span></h2>
          <p>The panel’s workspace for reviewing applications: see who has applied, read each application and its documents, and record decisions.</p>
        </div>
      </div>
      <div className="lg__form">
        <LoginForm next={typeof next === 'string' ? next : ''} />
      </div>
    </div>
  );
}
