-- Đổi mọi ID bản ghi (cuid, uuid v4, demo-...) sang UUID v7 và đổi cột sang kiểu uuid. Giữ nguyên liên kết.
-- Phần thời gian của ID mới lấy từ createdAt nên sắp theo id vẫn đúng thứ tự tạo.
-- Một transaction: lỗi ở bất kỳ bước nào thì không có gì thay đổi.
-- Không đổi: Session.id (sha256 của token), khoá ghép (chỉ đổi giá trị cột), modelId (mã model dạng chữ),
-- tokenHash/activationHash/deviceTokenHash, Event.label (tên, biển số, mô tả), LivenessChallenge.state (không chứa ID).
BEGIN;
LOCK TABLE "Role", "User", "Camera", "CameraGroup", "Person", "FaceSample", "Vehicle", "Event", "CrowdSample", "AuditLog", "Door", "LivenessChallenge", "InviteLink", "EnrollmentRequest", "EnrollmentSample", "DoorDelivery", "Alert", "Session", "PeopleDaily", "DoorGrant", "RateLimit", "_CameraToCameraGroup" IN ACCESS EXCLUSIVE MODE;
CREATE TEMP TABLE "uuid_map" ("tbl" TEXT NOT NULL, "old" TEXT NOT NULL, "new" UUID NOT NULL, PRIMARY KEY ("tbl", "old")) ON COMMIT DROP;

-- 48 bit mili giây + phiên bản 7 + số thứ tự trong cùng mili giây + phần ngẫu nhiên. Không cần uuidv7() của PostgreSQL 18.
CREATE FUNCTION pg_temp.time_hex(at TIMESTAMP) RETURNS TEXT AS $$
  SELECT substr(h, 1, 8) || '-' || substr(h, 9, 4)
  FROM (SELECT lpad(to_hex(floor(extract(epoch FROM at) * 1000)::BIGINT), 12, '0') AS h) t
$$ LANGUAGE sql;

-- Dữ liệu mẫu: cùng công thức với stableUuidv7 trong src/lib/ids.ts, để seed chạy lại không nhân đôi.
CREATE FUNCTION pg_temp.new_id(old TEXT, at TIMESTAMP, seq BIGINT) RETURNS UUID AS $$
  SELECT (pg_temp.time_hex(at) || CASE WHEN old LIKE 'demo-%'
    THEN '-7' || substr(md5(old), 1, 3) || '-8' || substr(md5(old), 4, 3) || '-' || substr(md5(old), 7, 12)
    ELSE '-7' || lpad(to_hex(seq % 4096), 3, '0') || substr(gen_random_uuid()::TEXT, 19)
  END)::UUID
$$ LANGUAGE sql VOLATILE;

INSERT INTO "uuid_map" SELECT 'Role', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM (SELECT r."id", COALESCE((SELECT min(u."createdAt") FROM "User" u WHERE u."roleId" = r."id"), now() AT TIME ZONE 'UTC') AS "createdAt" FROM "Role" r) s;
INSERT INTO "uuid_map" SELECT 'User', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "User";
INSERT INTO "uuid_map" SELECT 'Camera', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "Camera";
INSERT INTO "uuid_map" SELECT 'CameraGroup', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "CameraGroup";
INSERT INTO "uuid_map" SELECT 'Person', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "Person";
INSERT INTO "uuid_map" SELECT 'FaceSample', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "FaceSample";
INSERT INTO "uuid_map" SELECT 'Vehicle', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "Vehicle";
INSERT INTO "uuid_map" SELECT 'Event', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "Event";
INSERT INTO "uuid_map" SELECT 'CrowdSample', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "CrowdSample";
INSERT INTO "uuid_map" SELECT 'AuditLog', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "AuditLog";
INSERT INTO "uuid_map" SELECT 'Door', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "Door";
INSERT INTO "uuid_map" SELECT 'LivenessChallenge', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "LivenessChallenge";
INSERT INTO "uuid_map" SELECT 'InviteLink', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "InviteLink";
INSERT INTO "uuid_map" SELECT 'EnrollmentRequest', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "EnrollmentRequest";
INSERT INTO "uuid_map" SELECT 'EnrollmentSample', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM (SELECT s."id", r."createdAt" FROM "EnrollmentSample" s JOIN "EnrollmentRequest" r ON r."id" = s."requestId") s;
INSERT INTO "uuid_map" SELECT 'DoorDelivery', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "DoorDelivery";
INSERT INTO "uuid_map" SELECT 'Alert', "id", pg_temp.new_id("id", "createdAt", row_number() OVER (PARTITION BY "createdAt" ORDER BY "id") - 1) FROM "Alert";
CREATE INDEX ON "uuid_map" ("old");
ANALYZE "uuid_map";

-- ID nằm ngoài khoá ngoại.
-- DoorDelivery: id cũ là khoá chống gửi trùng (unlock_<eventId>...), chuyển sang cột key. Khoá test_/remote_ chứa
-- chuỗi ngẫu nhiên, không trỏ tới bản ghi nào nên giữ; unlock_ của sự kiện đã bị xoá cũng giữ.
ALTER TABLE "DoorDelivery" ADD COLUMN "key" TEXT;
UPDATE "DoorDelivery" SET "key" = "id";
UPDATE "DoorDelivery" d SET "key" = 'unlock_' || m."new" FROM "uuid_map" m WHERE m."tbl" = 'Event' AND d."key" = 'unlock_' || m."old";
ALTER TABLE "DoorDelivery" ALTER COLUMN "key" SET NOT NULL;

-- Thay từng đoạn (tách bởi ':' và dấu cách) trùng khớp nguyên vẹn một ID cũ.
CREATE FUNCTION pg_temp.swap(value TEXT) RETURNS TEXT AS $$
  SELECT COALESCE(string_agg(COALESCE(m."new"::TEXT, part[1]), '' ORDER BY n), '')
  FROM regexp_matches(value, '([^: ]+|[: ]+)', 'g') WITH ORDINALITY AS p(part, n)
  LEFT JOIN LATERAL (SELECT "new" FROM "uuid_map" WHERE "old" = part[1] LIMIT 1) m ON true
$$ LANGUAGE sql;

-- Chỉ các action ghi ID vào target; action khác ghi tên, mã, biển số. ID của bản ghi đã xoá trước đó
-- (không còn gì để ánh xạ) giữ nguyên làm dấu vết.
UPDATE "AuditLog" SET "target" = pg_temp.swap("target")
WHERE "action" IN ('invite.create', 'invite.revoke', 'enrollment.reject', 'door.activation', 'door.grant', 'door.revoke', 'person.deleteFace', 'alerts.ack');
-- Khoá giới hạn tần suất theo link mời và theo cửa (login:... không chứa ID).
UPDATE "RateLimit" SET "key" = pg_temp.swap("key") WHERE "key" LIKE 'invite:%' OR "key" LIKE 'check:%' OR "key" LIKE 'kiosk:%';

ALTER TABLE "User" DROP CONSTRAINT "User_roleId_fkey";
ALTER TABLE "Session" DROP CONSTRAINT "Session_userId_fkey";
ALTER TABLE "FaceSample" DROP CONSTRAINT "FaceSample_personId_fkey";
ALTER TABLE "Vehicle" DROP CONSTRAINT "Vehicle_personId_fkey";
ALTER TABLE "Event" DROP CONSTRAINT "Event_cameraId_fkey";
ALTER TABLE "Event" DROP CONSTRAINT "Event_personId_fkey";
ALTER TABLE "Event" DROP CONSTRAINT "Event_vehicleId_fkey";
ALTER TABLE "Event" DROP CONSTRAINT "Event_doorId_fkey";
ALTER TABLE "CrowdSample" DROP CONSTRAINT "CrowdSample_cameraId_fkey";
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_userId_fkey";
ALTER TABLE "DoorGrant" DROP CONSTRAINT "DoorGrant_doorId_fkey";
ALTER TABLE "DoorGrant" DROP CONSTRAINT "DoorGrant_personId_fkey";
ALTER TABLE "LivenessChallenge" DROP CONSTRAINT "LivenessChallenge_doorId_fkey";
ALTER TABLE "InviteLink" DROP CONSTRAINT "InviteLink_createdById_fkey";
ALTER TABLE "EnrollmentRequest" DROP CONSTRAINT "EnrollmentRequest_inviteId_fkey";
ALTER TABLE "EnrollmentRequest" DROP CONSTRAINT "EnrollmentRequest_reviewedById_fkey";
ALTER TABLE "EnrollmentRequest" DROP CONSTRAINT "EnrollmentRequest_personId_fkey";
ALTER TABLE "EnrollmentSample" DROP CONSTRAINT "EnrollmentSample_requestId_fkey";
ALTER TABLE "DoorDelivery" DROP CONSTRAINT "DoorDelivery_doorId_fkey";
ALTER TABLE "DoorDelivery" DROP CONSTRAINT "DoorDelivery_eventId_fkey";
ALTER TABLE "Alert" DROP CONSTRAINT "Alert_doorId_fkey";
ALTER TABLE "Alert" DROP CONSTRAINT "Alert_eventId_fkey";
ALTER TABLE "Alert" DROP CONSTRAINT "Alert_ackById_fkey";
ALTER TABLE "PeopleDaily" DROP CONSTRAINT "PeopleDaily_cameraId_fkey";
ALTER TABLE "_CameraToCameraGroup" DROP CONSTRAINT "_CameraToCameraGroup_A_fkey";
ALTER TABLE "_CameraToCameraGroup" DROP CONSTRAINT "_CameraToCameraGroup_B_fkey";

UPDATE "User" t SET "roleId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Role' AND t."roleId" = m."old";
UPDATE "Session" t SET "userId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'User' AND t."userId" = m."old";
UPDATE "FaceSample" t SET "personId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Person' AND t."personId" = m."old";
UPDATE "Vehicle" t SET "personId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Person' AND t."personId" = m."old";
UPDATE "Event" t SET "cameraId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Camera' AND t."cameraId" = m."old";
UPDATE "Event" t SET "personId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Person' AND t."personId" = m."old";
UPDATE "Event" t SET "vehicleId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Vehicle' AND t."vehicleId" = m."old";
UPDATE "Event" t SET "doorId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Door' AND t."doorId" = m."old";
UPDATE "CrowdSample" t SET "cameraId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Camera' AND t."cameraId" = m."old";
UPDATE "AuditLog" t SET "userId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'User' AND t."userId" = m."old";
UPDATE "DoorGrant" t SET "doorId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Door' AND t."doorId" = m."old";
UPDATE "DoorGrant" t SET "personId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Person' AND t."personId" = m."old";
UPDATE "LivenessChallenge" t SET "doorId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Door' AND t."doorId" = m."old";
UPDATE "InviteLink" t SET "createdById" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'User' AND t."createdById" = m."old";
UPDATE "EnrollmentRequest" t SET "inviteId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'InviteLink' AND t."inviteId" = m."old";
UPDATE "EnrollmentRequest" t SET "reviewedById" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'User' AND t."reviewedById" = m."old";
UPDATE "EnrollmentRequest" t SET "personId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Person' AND t."personId" = m."old";
UPDATE "EnrollmentSample" t SET "requestId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'EnrollmentRequest' AND t."requestId" = m."old";
UPDATE "DoorDelivery" t SET "doorId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Door' AND t."doorId" = m."old";
UPDATE "DoorDelivery" t SET "eventId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Event' AND t."eventId" = m."old";
UPDATE "Alert" t SET "doorId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Door' AND t."doorId" = m."old";
UPDATE "Alert" t SET "eventId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Event' AND t."eventId" = m."old";
UPDATE "Alert" t SET "ackById" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'User' AND t."ackById" = m."old";
UPDATE "PeopleDaily" t SET "cameraId" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Camera' AND t."cameraId" = m."old";
UPDATE "_CameraToCameraGroup" t SET "A" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Camera' AND t."A" = m."old";
UPDATE "_CameraToCameraGroup" t SET "B" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'CameraGroup' AND t."B" = m."old";

UPDATE "Role" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Role' AND t."id" = m."old";
UPDATE "User" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'User' AND t."id" = m."old";
UPDATE "Camera" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Camera' AND t."id" = m."old";
UPDATE "CameraGroup" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'CameraGroup' AND t."id" = m."old";
UPDATE "Person" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Person' AND t."id" = m."old";
UPDATE "FaceSample" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'FaceSample' AND t."id" = m."old";
UPDATE "Vehicle" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Vehicle' AND t."id" = m."old";
UPDATE "Event" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Event' AND t."id" = m."old";
UPDATE "CrowdSample" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'CrowdSample' AND t."id" = m."old";
UPDATE "AuditLog" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'AuditLog' AND t."id" = m."old";
UPDATE "Door" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Door' AND t."id" = m."old";
UPDATE "LivenessChallenge" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'LivenessChallenge' AND t."id" = m."old";
UPDATE "InviteLink" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'InviteLink' AND t."id" = m."old";
UPDATE "EnrollmentRequest" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'EnrollmentRequest' AND t."id" = m."old";
UPDATE "EnrollmentSample" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'EnrollmentSample' AND t."id" = m."old";
UPDATE "DoorDelivery" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'DoorDelivery' AND t."id" = m."old";
UPDATE "Alert" t SET "id" = m."new" FROM "uuid_map" m WHERE m."tbl" = 'Alert' AND t."id" = m."old";

ALTER TABLE "Role" ALTER COLUMN "id" TYPE UUID USING "id"::UUID;
ALTER TABLE "User" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "roleId" TYPE UUID USING "roleId"::UUID;
ALTER TABLE "Camera" ALTER COLUMN "id" TYPE UUID USING "id"::UUID;
ALTER TABLE "CameraGroup" ALTER COLUMN "id" TYPE UUID USING "id"::UUID;
ALTER TABLE "Person" ALTER COLUMN "id" TYPE UUID USING "id"::UUID;
ALTER TABLE "FaceSample" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "personId" TYPE UUID USING "personId"::UUID;
ALTER TABLE "Vehicle" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "personId" TYPE UUID USING "personId"::UUID;
ALTER TABLE "Event" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "cameraId" TYPE UUID USING "cameraId"::UUID, ALTER COLUMN "personId" TYPE UUID USING "personId"::UUID, ALTER COLUMN "vehicleId" TYPE UUID USING "vehicleId"::UUID, ALTER COLUMN "doorId" TYPE UUID USING "doorId"::UUID;
ALTER TABLE "CrowdSample" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "cameraId" TYPE UUID USING "cameraId"::UUID;
ALTER TABLE "AuditLog" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "userId" TYPE UUID USING "userId"::UUID;
ALTER TABLE "Door" ALTER COLUMN "id" TYPE UUID USING "id"::UUID;
ALTER TABLE "LivenessChallenge" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "doorId" TYPE UUID USING "doorId"::UUID;
ALTER TABLE "InviteLink" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "createdById" TYPE UUID USING "createdById"::UUID;
ALTER TABLE "EnrollmentRequest" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "inviteId" TYPE UUID USING "inviteId"::UUID, ALTER COLUMN "reviewedById" TYPE UUID USING "reviewedById"::UUID, ALTER COLUMN "personId" TYPE UUID USING "personId"::UUID;
ALTER TABLE "EnrollmentSample" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "requestId" TYPE UUID USING "requestId"::UUID;
ALTER TABLE "DoorDelivery" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "doorId" TYPE UUID USING "doorId"::UUID, ALTER COLUMN "eventId" TYPE UUID USING "eventId"::UUID;
ALTER TABLE "Alert" ALTER COLUMN "id" TYPE UUID USING "id"::UUID, ALTER COLUMN "doorId" TYPE UUID USING "doorId"::UUID, ALTER COLUMN "eventId" TYPE UUID USING "eventId"::UUID, ALTER COLUMN "ackById" TYPE UUID USING "ackById"::UUID;
ALTER TABLE "Session" ALTER COLUMN "userId" TYPE UUID USING "userId"::UUID;
ALTER TABLE "DoorGrant" ALTER COLUMN "doorId" TYPE UUID USING "doorId"::UUID, ALTER COLUMN "personId" TYPE UUID USING "personId"::UUID;
ALTER TABLE "PeopleDaily" ALTER COLUMN "cameraId" TYPE UUID USING "cameraId"::UUID;
ALTER TABLE "_CameraToCameraGroup" ALTER COLUMN "A" TYPE UUID USING "A"::UUID, ALTER COLUMN "B" TYPE UUID USING "B"::UUID;

CREATE UNIQUE INDEX "DoorDelivery_key_key" ON "DoorDelivery"("key");

ALTER TABLE "User" ADD CONSTRAINT "User_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FaceSample" ADD CONSTRAINT "FaceSample_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Event" ADD CONSTRAINT "Event_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Event" ADD CONSTRAINT "Event_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Event" ADD CONSTRAINT "Event_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Event" ADD CONSTRAINT "Event_doorId_fkey" FOREIGN KEY ("doorId") REFERENCES "Door"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CrowdSample" ADD CONSTRAINT "CrowdSample_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DoorGrant" ADD CONSTRAINT "DoorGrant_doorId_fkey" FOREIGN KEY ("doorId") REFERENCES "Door"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoorGrant" ADD CONSTRAINT "DoorGrant_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LivenessChallenge" ADD CONSTRAINT "LivenessChallenge_doorId_fkey" FOREIGN KEY ("doorId") REFERENCES "Door"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InviteLink" ADD CONSTRAINT "InviteLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EnrollmentRequest" ADD CONSTRAINT "EnrollmentRequest_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "InviteLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EnrollmentRequest" ADD CONSTRAINT "EnrollmentRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EnrollmentRequest" ADD CONSTRAINT "EnrollmentRequest_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EnrollmentSample" ADD CONSTRAINT "EnrollmentSample_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "EnrollmentRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoorDelivery" ADD CONSTRAINT "DoorDelivery_doorId_fkey" FOREIGN KEY ("doorId") REFERENCES "Door"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoorDelivery" ADD CONSTRAINT "DoorDelivery_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_doorId_fkey" FOREIGN KEY ("doorId") REFERENCES "Door"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_ackById_fkey" FOREIGN KEY ("ackById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PeopleDaily" ADD CONSTRAINT "PeopleDaily_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_CameraToCameraGroup" ADD CONSTRAINT "_CameraToCameraGroup_A_fkey" FOREIGN KEY ("A") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_CameraToCameraGroup" ADD CONSTRAINT "_CameraToCameraGroup_B_fkey" FOREIGN KEY ("B") REFERENCES "CameraGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
