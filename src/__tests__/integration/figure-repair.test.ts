/**
 * 错题本批量修复配图 API 集成测试：在原题图片中重新定位配图并保存裁剪出的原配图
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => {
    const errorItem = { findMany: vi.fn(), update: vi.fn() };
    return {
        user: { findUnique: vi.fn() },
        errorItem,
        subject: { findUnique: vi.fn() },
        locateFigureBox: vi.fn(),
        prepareFigureImage: vi.fn(),
        consumeAiQuota: vi.fn(),
        session: { user: { email: 'user@example.com' }, expires: '2099-01-01' } as { user: { email: string }; expires: string } | null,
    };
});

vi.mock('@/lib/prisma', () => ({
    prisma: { user: mocks.user, errorItem: mocks.errorItem, subject: mocks.subject },
}));
vi.mock('@/lib/ai', () => ({ getAIService: vi.fn(() => ({ locateFigureBox: mocks.locateFigureBox })) }));
vi.mock('@/lib/ai/figure-image', () => ({ prepareFigureImage: mocks.prepareFigureImage }));
vi.mock('@/lib/ai-quota', () => ({ consumeAiQuota: mocks.consumeAiQuota }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(() => Promise.resolve(mocks.session)) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));

import { GET as JOB_STATUS, POST as START_JOB } from '@/app/api/notebooks/[id]/repair-figures/route';
import { getAIService } from '@/lib/ai';
import { resetBackgroundTasksForTest } from '@/lib/background-tasks';

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const originalImage = 'data:image/jpeg;base64,QUJD';
const box = { x1: 100, y1: 100, x2: 300, y2: 400 };

const item = (overrides: Record<string, unknown> = {}) => ({
    id: 'e1',
    hasFigure: true,
    questionText: '如图，求阴影部分的面积',
    figureImage: null as string | null,
    originalImageUrl: originalImage,
    ...overrides,
});

describe('错题本批量修复配图', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        resetBackgroundTasksForTest();
        mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
        mocks.user.findUnique.mockResolvedValue({ id: 'user-1' });
        mocks.subject.findUnique.mockResolvedValue({ userId: 'user-1', name: '数学错题' });
        mocks.consumeAiQuota.mockResolvedValue(null);
        mocks.locateFigureBox.mockResolvedValue({ hasFigure: true, box });
        mocks.prepareFigureImage.mockResolvedValue({ base64: 'UE5H', mimeType: 'image/png', width: 200, height: 300, cropped: true });
        mocks.errorItem.update.mockResolvedValue({});
    });

    it('只处理有配图或题干提到图形的题目，裁剪原配图并切换为「原图」', async () => {
        mocks.errorItem.findMany.mockResolvedValue([
            item(),
            item({ id: 'e2', hasFigure: false, questionText: '计算 1+1' }),
            item({ id: 'e3', hasFigure: false, questionText: '如下左图，梯形的面积是多少？' }),
            item({ id: 'e4', figureImage: 'data:image/png;base64,QUJD' }),
        ]);
        // 第三题（题干提到图形）模型未找到配图，计入失败
        mocks.locateFigureBox
            .mockResolvedValueOnce({ hasFigure: true, box })
            .mockResolvedValueOnce({ hasFigure: false, box: null });

        const response = await START_JOB(new Request('http://localhost', { method: 'POST' }), params('nb-1'));

        expect(response.status).toBe(202);
        expect(await response.json()).toMatchObject({ total: 3, running: true });
        expect(mocks.errorItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
            where: { userId: 'user-1', subjectId: 'nb-1', originalImageUrl: { not: '' } },
        }));

        await vi.waitFor(async () => {
            const status = await (await JOB_STATUS(new Request('http://localhost'), params('nb-1'))).json();
            expect(status).toMatchObject({ total: 3, done: 3, failed: 1, running: false });
        });

        // 已有原配图的题目不调用 AI，只切换来源
        expect(mocks.errorItem.update).toHaveBeenCalledWith({
            where: { id: 'e4' },
            data: { figureSource: 'image' },
        });
        expect(mocks.errorItem.update).toHaveBeenCalledWith({
            where: { id: 'e1' },
            data: { hasFigure: true, figureImage: 'data:image/png;base64,UE5H', figureSource: 'image' },
        });
        // e1、e3 各一次定位调用，e3 未找到配图时不写库
        expect(mocks.locateFigureBox).toHaveBeenCalledTimes(2);
        expect(mocks.locateFigureBox).toHaveBeenCalledWith('QUJD', 'image/jpeg', '如图，求阴影部分的面积');
        expect(mocks.prepareFigureImage).toHaveBeenCalledWith('QUJD', 'image/jpeg', box);
        expect(getAIService).toHaveBeenCalledWith({ userId: 'user-1', kind: 'figure' });
        expect(mocks.errorItem.update).toHaveBeenCalledTimes(2);
    });

    it('sharp 不可用时不把整张原图保存成配图', async () => {
        mocks.errorItem.findMany.mockResolvedValue([item()]);
        mocks.prepareFigureImage.mockResolvedValue({ base64: 'QUJD', mimeType: 'image/jpeg', width: null, height: null, cropped: false });

        await START_JOB(new Request('http://localhost', { method: 'POST' }), params('nb-1'));

        await vi.waitFor(async () => {
            const status = await (await JOB_STATUS(new Request('http://localhost'), params('nb-1'))).json();
            expect(status).toMatchObject({ total: 1, done: 1, failed: 1, running: false });
        });
        expect(mocks.errorItem.update).not.toHaveBeenCalled();
    });

    it('没有需要修复的题目时立即结束，不报错', async () => {
        mocks.errorItem.findMany.mockResolvedValue([item({ hasFigure: false, questionText: '计算 1+1' })]);

        const response = await START_JOB(new Request('http://localhost', { method: 'POST' }), params('nb-1'));

        expect(response.status).toBe(202);
        expect(await response.json()).toMatchObject({ total: 0, running: false });
        expect(mocks.locateFigureBox).not.toHaveBeenCalled();
    });

    it('同一错题本并发发起时，第二个返回 409 且只扣一次额度', async () => {
        mocks.errorItem.findMany.mockResolvedValue([item()]);
        let finish!: (value: unknown) => void;
        mocks.locateFigureBox.mockReturnValue(new Promise((resolve) => { finish = resolve; }));

        const first = await START_JOB(new Request('http://localhost', { method: 'POST' }), params('nb-1'));
        expect(first.status).toBe(202);
        await vi.waitFor(() => expect(mocks.locateFigureBox).toHaveBeenCalledTimes(1));

        const second = await START_JOB(new Request('http://localhost', { method: 'POST' }), params('nb-1'));
        expect(second.status).toBe(409);
        expect((await second.json()).code).toBe('TASK_ALREADY_RUNNING');
        expect(mocks.consumeAiQuota).toHaveBeenCalledTimes(1);

        finish({ hasFigure: true, box });
        await vi.waitFor(async () => {
            const status = await (await JOB_STATUS(new Request('http://localhost'), params('nb-1'))).json();
            expect(status).toMatchObject({ done: 1, running: false });
        });
    });

    it('不能对他人的错题本发起任务', async () => {
        mocks.subject.findUnique.mockResolvedValue({ userId: 'other', name: '语文' });

        const response = await START_JOB(new Request('http://localhost', { method: 'POST' }), params('nb-x'));

        expect(response.status).toBe(404);
        expect(mocks.errorItem.findMany).not.toHaveBeenCalled();
        expect(mocks.consumeAiQuota).not.toHaveBeenCalled();
    });

    it('未登录 401；额度不足时不启动任务', async () => {
        mocks.session = null;
        expect((await START_JOB(new Request('http://localhost', { method: 'POST' }), params('nb-1'))).status).toBe(401);

        mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
        mocks.consumeAiQuota.mockResolvedValue(new Response(JSON.stringify({ code: 'AI_DAILY_LIMIT_EXCEEDED' }), { status: 429 }));
        expect((await START_JOB(new Request('http://localhost', { method: 'POST' }), params('nb-1'))).status).toBe(429);
        expect(mocks.errorItem.findMany).not.toHaveBeenCalled();
    });
});
