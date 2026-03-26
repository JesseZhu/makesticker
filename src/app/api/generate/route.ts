import { NextResponse } from "next/server";
import { getStyleById } from "@/lib/styles";

/**
 * 生成接口
 * 前端调用此接口，携带 styleId + modelId
 * 后端根据 styleId 查找 prompt，调用大模型生成图片
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { styleId, modelId } = body;

    if (!styleId || !modelId) {
      return NextResponse.json(
        { success: false, error: "styleId and modelId are required" },
        { status: 400 },
      );
    }

    // 1. 根据 styleId 查找 prompt
    const styleConfig = getStyleById(styleId);
    const prompt = styleConfig?.prompt || `Transform this image into ${styleId} style sticker`;

    // 2. 根据 modelId 选择模型（后续接入真实 AI 时扩展）
    const modelMap: Record<string, string> = {
      "gemini-flash": "gemini-1.5-flash",
      "gemini-pro": "gemini-1.5-pro",
    };
    const modelName = modelMap[modelId] || modelMap["gemini-flash"];

    // ─── TODO: 接入真实大模型 ───────────────────────────────────────────────
    // const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");
    // const model = genAI.getGenerativeModel({ model: modelName });
    // const result = await model.generateContent([...]);
    // const imageBase64 = result.response.imageBytes;
    // ─────────────────────────────────────────────────────────────────────────

    // Mock: 模拟大模型调用延时（3 秒）
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // Mock: 返回本地图片作为"大模型生成结果"
    return NextResponse.json({
      success: true,
      // 后续改为返回 base64 图片或上传到 storage 后的 URL
      imageUrl: "/mock/raw.png",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 },
    );
  }
}
