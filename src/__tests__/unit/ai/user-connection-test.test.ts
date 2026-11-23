/**
 * 用户自备 AI 的连接测试：图片/文本能力判断、配置错误不重复请求
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    analyzeImage: vi.fn(),
    generateSimilarQuestion: vi.fn(),
    constructorOptions: null as null | Record<string, unknown>,
}));

vi.mock('@/lib/ai/openai-provider', () => ({
    OpenAIProvider: class {
        constructor(options: Record<string, unknown>) {
            mocks.constructorOptions = options;
        }
        analyzeImage = mocks.analyzeImage;
        generateSimilarQuestion = mocks.generateSimilarQuestion;
    },
}));

import { testUserAiProvider } from '@/lib/ai/user-connection-test';

const input = { apiKey: 'user-key', baseUrl: 'https://api.example.com/v1', model: 'test-model', language: 'zh' as const };

beforeEach(() => {
    vi.clearAllMocks();
    mocks.constructorOptions = null;
});

describe('用户自备 AI 连接测试', () => {
    it('图片测试成功时文本和图片都可用，不再测试文本', async () => {
        mocks.analyzeImage.mockResolvedValue({ questionText: '2+3=?', analysis: '' });

        const result = await testUserAiProvider(input);

        expect(mocks.constructorOptions).toEqual({ apiKey: 'user-key', baseUrl: 'https://api.example.com/v1', model: 'test-model' });
        expect(result).toMatchObject({ success: true, textSupport: true, visionSupport: true, modelInfo: 'test-model' });
        expect(mocks.generateSimilarQuestion).not.toHaveBeenCalled();
    });

    it('图片不被支持时继续测试文本', async () => {
        mocks.analyzeImage.mockRejectedValue(new Error('image input not supported'));
        mocks.generateSimilarQuestion.mockResolvedValue({ questionText: '1+1=?' });

        const result = await testUserAiProvider(input);

        expect(result).toMatchObject({ success: true, textSupport: true, visionSupport: false, visionError: 'VISION_NOT_SUPPORTED' });
        expect(mocks.generateSimilarQuestion).toHaveBeenCalled();
    });

    it('认证失败时不再浪费一次文本测试', async () => {
        mocks.analyzeImage.mockRejectedValue(new Error('AI_AUTH_ERROR: invalid key'));

        const result = await testUserAiProvider(input);

        expect(result).toMatchObject({ success: false, textSupport: false, visionSupport: false, textError: 'AI_AUTH_ERROR', visionError: 'AI_AUTH_ERROR' });
        expect(mocks.generateSimilarQuestion).not.toHaveBeenCalled();
    });

    it('文本测试失败时返回错误码', async () => {
        mocks.analyzeImage.mockRejectedValue(new Error('unsupported image'));
        mocks.generateSimilarQuestion.mockRejectedValue(new Error('AI_TIMEOUT_ERROR'));

        const result = await testUserAiProvider(input);

        expect(result).toMatchObject({ success: false, textSupport: false, visionSupport: false, textError: 'AI_TIMEOUT_ERROR' });
    });
});
