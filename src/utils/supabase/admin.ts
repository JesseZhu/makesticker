import { createClient as createSupabaseClient } from '@supabase/supabase-js'

// Admin client for server-side operations that don't need user authentication
// Uses the service role key to bypass RLS
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    }
  )
}
