import { NextResponse } from "next/server";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { internalError, notFound } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { deleteReviewSession, getReviewSession } from "@/lib/review/session";

const logger = createLogger('api:review:sessions:id');

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/review/sessions/:id
 * 一次复习会话的详情：题目、每题结果与用时
 */
export const GET = withUser<RouteContext>(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        const session = await getReviewSession(user.id, id);
        if (!session) return notFound("Review session not found");
        return NextResponse.json(session);
    } catch (error) {
        logger.error({ error }, 'Error fetching review session');
        return internalError("Failed to fetch review session");
    }
});

/** DELETE /api/review/sessions/:id 删除一条复习记录（快照级，不影响错题数据） */
export const DELETE = withUser<RouteContext>(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        if (!(await deleteReviewSession(user.id, id))) {
            return notFound("Review session not found");
        }
        return NextResponse.json({ success: true });
    } catch (error) {
        logger.error({ error }, 'Error deleting review session');
        return internalError("Failed to delete review session");
    }
});
