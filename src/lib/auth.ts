import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { sessionSecret } from '@/lib/config';
import { store } from '@/lib/store';

/* Admin sessions: a signed token in an httpOnly cookie that only the /administrator pages receive.
   Every admin page, action and file request calls requireAdmin(), which also checks that the
   account still exists and is active, so removing an admin takes effect at once. */

const COOKIE = 'thnc_admin';
const PATH = '/administrator';
const TTL_HOURS = 12;

const key = () => new TextEncoder().encode(sessionSecret());

export type AdminUser = { id: string; email: string; name: string };

export async function createSession(adminId: string) {
  const token = await new SignJWT({ sub: adminId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${TTL_HOURS}h`)
    .sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: PATH,
    maxAge: TTL_HOURS * 3600,
  });
}

export async function deleteSession() {
  (await cookies()).set(COOKIE, '', { httpOnly: true, path: PATH, maxAge: 0 });
}

/* The signed-in admin, or null. Once per request. */
export const currentAdmin = cache(async (): Promise<AdminUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    if (!payload.sub) return null;
    const admin = await store().getAdminById(payload.sub);
    if (!admin || !admin.active) return null;
    return { id: admin.id, email: admin.email, name: admin.name || admin.email };
  } catch {
    return null;
  }
});

export async function requireAdmin(): Promise<AdminUser> {
  const admin = await currentAdmin();
  if (!admin) redirect('/administrator/login');
  return admin;
}

/* ---------- passwords ---------- */
/* Compared even when the email is unknown, so the response time doesn't reveal which emails are admins. */
let dummyHash: Promise<string> | null = null;

export async function checkPassword(email: string, password: string) {
  const admin = await store().getAdminByEmail(email.trim().toLowerCase());
  dummyHash ??= bcrypt.hash('not-a-real-password', 12);
  const ok = await bcrypt.compare(password, admin?.passwordHash || (await dummyHash));
  return ok && admin && admin.active ? admin : null;
}
