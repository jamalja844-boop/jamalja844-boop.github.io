-- Deel 3: herkomst en toestemming bij beeld, eenmalige uploadlinks, AI-foto's, kostenboek en automatisch plaatsen. Alleen toevoegingen.
ALTER TABLE "AdAsset" ADD COLUMN "via" TEXT, ADD COLUMN "rightsVia" TEXT, ADD COLUMN "people" TEXT NOT NULL DEFAULT 'ONBEKEND', ADD COLUMN "peopleNote" TEXT, ADD COLUMN "peopleBy" TEXT, ADD COLUMN "peopleAt" TIMESTAMP(3);
ALTER TABLE "SocialPost" ADD COLUMN "auto" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "autoAt" TIMESTAMP(3), ADD COLUMN "rejectedAt" TIMESTAMP(3), ADD COLUMN "rejectedBy" TEXT, ADD COLUMN "rejectNote" TEXT;

CREATE TABLE "MediaUpload" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "linkId" TEXT,
    "app" TEXT,
    "alt" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ai" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "assetIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MediaUpload_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MediaUpload_tokenHash_key" ON "MediaUpload"("tokenHash");
ALTER TABLE "MediaUpload" ADD CONSTRAINT "MediaUpload_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ImageOrder" (
    "id" TEXT NOT NULL,
    "batch" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "ratio" TEXT NOT NULL,
    "sourceId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'WACHT',
    "externalId" TEXT,
    "assetId" TEXT,
    "estimate" DECIMAL(10,4) NOT NULL,
    "error" TEXT,
    "approvedBy" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "ImageOrder_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ImageOrder_status_idx" ON "ImageOrder"("status");
CREATE INDEX "ImageOrder_batch_idx" ON "ImageOrder"("batch");

CREATE TABLE "AiCost" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "estimate" DECIMAL(10,4) NOT NULL,
    "cost" DECIMAL(10,4),
    "units" INTEGER,
    "void" BOOLEAN NOT NULL DEFAULT false,
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiCost_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiCost_createdAt_idx" ON "AiCost"("createdAt");
-- Wat al besteld was, telt mee in het kostenboek.
INSERT INTO "AiCost" ("id","provider","kind","label","estimate","cost","units","void","by","createdAt")
SELECT t."id", t."provider", t."kind", COALESCE(p."name",'Video'), t."estimate", t."cost", t."units", (t."status"='FOUT' AND t."externalId" IS NULL AND t."cost" IS NULL), t."approvedBy", t."createdAt"
FROM "VideoTake" t LEFT JOIN "VideoProject" p ON p."id"=t."projectId" WHERE t."estimate" IS NOT NULL ON CONFLICT DO NOTHING;
