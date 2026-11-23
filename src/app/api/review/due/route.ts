import { NextResponse } from "next/server";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { internalError, badRequest } from "@/lib/api-errors";
import { getAppTimeZone } from "@/lib/config";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, MIN_PAGE_SIZE } from "@/lib/constants/pagination";
import { reviewDueQuerySchema } from "@/lib/schemas/practice";
import { createLogger } from "@/lib/logger";
import { DAILY_REVIEW_BUDGET_DEFAULT, PRACTICE_RECORD_COUNT, masteryStatusFromLevel } from "@/lib/mastery-status";
import { prisma } from "@/lib/prisma";
import { compareReviewPlans, getReviewPlan, isReviewDue } from "@/lib/review-schedule";

const logger = createLogger('api:review:due');

/** 今日待复习：按状态推导可复习题，按 30 天回访 / 72h 做错 / 新错题 / 待复测排序 */
async function handleGet(req: Request, { user }: AuthenticatedContext) {
    const { searchParams } = new URL(req.url);
    const parsedQuery = reviewDueQuerySchema.safeParse({
        subjectId: searchParams.get("subjectId") ?? undefined,
        page: searchParams.get("page") ?? undefined,
        pageSize: searchParams.get("pageSize") ?? undefined,
    });
    if (!parsedQuery.success) {
        return badRequest("Invalid query parameters");
    }
    const { subjectId } = parsedQuery.data;
    const page = Math.max(1, parsedQuery.data.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, parsedQuery.data.pageSize ?? DEFAULT_PAGE_SIZE));

    try {
        const timeZone = getAppTimeZone();
        const now = new Date();
        const candidates = await prisma.errorItem.findMany({
            where: { userId: user.id, ...(subjectId ? { subjectId } : {}) },
            select: {
                id: true,
                createdAt: true,
                masteryLevel: true,
                masteryProbability: true,
                masteryLockUntil: true,
                retestAvailableAt: true,
                retestDueAt: true,
            },
        });

        const due = candidates
            .map((item) => ({ id: item.id, plan: getReviewPlan(item, timeZone, now) }))
            .filter(({ plan }) => isReviewDue(plan, now))
            .sort((a, b) => compareReviewPlans(a.plan, b.plan));

        const pageEntries = due.slice((page - 1) * pageSize, page * pageSize);
        const items = await prisma.errorItem.findMany({
            where: { id: { in: pageEntries.map(({ id }) => id) } },
            include: {
                subject: true,
                tags: true,
                _count: PRACTICE_RECORD_COUNT,
            },
        });
        const itemById = new Map(items.map((item) => [item.id, item]));
        const budget = Math.max(1, user.dailyReviewBudget ?? DAILY_REVIEW_BUDGET_DEFAULT);

        return NextResponse.json({
            items: pageEntries.flatMap(({ id, plan }) => {
                const found = itemById.get(id);
                if (!found) return [];
                const { _count, ...item } = found;
                return [{
                    ...item,
                    masteryStatus: masteryStatusFromLevel(item.masteryLevel),
                    reviewStage: plan.stage,
                    nextReviewAt: plan.nextReviewAt,
                }];
            }),
            total: due.length,
            /** 今日建议做题数：受每日预算限制 */
            suggestedTotal: Math.min(due.length, budget),
            dailyReviewBudget: budget,
            page,
            pageSize,
            totalPages: Math.ceil(due.length / pageSize),
        });
    } catch (error) {
        logger.error({ error }, 'Failed to list due reviews');
        return internalError("Failed to list due reviews");
    }
}

export const GET = withUser(handleGet);
