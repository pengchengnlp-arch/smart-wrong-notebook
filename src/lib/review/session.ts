import "server-only";

import { prisma } from "@/lib/prisma";
import { createLogger } from "@/lib/logger";

const logger = createLogger('review-session');

/** 一次复习会话中，每道题的结果 */
export const REVIEW_ITEM_RESULTS = ['correct', 'wrong', 'not_attempted'] as const;
export type ReviewItemResult = (typeof REVIEW_ITEM_RESULTS)[number];

/** 复习历史列表中的一次会话 */
export interface ReviewSessionSummary {
    id: string;
    startedAt: string;
    finishedAt: string | null;
    /** 是否已结束（未结束可继续作答） */
    finished: boolean;
    total: number;
    answered: number;
    correct: number;
    wrong: number;
    notAttempted: number;
    /** 正确率（只统计已作答的题），没有作答时为 null */
    accuracy: number | null;
    /** 作答用时（毫秒）：已结束取保存的总用时，未结束取各题已用之和 */
    durationMs: number;
}

/** 复习会话中的一道题，附题干与配图等显示字段 */
export interface ReviewSessionItemView {
    errorItemId: string;
    order: number;
    result: ReviewItemResult | null;
    durationMs: number | null;
    mistakeAnalysis: string | null;
    seqNo: number | null;
    shortId: string | null;
    questionText: string | null;
    answerText: string | null;
    analysis: string | null;
    /** 自查清单勾选状态（JSON 字符串） */
    selfCheck: string | null;
    originalImageUrl: string;
    figureSvg: string | null;
    figureImage: string | null;
    figureSource: string;
    figureScale: number;
    figureAlign: string;
    hasFigure: boolean;
    subjectName: string | null;
}

export interface ReviewSessionDetail extends ReviewSessionSummary {
    items: ReviewSessionItemView[];
}

interface SessionRow {
    id: string;
    startedAt: Date;
    finishedAt: Date | null;
    durationMs: number | null;
    items: { result: string | null; durationMs: number | null }[];
}

/** 由会话与题目结果计算统计值 */
function summarize(session: SessionRow) {
    const total = session.items.length;
    const correct = session.items.filter((item) => item.result === 'correct').length;
    const wrong = session.items.filter((item) => item.result === 'wrong').length;
    // 未作答：明确标记的未作答 + 尚未作答的题（未结束的会话查看小结时也应计入）
    const notAttempted = session.items.filter((item) => item.result !== 'correct' && item.result !== 'wrong').length;
    const answered = correct + wrong;
    const durationMs = session.durationMs ?? session.items.reduce((sum, item) => sum + (item.durationMs ?? 0), 0);
    return {
        id: session.id,
        startedAt: session.startedAt.toISOString(),
        finishedAt: session.finishedAt ? session.finishedAt.toISOString() : null,
        finished: session.finishedAt !== null,
        total,
        answered,
        correct,
        wrong,
        notAttempted,
        accuracy: answered > 0 ? Math.round((correct / answered) * 100) : null,
        durationMs,
    } satisfies ReviewSessionSummary;
}

/**
 * 新建一次复习会话（每次「复习抽题」一条）：按抽出的顺序保存题目，重复的题目只保留第一次。
 * 题目必须都属于该用户；没有任何有效题目时返回 null。
 */
export async function createReviewSession(userId: string, errorItemIds: string[]): Promise<string | null> {
    const ordered = [...new Set(errorItemIds.filter((id) => typeof id === 'string' && id.trim()))];
    if (ordered.length === 0) return null;
    const owned = await prisma.errorItem.findMany({
        where: { id: { in: ordered }, userId },
        select: { id: true },
    });
    const ownedIds = new Set(owned.map((item) => item.id));
    const items = ordered.filter((id) => ownedIds.has(id));
    if (items.length === 0) return null;

    const session = await prisma.reviewSession.create({
        data: {
            userId,
            items: { create: items.map((errorItemId, order) => ({ errorItemId, order })) },
        },
        select: { id: true },
    });
    logger.info({ userId, sessionId: session.id, total: items.length }, 'Review session created');
    return session.id;
}

/** 复习历史筛选：全部 / 未完成 / 正确率低于 60% */
export const REVIEW_HISTORY_FILTERS = ['all', 'unfinished', 'lowAccuracy'] as const;
export type ReviewHistoryFilter = (typeof REVIEW_HISTORY_FILTERS)[number];

/** 复习历史全局统计（不受筛选影响） */
export interface ReviewHistoryStats {
    sessions: number;
    items: number;
    /** 平均正确率（%），没有作答时为 null */
    accuracy: number | null;
    durationMs: number;
}

/** 复习历史：按开始时间倒序，支持筛选与日期范围；返回全局统计 */
export async function listReviewSessions(
    userId: string,
    page: number,
    pageSize: number,
    options: { filter?: ReviewHistoryFilter; since?: Date } = {},
): Promise<{ items: ReviewSessionSummary[]; total: number; page: number; pageSize: number; stats: ReviewHistoryStats }> {
    const { filter = 'all', since } = options;
    const rows = await prisma.reviewSession.findMany({
        where: { userId, ...(since ? { startedAt: { gte: since } } : {}) },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
            id: true,
            startedAt: true,
            finishedAt: true,
            durationMs: true,
            items: { select: { result: true, durationMs: true } },
        },
    });

    // 全局统计按全部会话计算（个人数据量小，内存汇总）
    const allItems = rows.reduce((sum, row) => sum + row.items.length, 0);
    const answered = rows.reduce((sum, row) => sum + row.items.filter((item) => item.result === 'correct' || item.result === 'wrong').length, 0);
    const correct = rows.reduce((sum, row) => sum + row.items.filter((item) => item.result === 'correct').length, 0);
    const totalDurationMs = rows.reduce((sum, row) => sum + (row.durationMs ?? row.items.reduce((acc, item) => acc + (item.durationMs ?? 0), 0)), 0);
    const stats: ReviewHistoryStats = {
        sessions: rows.length,
        items: allItems,
        accuracy: answered > 0 ? Math.round((correct / answered) * 100) : null,
        durationMs: totalDurationMs,
    };

    const summaries = rows.map(summarize);
    const filtered = summaries.filter((item) => {
        if (filter === 'unfinished') return !item.finished;
        if (filter === 'lowAccuracy') return item.accuracy !== null && item.accuracy < 60;
        return true;
    });

    return {
        items: filtered.slice((page - 1) * pageSize, page * pageSize),
        total: filtered.length,
        page,
        pageSize,
        stats,
    };
}

/** 删除一条复习记录（仅删除会话快照，不影响错题的练习记录与掌握状态） */
export async function deleteReviewSession(userId: string, id: string): Promise<boolean> {
    const deleted = await prisma.reviewSession.deleteMany({ where: { id, userId } });
    return deleted.count > 0;
}

/** 复习会话详情；不属于该用户时返回 null */
export async function getReviewSession(userId: string, id: string): Promise<ReviewSessionDetail | null> {
    const session = await prisma.reviewSession.findUnique({
        where: { id },
        select: {
            id: true,
            userId: true,
            startedAt: true,
            finishedAt: true,
            durationMs: true,
            items: {
                orderBy: { order: 'asc' },
                select: {
                    errorItemId: true,
                    order: true,
                    result: true,
                    durationMs: true,
                    mistakeAnalysis: true,
                    errorItem: {
                        select: {
                            seqNo: true,
                            shortId: true,
                            questionText: true,
                            answerText: true,
                            analysis: true,
                            selfCheck: true,
                            originalImageUrl: true,
                            figureSvg: true,
                            figureImage: true,
                            figureSource: true,
                            figureScale: true,
                            figureAlign: true,
                            hasFigure: true,
                            subject: { select: { name: true } },
                        },
                    },
                },
            },
        },
    });
    if (!session || session.userId !== userId) return null;

    const summary = summarize({
        ...session,
        items: session.items.map((item) => ({ result: item.result, durationMs: item.durationMs })),
    });
    return {
        ...summary,
        items: session.items.map((item) => ({
            errorItemId: item.errorItemId,
            order: item.order,
            result: (item.result as ReviewItemResult | null) ?? null,
            durationMs: item.durationMs,
            mistakeAnalysis: item.mistakeAnalysis,
            seqNo: item.errorItem.seqNo,
            shortId: item.errorItem.shortId,
            questionText: item.errorItem.questionText,
            answerText: item.errorItem.answerText,
            analysis: item.errorItem.analysis,
            selfCheck: item.errorItem.selfCheck ?? null,
            originalImageUrl: item.errorItem.originalImageUrl,
            figureSvg: item.errorItem.figureSvg,
            figureImage: item.errorItem.figureImage,
            figureSource: item.errorItem.figureSource,
            figureScale: item.errorItem.figureScale,
            figureAlign: item.errorItem.figureAlign,
            hasFigure: item.errorItem.hasFigure,
            subjectName: item.errorItem.subject?.name ?? null,
        })),
    };
}

/**
 * 结束复习会话：记录主动作答用时，未作答的题标记为「未作答」。
 * 已结束的会话直接返回 false（不覆盖首次结束时间）。
 */
export async function finishReviewSession(userId: string, id: string, durationMs?: number): Promise<boolean> {
    const session = await prisma.reviewSession.findUnique({
        where: { id },
        select: { userId: true, finishedAt: true, items: { select: { durationMs: true } } },
    });
    if (!session || session.userId !== userId) return false;
    if (session.finishedAt) return true;

    const computed = session.items.reduce((sum, item) => sum + (item.durationMs ?? 0), 0);
    const total = durationMs !== undefined && durationMs >= 0 ? durationMs : computed;
    await prisma.$transaction([
        prisma.reviewSessionItem.updateMany({
            where: { sessionId: id, result: null },
            data: { result: 'not_attempted' },
        }),
        prisma.reviewSession.update({
            where: { id },
            data: { finishedAt: new Date(), durationMs: total },
        }),
    ]);
    logger.info({ userId, sessionId: id, durationMs: total }, 'Review session finished');
    return true;
}

/**
 * 保存单题结果与用时；会话须属于该用户、未结束且包含该题。
 * durationMs 是这道题累计的作答用时（客户端带上服务端已有值），直接覆盖。
 */
export async function recordReviewItem(
    userId: string,
    sessionId: string,
    errorItemId: string,
    result: 'correct' | 'wrong',
    durationMs: number | undefined,
    mistakeAnalysis: string | null,
): Promise<{ ok: true } | { ok: false; reason: 'NOT_FOUND' | 'FINISHED' }> {
    const session = await prisma.reviewSession.findUnique({
        where: { id: sessionId },
        select: { userId: true, finishedAt: true, items: { where: { errorItemId }, select: { id: true, durationMs: true } } },
    });
    const item = session?.items[0];
    if (!session || session.userId !== userId || !item) return { ok: false, reason: 'NOT_FOUND' };
    if (session.finishedAt) return { ok: false, reason: 'FINISHED' };

    await prisma.reviewSessionItem.update({
        where: { id: item.id },
        data: {
            result,
            answeredAt: new Date(),
            durationMs: durationMs !== undefined && durationMs >= 0 ? durationMs : item.durationMs,
            ...(mistakeAnalysis !== null ? { mistakeAnalysis } : {}),
        },
    });
    return { ok: true };
}
