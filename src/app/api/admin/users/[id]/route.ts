import { NextResponse } from "next/server"
import { withAdmin } from "@/lib/api-handler"
import type { AuthenticatedContext } from "@/lib/api-handler"
import { prisma } from "@/lib/prisma"
import { badRequest, notFound, internalError } from "@/lib/api-errors"
import { notifyAiAccountUsersDeleted } from "@/lib/ai/account-provider"
import { createLogger } from "@/lib/logger"
import { adminUserUpdateSchema } from "@/lib/schemas/admin"
import type { Prisma } from "@prisma/client"

const logger = createLogger('api:admin:users:id');

/** 管理端响应字段：显式排除 password（bcrypt 哈希），避免泄露给浏览器 */
const PUBLIC_USER_SELECT = {
    id: true,
    name: true,
    email: true,
    role: true,
    isActive: true,
    createdAt: true,
} as const;

type RouteContext = { params: Promise<{ id: string }> };

async function handlePatch(req: Request, { session, params }: RouteContext & AuthenticatedContext) {
    const { id } = await params;

    try {
        const parsed = adminUserUpdateSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest("Invalid request body");
        const { isActive, allowSharedAi, role } = parsed.data;
        const targetUser = await prisma.user.findUnique({
            where: { id }
        })

        if (!targetUser) {
            return notFound("User not found")
        }

        // 保留原有保护：不能禁用自己，也不能禁用超级管理员
        if (isActive === false) {
            if (id === session?.user.id) {
                return badRequest("Cannot disable your own account")
            }
            if (targetUser.email === 'admin@localhost') {
                return badRequest("Cannot disable super admin")
            }
        }

        // 角色修改：不能改自己的角色，也不能改超级管理员的角色
        if (role !== undefined) {
            if (id === session?.user.id) {
                return badRequest("Cannot change your own role")
            }
            if (targetUser.email === 'admin@localhost') {
                return badRequest("Cannot change super admin role")
            }
        }

        // 只更新请求中提供的字段；授权的用户开关不影响管理员（管理员始终使用站内配置）
        const data: Prisma.UserUpdateInput = {};
        if (isActive !== undefined) data.isActive = isActive;
        if (allowSharedAi !== undefined) data.allowSharedAi = allowSharedAi;
        if (role !== undefined) data.role = role;

        const user = await prisma.user.update({
            where: {
                id
            },
            data,
            select: PUBLIC_USER_SELECT,
        })

        return NextResponse.json(user)
    } catch (error) {
        logger.error({ error }, 'Error updating user');
        return internalError("Failed to update user")
    }
}

async function handleDelete(_req: Request, { session, params }: RouteContext & AuthenticatedContext) {
    const { id } = await params;

    try {
        // Prevent deleting self
        if (id === session?.user.id) {
            return badRequest("Cannot delete your own account")
        }

        // Prevent deleting super admin
        const targetUser = await prisma.user.findUnique({
            where: { id }
        })

        if (!targetUser) {
            return notFound("User not found")
        }

        if (targetUser.role === 'admin') {
            if (targetUser.email === 'admin@localhost') {
                return badRequest("Cannot delete super admin")
            }
        }

        const user = await prisma.user.delete({
            where: {
                id
            },
            select: PUBLIC_USER_SELECT,
        })
        await notifyAiAccountUsersDeleted([user.id])

        return NextResponse.json(user)
    } catch (error) {
        logger.error({ error }, 'Error deleting user');
        return internalError("Failed to delete user")
    }
}

export const PATCH = withAdmin(handlePatch);
export const DELETE = withAdmin(handleDelete);
