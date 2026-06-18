-- CreateTable
CREATE TABLE "InquiryEvent" (
    "id" TEXT NOT NULL,
    "inquiryId" TEXT,
    "eventType" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "businessConfigVersionId" TEXT,
    "businessConfigKey" TEXT,
    "businessConfigVersion" TEXT,
    "metadata" JSONB NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InquiryEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InquiryEvent_inquiryId_occurredAt_idx" ON "InquiryEvent"("inquiryId", "occurredAt");

-- CreateIndex
CREATE INDEX "InquiryEvent_eventType_occurredAt_idx" ON "InquiryEvent"("eventType", "occurredAt");

-- CreateIndex
CREATE INDEX "InquiryEvent_source_occurredAt_idx" ON "InquiryEvent"("source", "occurredAt");

-- CreateIndex
CREATE INDEX "InquiryEvent_businessConfigKey_businessConfigVersion_idx" ON "InquiryEvent"("businessConfigKey", "businessConfigVersion");

-- AddForeignKey
ALTER TABLE "InquiryEvent" ADD CONSTRAINT "InquiryEvent_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "Inquiry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
