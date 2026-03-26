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
 *
 * GET  /api/remove-background?url=... → 下载去掉背景后的 PNG 图片（触发下载）
 * POST /api/remove-background         → 返回 { transparentDataUrl }（Base64 data URL）
 */

async function doRemoveBg(
  imageBuffer: ArrayBuffer,
  mimeType: string,
): Promise<ArrayBuffer> {
  const provider = process.env.REMOVE_BG_PROVIDER || "clipdrop";

  if (provider === "clipdrop") {
    const apiKey = process.env.CLIPDROP_API_KEY;
    if (!apiKey) throw new Error("CLIPDROP_API_KEY is not configured");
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
    if (!res.ok) throw new Error(`ClipDrop error: ${res.status}`);
    return res.arrayBuffer();
  }

  if (provider === "poof") {
    const apiKey = process.env.POOF_API_KEY;
    if (!apiKey) throw new Error("POOF_API_KEY is not configured");
    const formData = new FormData();
    formData.append(
      "image_file",
      new Blob([imageBuffer], { type: mimeType }),
      "image.png",
    );
    formData.append("crop", "true");
    formData.append("format", "png");
    formData.append("channels", "rgba");
    const res = await fetch("https://api.poof.bg/v1/remove", {
      method: "POST",
      headers: { "x-api-key": apiKey },
      body: formData,
    });
    if (!res.ok) throw new Error(`Poof error: ${res.status}`);
    return res.arrayBuffer();
  }

  throw new Error(`Unknown provider: ${provider}`);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const imageUrl = searchParams.get("url");

  if (!imageUrl) {
    return new Response("url parameter is required", { status: 400 });
  }

  try {
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    const fullUrl = imageUrl.startsWith("http")
      ? imageUrl
      : `${baseUrl}${imageUrl}`;

    const imageRes = await fetch(fullUrl);
    if (!imageRes.ok) {
      throw new Error(`Failed to fetch image: ${imageRes.status}`);
    }
    const imageBuffer = await imageRes.arrayBuffer();
    const mimeType = imageRes.headers.get("content-type") || "image/png";

    const resultBuffer = await doRemoveBg(imageBuffer, mimeType);

    return new Response(resultBuffer, {
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": `attachment; filename="sticker_transparent.png"`,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error";
    return new Response(message, { status: 500 });
  }
}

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
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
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

    const resultBuffer = await doRemoveBg(imageBuffer, mimeType);
    const base64 = Buffer.from(resultBuffer).toString("base64");
    const transparentDataUrl = `data:image/png;base64,${base64}`;

    return NextResponse.json({ success: true, transparentDataUrl });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}
