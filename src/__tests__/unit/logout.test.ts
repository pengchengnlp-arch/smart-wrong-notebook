/**
 * 前端退出登录：请求服务端清 cookie 后跳转相对路径 /login，不依赖 NextAuth 的重定向地址
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const logger = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('@/lib/frontend-logger', () => ({ frontendLogger: logger }));

import { logoutToLogin } from '@/lib/logout';

const fetchMock = vi.fn();
const reloadMock = vi.fn();
const replaceMock = vi.fn();
const replaceStateMock = vi.fn();

beforeEach(() => {
    fetchMock.mockReset();
    reloadMock.mockReset();
    replaceMock.mockReset();
    replaceStateMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', {
        location: { reload: reloadMock, replace: replaceMock },
        history: { replaceState: replaceStateMock },
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('logoutToLogin', () => {
    it('请求清除会话 cookie 后替换地址并重载登录页', async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

        await logoutToLogin();

        expect(fetchMock).toHaveBeenCalledWith('/api/logout', { method: 'POST' });
        expect(replaceStateMock).toHaveBeenCalledWith(null, '', '/login');
        expect(reloadMock).toHaveBeenCalled();
    });

    it('请求失败时仍进入登录页并记录日志', async () => {
        fetchMock.mockRejectedValue(new Error('network down'));

        await logoutToLogin();

        expect(logger.error).toHaveBeenCalled();
        expect(reloadMock).toHaveBeenCalled();
    });
});
