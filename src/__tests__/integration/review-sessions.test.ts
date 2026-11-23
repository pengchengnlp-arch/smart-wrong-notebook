/**
 * 复习会话：创建、历史、详情、结束与作答记录
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => {
    const user = { findUnique: vi.fn() };
    const errorItem = { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() };
    const practiceRecord = { create: vi.fn() };
    const reviewSessionItem = { update: vi.fn(), updateMany: vi.fn() };
    const reviewSession = { create: vi.fn(), count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), deleteMany: vi.fn() };
    return {
        user,
        errorItem,
        practiceRecord,
        reviewSession,
        reviewSessionItem,
        prisma: {
            user,
            errorItem,
            practiceRecord,
            reviewSession,
            reviewSessionItem,
            $transaction: vi.fn(async (operations: Promise<unknown>[]) => Promise.all(operations)),
        },
        scheduleMasteryEvaluation: vi.fn(),
        session: { user: { email: 'user@example.com' }, expires: '2099-01-01' } as { user: { email: string }; expires: string } | null,
    };
});

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/mastery', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/lib/mastery')>()),
    scheduleMasteryEvaluation: mocks.scheduleMasteryEvaluation,
}));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(() => Promise.resolve(mocks.session)) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));

import { GET as LIST_GET, POST as CREATE_POST } from '@/app/api/review/sessions/route';
import { DELETE as DETAIL_DELETE, GET as DETAIL_GET } from '@/app/api/review/sessions/[id]/route';
import { POST as FINISH_POST } from '@/app/api/review/sessions/[id]/finish/route';
import { POST as RECORD_POST } from '@/app/api/practice/record/route';

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const jsonRequest = (body: unknown) => new Request('http://localhost', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
});

const sessionRow = (overrides: Record<string, unknown> = {}) => ({
    id: 's1',
    userId: 'user-1',
    startedAt: new Date('2026-11-21T08:00:00Z'),
    finishedAt: null as Date | null,
    durationMs: null as number | null,
    items: [
        { result: 'correct', durationMs: 30_000 },
        { result: 'wrong', durationMs: 45_000 },
        { result: null, durationMs: 10_000 },
    ],
    ...overrides,
});

describe('复习会话', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
        mocks.user.findUnique.mockResolvedValue({ id: 'user-1' });
        mocks.prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
        mocks.reviewSession.create.mockResolvedValue({ id: 's1' });
        mocks.reviewSession.count.mockResolvedValue(1);
        mocks.reviewSession.findMany.mockResolvedValue([sessionRow()]);
        mocks.reviewSessionItem.updateMany.mockResolvedValue({ count: 1 });
        mocks.reviewSession.update.mockResolvedValue({});
        mocks.reviewSessionItem.update.mockResolvedValue({});
        mocks.practiceRecord.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'record-1', ...data }));
        mocks.errorItem.update.mockResolvedValue({});
        mocks.errorItem.findUnique.mockResolvedValue({ userId: 'user-1', subject: { name: '数学' } });
    });

    it('创建会话：按抽题顺序保存，重复题目只保留第一次，忽略不属于自己的题目', async () => {
        mocks.errorItem.findMany.mockResolvedValue([{ id: 'e1' }, { id: 'e2' }]);

        const response = await CREATE_POST(jsonRequest({ errorItemIds: ['e2', 'e1', 'e2', 'foreign'] }));

        expect(response.status).toBe(201);
        expect(await response.json()).toEqual({ id: 's1' });
        expect(mocks.reviewSession.create).toHaveBeenCalledWith(expect.objectContaining({
            data: {
                userId: 'user-1',
                items: { create: [{ errorItemId: 'e2', order: 0 }, { errorItemId: 'e1', order: 1 }] },
            },
        }));
    });

    it('创建会话：没有有效题目返回 400', async () => {
        mocks.errorItem.findMany.mockResolvedValue([]);
        const response = await CREATE_POST(jsonRequest({ errorItemIds: ['foreign'] }));
        expect(response.status).toBe(400);
        expect((await response.json()).message).toBe('NO_VALID_ITEMS');
        expect(mocks.reviewSession.create).not.toHaveBeenCalled();
    });

    it('历史列表：统计题数、正确率与用时，未结束时按各题用时求和', async () => {
        const response = await LIST_GET(new Request('http://localhost/api/review/sessions?page=1&pageSize=10'));

        const data = await response.json();
        expect(data.total).toBe(1);
        expect(data.items[0]).toMatchObject({
            // 尚未作答的题也计入「未作答」，未结束的会话查看小结时能看到剩余题目
            id: 's1', total: 3, answered: 2, correct: 1, wrong: 1, notAttempted: 1,
            accuracy: 50, finished: false,
        });
        // 30s + 45s + 10s
        expect(data.items[0].durationMs).toBe(85_000);
    });

    it('历史列表：已结束的会话用保存的总用时', async () => {
        mocks.reviewSession.findMany.mockResolvedValue([sessionRow({ finishedAt: new Date('2026-11-21T08:10:00Z'), durationMs: 600_000 })]);

        const data = await (await LIST_GET(new Request('http://localhost/api/review/sessions'))).json();

        expect(data.items[0]).toMatchObject({ finished: true, durationMs: 600_000, accuracy: 50 });
    });

    it('详情：返回题目字段与每题结果，他人的会话 404', async () => {
        mocks.reviewSession.findUnique.mockResolvedValue({
            ...sessionRow(),
            items: [{
                errorItemId: 'e1', order: 0, result: 'wrong', durationMs: 12_000, mistakeAnalysis: '算错',
                errorItem: {
                    seqNo: 7, shortId: 'aB3xYz', questionText: '题目', answerText: '答案', analysis: '解析', selfCheck: '{"检查":true}',
                    originalImageUrl: 'data:image/png;base64,QUJD', figureSvg: null, figureImage: null,
                    figureSource: 'svg', figureScale: 100, figureAlign: 'center', hasFigure: false,
                    subject: { name: '数学错题' },
                },
            }],
        });

        const response = await DETAIL_GET(new Request('http://localhost'), params('s1'));
        expect(response.status).toBe(200);
        const data = await response.json();
        expect(data.items[0]).toMatchObject({ errorItemId: 'e1', result: 'wrong', durationMs: 12_000, seqNo: 7, subjectName: '数学错题', selfCheck: '{"检查":true}' });

        mocks.reviewSession.findUnique.mockResolvedValue({ ...sessionRow(), userId: 'other', items: [] });
        expect((await DETAIL_GET(new Request('http://localhost'), params('s1'))).status).toBe(404);
    });

    it('结束会话：记录用时并把未作答的题标记为未作答', async () => {
        mocks.reviewSession.findUnique
            .mockResolvedValueOnce({ userId: 'user-1', finishedAt: null, items: [{ durationMs: 30_000 }, { durationMs: 20_000 }] })
            .mockResolvedValueOnce({
                ...sessionRow({ finishedAt: new Date('2026-11-21T08:05:00Z'), durationMs: 55_000 }),
                items: [],
            });

        const response = await FINISH_POST(jsonRequest({ durationMs: 55_000 }), params('s1'));

        expect(response.status).toBe(200);
        expect(mocks.reviewSessionItem.updateMany).toHaveBeenCalledWith({
            where: { sessionId: 's1', result: null },
            data: { result: 'not_attempted' },
        });
        expect(mocks.reviewSession.update).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 's1' },
            data: expect.objectContaining({ durationMs: 55_000 }),
        }));
    });

    it('结束会话：他人的会话 404，不写库', async () => {
        mocks.reviewSession.findUnique.mockResolvedValue({ userId: 'other', finishedAt: null, items: [] });
        expect((await FINISH_POST(jsonRequest({}), params('s1'))).status).toBe(404);
        expect(mocks.reviewSessionItem.updateMany).not.toHaveBeenCalled();
    });

    it('作答：更新会话题目的结果与用时，并写入带会话 ID 的作答记录', async () => {
        mocks.reviewSession.findUnique.mockResolvedValue({
            userId: 'user-1',
            finishedAt: null,
            items: [{ id: 'item-1', durationMs: 5_000 }],
        });

        const response = await RECORD_POST(jsonRequest({
            errorItemId: 'e1',
            result: 'correct',
            source: 'review',
            reviewSessionId: 's1',
            durationMs: 25_000,
        }));

        expect(response.status).toBe(200);
        expect(mocks.reviewSessionItem.update).toHaveBeenCalledWith({
            where: { id: 'item-1' },
            data: expect.objectContaining({ result: 'correct', durationMs: 25_000 }),
        });
        expect(mocks.practiceRecord.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ reviewSessionId: 's1', result: 'correct', source: 'review' }),
        }));
        // 复习做对直接标记已掌握
        expect(mocks.errorItem.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ masteryProbability: 1 }),
        }));
    });

    it('作答：会话已结束、题目不属于会话时拒绝写入', async () => {
        mocks.reviewSession.findUnique.mockResolvedValueOnce({ userId: 'user-1', finishedAt: new Date(), items: [{ id: 'item-1', durationMs: 0 }] });
        const finished = await RECORD_POST(jsonRequest({ errorItemId: 'e1', result: 'correct', source: 'review', reviewSessionId: 's1' }));
        expect(finished.status).toBe(400);
        expect((await finished.json()).message).toBe('REVIEW_SESSION_FINISHED');

        mocks.reviewSession.findUnique.mockResolvedValueOnce({ userId: 'user-1', finishedAt: null, items: [] });
        expect((await RECORD_POST(jsonRequest({ errorItemId: 'e1', result: 'wrong', source: 'review', reviewSessionId: 's1' }))).status).toBe(404);

        expect(mocks.reviewSessionItem.update).not.toHaveBeenCalled();
        expect(mocks.practiceRecord.create).not.toHaveBeenCalled();
    });
});

    it('历史列表：支持未完成与低正确率筛选，返回全局统计', async () => {
        mocks.reviewSession.findMany.mockResolvedValue([
            sessionRow({ id: 's1' }),
            sessionRow({ id: 's2', finishedAt: new Date('2026-11-20T08:00:00Z'), durationMs: 120_000, items: [
                { result: 'correct', durationMs: 10_000 },
                { result: 'wrong', durationMs: 10_000 },
                { result: 'correct', durationMs: 10_000 },
                { result: 'correct', durationMs: 10_000 },
            ] }),
        ]);

        const all = await (await LIST_GET(new Request('http://localhost/api/review/sessions?filter=all'))).json();
        expect(all.total).toBe(2);
        expect(all.stats).toMatchObject({ sessions: 2, items: 7, accuracy: 67, durationMs: 205_000 });

        const unfinished = await (await LIST_GET(new Request('http://localhost/api/review/sessions?filter=unfinished'))).json();
        expect(unfinished.total).toBe(1);
        expect(unfinished.items[0].id).toBe('s1');

        const low = await (await LIST_GET(new Request('http://localhost/api/review/sessions?filter=lowAccuracy'))).json();
        expect(low.total).toBe(1);
        expect(low.items[0].id).toBe('s1');

        // 近 7 天：过滤掉更早的会话
        mocks.reviewSession.findMany.mockResolvedValue([sessionRow({ id: 's-old', startedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) })]);
        const ranged = await (await LIST_GET(new Request('http://localhost/api/review/sessions?range=7'))).json();
        expect(ranged.total).toBe(1);
        expect(mocks.reviewSession.findMany).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ userId: 'user-1' }),
        }));
    });

    it('删除复习记录：只删自己的会话，返回 404 当不存在', async () => {
        mocks.reviewSession.deleteMany.mockResolvedValue({ count: 1 });
        const response = await DETAIL_DELETE(new Request('http://localhost/api/review/sessions/s1', { method: 'DELETE' }), params('s1'));
        expect(response.status).toBe(200);
        expect(mocks.reviewSession.deleteMany).toHaveBeenCalledWith({ where: { id: 's1', userId: 'user-1' } });

        mocks.reviewSession.deleteMany.mockResolvedValue({ count: 0 });
        const missing = await DETAIL_DELETE(new Request('http://localhost/api/review/sessions/nope', { method: 'DELETE' }), params('nope'));
        expect(missing.status).toBe(404);
    });
