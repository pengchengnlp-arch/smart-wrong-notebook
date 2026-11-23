import { NextResponse } from "next/server";
import { MASKED_API_KEY } from "@/lib/ai/user-ai-settings";
import { testUserAiProvider } from "@/lib/ai/user-connection-test";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { badRequest, internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { userAiConfigTestBodySchema } from "@/lib/schemas/ai";

const logger = createLogger('api:user:ai-config:test');

/**
 * POST /api/user/ai-config/test：测试当前用户的 OpenAI 兼容配置。
 * 请求体中的 API Key 可以是掩码，此时使用已保存的 Key；测试请求直接发往用户填写的地址。
 */
export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    const parsed = userAiConfigTestBodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return badRequest('INVALID_AI_CONFIG');

    const { baseUrl, model, language = 'zh' } = parsed.data;
    let { apiKey } = parsed.data;
    if (apiKey === MASKED_API_KEY) {
        const current = await prisma.userAiConfig.findUnique({
            where: { userId: user.id },
            select: { apiKey: true },
        });
        if (!current) return badRequest('API_KEY_REQUIRED');
        apiKey = current.apiKey;
    }

    try {
        const result = await testUserAiProvider({ apiKey, baseUrl, model, language });
        logger.info({ userId: user.id, baseUrl, model, textSupport: result.textSupport, visionSupport: result.visionSupport }, 'User AI connection test finished');
        return NextResponse.json(result);
    } catch (error) {
        logger.error({ error, userId: user.id, baseUrl }, 'User AI connection test failed');
        return internalError('AI_TEST_FAILED');
    }
});
