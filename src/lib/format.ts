import { TIME_ZONE } from '@/lib/config';

export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
}
export function formatDate(iso: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, day: 'numeric', month: 'short' }).format(new Date(iso));
}
/* yyyy-mm-dd in Lagos time, for grouping by day */
export function dayKey(iso: string | number) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}
export function formatBytes(n: number) {
  if (!n) return '';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}
export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
}
/* 0803… → +234803… for WhatsApp links */
export function waNumber(phone: string) {
  const d = phone.replace(/\D/g, '');
  return d.startsWith('0') ? '234' + d.slice(1) : d;
}
