import "server-only";

import { getErrorDetail } from "@/lib/error-message";
import { createLogger } from "@/lib/logger";
import { parseErrorCode } from "./error-classification";
import type { AITestResponse } from "./connection-test";
import { OpenAIProvider } from "./openai-provider";
import { TEST_IMAGE_BASE64, TEST_IMAGE_MIME } from "./test-image";

const logger = createLogger('ai:user-connection-test');

export interface UserAiConnectionTestInput {
    apiKey: string;
    baseUrl: string;
    model: string;
    language: 'zh' | 'en';
}

/** 配置或连接类错误：不再继续浪费一次文本测试 */
const CONFIG_ERROR_CODES = [
    'AI_AUTH_ERROR', 'AI_CONNECTION_FAILED', 'AI_TIMEOUT_ERROR',
    'AI_QUOTA_EXCEEDED', 'AI_PERMISSION_DENIED', 'AI_SERVICE_UNAVAILABLE',
];

/**
 * 测试用户自备的 OpenAI 兼容配置：先测图片识别，失败后再测文本生成。
 * 与管理员测试不同，这里不使用站内配置，测试请求直接发往用户填写的地址。
 */
export async function testUserAiProvider(input: UserAiConnectionTestInput): Promise<AITestResponse> {
    const { apiKey, baseUrl, model, language } = input;
    const provider = new OpenAIProvider({ apiKey, baseUrl, model });
    let textSupport = false;
    let visionSupport = false;
    let textError: string | undefined;
    let visionError: string | undefined;
    let textErrorDetail: string | undefined;
    let visionErrorDetail: string | undefined;

    try {
        const result = await provider.analyzeImage(TEST_IMAGE_BASE64, TEST_IMAGE_MIME, language);
        if (result.questionText || result.analysis) {
            textSupport = true;
            visionSupport = true;
        }
    } catch (error) {
        const code = parseErrorCode(error);
        visionErrorDetail = getErrorDetail(error);
        logger.info({ errorCode: code, baseUrl }, 'User AI vision test failed');
        if (CONFIG_ERROR_CODES.includes(code)) {
            textError = code;
            visionError = code;
            textErrorDetail = visionErrorDetail;
        } else {
            visionError = 'VISION_NOT_SUPPORTED';
        }
    }

    if (!textSupport && !textError) {
        try {
            const result = await provider.generateSimilarQuestion('1+1=?', ['基础算术'], language, 'easy');
            if (result.questionText) textSupport = true;
        } catch (error) {
            textError = parseErrorCode(error);
            textErrorDetail = getErrorDetail(error);
            logger.warn({ error, baseUrl }, 'User AI text test failed');
        }
    }

    return {
        success: textSupport,
        textSupport,
        visionSupport,
        textError,
        visionError,
        textErrorDetail,
        visionErrorDetail,
        modelInfo: model || undefined,
    };
}
