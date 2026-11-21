import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { internalError, notFound, validationError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { finishReviewSession, getReviewSession } from "@/lib/review/session";

const logger = createLogger('api:review:sessions:finish');

const finishSchema = z.object({
    // 主动作答用时（毫秒）；不传时按各题用时之和计算
    durationMs: z.number().int().min(0).max(24 * 60 * 60 * 1000).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/review/sessions/:id/finish
 * 结束本次复习：记录用时，未作答的题标记为「未作答」；可随时结束，也可回看历史
 */
export const POST = withUser<RouteContext>(async (req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        const parsed = finishSchema.safeParse(await req.json().catch(() => ({})));
        if (!parsed.success) {
            return validationError("Invalid finish payload", parsed.error.issues);
        }
        if (!(await finishReviewSession(user.id, id, parsed.data.durationMs))) {
            return notFound("Review session not found");
        }
        const session = await getReviewSession(user.id, id);
        if (!session) return notFound("Review session not found");
        return NextResponse.json(session);
    } catch (error) {
        logger.error({ error }, 'Error finishing review session');
        return internalError("Failed to finish review session");
    }
});
