import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notFound, internalError } from "@/lib/api-errors";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { createLogger } from "@/lib/logger";
import { isShortId } from "@/lib/short-id/short-id";
import { parseSeqNoQuery } from "@/lib/seq-no/seq-no";
import { accessibleErrorItemOwnerOrShareWhere, errorItemAccessSelect, resolveErrorItemRole } from "@/lib/notebook-access";

const logger = createLogger('api:error-items:short');

type RouteContext = { params: Promise<{ shortId: string }> };

/**
 * GET /api/error-items/short/:shortId
 * 按 6 位 ID 或题目序号定位当前用户的题目。题目序号按错题本单独编号，
 * 同一序号在多个错题本中都存在时返回候选列表，由用户选择。
 */
export const GET = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { shortId } = await params;

    try {
        const seqNo = parseSeqNoQuery(shortId);
        if (!isShortId(shortId) && seqNo === null) {
            return notFound("Item not found");
        }

        if (seqNo !== null) {
            const matches = await prisma.errorItem.findMany({
                where: { seqNo, ...accessibleErrorItemOwnerOrShareWhere(user.id) },
                select: { id: true, shortId: true, seqNo: true, subject: { select: { name: true } } },
                orderBy: { createdAt: 'asc' },
                take: 20,
            });
            if (matches.length === 1) {
                const item = matches[0];
                return NextResponse.json({ id: item.id, shortId: item.shortId, seqNo: item.seqNo, notebookName: item.subject?.name ?? null });
            }
            if (matches.length > 1) {
                return NextResponse.json({
                    ambiguous: true,
                    candidates: matches.map((item) => ({
                        id: item.id,
                        shortId: item.shortId,
                        seqNo: item.seqNo,
                        notebookName: item.subject?.name ?? null,
                    })),
                });
            }
        }

        if (!isShortId(shortId)) return notFound("Item not found");
        const item = await prisma.errorItem.findUnique({ where: { shortId }, select: { id: true, shortId: true, seqNo: true, ...errorItemAccessSelect(user.id) } });
        if (!item || !resolveErrorItemRole(user.id, item)) {
            return notFound("Item not found");
        }
        return NextResponse.json({ id: item.id, shortId: item.shortId, seqNo: item.seqNo, notebookName: null });
    } catch (error) {
        logger.error({ error }, 'Error locating item by short ID');
        return internalError("Failed to locate error item");
    }
});
