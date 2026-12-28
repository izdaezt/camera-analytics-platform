-- Đếm thêm lượt xe; mỗi lượt lưu loại, hướng đi và nửa khung. Ảnh cũ là người, không rõ hướng.
ALTER TABLE "PersonSighting" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'person',
ADD COLUMN "direction" TEXT,
ADD COLUMN "side" TEXT;

ALTER TABLE "PeopleDaily" ADD COLUMN "vehicles" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "MonitorMark" ADD COLUMN "vehicles" INTEGER NOT NULL DEFAULT 0;
