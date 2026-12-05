import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { badRequest, notFound, internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { inviteCodeUpdateSchema } from "@/lib/schemas/admin";

const logger = createLogger("api:admin:invite-codes:id");

type RouteContext = { params: Promise<{ id: string }> };

function isNotFoundError(error: unknown): boolean {
    return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2025";
}

/** PATCH /api/admin/invite-codes/[id]：启用或停用一个邀请码 */
export const PATCH = withAdmin(async (req: Request, { params }: RouteContext) => {
    const { id } = await params;
    const parsed = inviteCodeUpdateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return badRequest("INVALID_INVITE_CODE_INPUT");

    try {
        const updated = await prisma.inviteCode.update({
            where: { id },
            data: { disabled: parsed.data.disabled },
        });
        return NextResponse.json(updated);
    } catch (error) {
        if (isNotFoundError(error)) return notFound("Invite code not found");
        logger.error({ error, id }, "Failed to update invite code");
        return internalError("Failed to update invite code");
    }
});

/** DELETE /api/admin/invite-codes/[id]：删除邀请码及其使用记录（已注册账号不受影响） */
export const DELETE = withAdmin(async (_req: Request, { params }: RouteContext) => {
    const { id } = await params;
    try {
        await prisma.inviteCode.delete({ where: { id } });
        return NextResponse.json({ success: true });
    } catch (error) {
        if (isNotFoundError(error)) return notFound("Invite code not found");
        logger.error({ error, id }, "Failed to delete invite code");
        return internalError("Failed to delete invite code");
    }
});
