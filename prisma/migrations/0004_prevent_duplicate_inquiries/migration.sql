ALTER TABLE "Inquiry"
    ADD COLUMN "duplicateCheckStatus" TEXT NOT NULL DEFAULT 'Unique',
    ADD COLUMN "duplicateMatchType" TEXT,
    ADD COLUMN "duplicateMatchedInquiryId" TEXT,
    ADD COLUMN "duplicateReason" TEXT,
    ADD COLUMN "duplicateCheckedAt" TIMESTAMP(3),
    ADD COLUMN "duplicateWindowMs" INTEGER;

CREATE INDEX "Inquiry_duplicateCheckStatus_receivedAt_idx"
    ON "Inquiry"("duplicateCheckStatus", "receivedAt");

CREATE INDEX "Inquiry_duplicateMatchedInquiryId_idx"
    ON "Inquiry"("duplicateMatchedInquiryId");

CREATE UNIQUE INDEX "Inquiry_channel_channelMessageId_key"
    ON "Inquiry"("channel", "channelMessageId");

ALTER TABLE "Inquiry"
    ADD CONSTRAINT "Inquiry_duplicateMatchedInquiryId_fkey"
    FOREIGN KEY ("duplicateMatchedInquiryId")
    REFERENCES "Inquiry"("id")
    ON DELETE SET NULL
    ON UPDATE CASCADE;
