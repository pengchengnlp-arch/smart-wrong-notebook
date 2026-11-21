-- DropIndex
DROP INDEX "ErrorItem_userId_seqNo_key";

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Subject" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'primary',
    "subjectKey" TEXT,
    "tagSet" TEXT NOT NULL DEFAULT 'default',
    "errorItemSeq" INTEGER NOT NULL DEFAULT 0,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Subject_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Subject" ("createdAt", "id", "name", "stage", "subjectKey", "tagSet", "updatedAt", "userId") SELECT "createdAt", "id", "name", "stage", "subjectKey", "tagSet", "updatedAt", "userId" FROM "Subject";
DROP TABLE "Subject";
ALTER TABLE "new_Subject" RENAME TO "Subject";
CREATE INDEX "Subject_userId_idx" ON "Subject"("userId");
CREATE UNIQUE INDEX "Subject_name_userId_key" ON "Subject"("name", "userId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- 题目序号改为每个错题本单独编号（从 1 开始，显示为 5 位补零）。
-- 先清空再按所属错题本 + 录入时间重排；没有错题本的题目仍按用户编号。
UPDATE "ErrorItem" SET "seqNo" = NULL;
UPDATE "ErrorItem"
SET "seqNo" = (
    SELECT numbered.rn FROM (
        SELECT "id" AS item_id,
               ROW_NUMBER() OVER (
                   PARTITION BY CASE
                       WHEN "subjectId" IS NULL THEN 'user:' || "userId"
                       ELSE 'subject:' || "subjectId"
                   END
                   ORDER BY "createdAt", "id"
               ) AS rn
        FROM "ErrorItem"
    ) AS numbered
    WHERE numbered.item_id = "ErrorItem"."id"
);
UPDATE "Subject"
SET "errorItemSeq" = COALESCE((SELECT MAX("seqNo") FROM "ErrorItem" WHERE "ErrorItem"."subjectId" = "Subject"."id"), 0);
UPDATE "User"
SET "errorItemSeq" = COALESCE((SELECT MAX("seqNo") FROM "ErrorItem" WHERE "ErrorItem"."userId" = "User"."id" AND "ErrorItem"."subjectId" IS NULL), 0);

-- CreateIndex
CREATE UNIQUE INDEX "ErrorItem_subjectId_seqNo_key" ON "ErrorItem"("subjectId", "seqNo");
