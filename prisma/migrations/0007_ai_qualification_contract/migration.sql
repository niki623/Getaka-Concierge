-- CreateTable
CREATE TABLE "InquiryAiQualificationResult" (
    "id" TEXT NOT NULL,
    "inquiryId" TEXT NOT NULL,
    "businessConfigVersionId" TEXT NOT NULL,
    "businessConfigKey" TEXT NOT NULL,
    "businessConfigVersion" TEXT NOT NULL,
    "contractVersion" TEXT NOT NULL,
    "validationStatus" TEXT NOT NULL,
    "primaryCategoryKey" TEXT,
    "secondaryTagKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "extractedFields" JSONB NOT NULL,
    "missingFieldKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "confidence" DOUBLE PRECISION,
    "confidenceRationale" TEXT,
    "riskFlags" JSONB NOT NULL,
    "suggestedRoute" JSONB,
    "suggestedRouteTargetKey" TEXT,
    "aiHumanReviewRequired" BOOLEAN,
    "enforcedHumanReviewRequired" BOOLEAN NOT NULL DEFAULT true,
    "suggestedNextStep" JSONB,
    "failureReason" TEXT,
    "validationIssues" JSONB NOT NULL,
    "reviewReasonKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "candidateSource" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorLabel" TEXT,
    "createdSequence" BIGSERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InquiryAiQualificationResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InquiryAiQualificationResult_inquiryId_createdSequence_idx" ON "InquiryAiQualificationResult"("inquiryId", "createdSequence");

-- CreateIndex
CREATE INDEX "InquiryAiQualificationResult_businessConfigVersionId_idx" ON "InquiryAiQualificationResult"("businessConfigVersionId");

-- CreateIndex
CREATE INDEX "InquiryAiQualificationResult_businessConfigKey_businessConfigVersion_idx" ON "InquiryAiQualificationResult"("businessConfigKey", "businessConfigVersion");

-- CreateIndex
CREATE INDEX "InquiryAiQualificationResult_validationStatus_idx" ON "InquiryAiQualificationResult"("validationStatus");

-- CreateIndex
CREATE INDEX "InquiryAiQualificationResult_primaryCategoryKey_idx" ON "InquiryAiQualificationResult"("primaryCategoryKey");

-- CreateIndex
CREATE INDEX "InquiryAiQualificationResult_confidence_idx" ON "InquiryAiQualificationResult"("confidence");

-- CreateIndex
CREATE INDEX "InquiryAiQualificationResult_enforcedHumanReviewRequired_idx" ON "InquiryAiQualificationResult"("enforcedHumanReviewRequired");

-- CreateIndex
CREATE INDEX "InquiryAiQualificationResult_suggestedRouteTargetKey_idx" ON "InquiryAiQualificationResult"("suggestedRouteTargetKey");

-- AddForeignKey
ALTER TABLE "InquiryAiQualificationResult" ADD CONSTRAINT "InquiryAiQualificationResult_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "Inquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InquiryAiQualificationResult" ADD CONSTRAINT "InquiryAiQualificationResult_businessConfigVersionId_fkey" FOREIGN KEY ("businessConfigVersionId") REFERENCES "BusinessConfigVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
