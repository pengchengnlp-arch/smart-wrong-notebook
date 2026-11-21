import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { badRequest, internalError, validationError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { createReviewSession, listReviewSessions } from "@/lib/review/session";

const logger = createLogger('api:review:sessions');

const createSchema = z.object({
    // 抽题返回的题目 ID，按抽出的顺序提交
    errorItemIds: z.array(z.string().min(1).max(64)).min(1).max(200),
});

/** 分页参数：与列表接口一致，异常值夹紧到合法范围 */
function pageParams(req: Request) {
    const { searchParams } = new URL(req.url);
    const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
    const pageSize = Math.min(50, Math.max(1, Number.parseInt(searchParams.get('pageSize') ?? '10', 10) || 10));
    return { page, pageSize };
}

/**
 * GET /api/review/sessions
 * 复习历史：每次「复习抽题」一条，含题数、正确率与用时
 */
export const GET = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const { page, pageSize } = pageParams(req);
        const result = await listReviewSessions(user.id, page, pageSize);
        return NextResponse.json({ ...result, totalPages: Math.max(1, Math.ceil(result.total / pageSize)) });
    } catch (error) {
        logger.error({ error }, 'Error fetching review sessions');
        return internalError("Failed to fetch review sessions");
    }
});

/**
 * POST /api/review/sessions
 * 开始一次复习：保存抽到的题目，返回会话 ID，进入作答页
 */
export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = createSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) {
            return validationError("Invalid review session", parsed.error.issues);
        }
        const id = await createReviewSession(user.id, parsed.data.errorItemIds);
        if (!id) return badRequest("NO_VALID_ITEMS");
        return NextResponse.json({ id }, { status: 201 });
    } catch (error) {
        logger.error({ error }, 'Error creating review session');
        return internalError("Failed to create review session");
    }
});
