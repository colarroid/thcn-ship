import 'server-only';
import { assertStorageConfigured, hasSupabase } from '@/lib/config';
import { localStore } from './local';
import { supabaseStore } from './supabase';
import type { Store } from './types';

export * from './types';

/* Supabase when it's configured; otherwise the local test store (never on a real deployment). */
export function store(): Store {
  assertStorageConfigured();
  return hasSupabase() ? supabaseStore : localStore;
}
