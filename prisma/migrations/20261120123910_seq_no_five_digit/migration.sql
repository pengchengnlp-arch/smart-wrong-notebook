-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "name" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "educationStage" TEXT,
    "enrollmentYear" INTEGER,
    "gradeRecognitionMode" TEXT NOT NULL DEFAULT 'fixed',
    "fixedGradeSemester" TEXT,
    "role" TEXT NOT NULL DEFAULT 'user',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "confirmBeforeImport" BOOLEAN NOT NULL DEFAULT true,
    "questionDuplicateThreshold" REAL NOT NULL DEFAULT 90,
    "masteryThreshold" INTEGER NOT NULL DEFAULT 50,
    "enableGeogebra" BOOLEAN NOT NULL DEFAULT false,
    "enableSvgAnimation" BOOLEAN NOT NULL DEFAULT true,
    "themePreference" TEXT NOT NULL DEFAULT 'system',
    "aiDataConsentAt" DATETIME,
    "errorItemSeq" INTEGER NOT NULL DEFAULT 0
);
INSERT INTO "new_User" ("aiDataConsentAt", "confirmBeforeImport", "createdAt", "educationStage", "email", "enableGeogebra", "enableSvgAnimation", "enrollmentYear", "errorItemSeq", "fixedGradeSemester", "gradeRecognitionMode", "id", "isActive", "masteryThreshold", "name", "password", "questionDuplicateThreshold", "role", "themePreference", "updatedAt") SELECT "aiDataConsentAt", "confirmBeforeImport", "createdAt", "educationStage", "email", "enableGeogebra", "enableSvgAnimation", "enrollmentYear", "errorItemSeq", "fixedGradeSemester", "gradeRecognitionMode", "id", "isActive", "masteryThreshold", "name", "password", "questionDuplicateThreshold", "role", "themePreference", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- 题目序号改为每用户从 1 开始（显示为 5 位补零，如 00001）。
-- 先清空再按录入时间重排，避免与旧编号或唯一约束冲突。
UPDATE "ErrorItem" SET "seqNo" = NULL;
UPDATE "ErrorItem"
SET "seqNo" = (
    SELECT numbered.rn FROM (
        SELECT "id" AS item_id,
               ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "createdAt", "id") AS rn
        FROM "ErrorItem"
    ) AS numbered
    WHERE numbered.item_id = "ErrorItem"."id"
);
UPDATE "User"
SET "errorItemSeq" = COALESCE((SELECT MAX("seqNo") FROM "ErrorItem" WHERE "ErrorItem"."userId" = "User"."id"), 0);
