/**
 * /api/user/password API 集成测试：登录用户修改自己的密码
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
    mockPrismaUser: {
        findUnique: vi.fn(),
        update: vi.fn(),
    },
    mockSession: {
        user: {
            id: 'user-1',
            email: 'test@example.com',
            name: 'Test User',
            role: 'user',
        },
    },
}));

vi.mock('@/lib/prisma', () => ({ prisma: { user: mocks.mockPrismaUser } }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(() => Promise.resolve(mocks.mockSession)) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('bcryptjs', () => ({
    compare: vi.fn((password: string, hashed: string) => Promise.resolve(hashed === `hashed_${password}`)),
    hash: vi.fn((password: string) => Promise.resolve(`hashed_${password}`)),
}));

import { PATCH } from '@/app/api/user/password/route';
import { getServerSession } from 'next-auth';
import { passwordChangeLimiter } from '@/lib/rate-limit';

const dbUser = { id: 'user-1', email: 'test@example.com', role: 'user' };

const patch = (body: unknown) => PATCH(new Request('http://localhost/api/user/password', {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
}));

describe('/api/user/password', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getServerSession).mockResolvedValue(mocks.mockSession);
        passwordChangeLimiter.reset('user-1');
        // withUser 只按邮箱查用户；接口内部按 select 取密码哈希
        mocks.mockPrismaUser.findUnique.mockImplementation(async (args: { select?: Record<string, boolean> }) =>
            args?.select?.password ? { id: 'user-1', password: 'hashed_currentpass' } : dbUser,
        );
        mocks.mockPrismaUser.update.mockResolvedValue({ id: 'user-1' });
    });

    it('当前密码正确时更新为新密码的哈希', async () => {
        const response = await patch({ currentPassword: 'currentpass', newPassword: 'newpass123' });

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ success: true });
        expect(mocks.mockPrismaUser.update).toHaveBeenCalledWith({
            where: { id: 'user-1' },
            data: { password: 'hashed_newpass123' },
        });
    });

    it('当前密码错误时拒绝且不更新', async () => {
        const response = await patch({ currentPassword: 'wrong', newPassword: 'newpass123' });

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ message: 'CURRENT_PASSWORD_INCORRECT' });
        expect(mocks.mockPrismaUser.update).not.toHaveBeenCalled();
    });

    it('拒绝默认密码 123456', async () => {
        const response = await patch({ currentPassword: 'currentpass', newPassword: '123456' });

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ message: 'PASSWORD_IS_DEFAULT' });
        expect(mocks.mockPrismaUser.update).not.toHaveBeenCalled();
    });

    it('拒绝与当前密码相同的新密码', async () => {
        const response = await patch({ currentPassword: 'currentpass', newPassword: 'currentpass' });

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ message: 'PASSWORD_UNCHANGED' });
    });

    it('拒绝过短或超过 bcrypt 72 字节限制的新密码', async () => {
        for (const newPassword of ['12345', '密'.repeat(25)]) {
            const response = await patch({ currentPassword: 'currentpass', newPassword });
            expect(response.status).toBe(400);
            await expect(response.json()).resolves.toMatchObject({ message: 'INVALID_NEW_PASSWORD' });
        }
        expect(mocks.mockPrismaUser.update).not.toHaveBeenCalled();
    });

    it('连续的旧密码错误会触发限流', async () => {
        for (let i = 0; i < 5; i++) {
            const response = await patch({ currentPassword: 'wrong', newPassword: 'newpass123' });
            expect(response.status).toBe(400);
        }

        const blocked = await patch({ currentPassword: 'currentpass', newPassword: 'newpass123' });
        expect(blocked.status).toBe(429);
        expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
        expect(mocks.mockPrismaUser.update).not.toHaveBeenCalled();
    });

    it('管理员也可以修改自己的密码', async () => {
        vi.mocked(getServerSession).mockResolvedValue({
            ...mocks.mockSession,
            user: { ...mocks.mockSession.user, role: 'admin', email: 'admin@localhost' },
        });

        const response = await patch({ currentPassword: 'currentpass', newPassword: 'newpass123' });

        expect(response.status).toBe(200);
        expect(mocks.mockPrismaUser.update).toHaveBeenCalled();
    });

    it('未登录时返回 401', async () => {
        vi.mocked(getServerSession).mockResolvedValue(null);

        const response = await patch({ currentPassword: 'currentpass', newPassword: 'newpass123' });

        expect(response.status).toBe(401);
        expect(mocks.mockPrismaUser.update).not.toHaveBeenCalled();
    });
});
