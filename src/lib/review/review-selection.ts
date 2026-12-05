import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { buildSourceWhere, sampleItems } from "@/lib/exam/exam";
import type { ExamLastResult, ExamScope } from "@/lib/exam/exam";
import { getMasteryThreshold } from "@/lib/mastery";
import type { ReviewDifficulty, ReviewReviewedFilter } from "@/lib/review/review-draw";
import type { ReviewQuestionItem } from "@/types/api";

/** 最近一次作答是否符合结果筛选（未作答的题不算答对或答错） */
function lastAttemptMatches(lastAttempt: { result: string | null; isCorrect: boolean | null } | null, lastResult: ExamLastResult): boolean {
    if (lastResult === 'any') return true;
    if (!lastAttempt) return false;
    const correct = lastAttempt.result === 'correct' || lastAttempt.isCorrect === true;
    const wrong = lastAttempt.result === 'wrong' || lastAttempt.isCorrect === false;
    return lastResult === 'correct' ? correct : wrong;
}

/** 复习抽题的筛选条件（由 POST /api/review/draw 校验后传入） */
export interface ReviewSelection {
    subjectIds: string[];
    tagNames?: string[];
    paperLevelIds?: string[];
    questionTypes?: string[];
    scope: ExamScope;
    /** 流水号筛选（与 shortIds 取 OR） */
    seqNos?: number[];
    /** 6 位短 ID 筛选（与 seqNos 取 OR） */
    shortIds?: string[];
    reviewed?: ReviewReviewedFilter;
    /** 星级难度多选，"none" 表示未评定 */
    difficulties?: ReviewDifficulty[];
    lastResult?: ExamLastResult;
    count: number;
    /** 智能推荐时排除已经出现过的序号 */
    excludeSeqNos?: number[];
}

/** 有过已录入结果的作答记录（举一反三、试卷、手动录入都算） */
const ANSWERED: Prisma.ErrorItemWhereInput = { practiceRecords: { some: { result: { not: null } } } };
/** 从未录入过作答结果 */
const NOT_ANSWERED: Prisma.ErrorItemWhereInput = { practiceRecords: { none: { result: { not: null } } } };

/**
 * 候选查询分批大小：SQLite 单条查询的参数上限通常为 999，带 practiceRecords 关联的
 * 查询按 500 道分批，避免错题超过 1000 道时 Prisma 展开关联查询触发参数溢出。
 * 与组卷选题（exam.ts 的 EXAM_SELECTION_RELATION_BATCH_SIZE）保持一致。
 */
const REVIEW_CANDIDATE_BATCH_SIZE = 500;

/** 复习抽题的轻量查询字段：先筛出题目并按序号排序，再只为抽中的题查完整内容 */
const REVIEW_CANDIDATE_SELECT = {
    id: true,
    seqNo: true,
    practiceRecords: { select: { result: true, isCorrect: true }, orderBy: { createdAt: "desc" }, take: 1 },
} satisfies Prisma.ErrorItemSelect;

/** 复习抽题的完整字段：作答会话显示与记录所需的题干、答案、解析和配图 */
const REVIEW_ITEM_SELECT = {
    id: true,
    shortId: true,
    seqNo: true,
    subjectId: true,
    questionText: true,
    answerText: true,
    analysis: true,
    originalImageUrl: true,
    figureSvg: true,
    figureImage: true,
    figureSource: true,
    figureScale: true,
    figureAlign: true,
    hasFigure: true,
    questionType: true,
    difficultyStars: true,
} satisfies Prisma.ErrorItemSelect;

/** 智能推荐返回的一条候选：序号、题干预览与已录入结果的作答次数 */
export interface ReviewRecommendation {
    seqNo: number;
    shortId: string | null;
    questionText: string | null;
    practiceCount: number;
}

export interface ReviewSelectionResult {
    items: ReviewQuestionItem[];
    /** 符合筛选条件的题目总数（抽取前） */
    candidateCount: number;
}

function appendAnd(where: Prisma.ErrorItemWhereInput, condition: Prisma.ErrorItemWhereInput): void {
    const andConditions: Prisma.ErrorItemWhereInput[] = Array.isArray(where.AND)
        ? [...where.AND]
        : where.AND
            ? [where.AND]
            : [];
    andConditions.push(condition);
    where.AND = andConditions;
}

/** 构造复习抽题共用的 where：错题本、知识点、卷别、题型、范围、已复习与星级难度 */
export async function buildReviewWhere(userId: string, selection: ReviewSelection): Promise<Prisma.ErrorItemWhereInput> {
    const where = buildSourceWhere(userId, {
        subjectIds: selection.subjectIds,
        tagNames: selection.tagNames,
        paperLevelIds: selection.paperLevelIds,
        questionTypes: selection.questionTypes,
        scope: selection.scope,
        count: selection.count,
    }, await getMasteryThreshold(userId));

    // 上游组卷默认要求有 6 位短 ID；复习抽题允许抽到没有短 ID 的旧题
    if (where.shortId) delete where.shortId;

    if (selection.reviewed === "yes") {
        appendAnd(where, ANSWERED);
    } else if (selection.reviewed === "no") {
        appendAnd(where, NOT_ANSWERED);
    }

    if (selection.difficulties && selection.difficulties.length > 0) {
        const stars = selection.difficulties
            .filter((value) => value !== "none")
            .map((value) => Number(value));
        const difficultyConditions: Prisma.ErrorItemWhereInput[] = [];
        if (stars.length > 0) difficultyConditions.push({ difficultyStars: { in: stars } });
        if (selection.difficulties.includes("none")) difficultyConditions.push({ difficultyStars: null });
        if (difficultyConditions.length > 0) {
            appendAnd(where, { OR: difficultyConditions });
        }
    }

    return where;
}

/** 分批读取候选题，避免 SQLite 参数上限（带 practiceRecords 关联查询） */
async function findCandidateBatches<T extends Prisma.ErrorItemSelect>(
    where: Prisma.ErrorItemWhereInput,
    select: T,
    orderBy: Prisma.ErrorItemOrderByWithRelationInput[],
): Promise<Array<Prisma.ErrorItemGetPayload<{ select: T }>>> {
    const rows: Array<Prisma.ErrorItemGetPayload<{ select: T }>> = [];
    for (let skip = 0; ; skip += REVIEW_CANDIDATE_BATCH_SIZE) {
        const page = await prisma.errorItem.findMany({
            where,
            orderBy,
            skip,
            take: REVIEW_CANDIDATE_BATCH_SIZE,
            select,
        });
        rows.push(...page);
        if (page.length < REVIEW_CANDIDATE_BATCH_SIZE) break;
    }
    return rows;
}

/**
 * 按筛选条件抽取复习题目：复用组卷的范围/知识点/卷别/题型条件，
 * 再叠加序号、已复习、星级难度与上次作答结果，按题目序号升序返回。
 */
export async function selectReviewItems(userId: string, selection: ReviewSelection): Promise<ReviewSelectionResult> {
    const where = await buildReviewWhere(userId, selection);

    // 序号与短 ID 同时输入时取并集：同一道题命中所属编号即可
    const numberConditions: Prisma.ErrorItemWhereInput[] = [];
    if (selection.seqNos && selection.seqNos.length > 0) {
        numberConditions.push({ seqNo: { in: selection.seqNos } });
    }
    if (selection.shortIds && selection.shortIds.length > 0) {
        numberConditions.push({ shortId: { in: selection.shortIds } });
    }
    if (numberConditions.length > 0) {
        appendAnd(where, { OR: numberConditions });
    }

    // 空序号（旧数据）排在最后：SQLite 升序会把 NULL 排在前面，后面的稳定排序再挪到末尾
    const candidates = await findCandidateBatches(
        where,
        REVIEW_CANDIDATE_SELECT,
        [{ seqNo: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    );

    const lastResult = selection.lastResult ?? "any";
    const filtered = lastResult === "any"
        ? candidates
        : candidates.filter((item) => lastAttemptMatches(item.practiceRecords[0] ?? null, lastResult));

    // 题目序号升序，序号为空的题放在最后；相同序号（含都为空）保持查询顺序（录入时间升序）
    const sorted = [...filtered].sort((a, b) => {
        if (a.seqNo === null || b.seqNo === null) {
            return Number(a.seqNo === null) - Number(b.seqNo === null);
        }
        return a.seqNo - b.seqNo;
    });

    const chosenIds = sorted.slice(0, selection.count).map((item) => item.id);
    // 配图与解析可能很大，只为抽中的少量题目查询完整内容
    const selected = chosenIds.length > 0
        ? await prisma.errorItem.findMany({ where: { id: { in: chosenIds } }, select: REVIEW_ITEM_SELECT })
        : [];
    const selectedById = new Map(selected.map((item) => [item.id, item]));

    return {
        items: chosenIds.flatMap((id) => {
            const item = selectedById.get(id);
            return item ? [item] : [];
        }),
        candidateCount: sorted.length,
    };
}

/**
 * 智能推荐题目序号：按已录入结果的作答次数从少到多（相同次数随机），
 * 筛选条件与复习抽题一致，可排除上一批推荐或序号框里已有的题。
 */
export async function recommendReviewSeqNos(
    userId: string,
    selection: ReviewSelection,
): Promise<{ items: ReviewRecommendation[]; candidateCount: number }> {
    const where = await buildReviewWhere(userId, selection);
    const seqNoFilter: Prisma.IntNullableFilter = { not: null };
    if (selection.excludeSeqNos && selection.excludeSeqNos.length > 0) {
        seqNoFilter.notIn = selection.excludeSeqNos;
    }
    appendAnd(where, { seqNo: seqNoFilter });

    const candidates = await findCandidateBatches(
        where,
        {
            id: true,
            shortId: true,
            seqNo: true,
            questionText: true,
            _count: { select: { practiceRecords: { where: { result: { not: null } } } } },
            practiceRecords: { select: { result: true, isCorrect: true }, orderBy: { createdAt: "desc" }, take: 1 },
        },
        [{ seqNo: "asc" }, { id: "asc" }],
    );

    const lastResult = selection.lastResult ?? "any";
    const items = candidates
        .filter((item) => lastResult === "any" || lastAttemptMatches(item.practiceRecords[0] ?? null, lastResult))
        .map(({ _count, practiceRecords: _practiceRecords, ...item }) => ({
            ...item,
            practiceCount: _count.practiceRecords,
        }));

    // 先随机打乱再按次数稳定排序：次数相同的题随机出现，换一批时能推荐不同的题
    const shuffled = sampleItems(items, items.length);
    shuffled.sort((a, b) => a.practiceCount - b.practiceCount);

    return {
        items: shuffled.slice(0, selection.count).flatMap((item) => (
            item.seqNo === null
                ? []
                : [{
                    seqNo: item.seqNo,
                    shortId: item.shortId,
                    questionText: item.questionText?.slice(0, 200) ?? null,
                    practiceCount: item.practiceCount,
                }]
        )),
        candidateCount: shuffled.length,
    };
}
