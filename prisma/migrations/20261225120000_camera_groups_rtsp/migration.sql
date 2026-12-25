CREATE TYPE "CameraSource" AS ENUM ('BROWSER', 'RTSP');

ALTER TABLE "Camera"
  ADD COLUMN "source" "CameraSource" NOT NULL DEFAULT 'BROWSER',
  ADD COLUMN "rtspUrl" TEXT,
  ADD COLUMN "rtspUser" TEXT,
  ADD COLUMN "rtspSecret" TEXT;

CREATE TABLE "CameraGroup" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CameraGroup_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CameraGroup_name_key" ON "CameraGroup"("name");

CREATE TABLE "_CameraToCameraGroup" (
  "A" TEXT NOT NULL,
  "B" TEXT NOT NULL,
  CONSTRAINT "_CameraToCameraGroup_AB_pkey" PRIMARY KEY ("A", "B"),
  CONSTRAINT "_CameraToCameraGroup_A_fkey" FOREIGN KEY ("A") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "_CameraToCameraGroup_B_fkey" FOREIGN KEY ("B") REFERENCES "CameraGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "_CameraToCameraGroup_B_index" ON "_CameraToCameraGroup"("B");

CREATE TABLE "PeopleDaily" (
  "cameraId" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "total" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "PeopleDaily_pkey" PRIMARY KEY ("cameraId", "day"),
  CONSTRAINT "PeopleDaily_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
