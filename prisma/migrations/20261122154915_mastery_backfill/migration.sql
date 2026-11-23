-- 掌握阈值固定为 85%，旧值统一迁移
UPDATE "User" SET "masteryThreshold" = 85;

-- 保留旧 AI 概率作为只读参考
UPDATE "ErrorItem"
SET "legacyMasteryProbability" = "masteryProbability"
WHERE "legacyMasteryProbability" IS NULL;

-- 没有任何有效作答的题：待复习
UPDATE "ErrorItem"
SET "masteryLevel" = 0,
    "masteryProbability" = NULL,
    "masteryLastCorrectAt" = NULL,
    "retestAvailableAt" = NULL,
    "retestDueAt" = NULL,
    "masteryLockUntil" = NULL,
    "reviewConfirmedAt" = NULL,
    "masteryManual" = 0
WHERE NOT EXISTS (
    SELECT 1 FROM "PracticeRecord" p
    WHERE p."errorItemId" = "ErrorItem"."id" AND p."result" IS NOT NULL
);

-- 最近一条记录是做对：进入 85% 待复测（30 天回访）
UPDATE "ErrorItem"
SET "masteryLevel" = 1,
    "masteryProbability" = 0.85,
    "masteryLastCorrectAt" = (
        SELECT MAX(p."createdAt") FROM "PracticeRecord" p
        WHERE p."errorItemId" = "ErrorItem"."id" AND p."result" = 'correct'
    ),
    "retestAvailableAt" = datetime((
        SELECT MAX(p."createdAt") FROM "PracticeRecord" p
        WHERE p."errorItemId" = "ErrorItem"."id" AND p."result" = 'correct'
    ), '+72 hours'),
    "retestDueAt" = datetime(date((
        SELECT MAX(p."createdAt") FROM "PracticeRecord" p
        WHERE p."errorItemId" = "ErrorItem"."id" AND p."result" = 'correct'
    ), '+30 days')),
    "masteryLockUntil" = NULL,
    "reviewConfirmedAt" = NULL
WHERE (
    SELECT p."result" FROM "PracticeRecord" p
    WHERE p."errorItemId" = "ErrorItem"."id" AND p."result" IS NOT NULL
    ORDER BY p."createdAt" DESC, p."id" DESC LIMIT 1
) = 'correct';

-- 最近一条记录是做错/不会：进入 15% 复习中，72 小时锁定
UPDATE "ErrorItem"
SET "masteryLevel" = 1,
    "masteryProbability" = 0.15,
    "masteryLastCorrectAt" = NULL,
    "retestAvailableAt" = datetime((
        SELECT MAX(p."createdAt") FROM "PracticeRecord" p
        WHERE p."errorItemId" = "ErrorItem"."id" AND p."result" IN ('wrong', 'not_attempted')
    ), '+72 hours'),
    "retestDueAt" = NULL,
    "masteryLockUntil" = datetime((
        SELECT MAX(p."createdAt") FROM "PracticeRecord" p
        WHERE p."errorItemId" = "ErrorItem"."id" AND p."result" IN ('wrong', 'not_attempted')
    ), '+72 hours'),
    "reviewConfirmedAt" = NULL
WHERE (
    SELECT p."result" FROM "PracticeRecord" p
    WHERE p."errorItemId" = "ErrorItem"."id" AND p."result" IS NOT NULL
    ORDER BY p."createdAt" DESC, p."id" DESC LIMIT 1
) IN ('wrong', 'not_attempted');

-- 旧手动红旗：不打 confirmed，按标记时间转为 85% 待复测
UPDATE "ErrorItem"
SET "masteryLevel" = 1,
    "masteryProbability" = 0.85,
    "masteryManual" = 1,
    "masteryLastCorrectAt" = COALESCE("masteryEvaluatedAt", "updatedAt", "createdAt"),
    "retestAvailableAt" = datetime(COALESCE("masteryEvaluatedAt", "updatedAt", "createdAt"), '+72 hours'),
    "retestDueAt" = datetime(date(COALESCE("masteryEvaluatedAt", "updatedAt", "createdAt"), '+30 days')),
    "masteryLockUntil" = NULL,
    "reviewConfirmedAt" = NULL
WHERE NOT EXISTS (
    SELECT 1 FROM "PracticeRecord" p
    WHERE p."errorItemId" = "ErrorItem"."id" AND p."result" IS NOT NULL
)
AND "masteryReason" LIKE '%手动标记%';

-- 已有记录的旧手动红旗保留“家长标记”身份，但仍按 30 天待复测处理
UPDATE "ErrorItem"
SET "masteryManual" = 1
WHERE "masteryReason" LIKE '%手动标记%';

-- 历史做对记录默认视为曾计入复测；新记录由状态机重新标记
UPDATE "PracticeRecord" SET "masteryEffective" = 1 WHERE "result" = 'correct';
