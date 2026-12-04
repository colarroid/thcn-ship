'use client';

import { useActionState, useState } from 'react';
import { changeStatus, type ActionState } from '../../../actions';
import { STATUS_INFO, type Status } from '@/lib/status';

type Opp = { value: string; label: string };
type Step = { to: Status; label: string; kind: 'primary' | 'success' | 'danger' | 'outline'; confirm?: 'award' | 'decline' | 'note' };

/* The next steps offered for each status. Every change is recorded in the activity list and can be undone. */
const NEXT: Record<Status, Step[]> = {
  new: [
    { to: 'in_review', label: 'Start review', kind: 'primary' },
    { to: 'shortlisted', label: 'Move to next phase', kind: 'outline', confirm: 'note' },
    { to: 'declined', label: 'Decline', kind: 'danger', confirm: 'decline' },
  ],
  in_review: [
    { to: 'shortlisted', label: 'Move to next phase', kind: 'primary', confirm: 'note' },
    { to: 'declined', label: 'Decline', kind: 'danger', confirm: 'decline' },
    { to: 'new', label: 'Mark as not reviewed', kind: 'outline' },
  ],
  shortlisted: [
    { to: 'awarded', label: 'Award', kind: 'success', confirm: 'award' },
    { to: 'declined', label: 'Decline', kind: 'danger', confirm: 'decline' },
    { to: 'in_review', label: 'Move back to review', kind: 'outline', confirm: 'note' },
  ],
  awarded: [
    { to: 'awarded', label: 'Change awarded category', kind: 'outline', confirm: 'award' },
    { to: 'shortlisted', label: 'Withdraw award', kind: 'danger', confirm: 'note' },
  ],
  declined: [
    { to: 'in_review', label: 'Reopen for review', kind: 'outline', confirm: 'note' },
  ],
};

const BTN: Record<Step['kind'], string> = { primary: 'btn btn--primary', success: 'btn btn--success', danger: 'btn btn--danger', outline: 'btn btn--outline' };

export function Decision({ appRef, status, opportunities, awardedCategory }: { appRef: string; status: Status; opportunities: Opp[]; awardedCategory: string | null }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(changeStatus, {});
  const [open, setOpen] = useState<Step | null>(null);
  const steps = NEXT[status];

  return (
    <section className="ad-card" aria-labelledby="decision-h">
      <div className="ad-card__head"><h2 id="decision-h">Decision</h2></div>
      <div className="ad-card__body">
        {state.ok && <p className="dt-flash" role="status">{state.ok}</p>}
        {state.error && <p className="dt-flash dt-flash--error" role="alert">{state.error}</p>}
        <div className="dt-decision__now">
          <span className="ad-eyebrow">Now</span>
          <span className={`badge badge--${status}`}>{STATUS_INFO[status].label}</span>
        </div>
        <p className="dt-decision__help">
          {STATUS_INFO[status].help}
          {status === 'awarded' && awardedCategory ? ` Category: ${opportunities.find((o) => o.value === awardedCategory)?.label || awardedCategory}.` : ''}
        </p>

        {!open && (
          <div className="dt-actions">
            {steps.map((s) => (
              s.confirm ? (
                <button key={s.label} type="button" className={BTN[s.kind]} onClick={() => setOpen(s)} disabled={pending}>{s.label}</button>
              ) : (
                <form key={s.label} action={action}>
                  <input type="hidden" name="ref" value={appRef} />
                  <input type="hidden" name="status" value={s.to} />
                  <button type="submit" className={BTN[s.kind]} disabled={pending} style={{ width: '100%' }}>{pending ? 'Saving…' : s.label}</button>
                </form>
              )
            ))}
          </div>
        )}

        {open && (
          <form action={(fd) => { action(fd); setOpen(null); }} className="dt-confirm">
            <input type="hidden" name="ref" value={appRef} />
            <input type="hidden" name="status" value={open.to} />
            {open.confirm === 'award' && (
              <>
                <p>Which category is this applicant awarded?</p>
                <div className="dt-radio" role="radiogroup">
                  {opportunities.map((o, i) => (
                    <label key={o.value}>
                      <input type="radio" name="category" value={o.value} required defaultChecked={awardedCategory ? awardedCategory === o.value : i === 0} />
                      {o.label}{i === 0 ? ' (first choice)' : ''}
                    </label>
                  ))}
                </div>
              </>
            )}
            {open.confirm === 'decline' && <p>Decline this application?</p>}
            {open.confirm === 'note' && <p>{open.label}?</p>}
            <label className="sr-only" htmlFor="decision-note">Note</label>
            <textarea id="decision-note" name="note" placeholder={open.confirm === 'decline' ? 'Reason (optional, only the panel sees it)' : 'Note for the panel (optional)'} />
            <div className="dt-confirm__row">
              <button type="button" className="btn btn--ghost" onClick={() => setOpen(null)}>Cancel</button>
              <button type="submit" className={BTN[open.kind === 'outline' ? 'primary' : open.kind]} disabled={pending}>{open.label}</button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
