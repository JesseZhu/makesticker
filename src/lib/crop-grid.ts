export const GRID_SIZE = 1024;
export const GRID_COLS = 3;
export const GRID_ROWS = 3;

const ALPHA_MIN = 1;
const NOISE_COMPONENT_AREA = 8;
const CROP_PADDING = 5;

export interface CellRegion {
  index: number;
  hasContent: boolean;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
}

interface ComponentBounds {
  area: number;
  centerX: number;
  centerY: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface CellBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function getGridLine(index: number, segments: number, size: number) {
  return Math.round((index * size) / segments);
}

export function getCellBounds(index: number, width: number, height: number): CellBounds {
  const row = Math.floor(index / GRID_COLS);
  const col = index % GRID_COLS;

  return {
    left: getGridLine(col, GRID_COLS, width),
    top: getGridLine(row, GRID_ROWS, height),
    right: getGridLine(col + 1, GRID_COLS, width),
    bottom: getGridLine(row + 1, GRID_ROWS, height),
  };
}

function getCellIndexForPoint(x: number, y: number, width: number, height: number) {
  const col = Math.min(GRID_COLS - 1, Math.max(0, Math.floor((x * GRID_COLS) / width)));
  const row = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor((y * GRID_ROWS) / height)));

  return row * GRID_COLS + col;
}

function collectConnectedComponents(data: Uint8Array, width: number, height: number) {
  const visited = new Uint8Array(width * height);
  const components: ComponentBounds[] = [];
  const neighbors = [
    -width - 1,
    -width,
    -width + 1,
    -1,
    1,
    width - 1,
    width,
    width + 1,
  ];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (visited[start] || data[start * 4 + 3] < ALPHA_MIN) {
        continue;
      }

      const stack = [start];
      visited[start] = 1;

      let area = 0;
      let minX = x;
      let minY = y;
      let maxX = x;
      let maxY = y;
      let sumX = 0;
      let sumY = 0;

      while (stack.length > 0) {
        const current = stack.pop()!;
        const currentY = Math.floor(current / width);
        const currentX = current % width;

        area += 1;
        sumX += currentX;
        sumY += currentY;
        if (currentX < minX) minX = currentX;
        if (currentY < minY) minY = currentY;
        if (currentX > maxX) maxX = currentX;
        if (currentY > maxY) maxY = currentY;

        const onLeftEdge = currentX === 0;
        const onRightEdge = currentX === width - 1;

        for (const offset of neighbors) {
          if (
            (onLeftEdge && (offset === -width - 1 || offset === -1 || offset === width - 1)) ||
            (onRightEdge && (offset === -width + 1 || offset === 1 || offset === width + 1))
          ) {
            continue;
          }

          const next = current + offset;
          if (next < 0 || next >= width * height || visited[next] || data[next * 4 + 3] < ALPHA_MIN) {
            continue;
          }

          visited[next] = 1;
          stack.push(next);
        }
      }

      if (area < NOISE_COMPONENT_AREA) {
        continue;
      }

      components.push({
        area,
        centerX: sumX / area,
        centerY: sumY / area,
        minX,
        minY,
        maxX,
        maxY,
      });
    }
  }

  return components;
}

export function detectCellRegions(data: Uint8Array, width: number, height: number): CellRegion[] {
  const cells = Array.from({ length: GRID_COLS * GRID_ROWS }, (_, index) => {
    const bounds = getCellBounds(index, width, height);

    return {
      index,
      hasContent: false,
      cropX: bounds.left,
      cropY: bounds.top,
      cropW: bounds.right - bounds.left,
      cropH: bounds.bottom - bounds.top,
    };
  });

  const aggregateBounds = Array.from({ length: cells.length }, () => ({
    minX: width,
    minY: height,
    maxX: -1,
    maxY: -1,
  }));

  for (const component of collectConnectedComponents(data, width, height)) {
    const cellIndex = getCellIndexForPoint(component.centerX, component.centerY, width, height);
    const aggregate = aggregateBounds[cellIndex];

    cells[cellIndex].hasContent = true;
    if (component.minX < aggregate.minX) aggregate.minX = component.minX;
    if (component.minY < aggregate.minY) aggregate.minY = component.minY;
    if (component.maxX > aggregate.maxX) aggregate.maxX = component.maxX;
    if (component.maxY > aggregate.maxY) aggregate.maxY = component.maxY;
  }

  return cells.map((cell) => {
    if (!cell.hasContent) {
      return cell;
    }

    const bounds = aggregateBounds[cell.index];
    const cropX = Math.max(0, bounds.minX - CROP_PADDING);
    const cropY = Math.max(0, bounds.minY - CROP_PADDING);
    const cropRight = Math.min(width, bounds.maxX + CROP_PADDING + 1);
    const cropBottom = Math.min(height, bounds.maxY + CROP_PADDING + 1);

    return {
      ...cell,
      cropX,
      cropY,
      cropW: Math.max(1, cropRight - cropX),
      cropH: Math.max(1, cropBottom - cropY),
    };
  });
}
