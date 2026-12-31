// Truy vấn đọc cho trang Giám sát. Không tự kiểm tra quyền; không bao giờ select rtspUser/rtspSecret.
import { translateError } from "@/i18n/messages/errors";
import { formatDateTime } from "@/components/labels";
import { translator, type Locale } from "@/i18n/core";
import { common, eventLabel } from "@/i18n/messages/common";
import { monitor } from "@/i18n/messages/monitor";
import type { MonitorStatus } from "./contracts";
import { db } from "./db";
import { isUuid } from "./ids";
import { sourceState } from "./monitor-state";
import { localDate } from "./time";

const ALERTS = 10;

export const monitorGroups = () => db.cameraGroup.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });

export async function monitorStatus(groupId: string, locale: Locale): Promise<MonitorStatus> {
  if (!isUuid(groupId)) return { cameras: [], alerts: [] };
  const day = localDate(new Date());
  const cameras = await db.camera.findMany({
    where: { active: true, groups: { some: { id: groupId } } },
    select: {
      id: true, name: true, location: true, crowdThreshold: true, source: true, detect: true, paused: true,
      peopleDaily: { where: { day }, select: { total: true, vehicles: true } },
    },
    orderBy: { name: "asc" },
  });
  const where = { type: "CROWD" as const, source: "LIVE" as const, cameraId: { in: cameras.map((c) => c.id) } };
  const events = await db.event.findMany({
    where,
    select: { id: true, type: true, label: true, inCount: true, outCount: true, createdAt: true, camera: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: ALERTS,
  });
  const images = await db.event.findMany({ where: { id: { in: events.map((e) => e.id) }, snapshot: { not: null } }, select: { id: true } });
  const withImage = new Set(images.map((e) => e.id));
  const t = translator(common, locale);
  // Vòng giám sát lưu mã lỗi của web; câu do dịch vụ AI trả (tiếng Việt) thì dịch theo bảng lỗi chung.
  const own = translator(monitor, locale);
  const sourceError = (error: string) => (Object.hasOwn(monitor.vi, error) ? own(error as keyof typeof monitor.vi) : translateError(error, locale));
  return {
    cameras: cameras.map(({ peopleDaily, paused, ...camera }) => {
      const rtsp = camera.source === "RTSP";
      // Tạm dừng lấy theo database để trang đổi ngay, không chờ lượt giám sát sau.
      const live = rtsp && !paused ? sourceState(camera.id) : null;
      return {
        ...camera,
        total: peopleDaily[0]?.total ?? 0,
        vehicles: peopleDaily[0]?.vehicles ?? 0,
        // Vừa chạy lại: kết quả cũ còn là "paused" thì coi là đang nối.
        state: rtsp && paused ? "paused" : live && (live.state === "paused" ? "connecting" : live.state),
        error: live?.error ? sourceError(live.error) : null,
        count: camera.detect && live?.state === "running" ? live.count : null,
      };
    }),
    alerts: events.map((e) => ({
      id: e.id,
      cameraName: e.camera?.name ?? "",
      label: eventLabel(e, t),
      time: formatDateTime(e.createdAt, locale),
      hasSnapshot: withImage.has(e.id),
    })),
  };
}
