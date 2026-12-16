"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

interface CameraCaptureProps {
  /** 撮影した画像（JPEG の data URL） */
  onCapture: (dataUrl: string) => void;
  onClose: () => void;
}

/**
 * カメラで自分の顔を撮影する。
 * getUserMedia は HTTPS か localhost でしか動かないので、使えないときはメッセージを出す。
 */
export function CameraCapture({ onCapture, onClose }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("このブラウザではカメラを使えません。「写真を選ぶ」から画像を選んでください");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1280 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setReady(true);
        }
      } catch (e) {
        const denied = e instanceof DOMException && e.name === "NotAllowedError";
        setError(
          denied
            ? "カメラの使用が許可されていません。ブラウザの設定でカメラを許可してください"
            : "カメラを起動できませんでした",
        );
      }
    }

    start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  function handleCapture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    // 顔が中心に来るよう、中央を正方形に切り抜く
    const size = Math.min(video.videoWidth, video.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, (video.videoWidth - size) / 2, (video.videoHeight - size) / 2, size, size, 0, 0, size, size);
    onCapture(canvas.toDataURL("image/jpeg", 0.92));
  }

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <div className="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-xl bg-slate-900">
        {/* 鏡のように見えるよう左右反転して表示（保存する画像は反転しない） */}
        <video ref={videoRef} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
        {ready && (
          <div className="pointer-events-none absolute inset-[18%] rounded-full border-2 border-dashed border-white/70" />
        )}
        {!ready && !error && (
          <p className="absolute inset-0 flex items-center justify-center text-xs text-white/80">カメラを起動中…</p>
        )}
      </div>

      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : (
        <p className="text-center text-xs text-slate-500">顔を枠の中に入れて、明るい場所で正面から撮影してください</p>
      )}

      <div className="flex justify-center gap-2">
        <button
          type="button"
          onClick={handleCapture}
          disabled={!ready}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Camera className="h-3.5 w-3.5" />
          撮影する
        </button>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          <X className="h-3.5 w-3.5" />
          閉じる
        </button>
      </div>
    </div>
  );
}
