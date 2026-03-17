import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

export async function GET() {
  const supabase = await createClient();
  const results: any = {
    supabase_url: !!process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabase_anon_key: !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    gemini_api_key: !!process.env.GEMINI_API_KEY,
    checks: {}
  };

  try {
    // 1. 检查数据库连接 (尝试读取 profiles 表)
    const { data: dbData, error: dbError } = await supabase
      .from('profiles')
      .select('count')
      .limit(1);
    
    results.checks.database = !dbError ? "Connected & Table Exists" : `Error: ${dbError.message}`;

    // 2. 检查 Storage Bucket (直接通过 getBucket 尝试，而不是 listBuckets)
    const { data: bucket, error: storageError } = await supabase
      .storage
      .getBucket('memes');
    
    if (!storageError) {
      results.checks.storage = `Bucket 'memes' found (Public: ${bucket.public})`;
    } else {
      results.checks.storage = `Error: ${storageError.message}. TIP: Make sure 'memes' bucket exists and RLS policies are configured.`;
    }

    // 3. 检查 Auth 状态
    const { data: { user } } = await supabase.auth.getUser();
    results.checks.user_status = user ? `Logged in as ${user.email}` : "Not logged in (Expected)";

    return NextResponse.json(results);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
