import { NextResponse } from "next/server"
import { hash } from "bcryptjs"
import { prisma } from "@/lib/prisma"
import { z } from "zod"
import { conflict, tooManyRequests, validationError } from "@/lib/api-errors"
import { getAppConfig } from "@/lib/config"
import { getClientIp, registerIpLimiter } from "@/lib/rate-limit"
import { isValidInviteCodeFormat, normalizeInviteCode } from "@/lib/invite-code"
import { DEFAULT_ADMIN_PASSWORD } from "@/lib/default-admin"
import type { Prisma } from "@prisma/client"

const userSchema = z.object({
    // 支持标准邮箱和本地邮箱（如 user@localhost）
    email: z.string().trim().toLowerCase().max(254).regex(/^[^\s@]+@[^\s@]+$/, "Invalid email format"),
    password: z.string().min(6).max(128),
    name: z.string().trim().min(1).max(100),
    educationStage: z.string().optional(),
    enrollmentYear: z.number().optional(),
    /** 实例开启邀请码注册时必填 */
    inviteCode: z.string().max(64).optional(),
})

type NewUserInput = z.infer<typeof userSchema>

/** 邀请码不存在、已停用、已过期或次数用完：统一返回同一错误码，避免暴露邀请码状态细节 */
class InvalidInviteCodeError extends Error {}

function newUserData(input: NewUserInput, hashedPassword: string) {
    return {
        email: input.email,
        name: input.name,
        password: hashedPassword,
        educationStage: input.educationStage,
        enrollmentYear: input.enrollmentYear,
    }
}

/** 不带邀请码的普通注册 */
async function createUser(input: NewUserInput) {
    const hashedPassword = await hash(input.password, 10)
    return prisma.user.create({ data: newUserData(input, hashedPassword) })
}

/**
 * 带邀请码的注册：在同一事务里校验并扣减邀请码、创建用户、记录使用情况。
 * 扣减用条件更新（updateMany）保证并发下不会超出可用次数；任一步失败整体回滚，邀请码不会被白白消耗。
 */
async function createUserWithInviteCode(input: NewUserInput, rawInviteCode: string) {
    const normalized = normalizeInviteCode(rawInviteCode)
    if (!isValidInviteCodeFormat(normalized)) {
        throw new InvalidInviteCodeError()
    }

    const hashedPassword = await hash(input.password, 10)
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const now = new Date()
        const inviteCode = await tx.inviteCode.findUnique({ where: { code: normalized } })
        if (
            !inviteCode ||
            inviteCode.disabled ||
            (inviteCode.expiresAt && inviteCode.expiresAt <= now) ||
            inviteCode.usedCount >= inviteCode.maxUses
        ) {
            throw new InvalidInviteCodeError()
        }

        const consumed = await tx.inviteCode.updateMany({
            where: {
                id: inviteCode.id,
                disabled: false,
                usedCount: { lt: inviteCode.maxUses },
                OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            },
            data: { usedCount: { increment: 1 }, lastUsedAt: now },
        })
        if (consumed.count !== 1) {
            throw new InvalidInviteCodeError()
        }

        const newUser = await tx.user.create({ data: newUserData(input, hashedPassword) })
        await tx.inviteCodeUse.create({
            data: {
                codeId: inviteCode.id,
                userId: newUser.id,
                email: newUser.email,
                name: newUser.name,
            },
        })
        return newUser
    })
}

export async function POST(req: Request) {
    try {
        // 检查是否允许注册
        const config = getAppConfig();
        if (config.allowRegistration !== true) {
            return NextResponse.json(
                { user: null, message: "Registration is currently disabled" },
                { status: 403 }
            );
        }

        // 同一 IP 每小时提交次数有限，防止批量注册或枚举邮箱
        const ip = getClientIp(req.headers)
        if (ip) {
            const retryAfter = registerIpLimiter.retryAfter(ip)
            if (retryAfter > 0) {
                return tooManyRequests(retryAfter)
            }
            registerIpLimiter.hit(ip)
        }

        const body = await req.json()
        const input = userSchema.parse(body)

        // 默认密码会在登录后被强制修改，注册时直接拒绝，避免刚注册就改密
        if (input.password === DEFAULT_ADMIN_PASSWORD) {
            return NextResponse.json(
                { user: null, message: "DEFAULT_PASSWORD_NOT_ALLOWED" },
                { status: 400 }
            );
        }

        const existingUser = await prisma.user.findUnique({
            where: { email: input.email }
        })

        if (existingUser) {
            return NextResponse.json(
                { user: null, message: "User with this email already exists" },
                { status: 409 }
            )
        }

        // 需要邀请码时先规范化并校验输入，缺失时单独返回错误码，便于前端提示
        if (config.requireInviteCode === true && !input.inviteCode?.trim()) {
            return NextResponse.json(
                { user: null, message: "INVITE_CODE_REQUIRED" },
                { status: 400 }
            )
        }

        const newUser = config.requireInviteCode === true
            ? await createUserWithInviteCode(input, input.inviteCode!)
            : await createUser(input)

        const { password: newUserPassword, ...rest } = newUser

        return NextResponse.json(
            { user: rest, message: "User created successfully" },
            { status: 201 }
        )
    } catch (error) {
        if (error instanceof InvalidInviteCodeError) {
            return NextResponse.json(
                { user: null, message: "INVALID_INVITE_CODE" },
                { status: 400 }
            )
        }
        if (error instanceof z.ZodError) {
            return validationError("Invalid registration data", error.issues);
        }
        // 并发注册同一邮箱时 findUnique 可能都返回空，create 撞唯一约束应返回 409 而非 500
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
            return conflict("User with this email already exists");
        }
        }
        return NextResponse.json(
            { user: null, message: "Something went wrong" },
            { status: 500 }
        )
    }
}
