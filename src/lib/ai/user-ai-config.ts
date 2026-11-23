import "server-only";

import { getAppConfig } from "@/lib/config";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { AI_CONFIG_UNCONFIGURED } from "./account";
import { checkDailyLimit } from "./daily-limit";
import type { AiAccessDenial, AiAuthorizeScope, AiConfigResolution, AiProviderOverride } from "./account";
import type { AiCallScope } from "./usage";

const logger = createLogger('ai:user-config');

/** 用户自备 AI 配置在用量统计中的渠道名 */
export const USER_AI_PROVIDER = 'user';

/** 数据库中保存的用户自备 AI 配置（OpenAI 兼容接口） */
export interface StoredUserAiConfig {
    baseUrl: string;
    apiKey: string;
    model: string;
}

/** 实例是否允许普通用户共用站内（管理员配置的）AI 配置 */
export function isSharedAiAllowed(): boolean {
    return getAppConfig().allowSharedAi === true;
}

/** 读取用户自备的 AI 配置；没有配置时返回 null */
export async function getUserAiConfig(userId: string): Promise<StoredUserAiConfig | null> {
    return prisma.userAiConfig.findUnique({
        where: { userId },
        select: { baseUrl: true, apiKey: true, model: true },
    });
}

/**
 * 调用前判断普通用户是否已有可用的 AI 配置：没有配置且实例不允许共用时返回 AI_CONFIG_REQUIRED；
 * 管理员跳过该检查（始终使用站内配置）。查询失败时放行，由 resolveUserAiConfig 再次判断。
 */
export async function authorizeUserAi(scope: AiAuthorizeScope): Promise<AiAccessDenial | null> {
    if (scope.role !== 'admin') {
        try {
            if (!isSharedAiAllowed() && !(await getUserAiConfig(scope.userId))) {
                logger.info({ userId: scope.userId, kind: scope.kind }, 'AI call blocked: user AI not configured');
                return { code: 'AI_CONFIG_REQUIRED' };
            }
        } catch (error) {
            logger.error({ error, userId: scope.userId, kind: scope.kind }, 'Failed to check user AI config');
        }
    }
    return checkDailyLimit(scope);
}

/**
 * 选择本次调用使用的 AI 配置：管理员与允许共用时返回 null（代表站内配置）；
 * 普通用户优先使用自己的配置；未配置且不允许共用时返回 'unconfigured'。
 * 查询失败时按未配置处理，避免意外共用管理员的 API Key。
 */
export async function resolveUserAiConfig(scope: AiCallScope): Promise<AiConfigResolution> {
    try {
        const user = await prisma.user.findUnique({
            where: { id: scope.userId },
            select: { role: true, aiConfig: { select: { baseUrl: true, apiKey: true, model: true } } },
        });
        if (!user) return AI_CONFIG_UNCONFIGURED;
        if (user.role === 'admin') return null;
        if (user.aiConfig) return toProviderOverride(user.aiConfig);
        return isSharedAiAllowed() ? null : AI_CONFIG_UNCONFIGURED;
    } catch (error) {
        logger.error({ error, userId: scope.userId, kind: scope.kind }, 'Failed to resolve user AI config');
        return AI_CONFIG_UNCONFIGURED;
    }
}

function toProviderOverride(config: StoredUserAiConfig): AiProviderOverride {
    return { provider: USER_AI_PROVIDER, baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model };
}
