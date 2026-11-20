/**
 * POST /api/review/draw：按条件抽取复习题目。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    user: { findUnique: vi.fn() },
    subject: { findMany: vi.fn() },
    paperGroup: { count: vi.fn() },
    errorItem: { findMany: vi.fn() },
    session: { user: { email: 'user@example.com' }, expires: '2099-01-01' } as { user: { email: string }; expires: string } | null,
}));

vi.mock('@/lib/prisma', () => ({
    prisma: {
        user: mocks.user,
        subject: mocks.subject,
        paperGroup: mocks.paperGroup,
        errorItem: mocks.errorItem,
    },
}));
vi.mock('@/lib/ai', () => ({ getAIService: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(() => Promise.resolve(mocks.session)) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));

import { POST } from '@/app/api/review/draw/route';
import { POST as RECOMMEND } from '@/app/api/review/recommend-seq/route';

const post = (body: object) => POST(new Request('http://localhost/api/review/draw', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
}));

const options = { subjectIds: ['s1'], scope: 'all', count: 2 };

function candidate(id: string, seqNo: number | null, record: { result: string; isCorrect: boolean } | null = null) {
    return { id, seqNo, practiceRecords: record ? [record] : [] };
}

function detail(id: string, seqNo: number | null) {
    return {
        id,
        shortId: id.toUpperCase(),
        seqNo,
        subjectId: 's1',
        questionText: `题目 ${id}`,
        answerText: '答案',
        analysis: null,
        originalImageUrl: 'data:image/png;base64,AA==',
        figureSvg: null,
        figureImage: null,
        figureSource: 'svg',
        figureScale: 100,
        figureAlign: 'center',
        hasFigure: false,
        questionType: null,
        difficultyStars: 2,
    };
}

/** 第一次查询返回轻量候选题，第二次按 id 查询返回完整内容 */
function mockCandidates(rows: ReturnType<typeof candidate>[]) {
    const details = new Map(rows.map((row) => [row.id, detail(row.id, row.seqNo)]));
    mocks.errorItem.findMany.mockImplementation(async (args: { where?: { id?: { in?: string[] } } }) => {
        const ids = args.where?.id?.in;
        return ids ? ids.flatMap((id) => {
            const item = details.get(id);
            return item ? [item] : [];
        }) : rows;
    });
}

describe('POST /api/review/draw', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
        mocks.user.findUnique.mockResolvedValue({ id: 'user-1', masteryThreshold: 50 });
        mocks.subject.findMany.mockResolvedValue([{ id: 's1' }]);
        mocks.paperGroup.count.mockResolvedValue(1);
        mockCandidates([candidate('b', 1005), candidate('a', 1000), candidate('c', null)]);
    });

    afterEach(() => {
        mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
    });

    it('按题目序号升序返回抽到的题目与候选数量', async () => {
        const response = await post(options);

        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.items.map((item: { id: string }) => item.id)).toEqual(['a', 'b']);
        expect(body.requestedCount).toBe(2);
        expect(body.candidateCount).toBe(3);
        expect(body.items[0]).not.toHaveProperty('practiceRecords');
        const where = mocks.errorItem.findMany.mock.calls[0][0].where;
        expect(where).toMatchObject({ userId: 'user-1', subjectId: { in: ['s1'] } });
        // 完整内容只为抽中的题查询
        expect(mocks.errorItem.findMany.mock.calls[1][0].where).toEqual({ id: { in: ['a', 'b'] } });
    });

    it('转发序号、已复习、难度与上次作答结果筛选', async () => {
        await post({
            ...options,
            seqNoQuery: '1000-1001',
            reviewed: 'yes',
            difficulties: ['2', 'none'],
            lastResult: 'wrong',
        });

        const where = mocks.errorItem.findMany.mock.calls[0][0].where;
        expect(where.AND).toContainEqual({ OR: [{ seqNo: { in: [1000, 1001] } }] });
        expect(where.AND).toContainEqual({ practiceRecords: { some: { result: { not: null } } } });
        expect(where.AND).toContainEqual({ OR: [{ difficultyStars: { in: [2] } }, { difficultyStars: null }] });
    });

    it('未登录返回 401', async () => {
        mocks.session = null;
        expect((await post(options)).status).toBe(401);
        expect(mocks.errorItem.findMany).not.toHaveBeenCalled();
    });

    it('没有可选错题本时返回 NO_SOURCE_ITEMS', async () => {
        mocks.subject.findMany.mockResolvedValue([]);
        const response = await post(options);
        expect(response.status).toBe(400);
        expect((await response.json()).message).toBe('NO_SOURCE_ITEMS');
    });

    it('没有符合条件的题目时返回 NO_SOURCE_ITEMS', async () => {
        mockCandidates([]);
        const response = await post(options);
        expect(response.status).toBe(400);
        expect((await response.json()).message).toBe('NO_SOURCE_ITEMS');
    });

    it('题数超出范围时返回校验错误', async () => {
        const response = await post({ ...options, count: 0 });
        expect(response.status).toBe(400);
        expect(mocks.errorItem.findMany).not.toHaveBeenCalled();
    });

    it('卷别分组不属于当前用户时返回校验错误', async () => {
        mocks.paperGroup.count.mockResolvedValue(0);
        const response = await post({ ...options, paperLevelIds: ['pg1'] });
        expect(response.status).toBe(400);
        expect(mocks.errorItem.findMany).not.toHaveBeenCalled();
    });

    it('忽略未知题型 key 而不是整次失败', async () => {
        const response = await post({ ...options, questionTypes: ['bogus'] });
        expect(response.status).toBe(200);
        const where = mocks.errorItem.findMany.mock.calls[0][0].where;
        expect(JSON.stringify(where)).not.toContain('bogus');
    });
});

function recommendRow(seqNo: number, practiceCount: number, record: { result: string; isCorrect: boolean } | null = null) {
    return {
        id: `item-${seqNo}`,
        shortId: `ID${seqNo}`,
        seqNo,
        questionText: `题目 ${seqNo}`,
        _count: { practiceRecords: practiceCount },
        practiceRecords: record ? [record] : [],
    };
}

function mockRecommend(rows: ReturnType<typeof recommendRow>[]) {
    mocks.errorItem.findMany.mockImplementation(async (args: { skip?: number; take?: number }) => {
        const start = args.skip ?? 0;
        return rows.slice(start, start + (args.take ?? rows.length));
    });
}

describe('POST /api/review/recommend-seq', () => {
    const recommend = (body: object) => RECOMMEND(new Request('http://localhost/api/review/recommend-seq', {
        method: 'POST',
        body: JSON.stringify({ subjectIds: ['s1'], scope: 'all', count: 3, ...body }),
        headers: { 'Content-Type': 'application/json' },
    }));

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
        mocks.user.findUnique.mockResolvedValue({ id: 'user-1', masteryThreshold: 50 });
        mocks.subject.findMany.mockResolvedValue([{ id: 's1' }]);
        mocks.paperGroup.count.mockResolvedValue(1);
    });

    afterEach(() => {
        mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
    });

    it('按练习次数从少到多推荐题目序号', async () => {
        mockRecommend([recommendRow(1003, 2), recommendRow(1001, 0), recommendRow(1002, 0)]);

        const response = await recommend({ excludeSeqNos: [1009] });

        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.items.map((item: { practiceCount: number }) => item.practiceCount)).toEqual([0, 0, 2]);
        expect(body.items.every((item: { seqNo: number }) => item.seqNo !== 1009)).toBe(true);
        expect(body).toMatchObject({ requestedCount: 3, candidateCount: 3 });
        const where = mocks.errorItem.findMany.mock.calls[0][0].where;
        expect(where.AND).toContainEqual({ seqNo: { not: null, notIn: [1009] } });
    });

    it('按上次作答结果过滤推荐', async () => {
        mockRecommend([
            recommendRow(1001, 0, { result: 'wrong', isCorrect: false }),
            recommendRow(1002, 0, { result: 'correct', isCorrect: true }),
        ]);

        const response = await recommend({ lastResult: 'wrong' });
        const body = await response.json();
        expect(body.items.map((item: { seqNo: number }) => item.seqNo)).toEqual([1001]);
        expect(body.candidateCount).toBe(1);
    });

    it('没有可选错题本时返回空列表', async () => {
        mocks.subject.findMany.mockResolvedValue([]);
        const response = await recommend({});
        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ items: [], candidateCount: 0 });
        expect(mocks.errorItem.findMany).not.toHaveBeenCalled();
    });

    it('未登录返回 401', async () => {
        mocks.session = null;
        expect((await recommend({})).status).toBe(401);
    });

    it('题数超出范围时返回校验错误', async () => {
        const response = await recommend({ count: 0 });
        expect(response.status).toBe(400);
        expect(mocks.errorItem.findMany).not.toHaveBeenCalled();
    });
});
