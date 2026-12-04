import 'server-only';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Status } from '@/lib/status';
import {
  DuplicateApplicationError,
  type Admin, type Application, type ApplicationEvent, type ApplicationSummary, type ListQuery, type Store,
} from './types';
import { applicationColumns } from './shared';

/* LOCAL TEST MODE ONLY: everything in one JSON file, .data/db.json, used when Supabase isn't
   configured. Same behaviour as the Supabase store, so the whole app can be tried on one computer. */

export const DATA_DIR = join(process.cwd(), '.data');
const DB_FILE = join(DATA_DIR, 'db.json');

type AppRow = ReturnType<typeof applicationColumns> & {
  id: string; ref: string; status: Status; awarded_category: string | null;
  created_at: string; updated_at: string; email_sent: boolean;
};
type EventRow = { id: string; application_id: string; created_at: string; actor: string; kind: ApplicationEvent['kind']; from_status: Status | null; to_status: Status | null; body: string | null };
type AdminRow = { id: string; email: string; name: string; password_hash: string; active: boolean; created_at: string; last_login_at: string | null };
type DB = { seq: number; applications: AppRow[]; events: EventRow[]; admins: AdminRow[] };

let queue: Promise<unknown> = Promise.resolve();
/* One change at a time, so two requests can't overwrite each other's changes. */
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

async function load(): Promise<DB> {
  try {
    return JSON.parse(await readFile(DB_FILE, 'utf8')) as DB;
  } catch {
    return { seq: 0, applications: [], events: [], admins: [] };
  }
}
async function save(db: DB) {
  await mkdir(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  await writeFile(tmp, JSON.stringify(db, null, 2), 'utf8');
  await rename(tmp, DB_FILE);
}

const toSummary = (r: AppRow): ApplicationSummary => ({
  id: r.id, ref: r.ref, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
  fullName: r.full_name, email: r.email, phone: r.phone, level: r.level, faculty: r.faculty,
  department: r.department, opportunities: r.opportunities, awardedCategory: r.awarded_category,
});
const toApplication = (r: AppRow): Application => ({ ...toSummary(r), answers: r.answers, files: r.files, emailSent: r.email_sent });
const toEvent = (e: EventRow): ApplicationEvent => ({
  id: e.id, createdAt: e.created_at, actor: e.actor, kind: e.kind, fromStatus: e.from_status, toStatus: e.to_status, body: e.body,
});
const toAdmin = (a: AdminRow): Admin => ({ id: a.id, email: a.email, name: a.name, passwordHash: a.password_hash, active: a.active, lastLoginAt: a.last_login_at });

function filtered(rows: AppRow[], q: ListQuery) {
  const term = (q.q || '').trim().toLowerCase();
  const out = rows.filter((r) =>
    (!q.status || r.status === q.status) &&
    (!q.category || r.opportunities.includes(q.category)) &&
    (!q.level || r.level === q.level) &&
    (!term || [r.full_name, r.email, r.phone, r.ref, r.matric_key, r.jamb_key, r.department].some((v) => (v || '').toLowerCase().includes(term))));
  if (q.sort === 'oldest') out.sort((a, b) => a.created_at.localeCompare(b.created_at));
  else if (q.sort === 'name') out.sort((a, b) => a.full_name.localeCompare(b.full_name));
  else out.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return out;
}

function sameKey(r: AppRow, k: { email: string; phone: string; matric: string; jamb: string }) {
  return (k.email && r.email_key === k.email) || (k.phone && r.phone_key === k.phone) ||
    (k.matric && r.matric_key === k.matric) || (k.jamb && r.jamb_key === k.jamb);
}

const now = () => new Date().toISOString();

export const localStore: Store = {
  async isDuplicate(keys) {
    return (await load()).applications.some((r) => sameKey(r, keys));
  },

  createApplication(app) {
    return locked(async () => {
      const db = await load();
      if (db.applications.some((r) => sameKey(r, app.keys))) throw new DuplicateApplicationError();
      db.seq += 1;
      const row: AppRow = {
        ...applicationColumns(app),
        id: randomUUID(), ref: 'THNC-' + String(db.seq).padStart(4, '0'), status: 'new', awarded_category: null,
        created_at: now(), updated_at: now(), email_sent: false,
      };
      db.applications.push(row);
      db.events.push({ id: randomUUID(), application_id: row.id, created_at: now(), actor: 'applicant', kind: 'created', from_status: null, to_status: 'new', body: null });
      await save(db);
      return { id: row.id, ref: row.ref };
    });
  },

  markEmailSent(id) {
    return locked(async () => {
      const db = await load();
      const r = db.applications.find((x) => x.id === id);
      if (r) r.email_sent = true;
      db.events.push({ id: randomUUID(), application_id: id, created_at: now(), actor: 'system', kind: 'email', from_status: null, to_status: null, body: 'Confirmation email sent.' });
      await save(db);
    });
  },

  async listApplications(q) {
    const rows = filtered((await load()).applications, q);
    const pageSize = q.pageSize || 25, page = Math.max(1, q.page || 1);
    return { rows: rows.slice((page - 1) * pageSize, page * pageSize).map(toSummary), total: rows.length };
  },

  async allSummaries() {
    return (await load()).applications.map(toSummary).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  async exportApplications(q) {
    return filtered((await load()).applications, q).map(toApplication);
  },

  async getApplication(ref) {
    const db = await load();
    const r = db.applications.find((x) => x.ref === ref);
    if (!r) return null;
    return {
      app: toApplication(r),
      events: db.events.filter((e) => e.application_id === r.id).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(toEvent),
    };
  },

  setStatus(ref, to, actor, note, awardedCategory) {
    return locked(async () => {
      const db = await load();
      const r = db.applications.find((x) => x.ref === ref);
      if (!r) throw new Error('Application not found.');
      db.events.push({ id: randomUUID(), application_id: r.id, created_at: now(), actor, kind: 'status', from_status: r.status, to_status: to, body: note });
      r.status = to;
      r.awarded_category = to === 'awarded' ? awardedCategory : null;
      r.updated_at = now();
      await save(db);
    });
  },

  addNote(ref, actor, note) {
    return locked(async () => {
      const db = await load();
      const r = db.applications.find((x) => x.ref === ref);
      if (!r) throw new Error('Application not found.');
      db.events.push({ id: randomUUID(), application_id: r.id, created_at: now(), actor, kind: 'note', from_status: null, to_status: null, body: note });
      r.updated_at = now();
      await save(db);
    });
  },

  async getAdminByEmail(email) {
    const a = (await load()).admins.find((x) => x.email === email.toLowerCase());
    return a ? toAdmin(a) : null;
  },
  async getAdminById(id) {
    const a = (await load()).admins.find((x) => x.id === id);
    return a ? toAdmin(a) : null;
  },
  touchAdminLogin(id) {
    return locked(async () => {
      const db = await load();
      const a = db.admins.find((x) => x.id === id);
      if (a) { a.last_login_at = now(); await save(db); }
    });
  },
};
