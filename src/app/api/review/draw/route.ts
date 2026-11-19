import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { badRequest, internalError, validationError } from "@/lib/api-errors";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { createLogger } from "@/lib/logger";
import {
    DEFAULT_REVIEW_QUESTIONS,
    MAX_REVIEW_QUESTIONS,
    REVIEW_DIFFICULTIES,
    REVIEW_LAST_RESULTS,
    REVIEW_REVIEWED_FILTERS,
    REVIEW_SCOPES,
    parseReviewSeqNoInput,
} from "@/lib/review/review-draw";
import { selectReviewItems } from "@/lib/review/review-selection";
import { QUESTION_TYPES } from "@/lib/question/question-type";

const logger = createLogger("api:review:draw");

const drawSchema = z.object({
    subjectIds: z.array(z.string().min(1)).min(1).max(50),
    tagNames: z.array(z.string().trim().min(1)).max(50).optional(),
    paperLevelIds: z.array(z.string().min(1)).max(20).optional(),
    // 宽松：数组元素为字符串即可，未知题型 key 由 buildSourceWhere 忽略
    questionTypes: z.array(z.string()).max(20).optional(),
    scope: z.enum(REVIEW_SCOPES).default("unmastered"),
    /** 题目序号输入：流水号、区间与 6 位短 ID，逗号或空格分隔 */
    seqNoQuery: z.string().trim().max(500).optional(),
    reviewed: z.enum(REVIEW_REVIEWED_FILTERS).default("all"),
    difficulties: z.array(z.enum(REVIEW_DIFFICULTIES)).max(REVIEW_DIFFICULTIES.length).optional(),
    lastResult: z.enum(REVIEW_LAST_RESULTS).default("any"),
    count: z.number().int().min(1).max(MAX_REVIEW_QUESTIONS).default(DEFAULT_REVIEW_QUESTIONS),
});

/**
 * POST /api/review/draw
 * 按错题本、序号、知识点、卷别、题型、范围、已复习、难度与上次作答结果抽取复习题目。
 */
export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = drawSchema.safeParse(await req.json());
        if (!parsed.success) {
            return validationError("Invalid review draw options", parsed.error.issues);
        }
        const { subjectIds, tagNames, paperLevelIds, scope, seqNoQuery, reviewed, difficulties, lastResult, count } = parsed.data;
        // 未知题型 key 忽略，避免旧客户端传入已下线的题型导致整次抽题失败
        const questionTypes = parsed.data.questionTypes?.filter(
            (value) => value === "none" || (QUESTION_TYPES as readonly string[]).includes(value),
        );

        // 只允许使用自己的错题本
        const notebooks = await prisma.subject.findMany({
            where: { id: { in: subjectIds }, userId: user.id },
            select: { id: true },
        });
        if (notebooks.length === 0) {
            return badRequest("NO_SOURCE_ITEMS");
        }

        if (paperLevelIds && paperLevelIds.length > 0) {
            const validGroups = await prisma.paperGroup.count({
                where: { id: { in: paperLevelIds }, userId: user.id },
            });
            if (validGroups !== paperLevelIds.length) {
                return validationError("Invalid paperLevelIds", [
                    { code: "invalid_paper_level", path: ["paperLevelIds"], message: "Invalid paper level group" },
                ]);
            }
        }

        const { seqNos, shortIds } = parseReviewSeqNoInput(seqNoQuery);
        const result = await selectReviewItems(user.id, {
            subjectIds: notebooks.map((notebook) => notebook.id),
            tagNames,
            paperLevelIds,
            questionTypes: questionTypes && questionTypes.length > 0 ? questionTypes : undefined,
            scope,
            seqNos,
            shortIds,
            reviewed,
            difficulties,
            lastResult,
            count,
        });

        if (result.items.length === 0) {
            return badRequest("NO_SOURCE_ITEMS");
        }

        return NextResponse.json({
            items: result.items,
            candidateCount: result.candidateCount,
            requestedCount: count,
        });
    } catch (error) {
        logger.error({ error }, "Failed to draw review questions");
        return internalError("Failed to draw review questions", { error, scope: "api:review:draw" });
    }
});
