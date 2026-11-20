import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { buildSourceWhere, lastAttemptMatches } from "@/lib/exam/exam";
import type { ExamLastResult, ExamScope } from "@/lib/exam/exam";
import { getMasteryThreshold } from "@/lib/mastery";
import type { ReviewDifficulty, ReviewReviewedFilter } from "@/lib/review/review-draw";
import type { ReviewQuestionItem } from "@/types/api";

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

export interface ReviewSelectionResult {
    items: ReviewQuestionItem[];
    /** 符合筛选条件的题目总数（抽取前） */
    candidateCount: number;
}

/**
 * 按筛选条件抽取复习题目：复用组卷的范围/知识点/卷别/题型条件，
 * 再叠加序号、已复习、星级难度与上次作答结果，按题目序号升序返回。
 */
export async function selectReviewItems(userId: string, selection: ReviewSelection): Promise<ReviewSelectionResult> {
    const where = buildSourceWhere(userId, {
        subjectIds: selection.subjectIds,
        tagNames: selection.tagNames,
        paperLevelIds: selection.paperLevelIds,
        questionTypes: selection.questionTypes,
        scope: selection.scope,
        count: selection.count,
        // 复习不写试卷来源，没有短 ID 的旧题也允许抽到
        requireShortId: false,
    }, await getMasteryThreshold(userId));

    const andConditions: Prisma.ErrorItemWhereInput[] = Array.isArray(where.AND)
        ? [...where.AND]
        : where.AND
            ? [where.AND]
            : [];

    if (selection.reviewed === "yes") {
        andConditions.push(ANSWERED);
    } else if (selection.reviewed === "no") {
        andConditions.push(NOT_ANSWERED);
    }

    // 序号与短 ID 同时输入时取并集：同一道题命中所属编号即可
    const numberConditions: Prisma.ErrorItemWhereInput[] = [];
    if (selection.seqNos && selection.seqNos.length > 0) {
        numberConditions.push({ seqNo: { in: selection.seqNos } });
    }
    if (selection.shortIds && selection.shortIds.length > 0) {
        numberConditions.push({ shortId: { in: selection.shortIds } });
    }
    if (numberConditions.length > 0) {
        andConditions.push({ OR: numberConditions });
    }

    if (selection.difficulties && selection.difficulties.length > 0) {
        const stars = selection.difficulties
            .filter((value) => value !== "none")
            .map((value) => Number(value));
        const difficultyConditions: Prisma.ErrorItemWhereInput[] = [];
        if (stars.length > 0) difficultyConditions.push({ difficultyStars: { in: stars } });
        if (selection.difficulties.includes("none")) difficultyConditions.push({ difficultyStars: null });
        if (difficultyConditions.length > 0) {
            andConditions.push({ OR: difficultyConditions });
        }
    }

    if (andConditions.length > 0) {
        where.AND = andConditions;
    }

    const candidates: Array<{
        id: string;
        seqNo: number | null;
        practiceRecords: { result: string | null; isCorrect: boolean | null }[];
    }> = [];
    // 分页必须使用全局稳定顺序（序号、录入时间、id），否则跨批次可能重复或遗漏
    for (let skip = 0; ; skip += REVIEW_CANDIDATE_BATCH_SIZE) {
        const page = await prisma.errorItem.findMany({
            where,
            // 空序号（旧数据）排在最后：SQLite 升序会把 NULL 排在前面，后面的稳定排序再挪到末尾
            orderBy: [{ seqNo: "asc" }, { createdAt: "asc" }, { id: "asc" }],
            skip,
            take: REVIEW_CANDIDATE_BATCH_SIZE,
            select: REVIEW_CANDIDATE_SELECT,
        });
        candidates.push(...page);
        if (page.length < REVIEW_CANDIDATE_BATCH_SIZE) break;
    }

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
