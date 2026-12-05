import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { badRequest, internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { inviteCodeCreateSchema } from "@/lib/schemas/admin";
import { generateInviteCode } from "@/lib/invite-code";

const logger = createLogger("api:admin:invite-codes");

const CODE_GENERATE_ATTEMPTS = 5;

function isUniqueConstraintError(error: unknown): boolean {
    return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002";
}

/** GET /api/admin/invite-codes：全部邀请码及最近使用记录（每个码最多 5 条） */
export const GET = withAdmin(async () => {
    const codes = await prisma.inviteCode.findMany({
        orderBy: { createdAt: "desc" },
        include: {
            uses: {
                orderBy: { usedAt: "desc" },
                take: 5,
                select: { email: true, name: true, usedAt: true },
            },
        },
    });
    return NextResponse.json(codes);
});

/** POST /api/admin/invite-codes：生成一个邀请码 */
export const POST = withAdmin(async (req: Request, { session }: AuthenticatedContext) => {
    const parsed = inviteCodeCreateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return badRequest("INVALID_INVITE_CODE_INPUT");

    const { note, maxUses = 1, expiresInDays = 0 } = parsed.data;
    const expiresAt = expiresInDays > 0
        ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
        : null;

    for (let attempt = 0; attempt < CODE_GENERATE_ATTEMPTS; attempt++) {
        try {
            const created = await prisma.inviteCode.create({
                data: {
                    code: generateInviteCode(),
                    note: note?.trim() || null,
                    maxUses,
                    expiresAt,
                    createdBy: session.user.id,
                },
            });
            // 与 GET 的返回结构保持一致：新码还没有使用记录
            return NextResponse.json({ ...created, uses: [] }, { status: 201 });
        } catch (error) {
            // 极小概率命中已有的码，重新生成；其他错误交给外层处理
            if (isUniqueConstraintError(error)) continue;
            logger.error({ error }, "Failed to create invite code");
            return internalError("Failed to create invite code");
        }
    }

    logger.error("Failed to generate a unique invite code after retries");
    return internalError("Failed to generate invite code");
});
