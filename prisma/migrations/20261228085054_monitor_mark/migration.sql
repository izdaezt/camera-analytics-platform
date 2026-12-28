-- CreateTable
CREATE TABLE "MonitorMark" (
    "cameraId" UUID NOT NULL,
    "run" TEXT NOT NULL,
    "people" INTEGER NOT NULL DEFAULT 0,
    "sighting" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MonitorMark_pkey" PRIMARY KEY ("cameraId")
);

-- AddForeignKey
ALTER TABLE "MonitorMark" ADD CONSTRAINT "MonitorMark_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;
