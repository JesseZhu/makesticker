import { createClient as createSupabaseBrowserClient } from "@/lib/supabase";
import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/checkin
 * 查询用户签到状态
 *
 * 认证方式（二选一）:
 * 1. Authorization: Bearer <user-jwt-token>
 * 2. Cookie (浏览器访问，自动使用 session)
 *
 * Response:
 *   {
 *     "has_checked_in": boolean,     // 今天是否已签到
 *     "last_check_in": string,       // 最近签到日期
 *     "total_count": number,         // 总签到次数
 *     "current_streak": number,      // 当前连续签到天数
 *     "longest_streak": number      // 最长连续签到天数
 *   }
 */
export async function GET(request: NextRequest) {
  try {
    let userId: string | null = null;

    // 方式 1: 从 Authorization Header 获取 JWT Token
    const authHeader = request.headers.get("Authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.substring(7);

      // 解析 JWT 获取 user ID (sub claim)
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        userId = payload.sub;
      } catch {
        return NextResponse.json(
          { error: "Invalid token format" },
          { status: 401 }
        );
      }
    }

    // 方式 2: 使用 Cookie Session (浏览器访问)
    if (!userId) {
      const { createClient } = await import("@/utils/supabase/server");
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      userId = user?.id || null;
    }

    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // 查询签到状态
    const supabase = createSupabaseBrowserClient();
    const { data, error } = await supabase.rpc('get_check_in_status', {
      user_uuid: userId
    });

    if (error) {
      console.error("[CheckIn API] Error:", error);
      return NextResponse.json(
        { error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error("[CheckIn API] Unexpected error:", error);
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }
}
