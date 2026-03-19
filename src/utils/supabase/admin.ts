import { createClient as createSupabaseClient } from "@supabase/supabase-js";

// Admin client for server-side operations that don't need user authentication
// 用于服务端 (Webhook / API Route) - 拥有 service_role 权限，绕过 RLS
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );
}
