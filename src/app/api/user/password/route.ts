import { NextResponse } from "next/server";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { compare, hash } from "bcryptjs";
import { badRequest, internalError, notFound, tooManyRequests } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { DEFAULT_ADMIN_PASSWORD } from "@/lib/default-admin";
import { passwordChangeLimiter } from "@/lib/rate-limit";

const logger = createLogger("api:user:password");

/** bcrypt 只使用前 72 字节，超出的部分会被静默忽略，这里直接拒绝 */
function exceedsBcryptLimit(value: string): boolean {
    return new TextEncoder().encode(value).length > 72;
}

const passwordChangeSchema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(6).max(128).refine((value) => !exceedsBcryptLimit(value)),
});

/**
 * PATCH /api/user/password
 * 登录用户修改自己的密码：必须验证当前密码；不能使用默认密码 123456。
 * 按会话邮箱定位账号，管理员「查看该用户数据」时也只修改管理员自己的密码。
 */
export const PATCH = withUser(async (req: Request, { session }: AuthenticatedContext) => {
    const parsed = passwordChangeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
        return badRequest("INVALID_NEW_PASSWORD");
    }

    const { currentPassword, newPassword } = parsed.data;
    const email = session.user.email?.trim();
    if (!email) {
        return badRequest("INVALID_NEW_PASSWORD");
    }

    const limiterKey = session.user.id ?? email;
    const retryAfter = passwordChangeLimiter.retryAfter(limiterKey);
    if (retryAfter > 0) {
        return tooManyRequests(retryAfter);
    }

    try {
        const dbUser = await prisma.user.findUnique({
            where: { email },
            select: { id: true, password: true },
        });
        if (!dbUser) {
            return notFound("User not found");
        }

        // 先校验新密码规则，再校验旧密码，避免在规则错误时额外暴露旧密码是否正确
        if (newPassword === DEFAULT_ADMIN_PASSWORD) {
            return badRequest("PASSWORD_IS_DEFAULT");
        }
        if (newPassword === currentPassword) {
            return badRequest("PASSWORD_UNCHANGED");
        }
        if (!(await compare(currentPassword, dbUser.password))) {
            passwordChangeLimiter.hit(limiterKey);
            return badRequest("CURRENT_PASSWORD_INCORRECT");
        }

        await prisma.user.update({
            where: { id: dbUser.id },
            data: { password: await hash(newPassword, 10) },
        });
        passwordChangeLimiter.reset(limiterKey);
        logger.info({ userId: dbUser.id }, "Password changed");
        return NextResponse.json({ success: true });
    } catch (error) {
        logger.error({ error, userId: session.user.id }, "Failed to change password");
        return internalError("Failed to change password");
    }
});
