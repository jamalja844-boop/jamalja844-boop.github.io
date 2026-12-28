-- AlterTable
ALTER TABLE "VideoProject" ADD COLUMN     "look" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "place" TEXT,
ADD COLUMN     "renderHash" TEXT,
ADD COLUMN     "renderedAt" TIMESTAMP(3),
ADD COLUMN     "source" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "VideoTake" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "sceneId" TEXT,
    "kind" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT,
    "voiceId" TEXT,
    "text" TEXT,
    "prompt" TEXT,
    "status" TEXT NOT NULL DEFAULT 'WACHT',
    "externalId" TEXT,
    "path" TEXT,
    "assetId" TEXT,
    "seconds" DECIMAL(8,3),
    "words" JSONB,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "units" INTEGER,
    "estimate" DECIMAL(10,4),
    "cost" DECIMAL(10,4),
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "VideoTake_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VideoVoice" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'ELEVENLABS',
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "language" TEXT,
    "previewUrl" TEXT,
    "owner" TEXT,
    "consentText" TEXT,
    "consentBy" TEXT,
    "consentAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VideoVoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VideoTake_projectId_kind_idx" ON "VideoTake"("projectId", "kind");

-- CreateIndex
CREATE INDEX "VideoTake_status_idx" ON "VideoTake"("status");

-- CreateIndex
CREATE INDEX "VideoTake_createdAt_idx" ON "VideoTake"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "VideoVoice_externalId_key" ON "VideoVoice"("externalId");

-- AddForeignKey
ALTER TABLE "VideoTake" ADD CONSTRAINT "VideoTake_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "VideoProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

