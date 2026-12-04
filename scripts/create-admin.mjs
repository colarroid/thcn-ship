/* Adds an admin, or resets an existing admin's password.

     npm run admin:create -- someone@example.com "Their Name"

   It asks for the password (at least 10 characters). With SUPABASE_URL and
   SUPABASE_SERVICE_ROLE_KEY set (in .env.local or the environment) it writes to Supabase;
   otherwise to the local test store, .data/db.json. */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import bcrypt from 'bcryptjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* .env.local, then .env (values already in the environment win) */
for (const f of ['.env.local', '.env']) {
  const p = join(ROOT, f);
  if (!existsSync(p)) continue;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

const [email, ...nameParts] = process.argv.slice(2);
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Usage: npm run admin:create -- someone@example.com "Their Name"');
  process.exit(1);
}
const name = nameParts.join(' ').trim();

function ask(question) {
  /* hides what's typed when run in a terminal */
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); else rl.output.write('*'); };
    rl.question(question, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

const password = process.env.ADMIN_PASSWORD || await ask(`Password for ${email}: `);
if (password.length < 10) { console.error('The password must be at least 10 characters.'); process.exit(1); }
const hash = await bcrypt.hash(password, 12);
const lower = email.toLowerCase();

if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: existing, error: e1 } = await db.from('admins').select('id').eq('email', lower).maybeSingle();
  if (e1) { console.error(e1.message); process.exit(1); }
  const { error } = existing
    ? await db.from('admins').update({ password_hash: hash, active: true, ...(name ? { name } : {}) }).eq('id', existing.id)
    : await db.from('admins').insert({ email: lower, name, password_hash: hash });
  if (error) { console.error(error.message); process.exit(1); }
  console.log(`${existing ? 'Updated' : 'Added'} admin ${lower} in Supabase.`);
} else {
  const file = join(ROOT, '.data', 'db.json');
  mkdirSync(dirname(file), { recursive: true });
  const db = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { seq: 0, applications: [], events: [], admins: [] };
  const existing = db.admins.find((a) => a.email === lower);
  if (existing) { existing.password_hash = hash; existing.active = true; if (name) existing.name = name; }
  else db.admins.push({ id: randomUUID(), email: lower, name, password_hash: hash, active: true, created_at: new Date().toISOString(), last_login_at: null });
  writeFileSync(file, JSON.stringify(db, null, 2));
  console.log(`${existing ? 'Updated' : 'Added'} admin ${lower} in the local test store (.data/db.json).`);
}
