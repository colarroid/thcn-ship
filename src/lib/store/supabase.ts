import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseConfig } from '@/lib/config';
import type { Status } from '@/lib/status';
import {
  DuplicateApplicationError,
  type Admin, type Application, type ApplicationEvent, type ApplicationSummary, type ListQuery, type NewApplication, type Store,
} from './types';
import { applicationColumns } from './shared';

type Row = Record<string, unknown>;

let client: SupabaseClient | null = null;
function db() {
  if (!client) {
    const { url, serviceKey } = supabaseConfig();
    client = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

const SUMMARY_COLS = 'id, ref, status, created_at, updated_at, full_name, email, phone, level, faculty, department, opportunities, awarded_category';

function toSummary(r: Row): ApplicationSummary {
  return {
    id: r.id as string,
    ref: r.ref as string,
    status: r.status as Status,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    fullName: (r.full_name as string) || '',
    email: (r.email as string) || '',
    phone: (r.phone as string) || '',
    level: (r.level as string) || '',
    faculty: (r.faculty as string) || '',
    department: (r.department as string) || '',
    opportunities: (r.opportunities as string[]) || [],
    awardedCategory: (r.awarded_category as string) || null,
  };
}
function toApplication(r: Row): Application {
  return {
    ...toSummary(r),
    answers: (r.answers as Application['answers']) || {},
    files: (r.files as Application['files']) || {},
    emailSent: !!r.email_sent,
  };
}
function toEvent(r: Row): ApplicationEvent {
  return {
    id: String(r.id),
    createdAt: r.created_at as string,
    actor: r.actor as string,
    kind: r.kind as ApplicationEvent['kind'],
    fromStatus: (r.from_status as Status) || null,
    toStatus: (r.to_status as Status) || null,
    body: (r.body as string) || null,
  };
}
function toAdmin(r: Row): Admin {
  return {
    id: r.id as string,
    email: r.email as string,
    name: (r.name as string) || '',
    passwordHash: r.password_hash as string,
    active: !!r.active,
    lastLoginAt: (r.last_login_at as string) || null,
  };
}

function check<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
  if (res.error) throw new Error(`Database: ${res.error.message}`);
  return res.data;
}

/* Characters that would break a PostgREST filter are removed from searches. */
const cleanSearch = (q: string) => q.replace(/[,()"'\\%*:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyFilters(query: any, q: ListQuery) {
  if (q.status) query = query.eq('status', q.status);
  if (q.category) query = query.contains('opportunities', [q.category]);
  if (q.level) query = query.eq('level', q.level);
  const s = cleanSearch(q.q || '');
  if (s) {
    const like = `%${s}%`;
    query = query.or(
      ['full_name', 'email', 'phone', 'ref', 'matric_key', 'jamb_key', 'department']
        .map((c) => `${c}.ilike.${like}`).join(','),
    );
  }
  if (q.sort === 'oldest') query = query.order('created_at', { ascending: true });
  else if (q.sort === 'name') query = query.order('full_name', { ascending: true });
  else query = query.order('created_at', { ascending: false });
  return query;
}

async function idForRef(ref: string) {
  const row = check(await db().from('applications').select('id, status').eq('ref', ref).maybeSingle());
  if (!row) throw new Error('Application not found.');
  return row as { id: string; status: Status };
}

export const supabaseStore: Store = {
  async isDuplicate(keys) {
    const parts = (Object.entries({ email_key: keys.email, phone_key: keys.phone, matric_key: keys.matric, jamb_key: keys.jamb }) as [string, string][])
      .filter(([, v]) => v)
      .map(([c, v]) => `${c}.eq.${cleanSearch(v).replace(/\s/g, '')}`);
    if (!parts.length) return false;
    const rows = check(await db().from('applications').select('id').or(parts.join(',')).limit(1));
    return (rows as unknown[]).length > 0;
  },

  async createApplication(app: NewApplication) {
    const res = await db().from('applications').insert(applicationColumns(app)).select('id, ref').single();
    if (res.error) {
      if (res.error.code === '23505') throw new DuplicateApplicationError();
      throw new Error(`Database: ${res.error.message}`);
    }
    const row = res.data as { id: string; ref: string };
    await db().from('application_events').insert({ application_id: row.id, actor: 'applicant', kind: 'created', to_status: 'new' });
    return row;
  },

  async markEmailSent(id) {
    check(await db().from('applications').update({ email_sent: true }).eq('id', id));
    await db().from('application_events').insert({ application_id: id, actor: 'system', kind: 'email', body: 'Confirmation email sent.' });
  },

  async listApplications(q) {
    const pageSize = q.pageSize || 25;
    const page = Math.max(1, q.page || 1);
    const query = applyFilters(db().from('applications').select(SUMMARY_COLS, { count: 'exact' }), q)
      .range((page - 1) * pageSize, page * pageSize - 1);
    const res = await query;
    if (res.error) throw new Error(`Database: ${res.error.message}`);
    return { rows: (res.data as Row[]).map(toSummary), total: res.count || 0 };
  },

  async allSummaries() {
    const out: ApplicationSummary[] = [];
    for (let from = 0; ; from += 1000) {
      const rows = check(await db().from('applications').select(SUMMARY_COLS).order('created_at', { ascending: true }).range(from, from + 999)) as Row[];
      out.push(...rows.map(toSummary));
      if (rows.length < 1000) break;
    }
    return out;
  },

  async exportApplications(q) {
    const out: Application[] = [];
    for (let from = 0; ; from += 500) {
      const rows = check(await applyFilters(db().from('applications').select('*'), q).range(from, from + 499)) as Row[];
      out.push(...rows.map(toApplication));
      if (rows.length < 500) break;
    }
    return out;
  },

  async getApplication(ref) {
    const row = check(await db().from('applications').select('*').eq('ref', ref).maybeSingle()) as Row | null;
    if (!row) return null;
    const events = check(await db().from('application_events').select('*').eq('application_id', row.id).order('created_at', { ascending: true })) as Row[];
    return { app: toApplication(row), events: events.map(toEvent) };
  },

  async setStatus(ref, to, actor, note, awardedCategory) {
    const { id, status: from } = await idForRef(ref);
    check(await db().from('applications').update({
      status: to,
      awarded_category: to === 'awarded' ? awardedCategory : null,
      updated_at: new Date().toISOString(),
    }).eq('id', id));
    check(await db().from('application_events').insert({ application_id: id, actor, kind: 'status', from_status: from, to_status: to, body: note }));
  },

  async addNote(ref, actor, note) {
    const { id } = await idForRef(ref);
    check(await db().from('application_events').insert({ application_id: id, actor, kind: 'note', body: note }));
    check(await db().from('applications').update({ updated_at: new Date().toISOString() }).eq('id', id));
  },

  async getAdminByEmail(email) {
    const r = check(await db().from('admins').select('*').eq('email', email.toLowerCase()).maybeSingle()) as Row | null;
    return r ? toAdmin(r) : null;
  },
  async getAdminById(id) {
    const r = check(await db().from('admins').select('*').eq('id', id).maybeSingle()) as Row | null;
    return r ? toAdmin(r) : null;
  },
  async touchAdminLogin(id) {
    check(await db().from('admins').update({ last_login_at: new Date().toISOString() }).eq('id', id));
  },
};
