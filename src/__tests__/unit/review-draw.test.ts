/**
 * 复习抽题：序号解析、筛选条件与按序号升序排序。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
    findMany: vi.fn(),
    getMasteryThreshold: vi.fn(() => Promise.resolve(50)),
}));

vi.mock('@/lib/prisma', () => ({ prisma: { errorItem: { findMany: mocks.findMany } } }));
vi.mock('@/lib/mastery', () => ({ getMasteryThreshold: mocks.getMasteryThreshold }));
vi.mock('@/lib/ai', () => ({ getAIService: vi.fn() }));

import {
    MAX_REVIEW_SEQ_NOS,
    addReviewSeqNo,
    clampReviewCount,
    isReviewSeqNoSelected,
    parseReviewSeqNoInput,
    removeReviewSeqNo,
} from '@/lib/review/review-draw';
import { recommendReviewSeqNos, selectReviewItems } from '@/lib/review/review-selection';

const baseSelection = { subjectIds: ['s1'], scope: 'all' as const, count: 10 };

function candidate(id: string, seqNo: number | null, last: { result: string; isCorrect: boolean } | null = null) {
    return { id, seqNo, practiceRecords: last ? [last] : [] };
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
    mocks.findMany.mockImplementation(async (args: { where?: { id?: { in?: string[] } } }) => {
        const ids = args.where?.id?.in;
        return ids ? ids.flatMap((id) => {
            const item = details.get(id);
            return item ? [item] : [];
        }) : rows;
    });
}

describe('parseReviewSeqNoInput', () => {
    it('解析单个流水号、逗号分隔、区间与 # 前缀', () => {
        const parsed = parseReviewSeqNoInput('1000, 1002-1004，#1010、1012 1014~1015');
        expect(parsed.seqNos).toEqual([1000, 1002, 1003, 1004, 1010, 1012, 1014, 1015]);
        expect(parsed.shortIds).toEqual([]);
    });

    it('区间端点反序时按从大到小展开', () => {
        expect(parseReviewSeqNoInput('1005-1002').seqNos).toEqual([1002, 1003, 1004, 1005]);
    });

    it('识别 6 位短 ID，纯数字短 ID 同时作为流水号匹配', () => {
        expect(parseReviewSeqNoInput('3xK9pQ').shortIds).toEqual(['3xK9pQ']);
        const numeric = parseReviewSeqNoInput('123456');
        expect(numeric.shortIds).toEqual(['123456']);
        expect(numeric.seqNos).toEqual([123456]);
    });

    it('忽略无法识别的片段与空输入', () => {
        expect(parseReviewSeqNoInput('abc, hello-world')).toEqual({ seqNos: [], shortIds: [] });
        expect(parseReviewSeqNoInput('')).toEqual({ seqNos: [], shortIds: [] });
        expect(parseReviewSeqNoInput(null)).toEqual({ seqNos: [], shortIds: [] });
    });

    it('超大区间最多展开固定条数', () => {
        expect(parseReviewSeqNoInput('1000-999999').seqNos).toHaveLength(MAX_REVIEW_SEQ_NOS);
    });

    it('题数夹紧到 1–50', () => {
        expect(clampReviewCount(0)).toBe(1);
        expect(clampReviewCount(3.4)).toBe(3);
        expect(clampReviewCount(999)).toBe(50);
    });
});

describe('selectReviewItems', () => {
    beforeEach(() => vi.clearAllMocks());

    it('按题目序号升序返回，序号为空的排在最后，并截取请求数量', async () => {
        mockCandidates([
            candidate('a', 1005),
            candidate('b', null),
            candidate('c', 1000),
            candidate('d', 1003),
        ]);

        const result = await selectReviewItems('u1', { ...baseSelection, count: 3 });

        expect(result.items.map((item) => item.id)).toEqual(['c', 'd', 'a']);
        expect(result.candidateCount).toBe(4);
        expect(result.items[0]).not.toHaveProperty('practiceRecords');
        // 只查抽中的 3 道题的完整内容
        expect(mocks.findMany.mock.calls[1][0].where).toEqual({ id: { in: ['c', 'd', 'a'] } });
    });

    it('只返回上次答错的题', async () => {
        mockCandidates([
            candidate('a', 1000, { result: 'wrong', isCorrect: false }),
            candidate('b', 1001, { result: 'correct', isCorrect: true }),
            candidate('c', 1002),
        ]);

        const result = await selectReviewItems('u1', { ...baseSelection, lastResult: 'wrong' });

        expect(result.items.map((item) => item.id)).toEqual(['a']);
        expect(result.candidateCount).toBe(1);
    });

    it('没有候选时不查询完整内容', async () => {
        mockCandidates([]);

        const result = await selectReviewItems('u1', baseSelection);

        expect(result).toEqual({ items: [], candidateCount: 0 });
        expect(mocks.findMany).toHaveBeenCalledTimes(1);
    });

    it('候选题超过一批时分批读取，全部读取后再排序截取', async () => {
        const rows = Array.from({ length: 501 }, (_, index) => candidate(`item-${index}`, 1000 + index));
        const details = new Map(rows.map((row) => [row.id, detail(row.id, row.seqNo)]));
        mocks.findMany.mockImplementation(async (args: { skip?: number; take?: number; where?: { id?: { in?: string[] } } }) => {
            const ids = args.where?.id?.in;
            if (ids) {
                return ids.flatMap((id) => {
                    const item = details.get(id);
                    return item ? [item] : [];
                });
            }
            const start = args.skip ?? 0;
            return rows.slice(start, start + (args.take ?? rows.length));
        });

        const result = await selectReviewItems('u1', { ...baseSelection, count: 2 });

        const candidateCalls = mocks.findMany.mock.calls.filter(([args]) => !args.where?.id);
        expect(candidateCalls.map(([args]) => args.skip)).toEqual([0, 500]);
        expect(result.candidateCount).toBe(501);
        expect(result.items.map((item) => item.id)).toEqual(['item-0', 'item-1']);
    });

    it('已复习按有无作答记录筛选', async () => {
        mockCandidates([]);

        await selectReviewItems('u1', { ...baseSelection, reviewed: 'yes' });
        expect(mocks.findMany.mock.calls[0][0].where.AND).toContainEqual({
            practiceRecords: { some: { result: { not: null } } },
        });

        await selectReviewItems('u1', { ...baseSelection, reviewed: 'no' });
        expect(mocks.findMany.mock.calls[1][0].where.AND).toContainEqual({
            practiceRecords: { none: { result: { not: null } } },
        });
    });

    it('序号与短 ID 取并集，难度可多选且包含未评定', async () => {
        mockCandidates([]);

        await selectReviewItems('u1', {
            ...baseSelection,
            seqNos: [1000],
            shortIds: ['3xK9pQ'],
            difficulties: ['1', '3', 'none'],
        });

        const where = mocks.findMany.mock.calls[0][0].where;
        expect(where.AND).toContainEqual({
            OR: [{ seqNo: { in: [1000] } }, { shortId: { in: ['3xK9pQ'] } }],
        });
        expect(where.AND).toContainEqual({
            OR: [{ difficultyStars: { in: [1, 3] } }, { difficultyStars: null }],
        });
        // 复习抽题不要求短 ID
        expect(where.shortId).toBeUndefined();
        // 按序号升序查询
        expect(mocks.findMany.mock.calls[0][0].orderBy).toEqual([{ seqNo: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]);
    });

    it('范围筛选沿用组卷的掌握条件', async () => {
        mockCandidates([]);

        await selectReviewItems('u1', { ...baseSelection, scope: 'unmastered' });

        expect(mocks.findMany.mock.calls[0][0].where.NOT).toEqual({
            OR: [
                { masteryLevel: 2 },
                { practiceRecords: { some: { result: { not: null } } }, masteryProbability: { gte: 0.5 } },
            ],
        });
    });
});

describe('序号输入辅助', () => {
    it('判断序号是否已在输入框中（支持区间与补零）', () => {
        expect(isReviewSeqNoSelected('00001, 00003-00005', 4)).toBe(true);
        expect(isReviewSeqNoSelected('00001, 00003-00005', 6)).toBe(false);
        expect(isReviewSeqNoSelected('', 1)).toBe(false);
    });

    it('追加序号时去重并保留原有写法', () => {
        expect(addReviewSeqNo('', 3)).toBe('3');
        expect(addReviewSeqNo('00001, 00005', 3)).toBe('00001, 00005, 3');
        expect(addReviewSeqNo('00001, 00003-00005', 4)).toBe('00001, 00003-00005');
    });

    it('移除单独列出的序号，不拆分区间', () => {
        expect(removeReviewSeqNo('00001, 00003, 00005', 3)).toBe('00001, 00005');
        expect(removeReviewSeqNo('00001, 00003-00005', 4)).toBe('00001, 00003-00005');
        expect(removeReviewSeqNo('', 1)).toBe('');
    });
});

describe('recommendReviewSeqNos', () => {
    beforeEach(() => vi.clearAllMocks());

    function recommendRow(seqNo: number, practiceCount: number, last: { result: string; isCorrect: boolean } | null = null) {
        return {
            id: `item-${seqNo}`,
            shortId: `ID${seqNo}`,
            seqNo,
            questionText: `题目 ${seqNo}`,
            _count: { practiceRecords: practiceCount },
            practiceRecords: last ? [last] : [],
        };
    }

    function mockRecommend(rows: ReturnType<typeof recommendRow>[]) {
        mocks.findMany.mockImplementation(async (args: { skip?: number; take?: number }) => {
            const start = args.skip ?? 0;
            return rows.slice(start, start + (args.take ?? rows.length));
        });
    }

    it('优先推荐没做过/练习次数少的题，并排除已推荐的序号', async () => {
        mockRecommend([
            recommendRow(1001, 2),
            recommendRow(1002, 0),
            recommendRow(1003, 0),
            recommendRow(1005, 1),
        ]);

        const result = await recommendReviewSeqNos('u1', { ...baseSelection, count: 3, excludeSeqNos: [1004] });

        expect(result.items.map((item) => item.practiceCount)).toEqual([0, 0, 1]);
        expect(result.items.every((item) => item.seqNo !== 1004)).toBe(true);
        expect(result.candidateCount).toBe(4);
        const where = mocks.findMany.mock.calls[0][0].where;
        expect(where.AND).toContainEqual({ seqNo: { not: null, notIn: [1004] } });
    });

    it('按上次作答结果过滤推荐', async () => {
        mockRecommend([
            recommendRow(1001, 0, { result: 'wrong', isCorrect: false }),
            recommendRow(1002, 0, { result: 'correct', isCorrect: true }),
            recommendRow(1003, 0),
        ]);

        const result = await recommendReviewSeqNos('u1', { ...baseSelection, count: 5, lastResult: 'wrong' });

        expect(result.items.map((item) => item.seqNo)).toEqual([1001]);
        expect(result.candidateCount).toBe(1);
    });

    it('没有可推荐题目时返回空列表', async () => {
        mockRecommend([]);
        const result = await recommendReviewSeqNos('u1', baseSelection);
        expect(result).toEqual({ items: [], candidateCount: 0 });
    });
});
