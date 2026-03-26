import JSZip from "jszip";

/**
 * 将白色/浅色背景转为透明
 * threshold: 0-255，白色阈值（默认 240）
 */
export async function removeBackground(
  imageUrl: string,
  threshold = 240,
): Promise<string> {
  const img = await loadImage(imageUrl);
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // 白色或极浅色转为透明
    if (r >= threshold && g >= threshold && b >= threshold) {
      data[i + 3] = 0;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvasToDataUrl(canvas, "image/png");
}

/**
 * 在一个 canvas ImageData 中查找非透明像素的边界
 */
function findContentBounds(
  imageData: ImageData,
  startX: number,
  startY: number,
  cellW: number,
  cellH: number,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const { data, width } = imageData;
  let minX = cellW,
    minY = cellH,
    maxX = -1,
    maxY = -1;

  const maxGlobalX = Math.min(startX + cellW, imageData.width);
  const maxGlobalY = Math.min(startY + cellH, imageData.height);

  for (let globalY = startY; globalY < maxGlobalY; globalY++) {
    for (let globalX = startX; globalX < maxGlobalX; globalX++) {
      const alpha = data[(globalY * width + globalX) * 4 + 3];
      if (alpha > 10) {
        const x = globalX - startX;
        const y = globalY - startY;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  return { minX, minY, maxX, maxY };
}

/**
 * 将透明底图片智能裁剪为 3x3 九宫格
 * 每个格子根据内容边缘裁切，返回 9 个 Data URL
 */
export async function splitIntoGrid(imageUrl: string): Promise<string[]> {
  const COLS = 3;
  const ROWS = 3;
  const CELL_SIZE = 1024 / 3;
  const PADDING = 12;

  const img = await loadImage(imageUrl);

  const offscreen = document.createElement("canvas");
  offscreen.width = img.width;
  offscreen.height = img.height;
  const offCtx = offscreen.getContext("2d")!;
  offCtx.drawImage(img, 0, 0);
  const fullImageData = offCtx.getImageData(0, 0, img.width, img.height);

  const results: string[] = [];

  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const sx = col * Math.floor(CELL_SIZE);
      const sy = row * Math.floor(CELL_SIZE);
      const cellW = col === COLS - 1 ? img.width - sx : Math.floor(CELL_SIZE);
      const cellH = row === ROWS - 1 ? img.height - sy : Math.floor(CELL_SIZE);

      const bounds = findContentBounds(fullImageData, sx, sy, cellW, cellH);

      if (bounds.maxX < 0) {
        results.push("");
        continue;
      }

      const contentW = bounds.maxX - bounds.minX + 1;
      const contentH = bounds.maxY - bounds.minY + 1;

      // ✅ 直接用内容尺寸 + padding，不强制正方形
      const canvasW = contentW + PADDING * 2;
      const canvasH = contentH + PADDING * 2;

      const canvas = document.createElement("canvas");
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, canvasW, canvasH);

      ctx.drawImage(
        img,
        sx + bounds.minX,
        sy + bounds.minY,
        contentW,
        contentH,
        PADDING, // ✅ 直接用 PADDING 作为 destX/Y，无需居中计算
        PADDING,
        contentW,
        contentH,
      );

      results.push(canvasToDataUrl(canvas, "image/png"));
    }
  }

  return results;
}

/**
 * 将多个图片 Data URL 打包为 ZIP 并触发下载
 */
export async function downloadAsZip(
  dataUrls: string[],
  zipFileName = "stickers.zip",
): Promise<void> {
  const zip = new JSZip();

  for (let i = 0; i < dataUrls.length; i++) {
    const parts = dataUrls[i].split(",");
    const base64 = parts[1];
    if (base64) {
      zip.file(`sticker_${String(i + 1).padStart(2, "0")}.png`, base64, {
        base64: true,
      });
    }
  }

  const blob = await zip.generateAsync({ type: "blob" });
  triggerDownload(blob, zipFileName);
}

/**
 * 下载文件：支持 data URL 或外部 URL
 */
export async function downloadAsFile(urlOrDataUrl: string, fileName: string): Promise<void> {
  try {
    let blob: Blob;
    if (urlOrDataUrl.startsWith("data:")) {
      blob = dataURLToBlob(urlOrDataUrl);
    } else {
      const res = await fetch(urlOrDataUrl);
      if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
      blob = await res.blob();
    }
    triggerDownload(blob, fileName);
  } catch (e) {
    console.error("[downloadAsFile] failed:", e);
  }
}

function dataURLToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(",");
  const mime = parts[0].match(/:(.*?);/)?.[1] || "image/png";
  const base64 = parts[1];
  if (!base64) throw new Error("Invalid data URL");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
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

function canvasToDataUrl(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): string {
  return canvas.toDataURL(type, quality);
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
