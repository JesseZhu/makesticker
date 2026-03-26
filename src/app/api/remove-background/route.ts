import { NextResponse } from "next/server";

/**
 * 背景移除接口
 * 切换逻辑：
 *   MOCK_REMOVE_BG=true         → 返回本地 mock 图片（开发调试）
 *   REMOVE_BG_PROVIDER=clipdrop → ClipDrop API
 *   REMOVE_BG_PROVIDER=poof     → Poof.bg API
 *
 * API Docs:
 *   ClipDrop: https://clipdrop.co/apis/docs/remove-background
 *   Poof.bg:  https://docs.poof.bg/api-reference/remove-background
 */
export async function POST(request: Request) {
  try {
    const { imageUrl } = await request.json();

    if (!imageUrl) {
      return NextResponse.json(
        { success: false, error: "imageUrl is required" },
        { status: 400 },
      );
    }

    // ─── Mock 模式 ─────────────────────────────────────────────────────────────
    if (process.env.MOCK_REMOVE_BG === "true") {
      const baseUrl =
        process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
      return NextResponse.json({
        success: true,
        transparentDataUrl: `${baseUrl}/mock/raw_tran.png`,
      });
    }
    // ─────────────────────────────────────────────────────────────────────────

    // ─── 获取原始图片 ─────────────────────────────────────────────────────────
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    const fullUrl = imageUrl.startsWith("http")
      ? imageUrl
      : `${baseUrl}${imageUrl}`;
    console.log(`[remove-background] Fetching image from: ${fullUrl}`);
    const imageRes = await fetch(fullUrl);
    if (!imageRes.ok) {
      throw new Error(`Failed to fetch image: ${imageRes.status}`);
    }
    const imageBuffer = await imageRes.arrayBuffer();
    const mimeType = imageRes.headers.get("content-type") || "image/png";

    const provider = process.env.REMOVE_BG_PROVIDER || "clipdrop";
    let transparentDataUrl: string;

    // ─── ClipDrop ─────────────────────────────────────────────────────────────
    if (provider === "clipdrop") {
      const apiKey = process.env.CLIPDROP_API_KEY;
      if (!apiKey) {
        return NextResponse.json(
          { success: false, error: "CLIPDROP_API_KEY is not configured" },
          { status: 500 },
        );
      }

      const formData = new FormData();
      formData.append(
        "image_file",
        new Blob([imageBuffer], { type: mimeType }),
        "image.png",
      );

      const res = await fetch("https://clipdrop-api.co/remove-background/v1", {
        method: "POST",
        headers: { "x-api-key": apiKey },
        body: formData,
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`ClipDrop error: ${res.status} - ${errorText}`);
      }

      const resultBuffer = await res.arrayBuffer();
      const base64 = Buffer.from(resultBuffer).toString("base64");
      transparentDataUrl = `data:image/png;base64,${base64}`;
    }
    // ─── Poof.bg ──────────────────────────────────────────────────────────────
    else if (provider === "poof") {
      const apiKey = process.env.POOF_API_KEY;
      if (!apiKey) {
        return NextResponse.json(
          { success: false, error: "POOF_API_KEY is not configured" },
          { status: 500 },
        );
      }

      const formData = new FormData();
      formData.append(
        "image_file",
        new Blob([imageBuffer], { type: mimeType }),
        "image.png",
      );
      // crop=true: API 直接裁到主体边界
      formData.append("crop", "true");
      formData.append("format", "png");
      formData.append("channels", "rgba");

      const res = await fetch("https://api.poof.bg/v1/remove", {
        method: "POST",
        headers: { "x-api-key": apiKey },
        body: formData,
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Poof error: ${res.status} - ${errorText}`);
      }

      const resultBuffer = await res.arrayBuffer();
      const base64 = Buffer.from(resultBuffer).toString("base64");
      transparentDataUrl = `data:image/png;base64,${base64}`;
    } else {
      return NextResponse.json(
        { success: false, error: `Unknown provider: ${provider}` },
        { status: 400 },
      );
    }

    return NextResponse.json({ success: true, transparentDataUrl });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 },
    );
  }
}
