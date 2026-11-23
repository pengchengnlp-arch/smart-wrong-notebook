import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { badRequest, internalError, notFound, validationError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { PRACTICE_RESULTS, scheduleMasteryEvaluation } from "@/lib/mastery";
import { MISTAKE_REASON_KEYS, parseMistakeReasonText, serializeMistakeReasonKeys } from "@/lib/practice/mistake-reasons";
import { MAX_FIGURE_SVG_LENGTH, sanitizeFigureSvg } from "@/lib/figure-svg";
import { recordReviewItem } from "@/lib/review/session";

const logger = createLogger('api:practice:record');

const recordSchema = z.object({
    errorItemId: z.string().min(1).optional(),
    practiceQuestionId: z.string().min(1).optional(),
    result: z.enum(PRACTICE_RESULTS as [string, ...string[]]).optional(),
    isCorrect: z.boolean().nullable().optional(),
    subject: z.string().max(50).nullable().optional(),
    difficulty: z.string().max(20).nullable().optional(),
    questionText: z.string().max(20000).nullable().optional(),
    answerText: z.string().max(20000).nullable().optional(),
    analysis: z.string().max(50000).nullable().optional(),
    mistakeAnalysis: z.string().max(50000).nullable().optional(),
    mistakeReasonKeys: z.array(z.enum(MISTAKE_REASON_KEYS)).max(MISTAKE_REASON_KEYS.length).optional(),
    figureSvg: z.string().max(MAX_FIGURE_SVG_LENGTH).nullable().optional(),
    // manual：在错题详情中直接录入结果，不附带新题；review：在复习会话中作答
    source: z.enum(['practice', 'manual', 'review']).optional(),
    // 顺序复习会话：作答同时更新会话里这道题的结果与用时（改判也走这里）
    reviewSessionId: z.string().min(1).max(64).optional(),
    durationMs: z.number().int().min(0).max(24 * 60 * 60 * 1000).optional(),
    takenAt: z.string().datetime({ offset: true }).optional(),
});

async function handlePost(req: Request, { user }: AuthenticatedContext) {
    try {
        const parsed = recordSchema.safeParse(await req.json());
        if (!parsed.success) {
            return validationError("Invalid practice record", parsed.error.issues);
        }
        let errorItemId = parsed.data.errorItemId;
        const practiceQuestionId = parsed.data.practiceQuestionId;
        let { difficulty, questionText, answerText, analysis } = parsed.data;
        const mistakeAnalysis = parsed.data.mistakeAnalysis;
        let questionFigureSvg: string | null = null;
        let subject = parsed.data.subject;
        const source = parsed.data.source ?? 'practice';
        // 只有手动录入允许补录日期；在线作答一律使用服务端时间，避免伪造 72h 间隔
        const takenAt = source === 'manual' ? parsed.data.takenAt : undefined;
        if (takenAt && new Date(takenAt).getTime() > Date.now()) {
            return validationError("Record time cannot be in the future", [
                { code: 'future_time', path: ['takenAt'], message: 'Future record time' },
            ]);
        }
        const mistakeReasonKeys = serializeMistakeReasonKeys(
            parsed.data.mistakeReasonKeys ?? parseMistakeReasonText(mistakeAnalysis),
        );
        // 兼容旧客户端只传 isCorrect 的情况
        const result = parsed.data.result
            ?? (parsed.data.isCorrect === true ? 'correct' : parsed.data.isCorrect === false ? 'wrong' : undefined);
        const figureSvg = sanitizeFigureSvg(parsed.data.figureSvg);

        const userId = user.id;

        // 历史题作答：校验题目归属，并从题目补齐原题、学科与难度
        if (practiceQuestionId) {
            const question = await prisma.practiceQuestion.findUnique({
                where: { id: practiceQuestionId },
                select: { userId: true, errorItemId: true, subject: true, difficulty: true, questionText: true, answerText: true, analysis: true, figureSvg: true },
            });
            if (!question || question.userId !== userId) {
                return notFound("Practice question not found");
            }
            if (errorItemId && question.errorItemId && errorItemId !== question.errorItemId) {
                return validationError("Practice question does not belong to this item", [{ code: 'mismatch', path: ['practiceQuestionId'], message: 'Mismatched error item' }]);
            }
            errorItemId ??= question.errorItemId ?? undefined;
            subject ??= question.subject;
            difficulty ??= question.difficulty;
            questionText ??= question.questionText;
            answerText ??= question.answerText;
            analysis ??= question.analysis;
            questionFigureSvg = sanitizeFigureSvg(question.figureSvg);
        }

        // 关联原题时校验归属，防止写入他人的错题
        if (errorItemId) {
            const item = await prisma.errorItem.findUnique({
                where: { id: errorItemId },
                select: { userId: true, subject: { select: { name: true } } },
            });
            if (!item || item.userId !== userId) {
                return notFound("Item not found");
            }
            subject ??= item.subject?.name ?? null;
        }

        // 错题的做错记录必须有错因；独立练习（没有关联错题）不强制。
        // 先校验再写会话项，避免无效请求留下半截数据。
        if (result === 'wrong' && (errorItemId || practiceQuestionId) && !mistakeAnalysis && !mistakeReasonKeys) {
            return validationError("Wrong answers need a mistake reason", [
                { code: 'missing_reason', path: ['mistakeReasonKeys'], message: 'Missing mistake reason' },
            ]);
        }

        // 复习会话：结束前允许改判；题目必须属于该会话。72h 内的做对只记录、不升级，由历史重算决定。
        const reviewSessionId = parsed.data.reviewSessionId;
        if (reviewSessionId) {
            if (!errorItemId || (result !== 'correct' && result !== 'wrong')) {
                return validationError("Review session records need an item and correct/wrong result", []);
            }
            const recorded = await recordReviewItem(userId, reviewSessionId, errorItemId, result, parsed.data.durationMs, mistakeAnalysis ?? null);
            if (!recorded.ok) {
                return recorded.reason === 'FINISHED'
                    ? badRequest("REVIEW_SESSION_FINISHED")
                    : notFound("Review session item not found");
            }
        }

        const isCorrect = result ? result === 'correct' : parsed.data.isCorrect;

        const record = await prisma.practiceRecord.create({
            data: {
                userId,
                subject,
                difficulty,
                isCorrect,
                ...(practiceQuestionId ? { practiceQuestionId } : {}),
                ...(errorItemId ? { errorItemId } : {}),
                ...((errorItemId || practiceQuestionId) ? {
                    result,
                    questionText,
                    answerText,
                    analysis,
                    mistakeAnalysis,
                    mistakeReasonKeys,
                    figureSvg: figureSvg ?? questionFigureSvg,
                    source,
                    ...(reviewSessionId ? { reviewSessionId } : {}),
                } : {}),
                ...(takenAt ? { createdAt: new Date(takenAt) } : {}),
            },
        });

        if (errorItemId && result) {
            // 统一由完整历史重算状态：做对不再直接置为已掌握，做错按 72h 规则降级
            scheduleMasteryEvaluation([errorItemId]);
        }

        return NextResponse.json(record);
    } catch (error) {
        logger.error({ error }, 'Error saving practice record');
        return internalError("Failed to save record", { error, scope: "api:practice" });
    }
}

export const POST = withUser(handlePost);
