-- AlterTable
ALTER TABLE "SocialPost" DROP COLUMN "channels",
DROP COLUMN "external",
DROP COLUMN "metrics",
ADD COLUMN     "approvedHash" TEXT,
ADD COLUMN     "design" JSONB,
ADD COLUMN     "link" TEXT,
ADD COLUMN     "origin" TEXT NOT NULL DEFAULT 'HANDMATIG',
ADD COLUMN     "place" TEXT,
ADD COLUMN     "ratio" TEXT NOT NULL DEFAULT '4:5',
ADD COLUMN     "title" TEXT,
ADD COLUMN     "topic" TEXT;

-- CreateTable
CREATE TABLE "SocialAccount" (
    "id" TEXT NOT NULL,
    "via" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "handle" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "present" BOOLEAN NOT NULL DEFAULT true,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "syncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialTarget" (
    "id" TEXT NOT NULL,
    "postId" TEXT,
    "accountId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'WACHT',
    "step" JSONB NOT NULL DEFAULT '{}',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMP(3),
    "externalId" TEXT,
    "url" TEXT,
    "format" TEXT,
    "text" TEXT,
    "error" TEXT,
    "publishedAt" TIMESTAMP(3),
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "metricsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialComment" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "targetId" TEXT,
    "externalId" TEXT NOT NULL,
    "parentId" TEXT,
    "author" TEXT,
    "own" BOOLEAN NOT NULL DEFAULT false,
    "text" TEXT NOT NULL,
    "url" TEXT,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'NIEUW',
    "at" TIMESTAMP(3) NOT NULL,
    "handledAt" TIMESTAMP(3),
    "handledBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SocialAccount_via_network_externalId_key" ON "SocialAccount"("via", "network", "externalId");

-- CreateIndex
CREATE INDEX "SocialTarget_accountId_publishedAt_idx" ON "SocialTarget"("accountId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SocialTarget_postId_accountId_key" ON "SocialTarget"("postId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialTarget_accountId_externalId_key" ON "SocialTarget"("accountId", "externalId");

-- CreateIndex
CREATE INDEX "SocialComment_status_at_idx" ON "SocialComment"("status", "at");

-- CreateIndex
CREATE UNIQUE INDEX "SocialComment_accountId_externalId_key" ON "SocialComment"("accountId", "externalId");

-- AddForeignKey
ALTER TABLE "SocialPost" ADD CONSTRAINT "SocialPost_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "VideoProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialTarget" ADD CONSTRAINT "SocialTarget_postId_fkey" FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialTarget" ADD CONSTRAINT "SocialTarget_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "SocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialComment" ADD CONSTRAINT "SocialComment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "SocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialComment" ADD CONSTRAINT "SocialComment_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "SocialTarget"("id") ON DELETE SET NULL ON UPDATE CASCADE;

