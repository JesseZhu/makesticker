"use server";

import { GoogleGenAI, createPartFromBase64 } from "@google/genai";
import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";
import { getStyleById } from "@/lib/styles";

const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

/**
 * 核心生成逻辑：上传 -> 扣费 -> AI 文图生成 -> 上传结果图 -> 持久化
 */
export async function generateMemeAction(formData: FormData) {
  const supabase = await createClient();

  try {
    // 1. 获取并校验用户
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: "Please sign in to generate memes." };
    }

    const file = formData.get("image") as File;
    const styleId = formData.get("style") as string;

    if (!file || !styleId) {
      return { success: false, error: "Image and style are required." };
    }

    const styleConfig = getStyleById(styleId);
    const stylePrompt = styleConfig?.prompt || "Transform this image into a creative sticker";

    // 2. 扣除积分 (调用 SQL 函数)
    const { error: creditError } = await supabase.rpc('deduct_credits', {
      user_uuid: user.id,
      amount: 1
    });

    if (creditError) {
      return { success: false, error: "Insufficient credits or payment required." };
    }

    // 记录生成消费
    await supabase.from('transactions').insert({
      user_id: user.id,
      credit_change: -1,
      remaining: 0,
      status: 'generation'
    });

    // 3. 上传原图到 Supabase Storage
    const fileExt = file.name.split('.').pop();
    const fileName = `${user.id}/${Date.now()}.${fileExt}`;
    const { error: uploadError } = await supabase.storage
      .from('memes')
      .upload(fileName, file);

    if (uploadError) throw uploadError;

    // 获取原图公共 URL
    const { data: { publicUrl: originalUrl } } = supabase.storage
      .from('memes')
      .getPublicUrl(fileName);

    // 4. 将图片转为 base64 用于 Gemini
    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = file.type || "image/png";

    // 5. 调用 Gemini 生成图片 + 文案
    const generationPrompt = `${stylePrompt}. Keep the main subject clearly recognizable. Generate a high-quality sticker version of this image.`;
    console.log("[generate-meme] generationPrompt:", generationPrompt);

    const response = await genAI.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: [
        {
          parts: [
            createPartFromBase64(base64, mimeType),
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
        // 尝试解析 JSON 文案
        try {
          const parsed = JSON.parse(part.text.replace(/```json/g, "").replace(/```/g, "").trim());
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
    let generatedUrl = originalUrl;

    if (generatedImageBase64) {
      const imageBuffer = Buffer.from(generatedImageBase64, "base64");
      const generatedFileName = `${user.id}/${Date.now()}_generated.png`;

      const { error: generatedUploadError } = await supabase.storage
        .from('memes')
        .upload(generatedFileName, imageBuffer, {
          contentType: 'image/png',
          upsert: false,
        });

      if (!generatedUploadError) {
        const { data: { publicUrl } } = supabase.storage
          .from('memes')
          .getPublicUrl(generatedFileName);
        generatedUrl = publicUrl;
      } else {
        console.error("[generate-meme] failed to upload generated image:", generatedUploadError);
      }
    }

    // 7. 存入数据库
    const { error: dbError } = await supabase.from('memes').insert({
      user_id: user.id,
      original_url: originalUrl,
      style: styleId,
      prompt: generationPrompt,
      captions,
      generated_url: generatedUrl,
    });

    if (dbError) throw dbError;

    revalidatePath("/");
    return {
      success: true,
      captions,
      imageUrl: generatedUrl,
    };

  } catch (error: any) {
    console.error("Critical Error:", error);
    return { success: false, error: error.message || "Something went wrong" };
  }
}
