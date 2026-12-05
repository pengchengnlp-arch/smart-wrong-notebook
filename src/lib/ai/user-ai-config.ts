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

/** 普通用户能否共用站内 AI：实例开关或管理员在用户管理中单独授权，任一开启即可 */
export function canUseSharedAi(userAllowSharedAi: boolean | null | undefined): boolean {
    return userAllowSharedAi === true || isSharedAiAllowed();
}

/** 用户自备的 AI 配置与管理员单独授予的站内 AI 共用权限 */
export interface UserAiAccess {
    config: StoredUserAiConfig | null;
    allowSharedAi: boolean;
}

/** 一次查询读取用户自备的 AI 配置和共用授权；用户不存在时按未配置、未授权处理 */
export async function getUserAiAccess(userId: string): Promise<UserAiAccess> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            allowSharedAi: true,
            aiConfig: { select: { baseUrl: true, apiKey: true, model: true } },
        },
    });
    return { config: user?.aiConfig ?? null, allowSharedAi: user?.allowSharedAi === true };
}

/**
 * 调用前判断普通用户是否已有可用的 AI 配置：没有配置且不允许共用（实例开关和个人授权均未开启）时返回 AI_CONFIG_REQUIRED；
 * 管理员跳过该检查（始终使用站内配置）。查询失败时放行，由 resolveUserAiConfig 再次判断。
 */
export async function authorizeUserAi(scope: AiAuthorizeScope): Promise<AiAccessDenial | null> {
    if (scope.role !== 'admin') {
        try {
            // 实例已允许共用时无需查库；否则一次查询同时判断自备配置与单独授权
            if (!isSharedAiAllowed()) {
                const access = await getUserAiAccess(scope.userId);
                if (!access.config && !canUseSharedAi(access.allowSharedAi)) {
                    logger.info({ userId: scope.userId, kind: scope.kind }, 'AI call blocked: user AI not configured');
                    return { code: 'AI_CONFIG_REQUIRED' };
                }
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
            select: { role: true, allowSharedAi: true, aiConfig: { select: { baseUrl: true, apiKey: true, model: true } } },
        });
        if (!user) return AI_CONFIG_UNCONFIGURED;
        if (user.role === 'admin') return null;
        if (user.aiConfig) return toProviderOverride(user.aiConfig);
        return canUseSharedAi(user.allowSharedAi) ? null : AI_CONFIG_UNCONFIGURED;
    } catch (error) {
        logger.error({ error, userId: scope.userId, kind: scope.kind }, 'Failed to resolve user AI config');
        return AI_CONFIG_UNCONFIGURED;
    }
}

function toProviderOverride(config: StoredUserAiConfig): AiProviderOverride {
    return { provider: USER_AI_PROVIDER, baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model };
}
