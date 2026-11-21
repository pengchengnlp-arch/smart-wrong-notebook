import type { Prisma } from "@prisma/client";

/**
 * 错题的复习状态，由举一反三记录与掌握概率推导：
 * - new（待复习）：还没有举一反三记录
 * - reviewing（复习中）：有记录，掌握概率低于阈值或尚未评估
 * - mastered（已掌握）：有记录，掌握概率达到阈值
 */
export type MasteryStatus = 'new' | 'reviewing' | 'mastered';

export const MASTERY_STATUSES: readonly MasteryStatus[] = ['new', 'reviewing', 'mastered'];

/** 默认已掌握阈值（百分比），每个用户可在设置中单独调整 */
export const DEFAULT_MASTERY_THRESHOLD = 50;
export const MIN_MASTERY_THRESHOLD = 1;
export const MAX_MASTERY_THRESHOLD = 100;

/** 阈值以百分比保存，掌握概率为 0~1 */
function probabilityOf(threshold: number): number {
    return threshold / 100;
}

export function isMastered(masteryProbability: number | null | undefined, threshold = DEFAULT_MASTERY_THRESHOLD): boolean {
    return typeof masteryProbability === 'number' && masteryProbability >= probabilityOf(threshold);
}

export function isMasteryStatus(value: unknown): value is MasteryStatus {
    return typeof value === 'string' && (MASTERY_STATUSES as readonly string[]).includes(value);
}

/**
 * 查询某一复习状态的错题条件，合并到其他条件时放进 AND；threshold 为错题所属用户的已掌握阈值。
 * 与 masteryStatusOf 保持一致：手动点红旗或复习做对会写入 masteryLevel=2，概率达标的旧数据也按已掌握处理。
 */
export function masteryStatusWhere(status: MasteryStatus, threshold = DEFAULT_MASTERY_THRESHOLD): Prisma.ErrorItemWhereInput {
    const masteredLevel = masteryLevelOf('mastered');
    const belowThreshold: Prisma.ErrorItemWhereInput = {
        OR: [{ masteryProbability: null }, { masteryProbability: { lt: probabilityOf(threshold) } }],
    };
    if (status === 'mastered') {
        return {
            OR: [
                { masteryLevel: masteredLevel },
                { practiceRecords: { some: { result: { not: null } } }, masteryProbability: { gte: probabilityOf(threshold) } },
            ],
        };
    }
    if (status === 'new') {
        return {
            masteryLevel: { not: masteredLevel },
            practiceRecords: { none: { result: { not: null } } },
            ...belowThreshold,
        };
    }
    return {
        masteryLevel: { not: masteredLevel },
        practiceRecords: { some: { result: { not: null } } },
        ...belowThreshold,
    };
}

/** 统计举一反三记录数，配合 masteryStatusOf 使用 */
export const PRACTICE_RECORD_COUNT = {
    select: { practiceRecords: { where: { result: { not: null } } } },
} satisfies Prisma.ErrorItemCountOutputTypeDefaultArgs;

/**
 * 由作答记录数与掌握概率推导状态。手动点红旗标记的题目没有作答记录但掌握概率为 1，
 * 也应按「已掌握」显示；其余没有记录的题目才是待复习。
 */
export function masteryStatusOf(practiceRecordCount: number, masteryProbability: number | null | undefined, threshold = DEFAULT_MASTERY_THRESHOLD): MasteryStatus {
    if (isMastered(masteryProbability, threshold)) {
        return 'mastered';
    }
    return practiceRecordCount === 0 ? 'new' : 'reviewing';
}

/** 与 schema 中 masteryLevel 的约定一致：0 待复习，1 复习中，2 已掌握 */
export function masteryLevelOf(status: MasteryStatus): number {
    return MASTERY_STATUSES.indexOf(status);
}
