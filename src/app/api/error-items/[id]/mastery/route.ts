import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { badRequest, internalError, notFound, validationError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { refreshErrorItemMastery } from "@/lib/mastery";
import { MASTERY_PROBABILITY_CORRECT, masteryLevelOf, masteryStatusFromLevel } from "@/lib/mastery-status";

const logger = createLogger("api:error-items:mastery");

const bodySchema = z.object({ mastered: z.boolean() });

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/error-items/:id/mastery
 * 家长手动确认/取消已掌握：
 * - 确认：只允许在最近一次作答为“做对”时使用，直接写入已确认（不新增作答记录）；
 * - 取消：清除手动确认，按完整作答历史重新推导状态。
 */
export const POST = withUser<RouteContext>(async (req: Request, ctx: AuthenticatedContext & RouteContext) => {
    try {
        const parsed = bodySchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) {
            return validationError("Invalid mastery request", parsed.error.issues);
        }
        const { id } = await ctx.params;
        const item = await prisma.errorItem.findUnique({
            where: { id },
            select: {
                userId: true,
                masteryLevel: true,
                masteryProbability: true,
                practiceRecords: {
                    where: { result: { not: null } },
                    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                    take: 1,
                    select: { result: true, createdAt: true, masteryEffective: true },
                },
            },
        });
        if (!item || item.userId !== ctx.user.id) {
            return notFound("Item not found");
        }

        if (parsed.data.mastered) {
            const latest = item.practiceRecords[0];
            // 只允许在已有“有效做对”时手动确认：同日做对（未计入复测）不能绕过 72 小时规则
            const hasEffectiveCorrect = latest?.result === 'correct'
                && (latest.masteryEffective === true || (item.masteryProbability ?? 0) >= 0.85);
            if (!hasEffectiveCorrect) {
                return badRequest("MASTERY_REQUIRES_CORRECT");
            }
            const confirmedAt = new Date();
            await prisma.errorItem.update({
                where: { id },
                data: {
                    masteryLevel: masteryLevelOf("mastered"),
                    masteryProbability: MASTERY_PROBABILITY_CORRECT,
                    masterySource: "rule",
                    masteryReason: "家长确认已掌握",
                    masteryEvaluatedAt: confirmedAt,
                    reviewConfirmedAt: confirmedAt,
                    masteryLastCorrectAt: latest.createdAt,
                    retestAvailableAt: null,
                    retestDueAt: null,
                    masteryLockUntil: null,
                    masteryManual: true,
                },
            });
            return NextResponse.json({ mastered: true, masteryStatus: "mastered", masteryProbability: MASTERY_PROBABILITY_CORRECT });
        }

        await prisma.errorItem.update({
            where: { id },
            data: { masteryManual: false, reviewConfirmedAt: null },
        });
        await refreshErrorItemMastery(id);
        const refreshed = await prisma.errorItem.findUnique({
            where: { id },
            select: { masteryLevel: true, masteryProbability: true },
        });
        return NextResponse.json({
            mastered: false,
            masteryStatus: masteryStatusFromLevel(refreshed?.masteryLevel),
            masteryProbability: refreshed?.masteryProbability ?? null,
        });
    } catch (error) {
        logger.error({ error }, "Failed to update mastery flag");
        return internalError("Failed to update mastery flag", { error, scope: "api:error-items:mastery" });
    }
});
