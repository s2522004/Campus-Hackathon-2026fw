/**
 * 生成画像の背景（無地）を透明にする処理など、アバター画像を 3D 表示に使うための画像処理。
 * 2.5D 表示（AvatarStage25D）とお部屋（RoomScene）で使う。
 */

/**
 * 画像のふちとつながっている背景色の部分を透明にする（塗りつぶし）。
 * 人物とつながっていない背景だけを消すので、背景と似た色の肌や服が欠けにくい。
 */
export function removeBackground(img: HTMLImageElement): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = createCanvas(size);
  ctx.drawImage(img, 0, 0, size, size);
  const imageData = ctx.getImageData(0, 0, size, size);
  const px = imageData.data;

  // 背景色＝上のふちと、左右のふちの上半分の平均
  // （上半身の構図では体が下のふちにかかるので、下側は使わない）
  let r = 0, g = 0, b = 0, n = 0;
  const addSample = (x: number, y: number) => {
    const o = (y * size + x) * 4;
    r += px[o]; g += px[o + 1]; b += px[o + 2]; n++;
  };
  for (let i = 0; i < size; i++) addSample(i, 0);
  for (let i = 0; i < size / 2; i++) {
    addSample(0, i);
    addSample(size - 1, i);
  }
  r /= n; g /= n; b /= n;
  const tolerance = 42;
  const isBackground = (o: number) =>
    Math.abs(px[o] - r) + Math.abs(px[o + 1] - g) + Math.abs(px[o + 2] - b) < tolerance * 1.8;

  // ふちから幅優先で塗りつぶし
  const mask = new Uint8Array(size * size); // 1 = 背景
  const queue = new Int32Array(size * size);
  let head = 0, tail = 0;
  const push = (x: number, y: number) => {
    const idx = y * size + x;
    if (mask[idx] || !isBackground(idx * 4)) return;
    mask[idx] = 1;
    queue[tail++] = idx;
  };
  // 塗りつぶしの出発点も、背景色を測った所（上のふち・左右のふちの上半分）だけにする。
  // 下のふちは服なので、出発点にすると白いシャツや明るい服が背景と間違われて透けてしまう。
  // 体の横の背景（左右の下のほう）は、上からつながっているのでそのまま消える。
  for (let i = 0; i < size; i++) push(i, 0);
  for (let i = 0; i < size / 2; i++) {
    push(0, i);
    push(size - 1, i);
  }
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % size, y = (idx - x) / size;
    if (x > 0) push(x - 1, y);
    if (x < size - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < size - 1) push(x, y + 1);
  }

  // 背景の割合が少なすぎる（＝背景が無地でない）ときは元の画像のまま
  if (tail < size * size * 0.15) return canvas;

  // 境目がギザギザにならないよう、周囲 3x3 の平均で透明度を決める
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bg = 0, count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          bg += mask[ny * size + nx]; count++;
        }
      }
      px[(y * size + x) * 4 + 3] = Math.round(255 * (1 - bg / count));
    }
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/**
 * 全身画像の足元に残った「床の影」を消す（removeBackground のあとに使う）。
 * AI が足元に影を描くことがあり、背景より暗いので塗りつぶしでは消えずに横へ伸びて見える。
 * 脚の幅（体の下のほう）より横にはみ出している、いちばん下の帯の部分だけを透明にする。
 * 服や靴の色は見ないので、グレーの服などが消えることはない。
 */
export function removeFloorShadow(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const px = imageData.data;
  const opaque = (x: number, y: number) => px[(y * width + x) * 4 + 3] > 128;

  // 人物の上端と下端
  let top = -1, bottom = -1;
  for (let y = 0; y < height && top < 0; y++) for (let x = 0; x < width; x++) if (opaque(x, y)) { top = y; break; }
  for (let y = height - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < width; x++) if (opaque(x, y)) { bottom = y; break; }
  if (top < 0 || bottom - top < 20) return canvas;
  const figure = bottom - top;

  // 脚の幅：体の高さの 70〜85% あたり（すねのあたり。影はまだかからない）
  let left = width, right = -1;
  for (let y = Math.round(top + figure * 0.7); y <= Math.round(top + figure * 0.85); y++) {
    for (let x = 0; x < width; x++) {
      if (!opaque(x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  if (right < 0) return canvas;
  const pad = Math.round((right - left) * 0.15) + 4; // 靴のつま先が少し外に出るぶん

  // いちばん下の帯（足元）で、脚の幅より外は消す
  for (let y = Math.round(top + figure * 0.88); y <= bottom; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= left - pad && x <= right + pad) continue;
      px[(y * width + x) * 4 + 3] = 0;
    }
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読み込めませんでした"));
    img.src = src;
  });
}

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas を使えません");
  return [canvas, ctx];
}

/** 透明なまわりを切り落とす（全身画像の余白を取って、足元を画像の下ぴったりにする） */
export function trimTransparent(source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = source.getContext("2d");
  if (!ctx) return source;
  const { width, height } = source;
  const px = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (px[(y * width + x) * 4 + 3] > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return source;
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  out.getContext("2d")?.drawImage(source, minX, minY, w, h, 0, 0, w, h);
  return out;
}
