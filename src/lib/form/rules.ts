/* The application form's rules, on the server.
   The fields come from site/vendor/form-fields.js (exported to fields.generated.json at build time),
   and these checks mirror vendor/form.js, so an application the form accepts is accepted here,
   and nothing the form would refuse can be sent straight to the server. */
import FORM from './fields.generated.json';

export type Answers = Record<string, unknown>;
type Cond = {
  all?: Cond[];
  field?: string;
  is?: unknown;
  isNot?: unknown;
  in?: unknown[];
  includes?: unknown;
  includesAny?: unknown[];
  countAtLeast?: number;
};
export type Field = {
  id: string;
  label?: string;
  type: string;
  required?: boolean;
  requiredIf?: Cond;
  showIf?: Cond;
  options?: { value: string; label: string }[];
  validation?: Record<string, unknown> & { accept?: string[]; maxMB?: number };
  endsOn?: string[];
  optional?: boolean;
};
export type Step = { id: string; title: string; why?: string; showIf?: Cond; fields: Field[]; gate?: boolean; review?: boolean };

export const STEPS = FORM.steps as unknown as Step[];
export const OPPORTUNITIES = FORM.opportunities as { value: string; label: string; places?: number }[];
export const ALL_FIELDS: Field[] = STEPS.flatMap((s) => s.fields);
export const findField = (id: string) => ALL_FIELDS.find((f) => f.id === id) || null;

export const FILE_TYPES: Record<string, { exts: string[]; mimes: string[]; label: string }> = {
  jpg: { exts: ['jpg', 'jpeg'], mimes: ['image/jpeg'], label: 'JPG' },
  png: { exts: ['png'], mimes: ['image/png'], label: 'PNG' },
  pdf: { exts: ['pdf'], mimes: ['application/pdf'], label: 'PDF' },
};

const str = (v: unknown) => String(v == null ? '' : v).trim();
const arr = (v: unknown) => (Array.isArray(v) ? (v as unknown[]).map(String) : []);
export const wordCount = (s: unknown) => (str(s).match(/\S+/g) || []).length;

export function evalCond(c: Cond | undefined, a: Answers): boolean {
  if (!c) return true;
  if (c.all) return c.all.every((x) => evalCond(x, a));
  const v = a[c.field as string];
  const list = arr(v);
  if (c.is !== undefined) return v === c.is;
  if (c.isNot !== undefined) return v !== c.isNot;
  if (c.in) return c.in.includes(v);
  if (c.includes !== undefined) return list.includes(String(c.includes));
  if (c.includesAny) return c.includesAny.some((x) => list.includes(String(x)));
  if (c.countAtLeast !== undefined) return list.length >= c.countAtLeast;
  return true;
}
export const stepVisible = (s: Step, a: Answers) => evalCond(s.showIf, a);
export const isVisible = (f: Field, a: Answers) => evalCond(f.showIf, a);
export const isReq = (f: Field, a: Answers) => !!f.required || (!!f.requiredIf && evalCond(f.requiredIf, a));

/* Fields the applicant actually saw: visible field on a visible step. */
export function visibleFields(a: Answers) {
  return STEPS.filter((s) => stepVisible(s, a)).flatMap((s) => s.fields.filter((f) => isVisible(f, a)));
}

export function rankedOpportunities(a: Answers) {
  const ops = arr(a.opportunities);
  if (ops.length < 2) return ops;
  const r = arr(a.ranking).filter((x) => ops.includes(x));
  ops.forEach((o) => { if (!r.includes(o)) r.push(o); });
  return r;
}

function validUrl(v: string) {
  const s = /^https?:\/\//i.test(v) ? v : 'https://' + v;
  try {
    const u = new URL(s);
    return /^https?:$/.test(u.protocol) && /\.[a-z]{2,}$/i.test(u.hostname);
  } catch { return false; }
}

const fmtMoney = (d: string) => '₦' + Number(d).toLocaleString('en-NG');

export type UploadedFile = { name: string; bytes: number; format: string; mime?: string };

/* An error message, or '' when the field is fine (or hidden). Mirrors validateField in form.js. */
export function validateField(f: Field, a: Answers, files: Record<string, UploadedFile | undefined>): string {
  if (f.type === 'heading' || !isVisible(f, a)) return '';
  const vd = (f.validation || {}) as Record<string, unknown>;

  if (f.type === 'file') {
    const file = files[f.id];
    if (!file) return isReq(f, a) ? 'Please upload this document.' : '';
    const ok = (vd.accept as string[] | undefined || []).some((t) => FILE_TYPES[t]?.exts.includes(file.format.toLowerCase()));
    if (!ok) return 'That file type isn’t accepted.';
    if (vd.maxMB && file.bytes > (vd.maxMB as number) * 1024 * 1024) return `That file is over the ${vd.maxMB}MB limit.`;
    return '';
  }
  if (f.type === 'checkbox') return isReq(f, a) && a[f.id] !== true ? 'Please tick this box to continue.' : '';
  if (f.type === 'checkboxes') {
    const picked = arr(a[f.id]);
    if (isReq(f, a) && !picked.length) return 'Please choose at least one.';
    const allowed = (f.options || []).map((o) => o.value);
    if (picked.some((p) => !allowed.includes(p)) || new Set(picked).size !== picked.length) return 'Please choose from the list.';
    return '';
  }
  if (f.type === 'ranking') {
    const ops = arr(a.opportunities), rk = arr(a.ranking);
    if (ops.length < 2) return '';
    const same = ops.length === rk.length && ops.every((o) => rk.includes(o));
    return same ? '' : 'Please put your choices in order.';
  }

  const raw = a[f.id];
  if (raw != null && typeof raw !== 'string' && typeof raw !== 'number') return 'Please fill in this field.';
  const val = str(raw);
  if (!val) {
    if (!isReq(f, a)) return '';
    if (f.type === 'radio' || f.type === 'select') return 'Please choose an option.';
    if (f.type === 'tel') return 'Please enter a phone number.';
    if (f.type === 'email') return 'Please enter your email address.';
    return 'Please fill in this field.';
  }
  if ((f.type === 'radio' || f.type === 'select') && !(f.options || []).some((o) => o.value === val)) {
    return 'Please choose an option from the list.';
  }
  if (vd.phoneNG && !/^0\d{10}$/.test(val)) return 'Enter a Nigerian phone number: 11 digits, starting with 0.';
  if (vd.distinctPhone) {
    const mine = str(a.phone);
    const other = vd.distinctPhone === 'other_phone' ? str(a.guardian_phone) : str(a.other_phone);
    if (val === mine) return 'That is your own phone number. A referee must have a different number.';
    if (other && val === other) return 'Both referees have the same phone number. Please give two different numbers.';
  }
  if (vd.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) return 'Enter a valid email address.';
  if (vd.url && !validUrl(val)) return 'Enter a valid link, for example https://instagram.com/yourname.';
  if (vd.differsFrom && val === str(a[vd.differsFrom as string])) return 'Choose a different track from your first choice.';
  if (vd.jamb && !/^[A-Za-z0-9]{8,14}$/.test(val.replace(/\s+/g, ''))) return 'Enter your JAMB registration number: letters and numbers only, 8 to 14 characters.';
  if (f.type === 'money') {
    if (!/^\d+$/.test(val)) return 'Enter numbers only.';
    if (vd.min !== undefined && Number(val) < (vd.min as number)) return 'Enter an amount greater than zero.';
    if (vd.lessOrEqualTo) {
      const total = str(a[vd.lessOrEqualTo as string]);
      if (total && Number(val) > Number(total)) return `This can’t be more than your total school fees (${fmtMoney(total)}).`;
    }
  }
  if (f.type === 'number') {
    const pattern = vd.integer ? /^\d+$/ : /^\d+(\.\d+)?$/;
    if (!pattern.test(val)) return 'Enter a number.';
    if (vd.decimals !== undefined && (val.split('.')[1] || '').length > (vd.decimals as number)) return `Use no more than ${vd.decimals} decimal places.`;
    const n = Number(val);
    if ((vd.min !== undefined && n < (vd.min as number)) || (vd.max !== undefined && n > (vd.max as number))) return `Enter a number between ${vd.min} and ${vd.max}.`;
  }
  const maxLength = (vd.maxLength as number) || (f.type === 'textarea' ? 4000 : 300);
  if (val.length > maxLength) return `Please keep this to ${maxLength} characters or fewer.`;
  if (f.type === 'textarea') {
    const w = wordCount(val);
    if (vd.wordsMin && w < (vd.wordsMin as number)) return `Please write at least ${vd.wordsMin} words.`;
    if (vd.wordsMax && w > (vd.wordsMax as number)) return `Please keep this to ${vd.wordsMax} words or fewer.`;
  }
  return '';
}

/* Checks a whole application. Returns the problems, the answers trimmed to the fields that
   apply (anything else the browser sent is dropped) and whether Step 1 makes them ineligible. */
export function checkApplication(input: Answers, files: Record<string, UploadedFile | undefined>) {
  const a: Answers = {};
  /* Only known ids, with plain values. */
  for (const f of ALL_FIELDS) {
    if (f.type === 'heading' || f.type === 'file') continue;
    const v = input[f.id];
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) a[f.id] = v.map(String).slice(0, 20);
    else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') a[f.id] = typeof v === 'string' ? v.slice(0, 6000) : v;
  }
  if (input.whatsapp__same === true) a.whatsapp__same = true;

  const errors: { field: string; label: string; message: string }[] = [];
  let ineligible = false;
  for (const step of STEPS) {
    if (!stepVisible(step, a)) continue;
    for (const f of step.fields) {
      const msg = validateField(f, a, files);
      if (msg) errors.push({ field: f.id, label: f.label || f.id, message: msg });
      if (step.gate && f.endsOn && f.endsOn.includes(str(a[f.id]))) ineligible = true;
    }
  }

  /* Keep only what the applicant saw. */
  const visible = new Set(visibleFields(a).map((f) => f.id));
  const clean: Answers = {};
  for (const [k, v] of Object.entries(a)) {
    if (visible.has(k) || k === 'whatsapp__same') clean[k] = typeof v === 'string' ? v.trim() : v;
  }
  if (arr(clean.opportunities).length >= 2) clean.ranking = rankedOpportunities(clean);
  else delete clean.ranking;
  return { errors, ineligible, answers: clean };
}

/* ---------- display helpers (admin pages, export, email) ---------- */
export const oppLabel = (v: string) => OPPORTUNITIES.find((o) => o.value === v)?.label || v;

export function displayValue(f: Field, a: Answers): string {
  const v = a[f.id];
  if (f.type === 'checkbox') return v ? 'Yes' : 'No';
  if (f.type === 'checkboxes') return arr(v).map(oppLabel).join(', ');
  if (f.type === 'ranking') return rankedOpportunities(a).map((o, i) => `${i + 1}. ${oppLabel(o)}`).join('\n');
  if (v == null || v === '') return '';
  if (f.type === 'money') return fmtMoney(str(v));
  if (f.type === 'radio' || f.type === 'select') return (f.options || []).find((o) => o.value === v)?.label || str(v);
  if (f.id === 'whatsapp' && a.whatsapp__same) return `${str(v)} (same as phone number)`;
  return str(v);
}

export function levelLabel(v: string) {
  const f = findField('level');
  return f?.options?.find((o) => o.value === v)?.label || v;
}

export const SHORT_LEVEL: Record<string, string> = {
  unilag100: '100L Unilag',
  unilag_de200: 'DE 200L Unilag',
  medilag200: '200L Medilag',
};

/* The people the panel need to identify an applicant by, normalised for duplicate checks. */
export function identityKeys(a: Answers) {
  const id = (v: unknown) => str(v).replace(/\s+/g, '').toUpperCase();
  const jambField = findField('jamb_number');
  return {
    email: str(a.email).toLowerCase(),
    phone: id(a.phone),
    matric: id(a.matric_number),
    jamb: jambField && isVisible(jambField, a) ? id(a.jamb_number) : '',
  };
}
