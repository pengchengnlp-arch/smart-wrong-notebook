import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { internalError, validationError } from "@/lib/api-errors";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { createLogger } from "@/lib/logger";
import { QUESTION_TYPES } from "@/lib/question/question-type";
import {
    DEFAULT_REVIEW_QUESTIONS,
    MAX_REVIEW_QUESTIONS,
    REVIEW_DIFFICULTIES,
    REVIEW_LAST_RESULTS,
    REVIEW_REVIEWED_FILTERS,
    REVIEW_SCOPES,
} from "@/lib/review/review-draw";
import { recommendReviewSeqNos } from "@/lib/review/review-selection";

const logger = createLogger("api:review:recommend-seq");

const recommendSchema = z.object({
    subjectIds: z.array(z.string().min(1)).min(1).max(50),
    tagNames: z.array(z.string().trim().min(1)).max(50).optional(),
    paperLevelIds: z.array(z.string().min(1)).max(20).optional(),
    questionTypes: z.array(z.string()).max(20).optional(),
    scope: z.enum(REVIEW_SCOPES).default("unmastered"),
    reviewed: z.enum(REVIEW_REVIEWED_FILTERS).default("all"),
    difficulties: z.array(z.enum(REVIEW_DIFFICULTIES)).max(REVIEW_DIFFICULTIES.length).optional(),
    lastResult: z.enum(REVIEW_LAST_RESULTS).default("any"),
    count: z.number().int().min(1).max(MAX_REVIEW_QUESTIONS).default(DEFAULT_REVIEW_QUESTIONS),
    /** 已推荐或已填进序号框的序号，换一批时排除 */
    excludeSeqNos: z.array(z.number().int().positive()).max(500).optional(),
});

/**
 * POST /api/review/recommend-seq
 * 按当前筛选条件推荐练习次数最少的题目序号（未做过的优先）。
 */
export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = recommendSchema.safeParse(await req.json());
        if (!parsed.success) {
            return validationError("Invalid review recommendation options", parsed.error.issues);
        }
        const { subjectIds, tagNames, paperLevelIds, scope, reviewed, difficulties, lastResult, count, excludeSeqNos } = parsed.data;
        const questionTypes = parsed.data.questionTypes?.filter(
            (value) => value === "none" || (QUESTION_TYPES as readonly string[]).includes(value),
        );

        const notebooks = await prisma.subject.findMany({
            where: { id: { in: subjectIds }, userId: user.id },
            select: { id: true },
        });
        if (notebooks.length === 0) {
            return NextResponse.json({ items: [], candidateCount: 0, requestedCount: count });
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

        const result = await recommendReviewSeqNos(user.id, {
            subjectIds: notebooks.map((notebook) => notebook.id),
            tagNames,
            paperLevelIds,
            questionTypes: questionTypes && questionTypes.length > 0 ? questionTypes : undefined,
            scope,
            reviewed,
            difficulties,
            lastResult,
            count,
            excludeSeqNos,
        });

        return NextResponse.json({
            items: result.items,
            candidateCount: result.candidateCount,
            requestedCount: count,
        });
    } catch (error) {
        logger.error({ error }, "Failed to recommend review question numbers");
        return internalError("Failed to recommend review question numbers", { error, scope: "api:review:recommend-seq" });
    }
});
