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
import { canWriteNotebook, resolveErrorItemRole, subjectAccessSelect } from "@/lib/notebook-access";
import type { NotebookRole } from "@/lib/notebook-access";
import { parseSubQuestions, splitSubQuestions } from "@/lib/question/sub-questions";
import { deriveSubResultOutcome, missingSubQuestionIndexes, normalizeSubResults, serializeSubResults } from "@/lib/question/sub-results";
import type { SubQuestion } from "@/lib/question/sub-questions";
import type { SubQuestionResult } from "@/lib/question/sub-results";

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
    // 逐小问结果：按 index 对应题干中的小问；提供时整题 result/isCorrect/score 由各小问汇总
    subResults: z.array(z.unknown()).max(10).optional(),
    // 本次作答的整题得分；有小问结果时以各小问得分之和为准
    score: z.number().min(0).max(1000).optional(),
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
        let result = parsed.data.result
            ?? (parsed.data.isCorrect === true ? 'correct' : parsed.data.isCorrect === false ? 'wrong' : undefined);
        const figureSvg = sanitizeFigureSvg(parsed.data.figureSvg);
        let score = parsed.data.score ?? null;
        // 关联原题的小问边界；有 practiceQuestionId 时按题目文字拆分，手动/复习时用错题已保存的小问
        let itemSubQuestions: SubQuestion[] = [];
        // 关联原题的共享角色；只读成员只记录自己的作答，不改写所有者的掌握度
        let itemRole: NotebookRole | null = null;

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

        // 关联原题时校验访问角色，防止写入不可见的错题；只读共享成员也可记录自己的作答
        if (errorItemId) {
            const item = await prisma.errorItem.findUnique({
                where: { id: errorItemId },
                select: {
                    userId: true,
                    subjectId: true,
                    subQuestions: true,
                    subject: { select: { name: true, ...subjectAccessSelect(userId) } },
                },
            });
            const role = item ? resolveErrorItemRole(userId, item) : null;
            if (!item || !role) {
                return notFound("Item not found");
            }
            itemRole = role;
            subject ??= item.subject?.name ?? null;
            itemSubQuestions = parseSubQuestions(item.subQuestions);
        }

        // 小问边界：优先按本次记录的题目文字拆分（举一反三变式题），否则用错题已保存的小问（复习/手动录入）
        const subQuestions = questionText?.trim()
            ? splitSubQuestions(questionText, answerText)
            : itemSubQuestions;
        let subResults: SubQuestionResult[] = [];
        if (parsed.data.subResults && parsed.data.subResults.length > 0) {
            if (subQuestions.length === 0) {
                return validationError("Question has no sub questions", [{ code: 'no_sub_questions', path: ['subResults'], message: 'No sub questions to record' }]);
            }
            subResults = normalizeSubResults(parsed.data.subResults, subQuestions);
            const missing = missingSubQuestionIndexes(subResults, subQuestions);
            if (missing.length > 0) {
                return validationError("Each sub question needs a result", missing.map((index) => ({
                    code: 'missing_sub_result', path: ['subResults'], message: `Sub question ${index} has no result`,
                })));
            }
            const derived = deriveSubResultOutcome(subResults);
            result = derived.result;
            score = derived.score;
        }

        // 错题的做错记录必须有错因；独立练习（没有关联错题）不强制。
        // 先校验再写会话项，避免无效请求留下半截数据。
        if (result === 'wrong' && (errorItemId || practiceQuestionId) && subResults.length === 0 && !mistakeAnalysis && !mistakeReasonKeys) {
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
                    ...(subResults.length > 0 ? { subResults: serializeSubResults(subResults), score } : (score !== null ? { score } : {})),
                } : {}),
                ...(takenAt ? { createdAt: new Date(takenAt) } : {}),
            },
        });

        // 只读共享成员只写自己的 PracticeRecord；掌握度属于错题本体，仅所有者与可编辑成员可更新
        if (errorItemId && result && canWriteNotebook(itemRole)) {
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
