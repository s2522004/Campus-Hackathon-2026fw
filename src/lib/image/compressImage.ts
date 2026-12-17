"use client";

/**
 * 画像をブラウザ内で縮小・圧縮して data URL にする（localStorage に保存できるサイズにするため）。
 * SVG はもともと小さいのでそのまま返す。
 */
export async function compressImageDataUrl(
  source: string | Blob,
  {
    maxSize = 512,
    quality = 0.85,
    format = "webp",
  }: { maxSize?: number; quality?: number; format?: "webp" | "jpeg" } = {},
): Promise<string> {
  const dataUrl = typeof source === "string" ? source : await blobToDataUrl(source);
  if (dataUrl.startsWith("data:image/svg+xml")) return dataUrl;

  const img = await loadImage(dataUrl);
  const ratio = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.round(img.naturalWidth * ratio);
  const height = Math.round(img.naturalHeight * ratio);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);

  if (format === "jpeg") return canvas.toDataURL("image/jpeg", quality);
  const webp = canvas.toDataURL("image/webp", quality);
  // WebP 非対応ブラウザは PNG を返すので JPEG にする
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", quality);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読み込めませんでした"));
    img.src = src;
  });
}
