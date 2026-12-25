// Dữ liệu mẫu (SEED_DEMO=true). Chạy lại không nhân đôi: upsert theo khoá duy nhất,
// sự kiện và mẫu đếm người có id cố định theo ngày.
// Không import db.ts: seed truyền client của nó vào.
import type { PrismaClient } from "../generated/prisma/client";
import { stableUuidv7 } from "./ids";
import { addDays, localDate, startOfDay } from "./time";

export async function seedDemo(db: PrismaClient, now = new Date()) {
  const gate = await db.camera.upsert({
    where: { name: "Cổng chính" },
    update: {},
    create: { name: "Cổng chính", location: "Cổng ra vào tầng 1", crowdThreshold: 5, linePosition: 0.5 },
  });
  const lobby = await db.camera.upsert({
    where: { name: "Sảnh lễ tân" },
    update: {},
    create: { name: "Sảnh lễ tân", location: "Sảnh toà A", crowdThreshold: 8, linePosition: 0.4 },
  });

  const people: { id: string; name: string; active: boolean }[] = [];
  for (const [code, name, department, active] of [
    ["NV001", "Nguyễn Văn An", "Kỹ thuật", true],
    ["NV002", "Trần Thị Bình", "Nhân sự", true],
    ["NV003", "Lê Quốc Cường", "Kinh doanh", false],
  ] as const) {
    people.push(
      await db.person.upsert({ where: { code }, update: {}, create: { code, name, department, active, consentAt: now } }),
    );
  }

  const vehicles = [];
  for (const data of [
    { plate: "51G12345", ownerName: people[0].name, personId: people[0].id, type: "Ô tô", status: "ALLOWED" as const },
    { plate: "59X123456", ownerName: people[1].name, personId: people[1].id, type: "Xe máy", status: "ALLOWED" as const },
    { plate: "30A99999", ownerName: "Phạm Văn Dũng", type: "Ô tô", status: "BLOCKED" as const },
  ]) {
    vehicles.push(await db.vehicle.upsert({ where: { plate: data.plate }, update: {}, create: data }));
  }

  const events = [];
  const samples = [];
  const today = localDate(now);
  for (let back = 6; back >= 0; back--) {
    const day = addDays(today, -back);
    const dayNumber = Math.floor(Date.parse(day) / 86_400_000);
    const start = startOfDay(day).getTime();
    for (let hour = 7; hour <= 18; hour++) {
      const at = (minute: number) => new Date(start + hour * 3_600_000 + minute * 60_000);
      const n = dayNumber + hour;
      const camera = n % 2 ? gate : lobby;
      const id = (kind: string, at: Date, suffix = "") => stableUuidv7(`demo-${kind}-${day}-${hour}${suffix}`, at);

      const person = people[n % 3];
      const unknownFace = n % 7 === 0;
      events.push({
        id: id("face", at(5)),
        type: "FACE" as const,
        decision: unknownFace ? ("UNKNOWN" as const) : person.active ? ("GRANTED" as const) : ("DENIED" as const),
        cameraId: camera.id,
        personId: unknownFace ? null : person.id,
        label: unknownFace ? "Không xác định" : person.name,
        score: unknownFace ? null : 0.62,
        createdAt: at(5),
      });

      const vehicle = n % 5 === 0 ? null : vehicles[n % 3];
      events.push({
        id: id("plate", at(20)),
        type: "PLATE" as const,
        decision: !vehicle ? ("UNKNOWN" as const) : vehicle.status === "BLOCKED" ? ("DENIED" as const) : ("GRANTED" as const),
        cameraId: gate.id,
        vehicleId: vehicle?.id ?? null,
        label: vehicle?.plate ?? "43B06789",
        score: 0.91,
        createdAt: at(20),
      });

      events.push({
        id: id("line", at(30)),
        type: "LINE" as const,
        decision: "INFO" as const,
        cameraId: camera.id,
        label: `Vào ${1 + (n % 3)}, ra ${n % 2}`,
        inCount: 1 + (n % 3),
        outCount: n % 2,
        createdAt: at(30),
      });

      if (n % 6 === 0) {
        const count = camera.crowdThreshold + (n % 4);
        events.push({
          id: id("crowd", at(40)),
          type: "CROWD" as const,
          decision: "ALERT" as const,
          cameraId: camera.id,
          label: `Đông người: ${count}/${camera.crowdThreshold}`,
          count,
          createdAt: at(40),
        });
      }

      for (let minute = 0; minute < 60; minute += 10) {
        samples.push({ id: id("sample", at(minute), `-${minute}`), cameraId: camera.id, count: (n + minute / 10) % 9, createdAt: at(minute) });
      }
    }
  }
  // Cửa demo và vài ngày vào ra cho bảng công. Không có webhook nên không mở thiết bị nào.
  const door = await db.door.upsert({
    where: { name: "Cửa chính (demo)" },
    update: {},
    create: { name: "Cửa chính (demo)", location: "Tầng 1" },
  });
  for (let back = 4; back >= 0; back--) {
    const day = addDays(today, -back);
    const dayNumber = Math.floor(Date.parse(day) / 86_400_000);
    const start = startOfDay(day).getTime();
    const pass = (key: string, minutes: number, index: number, decision: "GRANTED" | "DENIED" = "GRANTED") => ({
      id: stableUuidv7(`demo-door-${day}-${key}`, new Date(start + minutes * 60_000)),
      type: "DOOR" as const,
      source: "KIOSK" as const,
      decision,
      reasonCode: decision === "DENIED" ? "INACTIVE" : null,
      liveness: "PASS" as const,
      doorId: door.id,
      personId: people[index].id,
      label: people[index].name,
      createdAt: new Date(start + minutes * 60_000),
    });
    for (const index of [0, 1]) {
      const n = dayNumber + index;
      events.push(pass(`${index}-in`, 7 * 60 + 45 + (n % 4) * 12, index));
      // Thỉnh thoảng quên chấm giờ ra để bảng công có dòng "thiếu".
      if (n % 5 !== 0) events.push(pass(`${index}-out`, 17 * 60 + 15 + (n % 3) * 20, index));
    }
    if (dayNumber % 2) events.push(pass("denied", 9 * 60 + 5, 2, "DENIED"));
  }

  const past = <T extends { createdAt: Date }>(rows: T[]) => rows.filter((r) => r.createdAt <= now);
  await db.event.createMany({ data: past(events), skipDuplicates: true });
  await db.crowdSample.createMany({ data: past(samples), skipDuplicates: true });
}
