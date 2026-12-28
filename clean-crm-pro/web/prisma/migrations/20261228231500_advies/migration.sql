-- Adviezen kunnen ook over een nieuwe campagne gaan
ALTER TABLE "AdAdvice" ALTER COLUMN "campaignId" DROP NOT NULL;
ALTER TABLE "AdAdvice" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
