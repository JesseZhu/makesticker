import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";

function isEmailOtpType(type: string | null): type is EmailOtpType {
  return type === "signup" || type === "invite" || type === "magiclink" || type === "recovery" || type === "email_change" || type === "email";
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const nextPath = type === "recovery" ? "/auth/reset-password" : "/";
  const nextUrl = new URL(nextPath, origin);
  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return NextResponse.redirect(nextUrl.toString());
    }

    console.error("[auth/callback] exchangeCodeForSession failed:", error);
  }

  if (tokenHash && isEmailOtpType(type)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });

    if (!error) {
      return NextResponse.redirect(nextUrl.toString());
    }

    console.error("[auth/callback] verifyOtp failed:", error);
  }

  return NextResponse.redirect(`${origin}/auth/auth-code-error`);
}
