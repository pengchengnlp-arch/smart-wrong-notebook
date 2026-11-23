-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ErrorItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shortId" TEXT,
    "seqNo" INTEGER,
    "userId" TEXT NOT NULL,
    "subjectId" TEXT,
    "originalImageUrl" TEXT NOT NULL,
    "ocrText" TEXT,
    "questionText" TEXT,
    "answerText" TEXT,
    "analysis" TEXT,
    "wrongAnswerText" TEXT,
    "mistakeAnalysis" TEXT,
    "mistakeStatus" TEXT,
    "knowledgePoints" TEXT,
    "questionType" TEXT,
    "geogebraCommands" TEXT,
    "svgAnimation" TEXT,
    "svgAnimationEn" TEXT,
    "source" TEXT,
    "errorType" TEXT,
    "userNotes" TEXT,
    "masteryLevel" INTEGER NOT NULL DEFAULT 0,
    "masteryLastCorrectAt" DATETIME,
    "retestAvailableAt" DATETIME,
    "retestDueAt" DATETIME,
    "masteryLockUntil" DATETIME,
    "reviewConfirmedAt" DATETIME,
    "masteryManual" BOOLEAN NOT NULL DEFAULT false,
    "legacyMasteryProbability" REAL,
    "gradeSemester" TEXT,
    "paperLevel" TEXT,
    "difficultyStars" INTEGER,
    "hasFigure" BOOLEAN NOT NULL DEFAULT false,
    "figureSvg" TEXT,
    "figureImage" TEXT,
    "figureSource" TEXT NOT NULL DEFAULT 'svg',
    "figureScale" INTEGER NOT NULL DEFAULT 100,
    "figureAlign" TEXT NOT NULL DEFAULT 'center',
    "answerSpacePx" INTEGER,
    "lastPractice" TEXT,
    "masteryProbability" REAL,
    "masteryReason" TEXT,
    "masterySource" TEXT,
    "masteryEvaluatedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ErrorItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ErrorItem_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ErrorItem_paperLevel_fkey" FOREIGN KEY ("paperLevel") REFERENCES "PaperGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ErrorItem" ("analysis", "answerSpacePx", "answerText", "createdAt", "difficultyStars", "errorType", "figureAlign", "figureImage", "figureScale", "figureSource", "figureSvg", "geogebraCommands", "gradeSemester", "hasFigure", "id", "knowledgePoints", "lastPractice", "masteryEvaluatedAt", "masteryLevel", "masteryProbability", "masteryReason", "masterySource", "mistakeAnalysis", "mistakeStatus", "ocrText", "originalImageUrl", "paperLevel", "questionText", "questionType", "seqNo", "shortId", "source", "subjectId", "svgAnimation", "svgAnimationEn", "updatedAt", "userId", "userNotes", "wrongAnswerText") SELECT "analysis", "answerSpacePx", "answerText", "createdAt", "difficultyStars", "errorType", "figureAlign", "figureImage", "figureScale", "figureSource", "figureSvg", "geogebraCommands", "gradeSemester", "hasFigure", "id", "knowledgePoints", "lastPractice", "masteryEvaluatedAt", "masteryLevel", "masteryProbability", "masteryReason", "masterySource", "mistakeAnalysis", "mistakeStatus", "ocrText", "originalImageUrl", "paperLevel", "questionText", "questionType", "seqNo", "shortId", "source", "subjectId", "svgAnimation", "svgAnimationEn", "updatedAt", "userId", "userNotes", "wrongAnswerText" FROM "ErrorItem";
DROP TABLE "ErrorItem";
ALTER TABLE "new_ErrorItem" RENAME TO "ErrorItem";
CREATE UNIQUE INDEX "ErrorItem_shortId_key" ON "ErrorItem"("shortId");
CREATE INDEX "ErrorItem_userId_createdAt_idx" ON "ErrorItem"("userId", "createdAt");
CREATE INDEX "ErrorItem_subjectId_idx" ON "ErrorItem"("subjectId");
CREATE UNIQUE INDEX "ErrorItem_subjectId_seqNo_key" ON "ErrorItem"("subjectId", "seqNo");
CREATE TABLE "new_PracticeRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "subject" TEXT,
    "difficulty" TEXT,
    "isCorrect" BOOLEAN,
    "errorItemId" TEXT,
    "result" TEXT,
    "questionText" TEXT,
    "answerText" TEXT,
    "analysis" TEXT,
    "wrongAnswerText" TEXT,
    "mistakeAnalysis" TEXT,
    "originalImageUrl" TEXT,
    "figureSvg" TEXT,
    "source" TEXT NOT NULL DEFAULT 'practice',
    "reviewSessionId" TEXT,
    "mistakeReasonKeys" TEXT,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "masteryEffective" BOOLEAN NOT NULL DEFAULT false,
    "examQuestionId" TEXT,
    "practiceQuestionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PracticeRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PracticeRecord_errorItemId_fkey" FOREIGN KEY ("errorItemId") REFERENCES "ErrorItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PracticeRecord_examQuestionId_fkey" FOREIGN KEY ("examQuestionId") REFERENCES "ExamQuestion" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PracticeRecord_practiceQuestionId_fkey" FOREIGN KEY ("practiceQuestionId") REFERENCES "PracticeQuestion" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_PracticeRecord" ("analysis", "answerText", "createdAt", "difficulty", "errorItemId", "examQuestionId", "figureSvg", "id", "isCorrect", "mistakeAnalysis", "originalImageUrl", "practiceQuestionId", "questionText", "result", "reviewSessionId", "source", "subject", "userId", "wrongAnswerText") SELECT "analysis", "answerText", "createdAt", "difficulty", "errorItemId", "examQuestionId", "figureSvg", "id", "isCorrect", "mistakeAnalysis", "originalImageUrl", "practiceQuestionId", "questionText", "result", "reviewSessionId", "source", "subject", "userId", "wrongAnswerText" FROM "PracticeRecord";
DROP TABLE "PracticeRecord";
ALTER TABLE "new_PracticeRecord" RENAME TO "PracticeRecord";
CREATE INDEX "PracticeRecord_errorItemId_createdAt_idx" ON "PracticeRecord"("errorItemId", "createdAt");
CREATE INDEX "PracticeRecord_reviewSessionId_idx" ON "PracticeRecord"("reviewSessionId");
CREATE INDEX "PracticeRecord_examQuestionId_idx" ON "PracticeRecord"("examQuestionId");
CREATE INDEX "PracticeRecord_userId_createdAt_idx" ON "PracticeRecord"("userId", "createdAt");
CREATE INDEX "PracticeRecord_practiceQuestionId_idx" ON "PracticeRecord"("practiceQuestionId");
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
    "masteryThreshold" INTEGER NOT NULL DEFAULT 85,
    "dailyReviewBudget" INTEGER NOT NULL DEFAULT 15,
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
