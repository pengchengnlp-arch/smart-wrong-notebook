import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { internalError, notFound, validationError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { scheduleMasteryEvaluation } from "@/lib/mastery";
import { masteryLevelOf } from "@/lib/mastery-status";
import type { MasteryStatus } from "@/lib/mastery-status";

const logger = createLogger("api:error-items:mastery");

const bodySchema = z.object({ mastered: z.boolean() });

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/error-items/:id/mastery
 * 手动标记/取消已掌握：标记时直接置为已掌握（不新增作答记录、不推进复习计划）；
 * 取消时按已有作答历史重新评估，没有作答记录则回到待复习。
 */
export const POST = withUser<RouteContext>(async (req: Request, ctx: AuthenticatedContext & RouteContext) => {
    try {
        const parsed = bodySchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) {
            return validationError("Invalid mastery request", parsed.error.issues);
        }
        const { id } = await ctx.params;
        const item = await prisma.errorItem.findUnique({ where: { id }, select: { userId: true } });
        if (!item || item.userId !== ctx.user.id) {
            return notFound("Item not found");
        }

        let masteryStatus: MasteryStatus;
        let masteryProbability: number | null;
        if (parsed.data.mastered) {
            masteryProbability = 1;
            masteryStatus = "mastered";
            await prisma.errorItem.update({
                where: { id },
                data: {
                    masteryProbability,
                    masteryLevel: masteryLevelOf("mastered"),
                    masterySource: "rule",
                    masteryReason: "手动标记为已掌握",
                    masteryEvaluatedAt: new Date(),
                },
            });
        } else {
            const answered = await prisma.practiceRecord.count({
                where: { errorItemId: id, result: { not: null } },
            });
            masteryProbability = null;
            masteryStatus = answered > 0 ? "reviewing" : "new";
            await prisma.errorItem.update({
                where: { id },
                data: {
                    masteryProbability,
                    masteryLevel: masteryLevelOf(masteryStatus),
                    masterySource: null,
                    masteryReason: "已取消已掌握标记",
                    // 清空评估时间，详情面板会轮询后台按历史重新评估的结果
                    masteryEvaluatedAt: null,
                },
            });
            if (answered > 0) scheduleMasteryEvaluation([id]);
        }

        return NextResponse.json({ mastered: parsed.data.mastered, masteryStatus, masteryProbability });
    } catch (error) {
        logger.error({ error }, "Failed to update mastery flag");
        return internalError("Failed to update mastery flag", { error, scope: "api:error-items:mastery" });
    }
});
