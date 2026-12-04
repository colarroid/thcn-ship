'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { checkPassword, createSession, deleteSession, requireAdmin } from '@/lib/auth';
import { allow, clientIp } from '@/lib/ratelimit';
import { isStatus, STATUS_INFO } from '@/lib/status';
import { store } from '@/lib/store';

/* ---------- sign in / out ---------- */
export type LoginState = { error?: string; email?: string };

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!email || !password) return { error: 'Enter your email address and password.', email };

  const ip = await clientIp();
  if (!allow(`login-ip:${ip}`, 20, 15 * 60_000) || !allow(`login-email:${email}`, 8, 15 * 60_000)) {
    return { error: 'Too many attempts. Please wait 15 minutes and try again.', email };
  }
  let admin;
  try {
    admin = await checkPassword(email, password);
  } catch (e) {
    console.error('Sign-in failed:', e);
    return { error: 'Sign-in isn’t working on the server right now: the database couldn’t be reached. Check the Supabase settings (see README).', email };
  }
  if (!admin) return { error: 'That email address and password don’t match an admin account.', email };

  try {
    await createSession(admin.id);
  } catch (e) {
    console.error('Sign-in failed:', e);
    return { error: 'Sign-in isn’t set up on the server yet: SESSION_SECRET is missing or shorter than 32 characters (see README).', email };
  }
  await store().touchAdminLogin(admin.id).catch((e) => console.error('Recording the sign-in time failed:', e));
  const next = String(form.get('next') || '');
  redirect(next.startsWith('/administrator') && !next.startsWith('//') ? next : '/administrator');
}

export async function logout() {
  await deleteSession();
  redirect('/administrator/login');
}

/* ---------- decisions ---------- */
export type ActionState = { ok?: string; error?: string };

const REF = /^THNC-\d{4,}$/;

export async function changeStatus(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const ref = String(form.get('ref') || '');
  const to = form.get('status');
  const note = String(form.get('note') || '').trim().slice(0, 2000) || null;
  if (!REF.test(ref) || !isStatus(to)) return { error: 'That change couldn’t be made.' };

  const found = await store().getApplication(ref);
  if (!found) return { error: 'Application not found.' };
  let category: string | null = null;
  if (to === 'awarded') {
    category = String(form.get('category') || '');
    if (!found.app.opportunities.includes(category)) return { error: 'Choose which category to award.' };
  }
  if (found.app.status === to && to !== 'awarded') return { ok: `Already ${STATUS_INFO[to].label.toLowerCase()}.` };

  await store().setStatus(ref, to, admin.email, note, category);
  revalidatePath('/administrator', 'layout');
  return { ok: `Moved to ${STATUS_INFO[to].label}.` };
}

export async function addNote(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const ref = String(form.get('ref') || '');
  const note = String(form.get('note') || '').trim().slice(0, 4000);
  if (!REF.test(ref)) return { error: 'Application not found.' };
  if (!note) return { error: 'Write a note first.' };
  await store().addNote(ref, admin.email, note);
  revalidatePath(`/administrator/applicants/${ref}`);
  return { ok: 'Note added.' };
}
