-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "doorDirection" "DoorDirection",
ADD COLUMN     "repeatedAt" TIMESTAMP(3)[] DEFAULT ARRAY[]::TIMESTAMP(3)[];

-- Sự kiện cũ: lấy chiều hiện tại của cửa (cửa đã xoá trước đó thì không còn biết được).
UPDATE "Event" e SET "doorDirection" = d."direction" FROM "Door" d WHERE e."doorId" = d."id";

-- Mọi nơi ghi sự kiện ở cửa đều được lưu chiều tại thời điểm ghi, để xoá hay đổi cửa không đổi bảng công.
CREATE FUNCTION "event_door_direction"() RETURNS trigger AS $$
BEGIN
  IF NEW."doorId" IS NOT NULL AND NEW."doorDirection" IS NULL THEN
    SELECT "direction" INTO NEW."doorDirection" FROM "Door" WHERE "id" = NEW."doorId";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Event_door_direction" BEFORE INSERT ON "Event"
FOR EACH ROW EXECUTE FUNCTION "event_door_direction"();
