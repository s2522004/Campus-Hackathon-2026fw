"use client";

/**
 * 写真から顔を見つけて、顔と髪が大きく写るように正方形に切り抜く。
 * 顔検出は MediaPipe（ブラウザ内で動く。写真は外部に送らない）。
 * 検出モデルと WASM は初回だけ CDN から読み込む。
 * 顔が見つからない・読み込みに失敗したときは null を返す（呼び出し側で元の写真を使う）。
 */
import type { FaceDetector } from "@mediapipe/tasks-vision";

const TASKS_VISION_VERSION = "1.4.0";
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`;
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";

let detectorPromise: Promise<FaceDetector> | null = null;

function getDetector(): Promise<FaceDetector> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(WASM_URL);
      return FaceDetector.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL },
        runningMode: "IMAGE",
        minDetectionConfidence: 0.5,
      });
    })();
    detectorPromise.catch(() => {
      detectorPromise = null; // 次回また試せるようにする
    });
  }
  return detectorPromise;
}

/**
 * @param dataUrl 写真（data URL）
 * @param outputSize 出力の一辺（px）
 * @returns 切り抜いた JPEG の data URL。顔が見つからなければ null
 */
export async function cropFace(dataUrl: string, outputSize = 640): Promise<string | null> {
  try {
    const img = await loadImage(dataUrl);
    const detector = await getDetector();
    const detections = detector.detect(img).detections;
    // 一番大きい顔を使う
    const box = detections
      .map((d) => d.boundingBox)
      .filter((b): b is NonNullable<typeof b> => !!b)
      .sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (!box) return null;

    // 顔の枠は眉〜あごなので、髪まで入るよう広げて少し上にずらす
    const size = Math.min(Math.max(box.width, box.height) * 2.2, img.naturalWidth, img.naturalHeight);
    const cx = box.originX + box.width / 2;
    const cy = box.originY + box.height / 2 - box.height * 0.15;
    const sx = clamp(cx - size / 2, 0, img.naturalWidth - size);
    const sy = clamp(cy - size / 2, 0, img.naturalHeight - size);

    const canvas = document.createElement("canvas");
    canvas.width = outputSize;
    canvas.height = outputSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, sx, sy, size, size, 0, 0, outputSize, outputSize);
    return canvas.toDataURL("image/jpeg", 0.9);
  } catch (e) {
    console.warn("顔の切り抜きに失敗しました", e);
    return null;
  }
}

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), Math.max(min, max));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読み込めませんでした"));
    img.src = src;
  });
}

/**
 * 切り抜き済みの顔写真（cropFace の結果）から、さらに顔だけをアップにする。
 * cropFace は「顔の幅の 2.2 倍・少し上寄り」で切り抜くので、顔は中央やや下・幅の約45%にある。
 * 目・眉・鼻・口が大きく写るように、その周りを正方形で切り抜く（顔検出はやり直さない）。
 */
export async function cropFaceCloseup(dataUrl: string, outputSize = 500): Promise<string | null> {
  try {
    const img = await loadImage(dataUrl);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const size = Math.min(w, h) * 0.62;
    const sx = clamp(w / 2 - size / 2, 0, w - size);
    const sy = clamp(h * 0.56 - size / 2, 0, h - size);
    const canvas = document.createElement("canvas");
    canvas.width = outputSize;
    canvas.height = outputSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, sx, sy, size, size, 0, 0, outputSize, outputSize);
    return canvas.toDataURL("image/jpeg", 0.9);
  } catch {
    return null;
  }
}
