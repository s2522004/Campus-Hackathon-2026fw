/**
 * 生成画像に「手描き風の仕上げ」をかける（ブラウザ内の画像処理。AI は使わないので無料枠も使わない）。
 * AI 生成画像らしさ（ツルツルの質感・強いコントラスト・均一すぎる面）を和らげる試作（E3）。
 *
 *  1. 線画：明るさの変化が大きいところ（輪郭）を、こげ茶色で軽くなぞる
 *  2. 色味：彩度を少し下げ、黒を持ち上げて、マット（つや消し）で少し温かい色に
 *  3. 粒感：紙のような細かいざらつきを足す
 */
export interface IllustrationFinishOptions {
  /** 線の濃さ（0〜1） */
  lineStrength?: number;
  /** 粒感の強さ（明るさの ±値） */
  grain?: number;
}

const LINE_COLOR = [52, 36, 30] as const;

export async function applyIllustrationFinish(
  dataUrl: string,
  { lineStrength = 0.55, grain = 6 }: IllustrationFinishOptions = {},
): Promise<string> {
  const img = await loadImage(dataUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0);
  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;

  // 明るさ（3x3 でぼかして、細かいノイズを線にしないようにする）
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  const blur = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += lum[(y + dy) * w + x + dx];
      blur[y * w + x] = sum / 9;
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let r = px[i * 4];
      let g = px[i * 4 + 1];
      let b = px[i * 4 + 2];

      // 2. 色味：彩度を 88% に、黒を持ち上げ、少し暖色へ
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * 0.88;
      g = l + (g - l) * 0.88;
      b = l + (b - l) * 0.88;
      r = r * 0.9 + 18;
      g = g * 0.9 + 15;
      b = b * 0.9 + 10;

      // 1. 線画（Sobel で輪郭の強さを出す）
      if (x > 1 && y > 1 && x < w - 2 && y < h - 2) {
        const gx =
          -blur[i - w - 1] - 2 * blur[i - 1] - blur[i + w - 1] + blur[i - w + 1] + 2 * blur[i + 1] + blur[i + w + 1];
        const gy =
          -blur[i - w - 1] - 2 * blur[i - w] - blur[i - w + 1] + blur[i + w - 1] + 2 * blur[i + w] + blur[i + w + 1];
        const line = smoothstep(40, 110, Math.hypot(gx, gy)) * lineStrength;
        r += (LINE_COLOR[0] - r) * line;
        g += (LINE_COLOR[1] - g) * line;
        b += (LINE_COLOR[2] - b) * line;
      }

      // 3. 粒感
      const n = (Math.random() - 0.5) * 2 * grain;
      px[i * 4] = clamp(r + n);
      px[i * 4 + 1] = clamp(g + n);
      px[i * 4 + 2] = clamp(b + n);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.9);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読み込めませんでした"));
    img.src = src;
  });
}
