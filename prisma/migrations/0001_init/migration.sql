CREATE TABLE "BusinessConfig" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "segment" TEXT NOT NULL,
    "activeVersion" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BusinessConfigVersion" (
    "id" TEXT NOT NULL,
    "businessConfigKey" TEXT NOT NULL,
    "businessConfigVersion" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "segment" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "activatedAt" TIMESTAMP(3),
    "payload" JSONB NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessConfigVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BusinessConfig_key_key" ON "BusinessConfig"("key");
CREATE INDEX "BusinessConfig_isDefault_idx" ON "BusinessConfig"("isDefault");
CREATE UNIQUE INDEX "BusinessConfig_single_default_active_idx"
    ON "BusinessConfig"("isDefault")
    WHERE "isDefault" = true;
CREATE UNIQUE INDEX "BusinessConfigVersion_businessConfigKey_businessConfigVersion_key"
    ON "BusinessConfigVersion"("businessConfigKey", "businessConfigVersion");
CREATE INDEX "BusinessConfigVersion_businessConfigKey_isActive_idx"
    ON "BusinessConfigVersion"("businessConfigKey", "isActive");
CREATE INDEX "BusinessConfigVersion_isDefault_idx" ON "BusinessConfigVersion"("isDefault");
CREATE UNIQUE INDEX "BusinessConfigVersion_single_active_per_key_idx"
    ON "BusinessConfigVersion"("businessConfigKey")
    WHERE "isActive" = true;
CREATE UNIQUE INDEX "BusinessConfigVersion_single_default_active_idx"
    ON "BusinessConfigVersion"("isDefault")
    WHERE "isDefault" = true;

ALTER TABLE "BusinessConfigVersion"
    ADD CONSTRAINT "BusinessConfigVersion_businessConfigKey_fkey"
    FOREIGN KEY ("businessConfigKey")
    REFERENCES "BusinessConfig"("key")
    ON DELETE CASCADE
    ON UPDATE CASCADE;
