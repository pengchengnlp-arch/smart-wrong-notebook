/**
 * 用户自备 AI 配置接口：读取、保存（掩码保留）、校验、清除、测试连接与共用开关
 */
// 使用真实的用户自备 AI 检查，而不是 setup.ts 中默认放行的替身
vi.unmock('@/lib/ai/user-ai-config');

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    user: { findUnique: vi.fn() },
    userAiConfig: { findUnique: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    session: { user: { email: 'user@example.com', name: 'Test User', id: 'u1' }, expires: '2099-12-31' },
    config: { allowSharedAi: false } as { allowSharedAi: boolean },
    testProvider: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ prisma: { user: mocks.user, userAiConfig: mocks.userAiConfig } }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(() => Promise.resolve(mocks.session)) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/config', () => ({ getAppConfig: () => mocks.config }));
vi.mock('@/lib/ai/user-connection-test', () => ({ testUserAiProvider: mocks.testProvider }));

import { POST as TEST } from '@/app/api/user/ai-config/test/route';
import { DELETE, GET, PUT } from '@/app/api/user/ai-config/route';

const user = { id: 'u1', email: 'user@example.com', role: 'user' };
const request = (method: string, body?: unknown) => new Request('http://localhost/api/user/ai-config', {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
});
const validBody = { baseUrl: 'https://api.example.com/v1', apiKey: 'secret-key', model: 'test-model' };

beforeEach(() => {
    vi.clearAllMocks();
    mocks.user.findUnique.mockResolvedValue(user);
    mocks.config.allowSharedAi = false;
});

describe('GET /api/user/ai-config', () => {
    it('未配置时返回空配置和共用开关', async () => {
        mocks.userAiConfig.findUnique.mockResolvedValue(null);

        const response = await GET(request('GET'));

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ configured: false, baseUrl: '', model: '', apiKey: '', allowSharedAi: false });
    });

    it('已配置时 API Key 只返回掩码', async () => {
        mocks.userAiConfig.findUnique.mockResolvedValue({ userId: 'u1', baseUrl: 'https://api.example.com/v1', apiKey: 'secret-key', model: 'test-model' });

        const response = await GET(request('GET'));

        expect(await response.json()).toEqual({
            configured: true, baseUrl: 'https://api.example.com/v1', model: 'test-model', apiKey: '********', allowSharedAi: false,
        });
    });

    it('管理员单独授权时返回可共用站内 AI（实例开关仍关闭）', async () => {
        mocks.user.findUnique.mockResolvedValue({ ...user, allowSharedAi: true });
        mocks.userAiConfig.findUnique.mockResolvedValue(null);

        const response = await GET(request('GET'));

        expect(await response.json()).toMatchObject({ configured: false, allowSharedAi: true });
    });

    it('未登录时返回 401', async () => {
        mocks.user.findUnique.mockResolvedValue(null);

        expect((await GET(request('GET'))).status).toBe(401);
        expect(mocks.userAiConfig.findUnique).not.toHaveBeenCalled();
    });
});

describe('PUT /api/user/ai-config', () => {
    it('保存配置并在响应中隐藏 Key', async () => {
        mocks.userAiConfig.upsert.mockResolvedValue({ baseUrl: validBody.baseUrl, model: validBody.model });

        const response = await PUT(request('PUT', validBody));

        expect(response.status).toBe(200);
        expect(mocks.userAiConfig.upsert).toHaveBeenCalledWith({
            where: { userId: 'u1' },
            create: { userId: 'u1', ...validBody },
            update: validBody,
        });
        expect(await response.json()).toMatchObject({ configured: true, baseUrl: validBody.baseUrl, model: validBody.model, apiKey: '********' });
    });

    it('提交掩码且已有配置时保留原 Key', async () => {
        mocks.userAiConfig.findUnique.mockResolvedValue({ apiKey: 'old-key' });
        mocks.userAiConfig.upsert.mockResolvedValue({ baseUrl: validBody.baseUrl, model: validBody.model });

        const response = await PUT(request('PUT', { ...validBody, apiKey: '********' }));

        expect(response.status).toBe(200);
        expect(mocks.userAiConfig.upsert).toHaveBeenCalledWith(expect.objectContaining({
            create: expect.objectContaining({ apiKey: 'old-key' }),
            update: expect.objectContaining({ apiKey: 'old-key' }),
        }));
    });

    it('提交掩码但没有已保存配置时返回 400', async () => {
        mocks.userAiConfig.findUnique.mockResolvedValue(null);

        expect((await PUT(request('PUT', { ...validBody, apiKey: '********' }))).status).toBe(400);
        expect(mocks.userAiConfig.upsert).not.toHaveBeenCalled();
    });

    it.each([
        { baseUrl: 'file:///etc/passwd', apiKey: 'k', model: 'm' },
        { baseUrl: 'not-a-url', apiKey: 'k', model: 'm' },
        { baseUrl: 'https://api.example.com/v1', apiKey: '', model: 'm' },
        { baseUrl: 'https://api.example.com/v1', apiKey: 'k', model: '' },
    ])('拒绝非法配置 %o', async (body) => {
        expect((await PUT(request('PUT', body))).status).toBe(400);
        expect(mocks.userAiConfig.upsert).not.toHaveBeenCalled();
    });
});

describe('DELETE /api/user/ai-config', () => {
    it('清除当前用户的配置', async () => {
        mocks.userAiConfig.deleteMany.mockResolvedValue({ count: 1 });

        const response = await DELETE(request('DELETE'));

        expect(response.status).toBe(200);
        expect(mocks.userAiConfig.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
        expect(await response.json()).toMatchObject({ configured: false, apiKey: '' });
    });
});

describe('POST /api/user/ai-config/test', () => {
    it('掩码时用已保存的 Key 发起测试并返回结果', async () => {
        mocks.userAiConfig.findUnique.mockResolvedValue({ apiKey: 'saved-key' });
        mocks.testProvider.mockResolvedValue({ success: true, textSupport: true, visionSupport: true });

        const response = await TEST(request('POST', { ...validBody, apiKey: '********' }));

        expect(response.status).toBe(200);
        expect(mocks.testProvider).toHaveBeenCalledWith({ apiKey: 'saved-key', baseUrl: validBody.baseUrl, model: validBody.model, language: 'zh' });
        expect(await response.json()).toMatchObject({ success: true, visionSupport: true });
    });

    it('没有已保存配置且提交掩码时返回 400', async () => {
        mocks.userAiConfig.findUnique.mockResolvedValue(null);

        expect((await TEST(request('POST', { ...validBody, apiKey: '********' }))).status).toBe(400);
        expect(mocks.testProvider).not.toHaveBeenCalled();
    });
});
