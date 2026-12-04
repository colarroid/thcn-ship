import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import {
  ALL_FIELDS, STEPS, displayValue, isVisible, oppLabel, stepVisible, wordCount, levelLabel,
} from '@/lib/form/rules';
import { formatBytes, formatDateTime, initials, waNumber } from '@/lib/format';
import { STATUS_INFO } from '@/lib/status';
import { store, type ApplicationEvent } from '@/lib/store';
import { Decision } from './decision';
import { NoteForm } from './note-form';

type Props = { params: Promise<{ ref: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await params).ref };
}

function eventText(e: ApplicationEvent) {
  if (e.kind === 'created') return 'Application submitted';
  if (e.kind === 'email') return 'Confirmation email sent';
  if (e.kind === 'note') return 'Note';
  const to = e.toStatus ? STATUS_INFO[e.toStatus].label : '';
  return `Moved to ${to}`;
}
const actorName = (a: string) => (a === 'applicant' ? 'Applicant' : a === 'system' ? 'System' : a);

export default async function ApplicantPage({ params }: Props) {
  await requireAdmin();
  const { ref } = await params;
  if (!/^THNC-\d{4,}$/.test(ref)) notFound();
  const found = await store().getApplication(ref);
  if (!found) notFound();
  const { app, events } = found;
  const a = app.answers;
  const fileUrl = (field: string, download = false) => `/administrator/files/${app.ref}/${field}${download ? '?download=1' : ''}`;
  const photo = app.files.file_passport;
  const whatsapp = String(a.whatsapp || a.phone || '');
  const fileFields = ALL_FIELDS.filter((f) => f.type === 'file' && isVisible(f, a));

  return (
    <>
      <Link className="dt-back" href="/administrator/applicants">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        All applicants
      </Link>

      <section className="ad-card dt-hero">
        <div className="dt-photo">
          {photo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={fileUrl('file_passport')} alt={`Passport photograph of ${app.fullName}`} />
            : initials(app.fullName)}
        </div>
        <div>
          <h1>{app.fullName || 'No name'}</h1>
          <div className="dt-hero__meta">
            <span className="ap-ref">{app.ref}</span>
            <span className={`badge badge--${app.status}`}>{STATUS_INFO[app.status].label}</span>
            <span>{levelLabel(app.level)}</span>
            <span>Submitted {formatDateTime(app.createdAt)}</span>
          </div>
        </div>
        <div className="dt-contact">
          {app.phone && <a className="btn btn--outline btn--sm" href={`tel:${app.phone}`}>Call</a>}
          {whatsapp && <a className="btn btn--outline btn--sm" href={`https://wa.me/${waNumber(whatsapp)}`} target="_blank" rel="noopener">WhatsApp</a>}
          {app.email && <a className="btn btn--outline btn--sm" href={`mailto:${app.email}?subject=${encodeURIComponent(`Your scholarship application ${app.ref}`)}`}>Email</a>}
        </div>
      </section>

      <div className="dt-grid">
        <div className="dt-main">
          <section className="ad-card" aria-labelledby="applied-h">
            <div className="ad-card__head">
              <h2 id="applied-h">Applied for</h2>
              {app.opportunities.length > 1 && <span className="ad-eyebrow">In order of preference</span>}
            </div>
            <div className="ad-card__body dt-applied">
              {app.opportunities.map((o, i) => (
                <div className="dt-applied__item" key={o}>
                  <span className="dt-applied__n">{i + 1}</span>
                  <div>
                    <strong>{oppLabel(o)}</strong>
                    {o === 'internship' && a.track_first ? (
                      <span className="dt-applied__tracks">Tracks: {String(a.track_first)}{a.track_second ? `, then ${String(a.track_second)}` : ''}</span>
                    ) : null}
                  </div>
                  {app.status === 'awarded' && app.awardedCategory === o && <span className="badge badge--awarded dt-applied__award">Awarded</span>}
                </div>
              ))}
            </div>
          </section>

          {STEPS.filter((s) => !s.review && s.id !== 'opportunities' && stepVisible(s, a)).map((step) => {
            const fields = step.fields.filter((f) => isVisible(f, a) && f.type !== 'file');
            if (!fields.length) return null;
            return (
              <section className="ad-card dt-section" key={step.id} aria-labelledby={`s-${step.id}`}>
                <div className="ad-card__head"><h2 id={`s-${step.id}`}>{step.title}</h2></div>
                <dl className="dt-dl">
                  {fields.map((f) => {
                    if (f.type === 'heading') {
                      const hasAfter = step.fields.slice(step.fields.indexOf(f) + 1).some((x) => x.type !== 'heading' && x.type !== 'file' && isVisible(x, a));
                      return hasAfter ? <div key={f.id} className="dt-sub" style={{ display: 'block' }}>{f.label}</div> : null;
                    }
                    const v = displayValue(f, a);
                    return (
                      <div key={f.id}>
                        <dt>{f.label}</dt>
                        <dd className={f.type === 'textarea' ? 'is-long' : undefined}>
                          {v || <span style={{ color: 'var(--muted)' }}>Not answered</span>}
                          {f.type === 'textarea' && v ? <span className="words">{wordCount(v)} words</span> : null}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </section>
            );
          })}

          <section className="ad-card dt-section" aria-labelledby="s-review">
            <div className="ad-card__head"><h2 id="s-review">Declarations</h2></div>
            <dl className="dt-dl">
              {(STEPS.find((s) => s.review)?.fields || []).filter((f) => isVisible(f, a)).map((f) => (
                <div key={f.id}><dt>{f.label}</dt><dd>{displayValue(f, a) || <span style={{ color: 'var(--muted)' }}>Not answered</span>}</dd></div>
              ))}
            </dl>
          </section>
        </div>

        <aside className="dt-side">
          <Decision
            appRef={app.ref}
            status={app.status}
            opportunities={app.opportunities.map((o) => ({ value: o, label: oppLabel(o) }))}
            awardedCategory={app.awardedCategory}
          />

          <section className="ad-card" aria-labelledby="docs-h">
            <div className="ad-card__head"><h2 id="docs-h">Documents</h2><span className="ad-eyebrow">{Object.keys(app.files).length} uploaded</span></div>
            <div className="ad-card__body dt-docs">
              {fileFields.map((f) => {
                const file = app.files[f.id];
                if (!file) {
                  return (
                    <div className="dt-doc dt-doc--missing" key={f.id}>
                      <span className="dt-doc__thumb">—</span>
                      <div><p className="dt-doc__label">{f.label}</p><p className="dt-doc__meta">Not uploaded{f.required ? '' : ' (optional)'}</p></div>
                    </div>
                  );
                }
                const isImage = file.format !== 'pdf';
                return (
                  <div className="dt-doc" key={f.id}>
                    <a className="dt-doc__thumb" href={fileUrl(f.id)} target="_blank" rel="noopener" aria-label={`View ${f.label}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {isImage ? <img src={fileUrl(f.id)} alt="" loading="lazy" /> : 'PDF'}
                    </a>
                    <div>
                      <p className="dt-doc__label">{f.label}</p>
                      <p className="dt-doc__meta">{file.name} · {file.format.toUpperCase()}{file.bytes ? ` · ${formatBytes(file.bytes)}` : ''}</p>
                    </div>
                    <div className="dt-doc__btns">
                      <a className="btn btn--outline btn--sm" href={fileUrl(f.id)} target="_blank" rel="noopener">View</a>
                      <a className="btn btn--outline btn--sm" href={fileUrl(f.id, true)}>Download</a>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="ad-card" aria-labelledby="act-h">
            <div className="ad-card__head"><h2 id="act-h">Activity and notes</h2></div>
            <div className="ad-card__body">
              <ol className="dt-timeline">
                {[...events].reverse().map((e) => (
                  <li key={e.id} className={e.kind === 'note' ? 'is-note' : undefined}>
                    <p className="dt-timeline__what">{eventText(e)}</p>
                    <p className="dt-timeline__when">{formatDateTime(e.createdAt)} · {actorName(e.actor)}</p>
                    {e.body && <p className="dt-timeline__body">{e.body}</p>}
                  </li>
                ))}
              </ol>
              <NoteForm appRef={app.ref} />
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
