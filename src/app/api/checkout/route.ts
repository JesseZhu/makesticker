import { createCheckout } from "@/lib/creem";
import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

/**
 * 手动实现的 Checkout 路由
 * 取代 SDK 默认处理器，以获得 100% 的掌控力和详细报错
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const productId = searchParams.get("productId");
  const referenceId = searchParams.get("referenceId");

  if (!productId || !referenceId) {
    return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user || user.id !== referenceId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    console.log(`[API Checkout] Creating session for product: ${productId}`);
    const session = await createCheckout(productId, user.id, user.email || "");

    if (session && session.checkoutUrl) {
      return NextResponse.redirect(session.checkoutUrl);
    } else {
      throw new Error("Creem did not return a checkout URL");
    }
  } catch (error: any) {
    console.error("[API Checkout Error]:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
