import { NextResponse } from "next/server";
import { canUseSharedAi } from "@/lib/ai/user-ai-config";
import { MASKED_API_KEY } from "@/lib/ai/user-ai-settings";
import type { UserAiConfigStatus } from "@/lib/ai/user-ai-settings";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { badRequest } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { userAiConfigBodySchema } from "@/lib/schemas/ai";

const logger = createLogger('api:user:ai-config');

/** 返回当前配置（API Key 只返回掩码）与该用户实际能否共用站内 AI */
function status(
    configured: boolean,
    baseUrl: string,
    model: string,
    userAllowSharedAi: boolean,
): UserAiConfigStatus {
    return {
        configured,
        baseUrl,
        model,
        apiKey: configured ? MASKED_API_KEY : '',
        allowSharedAi: canUseSharedAi(userAllowSharedAi),
    };
}

/** GET /api/user/ai-config：当前用户自备的 AI 配置 */
export const GET = withUser(async (_req: Request, { user }: AuthenticatedContext) => {
    const config = await prisma.userAiConfig.findUnique({ where: { userId: user.id } });
    return NextResponse.json(status(Boolean(config), config?.baseUrl ?? '', config?.model ?? '', user.allowSharedAi));
});

/**
 * PUT /api/user/ai-config：保存自己的 OpenAI 兼容配置。
 * API Key 提交掩码时保留已保存的值（前端不回显真实 Key）。
 */
export const PUT = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    const parsed = userAiConfigBodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return badRequest('INVALID_AI_CONFIG');

    const { baseUrl, model } = parsed.data;
    let { apiKey } = parsed.data;
    if (apiKey === MASKED_API_KEY) {
        const current = await prisma.userAiConfig.findUnique({
            where: { userId: user.id },
            select: { apiKey: true },
        });
        if (!current) return badRequest('API_KEY_REQUIRED');
        apiKey = current.apiKey;
    }

    const saved = await prisma.userAiConfig.upsert({
        where: { userId: user.id },
        create: { userId: user.id, baseUrl, apiKey, model },
        update: { baseUrl, apiKey, model },
    });
    logger.info({ userId: user.id, baseUrl, model }, 'User AI config saved');
    return NextResponse.json(status(true, saved.baseUrl, saved.model, user.allowSharedAi));
});

/** DELETE /api/user/ai-config：清除自己的配置，之后是否可用取决于实例开关或管理员单独授权 */
export const DELETE = withUser(async (_req: Request, { user }: AuthenticatedContext) => {
    await prisma.userAiConfig.deleteMany({ where: { userId: user.id } });
    logger.info({ userId: user.id }, 'User AI config removed');
    return NextResponse.json(status(false, '', '', user.allowSharedAi));
});
