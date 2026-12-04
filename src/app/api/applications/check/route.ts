import { fail, json, readJson, SERVER_ERROR, TOO_MANY } from '@/lib/api';
import { allow, clientIp } from '@/lib/ratelimit';
import { store } from '@/lib/store';

/* Early warning in the form (after "About you" and "Your studies") that this student has already
   applied. Answers only yes or no: it never says which application, or anything about it. */
export async function POST(req: Request) {
  if (!allow(`check:${await clientIp()}`, 30, 10 * 60_000)) return fail(429, TOO_MANY);
  const body = await readJson(req, 5_000);
  if (!body) return fail(400, 'Bad request.');
  const id = (v: unknown) => String(v ?? '').replace(/\s+/g, '').toUpperCase().slice(0, 40);
  const keys = {
    email: String(body.email ?? '').trim().toLowerCase().slice(0, 200),
    phone: id(body.phone),
    matric: id(body.matric),
    jamb: id(body.jamb),
  };
  try {
    return json({ duplicate: await store().isDuplicate(keys) });
  } catch (e) {
    console.error('Duplicate check failed:', e);
    return fail(500, SERVER_ERROR);
  }
}
