/**
 * 「我的 AI」设置的前端可用常量：API Key 掩码、供应商预设和接口返回类型。
 * 本文件不依赖 Node 模块，客户端组件与路由都会引用。
 */
import { VENDOR_PRESETS } from "./vendor-presets";

/** 前端不重新提交已保存的 API Key 时使用的占位值 */
export const MASKED_API_KEY = '********';

/** 自定义供应商的预设 id（不自动填写地址和模型） */
export const USER_AI_CUSTOM_PRESET = 'custom';

/** 供应商预设：选择后自动带出 OpenAI 兼容地址和常用模型，用户仍可修改 */
export interface UserAiPreset {
    id: string;
    name: string;
    nameEn: string;
    baseUrl: string;
    model: string;
}

/** OpenAI 官方接口 + 内置国产渠道；都走 OpenAI 兼容协议 */
export const USER_AI_PRESETS: readonly UserAiPreset[] = [
    {
        id: 'openai',
        name: 'OpenAI',
        nameEn: 'OpenAI',
        baseUrl: 'https://api.openai.com/v1',
        // 与 OpenAIProvider 的默认模型保持一致，用户可按自己的账号填写其他模型
        model: 'gpt-6.1-sol',
    },
    ...Object.entries(VENDOR_PRESETS).map(([id, preset]) => ({
        id,
        name: preset.name,
        nameEn: preset.nameEn,
        baseUrl: preset.baseUrl,
        model: preset.model,
    })),
];

/** 根据接口地址推断供应商名称：匹配预设时返回其显示名，否则返回主机名 */
export function userAiProviderName(baseUrl: string, language: 'zh' | 'en'): string {
    const preset = USER_AI_PRESETS.find((item) => item.baseUrl === baseUrl);
    if (preset) return language === 'en' ? preset.nameEn : preset.name;
    try {
        return new URL(baseUrl).hostname;
    } catch {
        return baseUrl;
    }
}

/** GET /api/user/ai-config 与保存接口的响应 */
export interface UserAiConfigStatus {
    /** 是否已填写自己的配置 */
    configured: boolean;
    baseUrl: string;
    model: string;
    /** 已配置时为掩码，未配置时为空串 */
    apiKey: string;
    /** 管理员是否允许普通用户共用站内 AI 配置 */
    allowSharedAi: boolean;
}
