CREATE TABLE "Inquiry" (
    "id" TEXT NOT NULL,
    "businessConfigVersionId" TEXT NOT NULL,
    "businessConfigKey" TEXT NOT NULL,
    "businessConfigVersion" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "channelMessageId" TEXT,
    "senderIdentifier" TEXT,
    "senderName" TEXT,
    "originalMessage" TEXT NOT NULL,
    "normalizedMessage" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'New',
    "processingStatus" TEXT NOT NULL DEFAULT 'Pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Inquiry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Inquiry_businessConfigVersionId_idx" ON "Inquiry"("businessConfigVersionId");
CREATE INDEX "Inquiry_businessConfigKey_businessConfigVersion_idx" ON "Inquiry"("businessConfigKey", "businessConfigVersion");
CREATE INDEX "Inquiry_status_receivedAt_idx" ON "Inquiry"("status", "receivedAt");
CREATE INDEX "Inquiry_processingStatus_receivedAt_idx" ON "Inquiry"("processingStatus", "receivedAt");
CREATE INDEX "Inquiry_channel_receivedAt_idx" ON "Inquiry"("channel", "receivedAt");
CREATE INDEX "Inquiry_channel_channelMessageId_idx" ON "Inquiry"("channel", "channelMessageId");

ALTER TABLE "Inquiry"
    ADD CONSTRAINT "Inquiry_businessConfigVersionId_fkey"
    FOREIGN KEY ("businessConfigVersionId")
    REFERENCES "BusinessConfigVersion"("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE;
