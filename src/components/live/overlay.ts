import type { Translate } from "@/i18n/core";
import type { CommonT } from "@/i18n/messages/common";
import type { views } from "@/i18n/messages/views";
import type { AnalyzeResult, Box } from "@/lib/contracts";

// Màu cố định vì vẽ đè lên video, không theo giao diện sáng/tối.
const COLOR = { GRANTED: "#22c55e", DENIED: "#ef4444", UNKNOWN: "#facc15", ALERT: "#ef4444", INFO: "#38bdf8" };

// Toạ độ server theo khung KHÔNG lật; khi video hiện kiểu gương thì chỉ lật khung vẽ, chữ giữ xuôi.
export function drawOverlay(
  canvas: HTMLCanvasElement, result: AnalyzeResult | null, line: number | null, mirrored: boolean,
  t: CommonT, v: Translate<keyof (typeof views)["vi"]>,
) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const g = canvas.getContext("2d");
  if (!g) return;
  g.scale(ratio, ratio);
  g.font = "600 13px system-ui, sans-serif";
  g.textBaseline = "middle";

  const label = (text: string, x: number, y: number, color: string) => {
    const w = g.measureText(text).width + 10;
    const left = Math.max(0, Math.min(x, width - w));
    const top = y - 20 < 0 ? y : y - 20;
    g.fillStyle = color;
    g.fillRect(left, top, w, 20);
    g.fillStyle = "#0a0a0a";
    g.fillText(text, left + 5, top + 11);
  };
  const box = ([x, y, w, h]: Box, color: string, text?: string) => {
    const left = (mirrored ? 1 - x - w : x) * width;
    g.strokeStyle = color;
    g.lineWidth = 2.5;
    g.strokeRect(left, y * height, w * width, h * height);
    if (text) label(text, left, y * height, color);
  };

  if (line !== null) {
    const x = (mirrored ? 1 - line : line) * width;
    g.save();
    g.setLineDash([8, 6]);
    g.strokeStyle = "#fff";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, height);
    g.stroke();
    g.restore();
    // "Vào" = đi từ trái sang phải trên khung gốc.
    label(v(mirrored ? "live.lineInLeft" : "live.lineInRight"), x - 25, height, "#ffffff");
  }
  result?.crowd?.boxes.forEach((p) => box(p.box, COLOR.INFO, `#${p.trackId}`));
  result?.faces.forEach((f) => box(f.box, COLOR[f.decision], `${f.name ?? v("live.unknown")}${f.name ? ` · ${t(`decision.${f.decision}`)}` : ""}`));
  result?.plates.forEach((p) => box(p.box, COLOR[p.decision], `${p.text} · ${t(`decision.${p.decision}`)}`));
}
