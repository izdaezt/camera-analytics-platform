CREATE TABLE "PersonSighting" (
    "id" UUID NOT NULL,
    "cameraId" UUID NOT NULL,
    "snapshot" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonSighting_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PersonSighting_cameraId_createdAt_idx" ON "PersonSighting"("cameraId", "createdAt");

CREATE INDEX "PersonSighting_createdAt_idx" ON "PersonSighting"("createdAt");

ALTER TABLE "PersonSighting" ADD CONSTRAINT "PersonSighting_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;
