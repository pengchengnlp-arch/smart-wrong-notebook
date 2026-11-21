-- AlterTable
ALTER TABLE "PracticeRecord" ADD COLUMN "reviewSessionId" TEXT;

-- CreateTable
CREATE TABLE "ReviewSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "durationMs" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ReviewSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ReviewSessionItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "errorItemId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "result" TEXT,
    "durationMs" INTEGER,
    "answeredAt" DATETIME,
    "mistakeAnalysis" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ReviewSessionItem_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ReviewSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReviewSessionItem_errorItemId_fkey" FOREIGN KEY ("errorItemId") REFERENCES "ErrorItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ReviewSession_userId_createdAt_idx" ON "ReviewSession"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ReviewSessionItem_errorItemId_idx" ON "ReviewSessionItem"("errorItemId");

-- CreateIndex
CREATE UNIQUE INDEX "ReviewSessionItem_sessionId_errorItemId_key" ON "ReviewSessionItem"("sessionId", "errorItemId");

-- CreateIndex
CREATE INDEX "PracticeRecord_reviewSessionId_idx" ON "PracticeRecord"("reviewSessionId");

