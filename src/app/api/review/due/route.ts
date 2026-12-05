import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { internalError, badRequest } from "@/lib/api-errors";
import { getAppTimeZone } from "@/lib/config";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, MIN_PAGE_SIZE } from "@/lib/constants/pagination";
import { reviewDueQuerySchema } from "@/lib/schemas/practice";
import { createLogger } from "@/lib/logger";
import { DAILY_REVIEW_BUDGET_DEFAULT, PRACTICE_RECORD_COUNT, masteryStatusFromLevel } from "@/lib/mastery-status";
import { prisma } from "@/lib/prisma";
import { accessibleErrorItemOwnerOrShareWhere } from "@/lib/notebook-access";
import { compareReviewPlans, getReviewPlan, isReviewDue } from "@/lib/review-schedule";

const REVIEW_ITEM_BATCH_SIZE = 500;

/** 复习卡片与顺序复习所需字段；不读取原图、动画等大字段，原图走图片接口懒加载 */
const REVIEW_DUE_SELECT = {
    id: true,
    shortId: true,
    seqNo: true,
    subjectId: true,
    questionText: true,
    answerText: true,
    analysis: true,
    figureSvg: true,
    figureScale: true,
    figureAlign: true,
    subQuestions: true,
    masteryLevel: true,
    masteryProbability: true,
    createdAt: true,
    updatedAt: true,
    hasFigure: true,
    questionType: true,
    mistakeStatus: true,
    knowledgePoints: true,
    difficultyStars: true,
    tags: { select: { name: true } },
    _count: PRACTICE_RECORD_COUNT,
} satisfies Prisma.ErrorItemSelect;

const logger = createLogger('api:review:due');

/** 今日待复习：按状态推导可复习题，按 30 天回访 / 72h 做错 / 新错题 / 待复测排序 */
async function handleGet(req: Request, { user }: AuthenticatedContext) {
    const { searchParams } = new URL(req.url);
    const parsedQuery = reviewDueQuerySchema.safeParse({
        subjectId: searchParams.get("subjectId") ?? undefined,
        page: searchParams.get("page") ?? undefined,
        pageSize: searchParams.get("pageSize") ?? undefined,
        countOnly: searchParams.get("countOnly") ?? undefined,
    });
    if (!parsedQuery.success) {
        return badRequest("Invalid query parameters");
    }
    const { subjectId } = parsedQuery.data;
    const page = Math.max(1, parsedQuery.data.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, parsedQuery.data.pageSize ?? DEFAULT_PAGE_SIZE));
    const countOnly = parsedQuery.data.countOnly === 'true';

    try {
        const timeZone = getAppTimeZone();
        const now = new Date();
        // 今日建议做题数：受每日预算限制
        const budget = Math.max(1, user.dailyReviewBudget ?? DAILY_REVIEW_BUDGET_DEFAULT);
        const due: { id: string; plan: ReturnType<typeof getReviewPlan> }[] = [];
        // 作答记录单独平铺查询，并按错题分批读取，避免一次把所有用户历史和父级 ID 放进内存/SQL 参数。
        // 主键游标替代 skip：SQLite 的 OFFSET 需要重扫前 N 行，分批越多退化越明显。
        let cursorId: string | null = null;
        for (;;) {
            const candidates: {
                id: string;
                createdAt: Date;
                masteryLevel: number;
                masteryProbability: number | null;
                masteryLockUntil: Date | null;
                retestAvailableAt: Date | null;
                retestDueAt: Date | null;
            }[] = await prisma.errorItem.findMany({
                where: { ...accessibleErrorItemOwnerOrShareWhere(user.id), ...(subjectId ? { subjectId } : {}) },
                orderBy: { id: 'asc' },
                take: REVIEW_ITEM_BATCH_SIZE,
                ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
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
            if (candidates.length === 0) break;

            for (const item of candidates) {
                // 三色状态由错题自身的 level 与时间字段推导；作答历史用于兼容旧数据
                const plan = getReviewPlan(item, timeZone, now);
                if (isReviewDue(plan, now)) due.push({ id: item.id, plan });
            }
            cursorId = candidates[candidates.length - 1]?.id ?? null;
            if (candidates.length < REVIEW_ITEM_BATCH_SIZE) break;
        }
        due.sort((a, b) => compareReviewPlans(a.plan, b.plan));

        const totalPages = Math.ceil(due.length / pageSize);
        // 首页角标只需数量：跳过详情查询，响应体积 < 1KB
        if (countOnly) {
            return NextResponse.json({
                items: [],
                total: due.length,
                suggestedTotal: Math.min(due.length, budget),
                dailyReviewBudget: budget,
                page,
                pageSize,
                totalPages,
            });
        }

        const pageEntries = due.slice((page - 1) * pageSize, page * pageSize);
        const pageIds = pageEntries.map(({ id }) => id);
        const [items, imageRows] = await Promise.all([
            prisma.errorItem.findMany({
                where: { id: { in: pageIds } },
                select: REVIEW_DUE_SELECT,
            }),
            // 只查 id 判断原图是否存在，不读取 base64 内容
            prisma.errorItem.findMany({
                where: { id: { in: pageIds }, originalImageUrl: { not: '' } },
                select: { id: true },
            }),
        ]);
        const itemById = new Map(items.map((item) => [item.id, item]));
        const imageIds = new Set(imageRows.map((row) => row.id));

        return NextResponse.json({
            items: pageEntries.flatMap(({ id, plan }) => {
                const found = itemById.get(id);
                if (!found) return [];
                const { _count, ...item } = found;
                return [{
                    ...item,
                    hasOriginalImage: imageIds.has(id),
                    masteryStatus: masteryStatusFromLevel(item.masteryLevel),
                    reviewStage: plan.stage,
                    nextReviewAt: plan.nextReviewAt,
                }];
            }),
            total: due.length,
            suggestedTotal: Math.min(due.length, budget),
            dailyReviewBudget: budget,
            page,
            pageSize,
            totalPages,
        });
    } catch (error) {
        logger.error({ error }, 'Failed to list due reviews');
        return internalError("Failed to list due reviews");
    }
}

export const GET = withUser(handleGet);
