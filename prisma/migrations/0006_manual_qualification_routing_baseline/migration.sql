-- CreateTable
CREATE TABLE "InquiryQualification" (
    "id" TEXT NOT NULL,
    "inquiryId" TEXT NOT NULL,
    "businessConfigVersionId" TEXT NOT NULL,
    "businessConfigKey" TEXT NOT NULL,
    "businessConfigVersion" TEXT NOT NULL,
    "primaryCategoryKey" TEXT NOT NULL,
    "secondaryTagKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "missingFieldKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "holdReasonKey" TEXT,
    "currentRouteResultId" TEXT,
    "suggestedNextAction" TEXT,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InquiryQualification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InquiryQualificationField" (
    "id" TEXT NOT NULL,
    "qualificationId" TEXT NOT NULL,
    "inquiryId" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "value" TEXT,
    "valueMode" TEXT NOT NULL,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "isMissing" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InquiryQualificationField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InquiryRouteResult" (
    "id" TEXT NOT NULL,
    "inquiryId" TEXT NOT NULL,
    "qualificationId" TEXT,
    "businessConfigVersionId" TEXT NOT NULL,
    "businessConfigKey" TEXT NOT NULL,
    "businessConfigVersion" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "routeTargetKey" TEXT,
    "ownerId" TEXT,
    "workflowKey" TEXT,
    "assignmentMode" TEXT NOT NULL,
    "holdReasonKey" TEXT,
    "reason" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InquiryRouteResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InquiryQualification_inquiryId_key" ON "InquiryQualification"("inquiryId");

-- CreateIndex
CREATE INDEX "InquiryQualification_businessConfigVersionId_idx" ON "InquiryQualification"("businessConfigVersionId");

-- CreateIndex
CREATE INDEX "InquiryQualification_businessConfigKey_businessConfigVersion_idx" ON "InquiryQualification"("businessConfigKey", "businessConfigVersion");

-- CreateIndex
CREATE INDEX "InquiryQualification_primaryCategoryKey_idx" ON "InquiryQualification"("primaryCategoryKey");

-- CreateIndex
CREATE INDEX "InquiryQualification_holdReasonKey_idx" ON "InquiryQualification"("holdReasonKey");

-- CreateIndex
CREATE INDEX "InquiryQualification_currentRouteResultId_idx" ON "InquiryQualification"("currentRouteResultId");

-- CreateIndex
CREATE INDEX "InquiryQualificationField_inquiryId_idx" ON "InquiryQualificationField"("inquiryId");

-- CreateIndex
CREATE INDEX "InquiryQualificationField_fieldKey_idx" ON "InquiryQualificationField"("fieldKey");

-- CreateIndex
CREATE INDEX "InquiryQualificationField_fieldKey_isMissing_idx" ON "InquiryQualificationField"("fieldKey", "isMissing");

-- CreateIndex
CREATE INDEX "InquiryQualificationField_qualificationId_fieldKey_idx" ON "InquiryQualificationField"("qualificationId", "fieldKey");

-- CreateIndex
CREATE INDEX "InquiryRouteResult_inquiryId_idx" ON "InquiryRouteResult"("inquiryId");

-- CreateIndex
CREATE INDEX "InquiryRouteResult_qualificationId_idx" ON "InquiryRouteResult"("qualificationId");

-- CreateIndex
CREATE INDEX "InquiryRouteResult_businessConfigVersionId_idx" ON "InquiryRouteResult"("businessConfigVersionId");

-- CreateIndex
CREATE INDEX "InquiryRouteResult_businessConfigKey_businessConfigVersion_idx" ON "InquiryRouteResult"("businessConfigKey", "businessConfigVersion");

-- CreateIndex
CREATE INDEX "InquiryRouteResult_decision_idx" ON "InquiryRouteResult"("decision");

-- CreateIndex
CREATE INDEX "InquiryRouteResult_routeTargetKey_idx" ON "InquiryRouteResult"("routeTargetKey");

-- CreateIndex
CREATE INDEX "InquiryRouteResult_holdReasonKey_idx" ON "InquiryRouteResult"("holdReasonKey");

-- CreateIndex
CREATE INDEX "InquiryRouteResult_assignmentMode_idx" ON "InquiryRouteResult"("assignmentMode");

-- AddForeignKey
ALTER TABLE "InquiryQualification" ADD CONSTRAINT "InquiryQualification_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "Inquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InquiryQualification" ADD CONSTRAINT "InquiryQualification_businessConfigVersionId_fkey" FOREIGN KEY ("businessConfigVersionId") REFERENCES "BusinessConfigVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InquiryQualificationField" ADD CONSTRAINT "InquiryQualificationField_qualificationId_fkey" FOREIGN KEY ("qualificationId") REFERENCES "InquiryQualification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InquiryRouteResult" ADD CONSTRAINT "InquiryRouteResult_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "Inquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InquiryRouteResult" ADD CONSTRAINT "InquiryRouteResult_qualificationId_fkey" FOREIGN KEY ("qualificationId") REFERENCES "InquiryQualification"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InquiryRouteResult" ADD CONSTRAINT "InquiryRouteResult_businessConfigVersionId_fkey" FOREIGN KEY ("businessConfigVersionId") REFERENCES "BusinessConfigVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
