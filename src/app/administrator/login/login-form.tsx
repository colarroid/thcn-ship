'use client';

import { useActionState } from 'react';
import { login, type LoginState } from '../actions';

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="lg__box" noValidate>
      <p className="ad-eyebrow">The Hope Nation Church</p>
      <h1>Sign in to the scholarship admin</h1>
      <p>For the scholarship panel only.</p>
      {state.error && <p className="lg__error" role="alert">{state.error}</p>}
      <input type="hidden" name="next" value={next} />
      <div className="lg__field">
        <label htmlFor="email">Email address</label>
        <input id="email" name="email" type="email" autoComplete="username" required className="field-input" defaultValue={state.email} autoFocus />
      </div>
      <div className="lg__field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="field-input" />
      </div>
      <button type="submit" className="btn btn--primary" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
      <p className="lg__note">Forgotten your password? Ask the person who manages the admin accounts to reset it.</p>
    </form>
  );
}
