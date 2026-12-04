'use client';

import { useActionState, useEffect, useRef } from 'react';
import { addNote, type ActionState } from '../../../actions';

export function NoteForm({ appRef }: { appRef: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addNote, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) form.current?.reset(); }, [state]);
  return (
    <form ref={form} action={action} className="dt-note">
      <input type="hidden" name="ref" value={appRef} />
      <label className="ad-eyebrow" htmlFor="note">Add a note for the panel</label>
      <textarea id="note" name="note" maxLength={4000} placeholder="For example: called the guardian, confirmed the fees invoice." />
      {state.error && <p className="dt-flash dt-flash--error" role="alert">{state.error}</p>}
      <button type="submit" className="btn btn--dark btn--sm" disabled={pending}>{pending ? 'Adding…' : 'Add note'}</button>
    </form>
  );
}
