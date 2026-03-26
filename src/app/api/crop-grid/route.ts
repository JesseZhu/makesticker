import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { detectCellRegions, GRID_COLS, GRID_ROWS, GRID_SIZE, type CellRegion } from "@/lib/crop-grid";

interface CellResult {
  index: number;
  hasContent: boolean;
  imageData: string;
}

/**
 * 九宫格智能裁切接口
 * 接收透明底图片 URL，使用连通组件分析精确裁切每个格子
 */
export async function POST(request: NextRequest) {
  try {
    const { imageUrl } = await request.json();

    if (!imageUrl) {
      return NextResponse.json({ success: false, error: "imageUrl is required" }, { status: 400 });
    }

    // 获取图片（支持 http URL 和本地相对路径）
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    const fullUrl = imageUrl.startsWith("http") ? imageUrl : `${baseUrl}${imageUrl}`;

    const imageRes = await fetch(fullUrl);
    if (!imageRes.ok) {
      throw new Error(`Failed to fetch image: ${imageRes.status}`);
    }
    const imageBuffer = Buffer.from(await imageRes.arrayBuffer());

    // 1. 用 sharp 加载图片并缩放到 GRID_SIZE x GRID_SIZE
    const imgWidth = GRID_SIZE;
    const imgHeight = GRID_SIZE;

    const rgbaBuffer = await sharp(imageBuffer)
      .ensureAlpha()
      .resize(imgWidth, imgHeight, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .raw()
      .toBuffer();

    // 2. 连通组件分析，找到每个格子的内容边界
    const detectedCells = detectCellRegions(rgbaBuffer, imgWidth, imgHeight);

    // 3. 逐个裁切
    const cells: CellResult[] = [];

    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const index = row * GRID_COLS + col;
        const detectedCell = detectedCells[index];

        if (!detectedCell.hasContent) {
          cells.push({ index, hasContent: false, imageData: "" });
          continue;
        }

        const croppedBuffer = await sharp(rgbaBuffer, {
          raw: { width: imgWidth, height: imgHeight, channels: 4 },
        })
          .extract({
            left: detectedCell.cropX,
            top: detectedCell.cropY,
            width: detectedCell.cropW,
            height: detectedCell.cropH,
          })
          .png()
          .toBuffer();

        cells.push({
          index,
          hasContent: true,
          imageData: `data:image/png;base64,${croppedBuffer.toString("base64")}`,
        });
      }
    }

    return NextResponse.json({ success: true, cells });
  } catch (error: any) {
    console.error("[crop-grid] error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "图片裁切失败" },
      { status: 500 },
    );
  }
}
