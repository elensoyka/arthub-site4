function canvas(width, height) {
  if(typeof document==='undefined')return new OffscreenCanvas(width,height);
  const result = document.createElement('canvas');
  result.width = width;
  result.height = height;
  return result;
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Locate dark caption backplates on a small pixel grid. Candidate boxes must
// surround bright text, so letterboxing and plain black shapes are ignored.
function captionBoxes(image, darkness) {
  const {data, width, height} = image;
  const scale = Math.min(1, 820 / width, 580 / height);
  const w = Math.max(1, Math.floor(width * scale));
  const h = Math.max(1, Math.floor(height * scale));
  const labels = new Int32Array(w * h);
  const queue = new Int32Array(w * h);
  const intensity = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = Math.min(height - 1, Math.floor((y + 0.5) * height / h)) * width;
    for (let x = 0; x < w; x++) {
      const pos = (row + Math.min(width - 1, Math.floor((x + 0.5) * width / w))) * 4;
      const index = y * w + x;
      const maximum = Math.max(data[pos], data[pos + 1], data[pos + 2]);
      labels[index] = maximum < darkness ? -1 : 0;
      intensity[index] = (data[pos] + 2 * data[pos + 1] + data[pos + 2]) >> 2;
    }
  }
  const boxes = [];
  let id = 0;
  for (let index = 0; index < labels.length; index++) {
    if (labels[index] !== -1) continue;
    id++;
    let head = 0, tail = 1;
    let left = w, right = 0, top = h, bottom = 0;
    queue[0] = index;
    labels[index] = id;
    while (head < tail) {
      const pixel = queue[head++];
      const x = pixel % w, y = Math.floor(pixel / w);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (x && labels[pixel - 1] === -1) { labels[pixel - 1] = id; queue[tail++] = pixel - 1; }
      if (x < w - 1 && labels[pixel + 1] === -1) { labels[pixel + 1] = id; queue[tail++] = pixel + 1; }
      if (y && labels[pixel - w] === -1) { labels[pixel - w] = id; queue[tail++] = pixel - w; }
      if (y < h - 1 && labels[pixel + w] === -1) { labels[pixel + w] = id; queue[tail++] = pixel + w; }
    }
    const bw = right - left + 1, bh = bottom - top + 1;
    const midpoint = (left + right + 1) / (2 * w);
    if (bw < Math.max(18, w * 0.05) || bh < 5 || bw < 1.7 * bh ||
        Math.abs(midpoint - 0.5) > 0.33 || tail < 0.38 * bw * bh || bh > w * 0.34) continue;

    // The contour often widens at the line break in two-line YouTube captions.
    const edges = new Int16Array(bh * 2);
    let white = 0, inside = 0, textRows = 0;
    for (let y = top; y <= bottom; y++) {
      const row = y * w;
      let a = left, b = right;
      while (a <= b && labels[row + a] !== id) a++;
      while (b >= a && labels[row + b] !== id) b--;
      edges[(y - top) * 2] = a;
      edges[(y - top) * 2 + 1] = b;
      let rowWhite = 0;
      for (let x = a; x <= b; x++) if (intensity[row + x] > 155) rowWhite++;
      inside += Math.max(0, b - a + 1);
      white += rowWhite;
      if (rowWhite >= 2) textRows++;
    }
    const whiteRate = white / Math.max(inside, 1);
    if (whiteRate < 0.021 || whiteRate > 0.48 || textRows < Math.max(3, bh * 0.23)) continue;
    const score = white * (1 - Math.abs(midpoint - 0.5)) * (tail / (bw * bh));
    boxes.push({left, right, top, bottom, edges, score});
  }

  if (!boxes.length) return null;
  boxes.sort((a, b) => b.score - a.score);
  const first = boxes[0];
  const nearby = boxes.filter(box => {
    const gap = Math.max(first.top - box.bottom, box.top - first.bottom, 0);
    const overlap = Math.min(first.right, box.right) - Math.max(first.left, box.left) + 1;
    return gap <= (first.bottom - first.top + 1) * 0.55 && overlap > 0 && box.score > first.score * 0.09;
  });
  return {boxes: nearby, w, h, darkness};
}

export function captionImage(sourceCanvas, {top = 0.70, bottom = 1} = {}) {
  if (!sourceCanvas.width || !sourceCanvas.height) throw new Error('Пустой кадр для OCR');
  const sh = sourceCanvas.height, sw = sourceCanvas.width;
  const start = clamp(Math.floor(sh * top), 0, sh - 1);
  const end = clamp(Math.ceil(sh * bottom), start + 1, sh);
  const height = end - start;
  // Cap the pixel budget for the "whole frame" preset on large phone recordings.
  const scale = Math.min(1, 2560 / sw, Math.sqrt(2600000 / (sw * height)));
  const band = canvas(Math.max(1, Math.round(sw * scale)), Math.max(1, Math.round(height * scale)));
  const context = band.getContext('2d', {willReadFrequently: true});
  context.drawImage(sourceCanvas, 0, start, sw, height, 0, 0, band.width, band.height);
  const image = context.getImageData(0, 0, band.width, band.height);
  const found = captionBoxes(image, 24) || captionBoxes(image, 56);
  if (!found) return band;

  const {boxes, w, h} = found;
  const sx = band.width / w, sy = band.height / h;
  const x0 = Math.floor(Math.min(...boxes.map(b => b.left)) * sx);
  const y0 = Math.floor(Math.min(...boxes.map(b => b.top)) * sy);
  const x1 = Math.ceil((Math.max(...boxes.map(b => b.right)) + 1) * sx);
  const y1 = Math.ceil((Math.max(...boxes.map(b => b.bottom)) + 1) * sy);
  const border = 8;
  const result = canvas(x1 - x0 + 2 * border, y1 - y0 + 2 * border);
  const ctx = result.getContext('2d');
  const pixels = ctx.createImageData(result.width, result.height);
  pixels.data.fill(255);
  for (const box of boxes) {
    for (let y = Math.floor(box.top * sy); y < Math.ceil((box.bottom + 1) * sy); y++) {
      const row = clamp(Math.floor(y / sy), box.top, box.bottom) - box.top;
      const projectedLeft = Math.floor(box.edges[row * 2] * sx);
      const projectedRight = Math.ceil((box.edges[row * 2 + 1] + 1) * sx);
      const margin = Math.max(2, Math.ceil(2 * sx));
      const rowOffset = y * image.width;
      const darkAt = x => {
        const i = (rowOffset + x) * 4;
        return Math.max(image.data[i], image.data[i + 1], image.data[i + 2]) < found.darkness;
      };
      let left = clamp(projectedLeft - margin, x0, x1);
      let right = clamp(projectedRight + margin, x0, x1) - 1;
      while (left < right && !darkAt(left)) left++;
      while (right > left && !darkAt(right)) right--;
      // At backplate corners a sampled neighbour may belong to a different row.
      if (left > projectedLeft + margin || right < projectedRight - margin) continue;
      for (let x = left; x < right; x++) {
        const i = (y * band.width + x) * 4;
        const j = ((y - y0 + border) * result.width + x - x0 + border) * 4;
        const luma = (image.data[i] + 2 * image.data[i + 1] + image.data[i + 2]) / 4;
        // Invert with a gentle contrast stretch to preserve anti-aliased strokes.
        const value = clamp((210 - luma) * 1.68, 0, 255);
        pixels.data[j] = pixels.data[j + 1] = pixels.data[j + 2] = value;
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
  band.width = band.height = 1;
  const lineHeight = Math.min(...boxes.map(box => (box.bottom - box.top + 1) * sy));
  if (lineHeight < 32 && result.width < 1700) {
    const enlarged = canvas(result.width * 2, result.height * 2);
    const enlargedContext = enlarged.getContext('2d');
    enlargedContext.imageSmoothingQuality = 'high';
    enlargedContext.drawImage(result, 0, 0, enlarged.width, enlarged.height);
    result.width = result.height = 1;
    return enlarged;
  }
  return result;
}
