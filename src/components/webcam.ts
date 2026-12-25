"use client";

import { useT } from "@/i18n/client";
import type { Locale } from "@/i18n/core";
import { translateError } from "@/i18n/messages/errors";
import { views } from "@/i18n/messages/views";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export type WebcamState = "off" | "starting" | "on" | "hidden";

type CameraError = "cameraError.denied" | "cameraError.notFound" | "cameraError.busy" | "cameraError.generic" | "cameraError.ended";

function cameraError(e: unknown): CameraError {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "cameraError.denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "cameraError.notFound";
  if (name === "NotReadableError") return "cameraError.busy";
  return "cameraError.generic";
}

// Mở, đổi và dừng webcam. Luôn dừng khi rời trang hoặc ẩn tab.
export function useWebcam(videoRef: RefObject<HTMLVideoElement | null>) {
  const [state, setState] = useState<WebcamState>("off");
  const t = useT(views);
  const [error, setError] = useState<CameraError | "">("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);

  const release = useCallback(() => {
    generation.current++;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, [videoRef]);

  const stop = useCallback(() => {
    release();
    setState("off");
  }, [release]);

  const listDevices = useCallback(async () => {
    const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []);
    setDevices((all ?? []).filter((d) => d.kind === "videoinput" && d.deviceId));
  }, []);

  const start = useCallback(
    async (wanted?: string) => {
      release();
      const mine = generation.current;
      setError("");
      setState("starting");
      try {
        const next = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...(wanted ? { deviceId: { exact: wanted } } : {}) },
        });
        // Đã rời trang hoặc bấm dừng trong lúc chờ cấp quyền.
        if (mine !== generation.current || !videoRef.current) return next.getTracks().forEach((t) => t.stop());
        stream.current = next;
        const track = next.getVideoTracks()[0];
        track.addEventListener("ended", () => {
          if (mine !== generation.current) return;
          stop();
          setError("cameraError.ended");
        });
        setDeviceId(track.getSettings().deviceId ?? wanted ?? "");
        videoRef.current.srcObject = next;
        await videoRef.current.play().catch(() => {});
        if (mine !== generation.current) return;
        setState("on");
        await listDevices();
      } catch (e) {
        if (mine !== generation.current) return;
        setState("off");
        setError(cameraError(e));
      }
    },
    [release, stop, listDevices, videoRef],
  );

  const select = useCallback(
    (id: string) => {
      setDeviceId(id);
      if (stream.current) void start(id);
    },
    [start],
  );

  useEffect(() => {
    void listDevices();
    const media = navigator.mediaDevices;
    media?.addEventListener("devicechange", listDevices);
    const onHidden = () => {
      if (document.hidden && (stream.current || generation.current)) {
        const wasActive = stream.current !== null;
        release();
        setState((s) => (wasActive || s === "starting" ? "hidden" : s));
      }
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      media?.removeEventListener("devicechange", listDevices);
      document.removeEventListener("visibilitychange", onHidden);
      release();
    };
  }, [listDevices, release]);

  return { state, error: error && t(error), devices, deviceId, start, stop, select };
}

// Khung JPEG đúng chiều của nguồn (không lật), cạnh dài tối đa 960.
export function toJpeg(source: HTMLVideoElement | ImageBitmap, max = 960, quality = 0.85): Promise<Blob> {
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff"; // PNG trong suốt không thành nền đen
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Không tạo được ảnh"))), "image/jpeg", quality),
  );
}

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export function imageFileError(file: File, locale: Locale = "vi") {
  // Cùng câu với server nên dùng chung từ điển lỗi.
  if (!IMAGE_TYPES.includes(file.type)) return `${translateError("Chỉ nhận ảnh JPEG, PNG hoặc WebP", locale)}.`;
  if (file.size > MAX_IMAGE_BYTES) return locale === "en" ? "The image is too large (8 MB maximum)." : "Ảnh quá lớn (tối đa 8 MB).";
  return "";
}

// Ảnh đăng ký: tối đa 15 tấm gửi một lần, mỗi tấm <= 240 KB để cả request dưới 4 MB.
export const ENROLL_SIDE = 720;
const ENROLL_BYTES = 240 * 1024;
export async function enrollJpeg(source: HTMLVideoElement | ImageBitmap): Promise<File> {
  let blob = await toJpeg(source, ENROLL_SIDE);
  for (const [side, quality] of [[720, 0.7], [640, 0.6], [480, 0.6]]) {
    if (blob.size <= ENROLL_BYTES) break;
    blob = await toJpeg(source, side, quality);
  }
  return new File([blob], "face.jpg", { type: "image/jpeg" });
}
