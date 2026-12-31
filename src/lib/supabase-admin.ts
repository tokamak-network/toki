import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export const isSupabaseAdminConfigured = !!supabaseUrl && !!serviceRoleKey;

let client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (!isSupabaseAdminConfigured) {
    throw new Error("Supabase admin client is not configured");
  }
  if (!client) client = createClient(supabaseUrl, serviceRoleKey);
  return client;
}

/**
 * Server-only Supabase client — bypasses RLS.
 *
 * Created lazily so that importing this module never throws when the env vars
 * are absent (the Cloudflare deployment runs without them; every route that
 * uses this client is switched off in src/lib/features.ts).
 */
export const supabaseAdmin: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const c = getClient();
    const value = Reflect.get(c, prop, c);
    return typeof value === "function" ? value.bind(c) : value;
  },
});
