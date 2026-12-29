-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "invoiceDesign" TEXT;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "design" TEXT,
ADD COLUMN     "finalizedAt" TIMESTAMP(3),
ADD COLUMN     "pdfHash" TEXT,
ADD COLUMN     "pdfPath" TEXT,
ADD COLUMN     "previewPath" TEXT,
ADD COLUMN     "quoteId" TEXT,
ADD COLUMN     "requestId" TEXT,
ADD COLUMN     "reverseCharge" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sendKey" TEXT,
ADD COLUMN     "serviceFrom" DATE,
ADD COLUMN     "serviceTo" DATE,
ADD COLUMN     "snapshot" JSONB,
ADD COLUMN     "viaApp" TEXT;

-- AlterTable
ALTER TABLE "InvoiceLine" ADD COLUMN     "unit" TEXT;

-- AlterTable
ALTER TABLE "TimeEntry" ADD COLUMN     "invoiceId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_requestId_key" ON "Invoice"("requestId");

-- CreateIndex
CREATE INDEX "TimeEntry_invoiceId_idx" ON "TimeEntry"("invoiceId");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

