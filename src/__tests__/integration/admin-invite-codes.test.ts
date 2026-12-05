/**
 * /api/admin/invite-codes API 集成测试：邀请码生成、列表、停用与删除
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
    mockInviteCode: {
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
    },
    mockUser: {
        findUnique: vi.fn(),
    },
    mockSession: {
        user: {
            id: 'admin-id',
            email: 'admin@localhost',
            role: 'admin',
        },
        expires: '2025-12-31',
    },
    adminDbUser: {
        id: 'admin-id',
        email: 'admin@localhost',
        name: 'Admin',
        role: 'admin',
    },
}));

vi.mock('@/lib/prisma', () => ({
    prisma: {
        user: mocks.mockUser,
        inviteCode: mocks.mockInviteCode,
    },
}));

vi.mock('next-auth', () => ({
    getServerSession: vi.fn(() => Promise.resolve(mocks.mockSession)),
}));

vi.mock('@/lib/auth', () => ({
    authOptions: {},
}));

// Import after mocks
import { GET, POST } from '@/app/api/admin/invite-codes/route';
import { PATCH, DELETE } from '@/app/api/admin/invite-codes/[id]/route';
import { getServerSession } from 'next-auth';

const record = {
    id: 'code-id',
    code: 'ABCDEFGHJK',
    note: '给张三',
    maxUses: 1,
    usedCount: 0,
    expiresAt: null,
    disabled: false,
    createdAt: new Date('2026-11-25T00:00:00.000Z'),
    lastUsedAt: null,
    uses: [],
};

describe('/api/admin/invite-codes', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getServerSession).mockResolvedValue(mocks.mockSession);
        mocks.mockUser.findUnique.mockResolvedValue(mocks.adminDbUser);
        mocks.mockInviteCode.create.mockResolvedValue(record);
        mocks.mockInviteCode.update.mockResolvedValue({ ...record, disabled: true });
        mocks.mockInviteCode.delete.mockResolvedValue(record);
        mocks.mockInviteCode.findMany.mockResolvedValue([record]);
    });

    it('GET 返回邀请码列表与最近使用记录', async () => {
        const response = await GET();
        expect(response.status).toBe(200);
        const data = await response.json();
        expect(data).toHaveLength(1);
        expect(mocks.mockInviteCode.findMany).toHaveBeenCalledWith(expect.objectContaining({
            include: expect.objectContaining({ uses: expect.any(Object) }),
        }));
    });

    it('POST 生成邀请码并记录创建者', async () => {
        const response = await POST(new Request('http://localhost/api/admin/invite-codes', {
            method: 'POST',
            body: JSON.stringify({ note: '给张三', maxUses: 2, expiresInDays: 7 }),
        }));
        expect(response.status).toBe(201);
        const body = await response.json();
        // 与 GET 返回结构一致，新码没有使用记录
        expect(body.uses).toEqual([]);

        const data = mocks.mockInviteCode.create.mock.calls[0][0] as {
            data: { code: string; createdBy: string; maxUses: number; note: string; expiresAt: Date | null };
        };
        expect(data.data.code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
        expect(data.data.createdBy).toBe('admin-id');
        expect(data.data.maxUses).toBe(2);
        expect(data.data.note).toBe('给张三');
        expect(data.data.expiresAt).toBeInstanceOf(Date);
    });

    it('POST 拒绝非法次数与有效期', async () => {
        for (const body of [{ maxUses: 0 }, { maxUses: 101 }, { expiresInDays: 3 }]) {
            const response = await POST(new Request('http://localhost/api/admin/invite-codes', {
                method: 'POST',
                body: JSON.stringify(body),
            }));
            expect(response.status).toBe(400);
        }
        expect(mocks.mockInviteCode.create).not.toHaveBeenCalled();
    });

    it('PATCH 停用邀请码', async () => {
        const response = await PATCH(new Request('http://localhost/api/admin/invite-codes/code-id', {
            method: 'PATCH',
            body: JSON.stringify({ disabled: true }),
        }), { params: Promise.resolve({ id: 'code-id' }) });
        expect(response.status).toBe(200);
        expect(mocks.mockInviteCode.update).toHaveBeenCalledWith({
            where: { id: 'code-id' },
            data: { disabled: true },
        });
    });

    it('DELETE 删除邀请码', async () => {
        const response = await DELETE(new Request('http://localhost/api/admin/invite-codes/code-id', {
            method: 'DELETE',
        }), { params: Promise.resolve({ id: 'code-id' }) });
        expect(response.status).toBe(200);
        expect(mocks.mockInviteCode.delete).toHaveBeenCalledWith({ where: { id: 'code-id' } });
    });

    it('普通用户不能访问邀请码接口', async () => {
        vi.mocked(getServerSession).mockResolvedValue({
            ...mocks.mockSession,
            user: { ...mocks.mockSession.user, role: 'user' },
        });
        mocks.mockUser.findUnique.mockResolvedValue({ ...mocks.adminDbUser, role: 'user' });
        const response = await GET();
        expect(response.status).toBe(403);
        expect(mocks.mockInviteCode.findMany).not.toHaveBeenCalled();
    });
});
