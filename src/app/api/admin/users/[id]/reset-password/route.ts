import { NextResponse } from "next/server"
import { hash } from "bcryptjs"
import { withAdmin } from "@/lib/api-handler"
import type { AuthenticatedContext } from "@/lib/api-handler"
import { prisma } from "@/lib/prisma"
import { badRequest, notFound, internalError } from "@/lib/api-errors"
import { createLogger } from "@/lib/logger"
import { loginAccountLimiter } from "@/lib/rate-limit"
import { RESET_USER_PASSWORD } from "@/lib/default-admin"

const logger = createLogger('api:admin:users:id:reset-password');

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/users/[id]/reset-password
 * 管理员把普通用户的密码重置为默认密码，便于用户忘记密码时恢复登录。
 * 管理员账号不允许重置，避免实例管理员被改回弱密码。
 */
async function handlePost(_req: Request, { session, params }: RouteContext & AuthenticatedContext) {
    const { id } = await params;

    try {
        const targetUser = await prisma.user.findUnique({
            where: { id },
            select: { id: true, email: true, role: true },
        });

        if (!targetUser) {
            return notFound("User not found");
        }

        if (targetUser.role !== 'user') {
            return badRequest("Cannot reset password for admin");
        }

        await prisma.user.update({
            where: { id },
            data: { password: await hash(RESET_USER_PASSWORD, 10) },
        });

        // 重置前因连续输错密码产生的登录锁定不应阻止用户使用新密码登录
        loginAccountLimiter.reset(targetUser.email.trim().toLowerCase());

        logger.info({ adminId: session.user.id, targetUserId: id }, 'Password reset by admin');
        return NextResponse.json({ success: true });
    } catch (error) {
        logger.error({ error }, 'Error resetting user password');
        return internalError("Failed to reset password");
    }
}

export const POST = withAdmin(handlePost);
