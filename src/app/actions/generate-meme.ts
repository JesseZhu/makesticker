"use server";

import { GoogleGenerativeAI } from "@google/generative-ai";
import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";
import { getStyleById } from "@/lib/styles";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

/**
 * 核心生成逻辑：上传 -> 扣费 -> AI 分析 -> 持久化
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
    const stylePrompt = styleConfig?.prompt || "";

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

    // 3. 上传图片到 Supabase Storage
    const fileExt = file.name.split('.').pop();
    const fileName = `${user.id}/${Date.now()}.${fileExt}`;
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from('memes')
      .upload(fileName, file);

    if (uploadError) throw uploadError;

    // 获取公共 URL
    const { data: { publicUrl } } = supabase.storage
      .from('memes')
      .getPublicUrl(fileName);

    // 4. 将图片转为 base64 用于 Gemini 分析
    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = file.type || "image/png";

    // 5. 调用 Gemini 生成 caption (文字) 和风格化处理
    const textModel = genAI.getGenerativeModel({
      model: "gemini-2.0-flash-preview-05-20",
      systemInstruction: `You are a witty meme creator. Generate humorous 'top' and 'bottom' captions for the provided image in ${styleConfig?.name || styleId} style. Return JSON: { "top": string, "bottom": string, "reasoning": string }`,
    });

    const captionPrompt = stylePrompt
      ? `Analyze this image and apply ${stylePrompt} style. Return JSON: { "top": string, "bottom": string, "reasoning": string }`
      : `Create a funny sticker caption for this image. Return JSON: { "top": string, "bottom": string, "reasoning": string }`;

    const captionResult = await textModel.generateContent([
      { inlineData: { data: base64, mimeType } },
      captionPrompt
    ]);

    const captionResponse = await captionResult.response;
    let captionText = captionResponse.text().replace(/```json/g, "").replace(/```/g, "").trim();
    const captions = JSON.parse(captionText);

    // 使用原始上传的图片作为最终结果
    const generatedPublicUrl = publicUrl;
    const { error: dbError } = await supabase.from('memes').insert({
      user_id: user.id,
      original_url: publicUrl,
      style: styleId,
      prompt: captionPrompt,
      captions: captions,
      generated_url: generatedPublicUrl,
    });

    if (dbError) throw dbError;

    revalidatePath("/");
    return {
      success: true,
      captions,
      imageUrl: generatedPublicUrl,
    };

  } catch (error: any) {
    console.error("Critical Error:", error);
    return { success: false, error: error.message || "Something went wrong" };
  }
}
