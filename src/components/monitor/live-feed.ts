"use client";

import { useEffect, useState } from "react";
import type { Box } from "@/lib/contracts";

export type LiveFrame = { image: Blob; boxes: { box: Box; trackId: number }[]; analyzed: number; runs: number };
type Listener = (frame: LiveFrame) => void;
export type LiveFeed = { subscribe: (id: string, listener: Listener) => () => void };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Tách luồng thành gói: một dòng JSON {id, size, boxes, analyzed, runs} rồi tới `size` byte JPEG. */
async function read(body: ReadableStream<Uint8Array>, deliver: (id: string, frame: LiveFrame) => void) {
  const reader = body.getReader();
  let buffer = new Uint8Array(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const joined = new Uint8Array(buffer.length + value.length);
    joined.set(buffer);
    joined.set(value, buffer.length);
    buffer = joined;
    for (;;) {
      const newline = buffer.indexOf(10);
      if (newline < 0) break;
      const head = JSON.parse(new TextDecoder().decode(buffer.subarray(0, newline))) as { id: string; size: number; boxes: LiveFrame["boxes"]; analyzed: number; runs: number };
      const end = newline + 1 + head.size;
      if (buffer.length < end) break;
      deliver(head.id, { image: new Blob([buffer.slice(newline + 1, end)], { type: "image/jpeg" }), boxes: head.boxes, analyzed: head.analyzed, runs: head.runs });
      buffer = buffer.slice(end);
    }
  }
}

/** `cameras` là danh sách mã camera RTSP ghép thành chuỗi: đổi danh sách thì nối lại. */
export function useLiveFeed(groupId: string, cameras: string, enabled: boolean): LiveFeed {
  const [{ feed, listeners }] = useState(() => {
    const listeners = new Map<string, Listener>();
    const feed: LiveFeed = {
      subscribe: (id, listener) => {
        listeners.set(id, listener);
        return () => void listeners.delete(id);
      },
    };
    return { feed, listeners };
  });

  useEffect(() => {
    if (!enabled || !cameras) return;
    const controller = new AbortController();
    void (async () => {
      while (!controller.signal.aborted) {
        let delay = 2000;
        if (!document.hidden) {
          const hidden = new AbortController();
          const onHide = () => document.hidden && hidden.abort();
          document.addEventListener("visibilitychange", onHide);
          try {
            const response = await fetch(`/api/monitor/stream?group=${encodeURIComponent(groupId)}`, {
              signal: AbortSignal.any([controller.signal, hidden.signal]),
            });
            if (response.status === 401 || response.status === 403) break;
            if (response.ok && response.body) {
              await read(response.body, (id, frame) => listeners.get(id)?.(frame));
              delay = 0; // hết lượt một phút: nối lại ngay
            }
          } catch {
            // mất kết nối hoặc tab bị ẩn: thử lại
          } finally {
            document.removeEventListener("visibilitychange", onHide);
          }
        }
        await sleep(delay);
      }
    })();
    return () => controller.abort();
  }, [groupId, cameras, enabled, listeners]);

  return feed;
}
