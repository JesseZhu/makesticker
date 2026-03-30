import { NextResponse } from "next/server";
import { GoogleGenAI, createPartFromBase64 } from "@google/genai";
import { getStyleById } from "@/lib/styles";
import { getModelById } from "@/lib/models";
import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";

const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

/**
 * 生成接口
 * 前端调用此接口，携带 styleId + modelId + image(base64)
 * 后端根据 styleId 查找 prompt，调用大模型生成图片
 *
 * 设置 MOCK_GENERATE=true 可开启 mock 模式，返回测试图片，不消耗积分
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { styleId, modelId, imageBase64, mimeType } = body;

    if (!styleId || !modelId) {
      return NextResponse.json(
        {
          success: false,
          error: "styleId and modelId are required",
        },
        { status: 400 },
      );
    }

    // Mock 模式：直接返回测试图片，不扣积分
    if (process.env.MOCK_GENERATE === "true") {
      console.log("[generate] MOCK mode enabled, returning test data");
      return NextResponse.json({
        success: true,
        imageUrl: "/mock/raw.png",
        captions: {
          top: "MOCK TOP",
          bottom: "MOCK BOTTOM",
          reasoning: "Mock mode - no real generation",
        },
      });
    }

    if (!imageBase64) {
      return NextResponse.json(
        {
          success: false,
          error: "imageBase64 is required",
        },
        { status: 400 },
      );
    }

    // 1. 获取并校验用户
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { success: false, error: "Please sign in to generate stickers." },
        { status: 401 },
      );
    }

    // 2. 扣除积分（前端已扣，此处仅记录消费）
    const modelConfig = getModelById(modelId);
    const creditsUsed = modelConfig?.credits || 1;

    // 记录消费
    await supabase.from("transactions").insert({
      user_id: user.id,
      credit_change: -creditsUsed,
      remaining: 0,
      status: "generation",
    });

    // 3. 根据 styleId 查找 prompt
    const styleConfig = getStyleById(styleId);
    const stylePrompt =
      styleConfig?.prompt || "Transform this image into a creative sticker";
    const generationPrompt = `${stylePrompt}. Keep the main subject clearly recognizable. Generate a high-quality sticker version of this image.`;
    console.log("[generate] generationPrompt:", generationPrompt);
    console.log("[generate] modelId:", modelId);
    console.log("[generate] styleId:", styleId);

    // 4. 根据 modelId 选择模型
    const modelName = modelConfig?.apiModelId || "gemini-2.5-flash-image";

    // 5. 调用 Gemini 生成图片 + 文案
    const response = await genAI.models.generateContent({
      model: modelName,
      contents: [
        {
          parts: [
            createPartFromBase64(imageBase64, mimeType || "image/png"),
            { text: generationPrompt },
          ],
        },
      ],
      config: {
        responseModalities: ["TEXT", "IMAGE"],
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];

    // 从响应中提取生成的图片 base64 和文案
    let generatedImageBase64: string | null = null;
    let topText = "";
    let bottomText = "";
    let reasoning = "";

    for (const part of parts) {
      if (part.inlineData?.data) {
        generatedImageBase64 = part.inlineData.data;
      }
      if (part.text) {
        try {
          const parsed = JSON.parse(
            part.text
              .replace(/```json/g, "")
              .replace(/```/g, "")
              .trim(),
          );
          topText = parsed.top || "";
          bottomText = parsed.bottom || "";
          reasoning = parsed.reasoning || "";
        } catch {
          if (!reasoning) reasoning = part.text;
        }
      }
    }

    const captions = { top: topText, bottom: bottomText, reasoning };

    // 6. 上传生成的图片到 Supabase Storage
    let generatedUrl = "";

    if (generatedImageBase64) {
      const imageBuffer = Buffer.from(generatedImageBase64, "base64");
      const generatedFileName = `${user.id}/${Date.now()}_generated.png`;

      const { error: uploadError } = await supabase.storage
        .from("memes")
        .upload(generatedFileName, imageBuffer, {
          contentType: "image/png",
          upsert: false,
        });

      if (!uploadError) {
        const {
          data: { publicUrl },
        } = supabase.storage.from("memes").getPublicUrl(generatedFileName);
        generatedUrl = publicUrl;
      } else {
        console.error(
          "[generate] failed to upload generated image:",
          uploadError,
        );
      }
    }

    // 7. 存入数据库
    const { error: dbError } = await supabase.from("memes").insert({
      user_id: user.id,
      original_url: "", // 前端未传原图 URL，留空
      style: styleId,
      prompt: generationPrompt,
      captions,
      generated_url: generatedUrl,
    });

    if (dbError) {
      console.error("[generate] failed to insert meme record:", dbError);
    }

    revalidatePath("/");

    return NextResponse.json({
      success: true,
      captions,
      imageUrl: generatedUrl,
    });
  } catch (err: any) {
    console.error("[generate] Critical Error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Something went wrong" },
      { status: 500 },
    );
  }
}
