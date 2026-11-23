-- 旧数据严格按新规则回填：最近一次做对若距上一次做错不足 72 小时，只算提前做对，不能进入 85% 待复测
UPDATE "ErrorItem"
SET "masteryLevel" = 1,
    "masteryProbability" = 0.15,
    "masteryLastCorrectAt" = NULL,
    "retestAvailableAt" = (
        SELECT datetime(MAX(w."createdAt"), '+72 hours')
        FROM "PracticeRecord" w
        WHERE w."errorItemId" = "ErrorItem"."id"
          AND w."result" IN ('wrong', 'not_attempted')
          AND w."createdAt" < (
              SELECT MAX(c."createdAt") FROM "PracticeRecord" c
              WHERE c."errorItemId" = "ErrorItem"."id" AND c."result" = 'correct'
          )
    ),
    "retestDueAt" = NULL,
    "masteryLockUntil" = (
        SELECT datetime(MAX(w."createdAt"), '+72 hours')
        FROM "PracticeRecord" w
        WHERE w."errorItemId" = "ErrorItem"."id"
          AND w."result" IN ('wrong', 'not_attempted')
          AND w."createdAt" < (
              SELECT MAX(c."createdAt") FROM "PracticeRecord" c
              WHERE c."errorItemId" = "ErrorItem"."id" AND c."result" = 'correct'
          )
    ),
    "reviewConfirmedAt" = NULL
WHERE "masteryManual" = 0
  AND (
      SELECT p."result" FROM "PracticeRecord" p
      WHERE p."errorItemId" = "ErrorItem"."id" AND p."result" IS NOT NULL
      ORDER BY p."createdAt" DESC, p."id" DESC LIMIT 1
  ) = 'correct'
  AND EXISTS (
      SELECT 1 FROM "PracticeRecord" w
      WHERE w."errorItemId" = "ErrorItem"."id"
        AND w."result" IN ('wrong', 'not_attempted')
        AND w."createdAt" < (
            SELECT MAX(c."createdAt") FROM "PracticeRecord" c
            WHERE c."errorItemId" = "ErrorItem"."id" AND c."result" = 'correct'
        )
        AND w."createdAt" > datetime((
            SELECT MAX(c."createdAt") FROM "PracticeRecord" c
            WHERE c."errorItemId" = "ErrorItem"."id" AND c."result" = 'correct'
        ), '-72 hours')
  );

-- 对应的最近一次做对记录标记为未计入复测
UPDATE "PracticeRecord"
SET "masteryEffective" = 0
WHERE "result" = 'correct'
  AND "id" IN (
      SELECT c."id" FROM "PracticeRecord" c
      WHERE c."result" = 'correct'
        AND c."errorItemId" IS NOT NULL
        AND c."createdAt" = (
            SELECT MAX(c2."createdAt") FROM "PracticeRecord" c2
            WHERE c2."errorItemId" = c."errorItemId" AND c2."result" = 'correct'
        )
        AND EXISTS (
            SELECT 1 FROM "ErrorItem" e
            JOIN "PracticeRecord" w ON w."errorItemId" = e."id"
            WHERE e."id" = c."errorItemId"
              AND e."masteryManual" = 0
              AND e."masteryProbability" = 0.15
              AND w."result" IN ('wrong', 'not_attempted')
              AND w."createdAt" < c."createdAt"
              AND w."createdAt" > datetime(c."createdAt", '-72 hours')
        )
  );
