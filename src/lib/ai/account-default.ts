import "server-only";

import type { AiAccountProvider } from "./account";
import { recordAiCompletion } from "./usage";
import { authorizeUserAi, resolveUserAiConfig } from "./user-ai-config";

/**
 * 默认的 AI 账户实现：每日次数限额、普通用户使用自己配置的 AI、用量写入本地 AiCompletion 表。
 * 管理员始终使用站内配置；实例开启 allowSharedAi 后普通用户也可使用站内配置。
 * 自定义实现可以导入本对象，只替换需要改变的部分。
 */
export const aiAccountProvider: AiAccountProvider = {
    authorize: authorizeUserAi,
    resolveConfig: resolveUserAiConfig,
    record: recordAiCompletion,
    onUserDeleted: async () => undefined,
};
