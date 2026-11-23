/**
 * 退出登录接口：清除 NextAuth 会话 cookie，前端随后自行跳转登录页。
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/logger', () => ({
    createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { POST } from '@/app/api/logout/route';

describe('POST /api/logout', () => {
    it('清除会话 cookie 并返回 204', async () => {
        const response = await POST();

        expect(response.status).toBe(204);
        const setCookie = (response.headers.get('set-cookie') ?? '').toLowerCase();
        expect(setCookie).toContain('next-auth.session-token=');
        expect(setCookie).toContain('max-age=0');
        expect(setCookie).toContain('httponly');
        expect(setCookie).toContain('path=/');
    });
});
