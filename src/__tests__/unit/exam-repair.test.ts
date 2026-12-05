import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    updateMany: vi.fn(),
    findMany: vi.fn(),
    updatePaper: vi.fn(),
    transaction: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction } }));

import { repairRefusedExamQuestions } from '@/lib/exam/exam-repair';

const paper = { id: 'p1', mode: 'generate', status: 'ready' };
function question() {
    return { id: 'q1', status: 'ready', questionText: '本次不生成。真题库中暂无同类型题目。', error: null, practiceRecords: [] as { id: string }[] };
}

beforeEach(() => {
    vi.resetAllMocks();
    mocks.transaction.mockImplementation((operation) => operation({
        examQuestion: { updateMany: mocks.updateMany, findMany: mocks.findMany },
        examPaper: { update: mocks.updatePaper },
    }));
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.findMany.mockResolvedValue([{ status: 'failed' }]);
    mocks.updatePaper.mockResolvedValue({});
});

describe('历史拒绝题目修复', () => {
    it('修复与试卷状态一并提交，响应随后更新', async () => {
        const candidate = question();
        expect(await repairRefusedExamQuestions(paper, [candidate])).toBe('failed');
        expect(candidate).toMatchObject({ status: 'failed', error: 'AI_REFUSAL_ERROR' });
        expect(mocks.updateMany.mock.calls[0][0].where).toMatchObject({
            status: 'ready', questionText: candidate.questionText, practiceRecords: { none: {} },
            paper: { mode: 'generate', status: { not: 'generating' } },
        });
    });

    it('事务失败时响应保留原状态', async () => {
        const candidate = question();
        mocks.updatePaper.mockRejectedValue(new Error('数据库繁忙'));
        await expect(repairRefusedExamQuestions(paper, [candidate])).rejects.toThrow('数据库繁忙');
        expect(candidate).toMatchObject({ status: 'ready', error: null });
    });

    it('并发换题或录分使条件失效时不修改响应与试卷状态', async () => {
        const candidate = question();
        mocks.updateMany.mockResolvedValue({ count: 0 });
        expect(await repairRefusedExamQuestions(paper, [candidate])).toBeNull();
        expect(candidate.status).toBe('ready');
        expect(mocks.updatePaper).not.toHaveBeenCalled();
    });

    it('按数据库最新题目状态汇总，避免覆盖其他题目的生成进度', async () => {
        mocks.findMany.mockResolvedValue([{ status: 'failed' }, { status: 'pending' }]);
        expect(await repairRefusedExamQuestions(paper, [question()])).toBe('generating');
    });

    it('原题直出、生成中、已有作答与正常题目均跳过', async () => {
        expect(await repairRefusedExamQuestions({ ...paper, mode: 'original' }, [question()])).toBeNull();
        expect(await repairRefusedExamQuestions({ ...paper, status: 'generating' }, [question()])).toBeNull();
        expect(await repairRefusedExamQuestions(paper, [{ ...question(), practiceRecords: [{ id: 'a1' }] }])).toBeNull();
        expect(await repairRefusedExamQuestions(paper, [{ ...question(), questionText: '求 1 + 2 的值。' }])).toBeNull();
        expect(mocks.transaction).not.toHaveBeenCalled();
    });
});
