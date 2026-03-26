function canvasToDataUrl(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): string {
  return canvas.toDataURL(type, quality);
}

type ContentBounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/**
 * 在指定区域内查找非透明像素的边界
 */
function findContentBounds(
  imageData: ImageData,
  startX: number,
  startY: number,
  cellW: number,
  cellH: number,
  alphaThreshold = 10,
): ContentBounds | null {
  const { data, width, height } = imageData;
  const left = clamp(startX, 0, width);
  const top = clamp(startY, 0, height);
  const right = clamp(startX + cellW, 0, width);
  const bottom = clamp(startY + cellH, 0, height);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;

  for (let globalY = top; globalY < bottom; globalY++) {
    for (let globalX = left; globalX < right; globalX++) {
      const i = (globalY * width + globalX) * 4;
      const alpha = data[i + 3];
      if (alpha > alphaThreshold) {
        if (globalX < minX) minX = globalX;
        if (globalX > maxX) maxX = globalX;
        if (globalY < minY) minY = globalY;
        if (globalY > maxY) maxY = globalY;
      }
    }
  }

  if (maxX < 0 || maxY < 0) {
    return null;
  }

  return { minX, minY, maxX, maxY };
}

/**
 * 将透明底图片智能裁剪为 3x3 九宫格
 * 每个格子根据内容边缘裁切，返回 9 个 Data URL
 */
export async function splitIntoGrid(
  imageUrl: string,
  cols = 3,
  rows = 3,
): Promise<string[]> {
  const img = await loadImage(imageUrl);
  const cellW = img.width / cols;
  const cellH = img.height / rows;
  const results: string[] = [];

  // 绘制到离屏 canvas 以便读取像素
  const offscreen = document.createElement("canvas");
  offscreen.width = img.width;
  offscreen.height = img.height;
  const offCtx = offscreen.getContext("2d")!;
  offCtx.drawImage(img, 0, 0);
  const fullImageData = offCtx.getImageData(0, 0, img.width, img.height);

  const alphaThreshold = 8;
  const padding = 12;
  const bleedX = Math.max(8, Math.round(cellW * 0.05));
  const bleedY = Math.max(8, Math.round(cellH * 0.05));

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const baseLeft = Math.floor(col * cellW);
      const baseTop = Math.floor(row * cellH);
      const baseRight =
        col === cols - 1 ? img.width : Math.floor((col + 1) * cellW);
      const baseBottom =
        row === rows - 1 ? img.height : Math.floor((row + 1) * cellH);

      const scanLeft = col === 0 ? baseLeft : baseLeft - bleedX;
      const scanTop = row === 0 ? baseTop : baseTop - bleedY;
      const scanRight = col === cols - 1 ? baseRight : baseRight + bleedX;
      const scanBottom = row === rows - 1 ? baseBottom : baseBottom + bleedY;

      const bounds = findContentBounds(
        fullImageData,
        scanLeft,
        scanTop,
        scanRight - scanLeft,
        scanBottom - scanTop,
        alphaThreshold,
      );

      if (!bounds) {
        results.push("");
        continue;
      }

      const cropLeft = clamp(bounds.minX - padding, 0, img.width - 1);
      const cropTop = clamp(bounds.minY - padding, 0, img.height - 1);
      const cropRight = clamp(bounds.maxX + padding, 0, img.width - 1);
      const cropBottom = clamp(bounds.maxY + padding, 0, img.height - 1);
      const contentW = cropRight - cropLeft + 1;
      const contentH = cropBottom - cropTop + 1;

      const canvas = document.createElement("canvas");
      canvas.width = contentW;
      canvas.height = contentH;
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, contentW, contentH);

      ctx.drawImage(
        img,
        cropLeft,
        cropTop,
        contentW,
        contentH,
        0,
        0,
        contentW,
        contentH,
      );

      results.push(canvasToDataUrl(canvas, "image/png"));
    }
  }

  return results;
}

// ─── helpers ────────────────────────────────────────────────────────────────

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}
