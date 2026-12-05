/**
 * 普通用户自备 AI：调用前检查（未配置返回 AI_CONFIG_REQUIRED）与配置解析
 */
// 使用真实的用户自备 AI 检查，而不是 setup.ts 中默认放行的替身
vi.unmock('@/lib/ai/user-ai-config');

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    userFindUnique: vi.fn(),
    dailyLimit: vi.fn(),
    config: { allowSharedAi: false } as { allowSharedAi?: boolean },
}));

vi.mock('@/lib/prisma', () => ({
    prisma: { user: { findUnique: mocks.userFindUnique } },
}));
vi.mock('@/lib/config', () => ({ getAppConfig: () => mocks.config }));
vi.mock('@/lib/ai/daily-limit', () => ({ checkDailyLimit: mocks.dailyLimit }));

import { authorizeUserAi, resolveUserAiConfig } from '@/lib/ai/user-ai-config';

beforeEach(() => {
    vi.clearAllMocks();
    mocks.config.allowSharedAi = false;
    mocks.dailyLimit.mockResolvedValue(null);
});

describe('authorizeUserAi', () => {
    it('管理员跳过配置检查，只判断每日限额', async () => {
        expect(await authorizeUserAi({ userId: 'admin', kind: 'grade', role: 'admin' })).toBeNull();
        expect(mocks.userFindUnique).not.toHaveBeenCalled();
        expect(mocks.dailyLimit).toHaveBeenCalledWith({ userId: 'admin', kind: 'grade', role: 'admin' });
    });

    it('普通用户未配置且未获单独授权时拒绝，且不检查每日限额', async () => {
        mocks.userFindUnique.mockResolvedValue({ allowSharedAi: false, aiConfig: null });

        expect(await authorizeUserAi({ userId: 'u1', kind: 'grade', role: 'user' })).toEqual({ code: 'AI_CONFIG_REQUIRED' });
        expect(mocks.dailyLimit).not.toHaveBeenCalled();
    });

    it('普通用户已配置自己的 AI 时继续检查每日限额', async () => {
        mocks.userFindUnique.mockResolvedValue({
            allowSharedAi: false,
            aiConfig: { baseUrl: 'https://api.example.com/v1', apiKey: 'k', model: 'm' },
        });
        expect(await authorizeUserAi({ userId: 'u1', kind: 'grade', role: 'user' })).toBeNull();
        expect(mocks.dailyLimit).toHaveBeenCalled();
    });

    it('管理员单独授权共用站内 AI 时放行', async () => {
        mocks.userFindUnique.mockResolvedValue({ allowSharedAi: true, aiConfig: null });

        expect(await authorizeUserAi({ userId: 'u1', kind: 'grade', role: 'user' })).toBeNull();
        expect(mocks.dailyLimit).toHaveBeenCalled();
    });

    it('实例已允许共用时无需查询用户配置', async () => {
        mocks.config.allowSharedAi = true;

        expect(await authorizeUserAi({ userId: 'u1', kind: 'grade', role: 'user' })).toBeNull();
        expect(mocks.userFindUnique).not.toHaveBeenCalled();
        expect(mocks.dailyLimit).toHaveBeenCalled();
    });

    it('查询出错时放行并继续限额检查', async () => {
        mocks.userFindUnique.mockRejectedValue(new Error('db down'));

        expect(await authorizeUserAi({ userId: 'u1', kind: 'grade', role: 'user' })).toBeNull();
        expect(mocks.dailyLimit).toHaveBeenCalled();
    });
});

describe('resolveUserAiConfig', () => {
    it('管理员与允许共用的普通用户返回 null（站内配置）', async () => {
        mocks.userFindUnique.mockResolvedValue({ role: 'admin', allowSharedAi: false, aiConfig: null });
        await expect(resolveUserAiConfig({ userId: 'admin', kind: 'grade' })).resolves.toBeNull();

        mocks.userFindUnique.mockResolvedValue({ role: 'user', allowSharedAi: false, aiConfig: null });
        mocks.config.allowSharedAi = true;
        await expect(resolveUserAiConfig({ userId: 'u1', kind: 'grade' })).resolves.toBeNull();
    });

    it('管理员单独授权共用站内 AI 的普通用户返回 null', async () => {
        mocks.userFindUnique.mockResolvedValue({ role: 'user', allowSharedAi: true, aiConfig: null });

        await expect(resolveUserAiConfig({ userId: 'u1', kind: 'grade' })).resolves.toBeNull();
    });

    it('普通用户优先使用自己的配置（即使已获共用授权）', async () => {
        mocks.userFindUnique.mockResolvedValue({
            role: 'user',
            allowSharedAi: true,
            aiConfig: { baseUrl: 'https://api.example.com/v1', apiKey: 'user-key', model: 'user-model' },
        });

        await expect(resolveUserAiConfig({ userId: 'u1', kind: 'grade' })).resolves.toEqual({
            provider: 'user', baseUrl: 'https://api.example.com/v1', apiKey: 'user-key', model: 'user-model',
        });
    });

    it('未配置且不允许共用时返回 unconfigured，用户不存在时同样处理', async () => {
        mocks.userFindUnique.mockResolvedValue({ role: 'user', allowSharedAi: false, aiConfig: null });
        await expect(resolveUserAiConfig({ userId: 'u1', kind: 'grade' })).resolves.toBe('unconfigured');

        mocks.userFindUnique.mockResolvedValue(null);
        await expect(resolveUserAiConfig({ userId: 'missing', kind: 'grade' })).resolves.toBe('unconfigured');
    });

    it('查询出错时按未配置处理，避免共用管理员的 API Key', async () => {
        mocks.userFindUnique.mockRejectedValue(new Error('db down'));

        await expect(resolveUserAiConfig({ userId: 'u1', kind: 'grade' })).resolves.toBe('unconfigured');
    });
});
