import { rankedOpportunities } from '@/lib/form/rules';
import type { NewApplication } from './types';

const s = (v: unknown) => String(v == null ? '' : v).trim();

/* The columns copied out of the answers, for listing, searching and duplicate checks. */
export function applicationColumns(app: NewApplication) {
  const a = app.answers;
  return {
    full_name: s(a.full_name),
    email: s(a.email).toLowerCase(),
    phone: s(a.phone),
    level: s(a.level),
    faculty: s(a.faculty),
    department: s(a.department),
    opportunities: rankedOpportunities(a),
    email_key: app.keys.email,
    phone_key: app.keys.phone,
    matric_key: app.keys.matric,
    jamb_key: app.keys.jamb,
    answers: a,
    files: app.files,
  };
}
