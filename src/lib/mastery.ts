import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createLogger } from "@/lib/logger";
import { getAppTimeZone } from "@/lib/config";
import { getDayRange, shiftCalendarDate } from "@/lib/date-time";
import {
    MASTERY_LOCK_HOURS,
    MASTERY_PROBABILITY_CORRECT,
    MASTERY_PROBABILITY_WRONG,
    MASTERY_RETEST_DAYS,
    MASTERY_THRESHOLD,
    masteryLevelOf,
    masteryStatusFromLevel,
} from "@/lib/mastery-status";
import type { PracticeResult } from "@/lib/ai/types";
import type { MasteryStatus } from "@/lib/mastery-status";

const logger = createLogger('mastery');

export { DEFAULT_MASTERY_THRESHOLD, MASTERY_THRESHOLD } from "@/lib/mastery-status";

export const PRACTICE_RESULTS: readonly PracticeResult[] = ['correct', 'wrong', 'not_attempted'];

export function isPracticeResult(value: unknown): value is PracticeResult {
    return typeof value === 'string' && (PRACTICE_RESULTS as readonly string[]).includes(value);
}

/** 状态机输入：按时间从早到晚排列的作答记录 */
export interface MasteryRecordInput {
    id: string;
    result: string | null;
    createdAt: Date;
}

export interface MasteryState {
    level: number;
    probability: number | null;
    reviewConfirmedAt: Date | null;
    masteryLastCorrectAt: Date | null;
    retestAvailableAt: Date | null;
    retestDueAt: Date | null;
    masteryLockUntil: Date | null;
    reason: string;
    /** 本次计算中计入间隔复测的做对记录 ID */
    effectiveRecordIds: string[];
}

const HOUR_MS = 60 * 60 * 1000;
const LOCK_MS = MASTERY_LOCK_HOURS * HOUR_MS;

function reasonFor(level: number, probability: number | null, confirmedAt: Date | null, lockUntil: Date | null): string {
    if (level === 0) {
        return '还没有作答记录';
    }
    if (level === 2) {
        return confirmedAt ? '间隔复测通过，已确认掌握' : '已掌握';
    }
    if (level === 1 && probability === MASTERY_PROBABILITY_CORRECT) {
        return '已做对，等待间隔复测确认';
    }
    if (level === 1 && lockUntil && lockUntil.getTime() > Date.now()) {
        return `${MASTERY_LOCK_HOURS} 小时内做对只记录，暂不升级`;
    }
    return '做错或不会，等待间隔复测';
}

/**
 * 根据全部作答记录推导掌握状态。规则：
 * - 有效做对：距最近一次做错 ≥72h，且距上次有效做对 ≥72h；
 * - 15% 状态有效做对 → 85% 待复测；85% 待复测有效做对 → 已确认；
 * - 做错/不会 → 15%，并从最近一次做错起锁定 72h（期间再错不重新计时）；
 * - 已确认后做错 → 清除确认，回到 15% +72h。
 */
export function computeMasteryState(
    records: MasteryRecordInput[],
    timeZone: string,
    itemCreatedAt?: Date,
): MasteryState {
    const sorted = records
        .filter((record) => isPracticeResult(record.result))
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));

    let level = 0;
    let probability: number | null = null;
    let confirmedAt: Date | null = null;
    let lastEffectiveCorrectAt: Date | null = null;
    let lastWrongAt: Date | null = null;
    let lockUntil: Date | null = null;
    const effectiveRecordIds: string[] = [];

    for (const record of sorted) {
        const t = record.createdAt.getTime();
        if (record.result === 'correct') {
            const sinceWrong = lastWrongAt ? t - lastWrongAt.getTime() : Number.POSITIVE_INFINITY;
            const sinceCorrect = lastEffectiveCorrectAt ? t - lastEffectiveCorrectAt.getTime() : Number.POSITIVE_INFINITY;
            // 距做错不足 72h，或距上次有效做对不足 72h：只记录，不升级
            if (sinceWrong < LOCK_MS || sinceCorrect < LOCK_MS) {
                continue;
            }
            effectiveRecordIds.push(record.id);
            lastEffectiveCorrectAt = record.createdAt;
            lastWrongAt = null;
            if (level === 2) {
                // 已确认后再次有效做对，保持已掌握
                continue;
            }
            if (level === 1 && probability === MASTERY_PROBABILITY_CORRECT) {
                level = 2;
                probability = MASTERY_PROBABILITY_CORRECT;
                confirmedAt = record.createdAt;
            } else {
                level = 1;
                probability = MASTERY_PROBABILITY_CORRECT;
                confirmedAt = null;
            }
            continue;
        }

        // wrong / not_attempted：按做错处理
        if (lastWrongAt === null || t - lastWrongAt.getTime() >= LOCK_MS) {
            lastWrongAt = record.createdAt;
            lockUntil = new Date(t + LOCK_MS);
        }
        level = 1;
        probability = MASTERY_PROBABILITY_WRONG;
        confirmedAt = null;
        lastEffectiveCorrectAt = null;
    }

    let retestAvailableAt: Date | null = null;
    let retestDueAt: Date | null = null;
    if (level === 1 && probability === MASTERY_PROBABILITY_CORRECT && lastEffectiveCorrectAt) {
        retestAvailableAt = new Date(lastEffectiveCorrectAt.getTime() + LOCK_MS);
        retestDueAt = getDayRange(shiftCalendarDate(lastEffectiveCorrectAt, timeZone, MASTERY_RETEST_DAYS), timeZone).start;
        lockUntil = null;
    } else if (level === 1) {
        retestAvailableAt = lockUntil;
        retestDueAt = null;
    } else {
        lockUntil = null;
    }

    if (level === 0 && itemCreatedAt) {
        // 从未作答：仍保持黄，首次复习提醒由复习计划按录入时间计算
        retestAvailableAt = null;
        retestDueAt = null;
    }

    return {
        level,
        probability,
        reviewConfirmedAt: confirmedAt,
        masteryLastCorrectAt: lastEffectiveCorrectAt,
        retestAvailableAt,
        retestDueAt,
        masteryLockUntil: level === 1 && probability === MASTERY_PROBABILITY_WRONG ? lockUntil : null,
        reason: reasonFor(level, probability, confirmedAt, lockUntil),
        effectiveRecordIds,
    };
}

/** 读取已掌握阈值：固定 85%，保留函数供旧调用方兼容 */
export async function getMasteryThreshold(_userId?: string): Promise<number> {
    void _userId;
    return MASTERY_THRESHOLD;
}

/**
 * 重新计算一道错题的掌握状态并写回。在线作答、手动录入、导入、删除记录后都调用它，
 * 保证“状态由完整历史推导”，避免增量更新出现分叉。
 */
export async function refreshErrorItemMastery(errorItemId: string): Promise<void> {
    const item = await prisma.errorItem.findUnique({
        where: { id: errorItemId },
        select: {
            id: true,
            userId: true,
            createdAt: true,
            masteryManual: true,
            reviewConfirmedAt: true,
            masteryLastCorrectAt: true,
            practiceRecords: {
                where: { result: { not: null } },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                select: { id: true, result: true, createdAt: true },
            },
        },
    });
    if (!item) return;

    // 家长手动确认后，只要没有新的做错/不会，就保持已确认
    const records = item.practiceRecords ?? [];

    if (item.masteryManual && item.reviewConfirmedAt) {
        const hasWrongAfterConfirm = records.some((record) =>
            record.createdAt.getTime() > item.reviewConfirmedAt!.getTime()
            && (record.result === 'wrong' || record.result === 'not_attempted'));
        if (!hasWrongAfterConfirm) {
            await prisma.errorItem.update({
                where: { id: item.id },
                data: {
                    masteryLevel: masteryLevelOf('mastered'),
                    masteryProbability: MASTERY_PROBABILITY_CORRECT,
                    masteryReason: '家长确认已掌握',
                    masterySource: 'rule',
                    masteryEvaluatedAt: new Date(),
                    retestAvailableAt: null,
                    retestDueAt: null,
                    masteryLockUntil: null,
                },
            });
            return;
        }
        // 新的反证出现，清除手动确认，继续按历史重算
        await prisma.errorItem.update({
            where: { id: item.id },
            data: { masteryManual: false, reviewConfirmedAt: null },
        });
    }

    // 旧版手动红旗没有作答记录：按标记时间作为“有效做对”时间，转为 85% 待复测
    if (item.masteryManual && !item.reviewConfirmedAt && records.length === 0 && item.masteryLastCorrectAt) {
        const lastCorrect = item.masteryLastCorrectAt;
        const timeZone = getAppTimeZone();
        await prisma.errorItem.update({
            where: { id: item.id },
            data: {
                masteryLevel: masteryLevelOf('reviewing'),
                masteryProbability: MASTERY_PROBABILITY_CORRECT,
                masteryReason: '家长曾标记已掌握，等待间隔复测',
                masterySource: 'rule',
                masteryEvaluatedAt: new Date(),
                retestAvailableAt: new Date(lastCorrect.getTime() + LOCK_MS),
                retestDueAt: getDayRange(shiftCalendarDate(lastCorrect, timeZone, MASTERY_RETEST_DAYS), timeZone).start,
                masteryLockUntil: null,
            },
        });
        return;
    }

    const timeZone = getAppTimeZone();
    const state = computeMasteryState(records, timeZone, item.createdAt);
    const now = new Date();

    const updates: Parameters<typeof prisma.errorItem.update>[0]['data'] = {
        masteryLevel: state.level,
        masteryProbability: state.probability,
        masteryReason: state.reason,
        masterySource: 'rule',
        masteryEvaluatedAt: now,
        reviewConfirmedAt: state.reviewConfirmedAt,
        masteryLastCorrectAt: state.masteryLastCorrectAt,
        retestAvailableAt: state.retestAvailableAt,
        retestDueAt: state.retestDueAt,
        masteryLockUntil: state.masteryLockUntil,
    };

    const effectiveIdsList = state.effectiveRecordIds;
    const operations: Promise<unknown>[] = [
        prisma.errorItem.update({ where: { id: item.id }, data: updates }),
    ];
    // 测试里的轻量 mock 可能没有 updateMany；生产环境始终存在
    const canUpdateRecords = typeof (prisma.practiceRecord as { updateMany?: unknown }).updateMany === 'function';
    if (canUpdateRecords) {
        if (effectiveIdsList.length > 0) {
            operations.push(
                prisma.practiceRecord.updateMany({
                    where: { errorItemId: item.id, id: { in: effectiveIdsList } },
                    data: { masteryEffective: true },
                }),
                prisma.practiceRecord.updateMany({
                    where: { errorItemId: item.id, id: { notIn: effectiveIdsList } },
                    data: { masteryEffective: false },
                }),
            );
        } else {
            operations.push(prisma.practiceRecord.updateMany({
                where: { errorItemId: item.id },
                data: { masteryEffective: false },
            }));
        }
    }
    const runTransaction = (prisma as unknown as { $transaction?: (ops: Promise<unknown>[]) => Promise<unknown> }).$transaction;
    if (typeof runTransaction === 'function') {
        await runTransaction.call(prisma, operations);
    } else {
        for (const operation of operations) await operation;
    }
    logger.info({ errorItemId, level: state.level, probability: state.probability }, 'Mastery refreshed');
}

// 后台刷新队列：串行执行，同一题重复入队时只刷新一次
const pendingIds = new Set<string>();
let running = false;

async function drainQueue(): Promise<void> {
    if (running) return;
    running = true;
    try {
        while (pendingIds.size > 0) {
            const [id] = pendingIds;
            pendingIds.delete(id);
            try {
                await refreshErrorItemMastery(id);
            } catch (error) {
                logger.error({ errorItemId: id, error }, 'Mastery refresh failed');
            }
        }
    } finally {
        running = false;
    }
}

/** 将错题加入后台刷新队列，不阻塞当前请求；名称保留以兼容旧调用方 */
export function scheduleMasteryEvaluation(errorItemIds: string[]): void {
    errorItemIds.forEach((id) => pendingIds.add(id));
    void drainQueue();
}

/** 兼容旧测试/调用方的名称 */
export const evaluateErrorItemMastery = refreshErrorItemMastery;

/** 依次刷新多道错题，避免并发写 SQLite 造成锁等待 */
export async function refreshErrorItemsMastery(errorItemIds: Iterable<string>): Promise<void> {
    for (const id of new Set(errorItemIds)) {
        await refreshErrorItemMastery(id);
    }
}


/** 按复习状态统计错题数量；状态直接由持久化的 masteryLevel 聚合 */
export async function countByMasteryStatus(where: Prisma.ErrorItemWhereInput = {}): Promise<Record<MasteryStatus, number>> {
    const rows = await prisma.errorItem.groupBy({
        by: ['masteryLevel'],
        where,
        _count: { _all: true },
    });
    const counts: Record<MasteryStatus, number> = { new: 0, reviewing: 0, mastered: 0 };
    for (const row of rows) {
        counts[masteryStatusFromLevel(row.masteryLevel)] += row._count._all;
    }
    return counts;
}
