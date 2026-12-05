/**
 * 导入步骤：练习记录与掌握阈值同步。
 */
import { sanitizeFigureSvg } from "@/lib/figure-svg";
import type { ImportContext } from "./types";

/** 7. 导入 practice records */
export async function importPracticeRecords(ctx: ImportContext): Promise<void> {
    const { tx, user, importAll, normalized, stats, masteryIds, evaluatedIds, errorItemIdMap, errorItemOwnerMap, examQuestionIdMap, examQuestionOwnerMap, practiceQuestionIdMap, practiceQuestionOwnerMap, reviewSessionIdMap, reviewSessionOwnerMap } = ctx;
    for (const record of normalized.practiceRecords) {
        const { raw } = record;
        const targetUserId = importAll ? raw.userId : user.id;
        const errorItemId = raw.errorItemId && errorItemOwnerMap.get(raw.errorItemId) === targetUserId
            ? errorItemIdMap.get(raw.errorItemId) : undefined;
        const examQuestionId = raw.examQuestionId && examQuestionOwnerMap.get(raw.examQuestionId) === targetUserId
            ? examQuestionIdMap.get(raw.examQuestionId) : undefined;
        const practiceQuestionId = raw.practiceQuestionId && practiceQuestionOwnerMap.get(raw.practiceQuestionId) === targetUserId
            ? practiceQuestionIdMap.get(raw.practiceQuestionId) : undefined;
        // 作答记录的分组：只在会话也属于本题目标账号时保留
        const reviewSessionId = raw.reviewSessionId && reviewSessionOwnerMap.get(raw.reviewSessionId) === targetUserId
            ? reviewSessionIdMap.get(raw.reviewSessionId) : undefined;
        await tx.practiceRecord.create({
            data: {
                userId: targetUserId,
                subject: raw.subject,
                difficulty: raw.difficulty,
                isCorrect: raw.isCorrect,
                ...(errorItemId ? { errorItemId } : {}),
                ...(practiceQuestionId ? { practiceQuestionId } : {}),
                ...((errorItemId || practiceQuestionId || examQuestionId) ? {
                    result: record.result,
                    questionText: raw.questionText,
                    answerText: raw.answerText,
                    analysis: raw.analysis,
                    wrongAnswerText: raw.wrongAnswerText,
                    mistakeAnalysis: raw.mistakeAnalysis,
                    mistakeReasonKeys: record.mistakeReasonKeys,
                    masteryEffective: record.masteryEffective,
                    originalImageUrl: raw.originalImageUrl,
                    figureSvg: sanitizeFigureSvg(raw.figureSvg),
                    source: record.source,
                    examQuestionId,
                    ...(reviewSessionId ? { reviewSessionId } : {}),
                    ...(record.subResults ? { subResults: record.subResults } : {}),
                    ...(record.score !== null ? { score: record.score } : {}),
                } : {}),
                createdAt: record.createdAt,
                ...(record.recordedAt ? { recordedAt: record.recordedAt } : {}),
            },
        });
        stats.practiceRecordsCreated++;
        if (errorItemId && record.result && !evaluatedIds.has(errorItemId)) masteryIds.add(errorItemId);
    }
}
