"use server";

import { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } from "@google/generative-ai";
import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";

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
    const style = formData.get("style") as string;

    if (!file || !style) {
      return { success: false, error: "Image and style are required." };
    }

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

    // 4. 调用 Gemini 1.5 Flash
    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    const model = genAI.getGenerativeModel({ 
      model: "gemini-1.5-flash",
      systemInstruction: "You are a witty meme creator. Generate humorous 'top' and 'bottom' captions for the provided image in JSON format.",
    });

    const prompt = `Analyze this image for a ${style} style meme. Return JSON: { "top": string, "bottom": string, "reasoning": string }`;
    const result = await model.generateContent([
      { inlineData: { data: base64, mimeType: file.type } },
      prompt
    ]);

    const response = await result.response;
    let text = response.text().replace(/```json/g, "").replace(/```/g, "").trim();
    const captions = JSON.parse(text);

    // 5. 保存记录到数据库
    const { error: dbError } = await supabase.from('memes').insert({
      user_id: user.id,
      original_url: publicUrl,
      style: style,
      prompt: captions.reasoning,
      captions: captions,
      generated_url: publicUrl, // 目前先用原图展示，风格化由 Nano Banana 处理
    });

    if (dbError) throw dbError;

    revalidatePath("/");
    return {
      success: true,
      captions,
      imageUrl: publicUrl,
    };

  } catch (error: any) {
    console.error("Critical Error:", error);
    return { success: false, error: error.message || "Something went wrong" };
  }
}
