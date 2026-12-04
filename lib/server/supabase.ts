import { createClient } from '@supabase/supabase-js';

export function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase server configuration is missing.');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'X-Client-Info': 'laroche-next-server' } },
  });
}

export function getSupabasePublicKey() {
  const key = process.env.SUPABASE_ANON_KEY;
  if (!key) throw new Error('Supabase Auth configuration is missing.');
  return key;
}
