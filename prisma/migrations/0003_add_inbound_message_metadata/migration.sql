CREATE TABLE "AttachmentReference" (
    "id" TEXT NOT NULL,
    "inquiryId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "label" TEXT,
    "externalUrl" TEXT,
    "notes" TEXT,
    "contentProcessed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttachmentReference_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AttachmentReference_inquiryId_idx" ON "AttachmentReference"("inquiryId");
CREATE INDEX "AttachmentReference_type_idx" ON "AttachmentReference"("type");

ALTER TABLE "AttachmentReference"
    ADD CONSTRAINT "AttachmentReference_inquiryId_fkey"
    FOREIGN KEY ("inquiryId")
    REFERENCES "Inquiry"("id")
    ON DELETE CASCADE
    ON UPDATE CASCADE;
