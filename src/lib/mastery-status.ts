import type { Prisma } from "@prisma/client";

/**
 * 错题的复习状态（三色）：
 * - new（待复习）：从未作答；
 * - reviewing（复习中）：已作答但未通过间隔复测确认，包括 15% 做错后和 85% 待复测；
 * - mastered（已掌握）：间隔复测通过或家长手动确认。
 *
 * 状态只由 masteryLevel 决定；掌握概率固定为 85%（做对）/15%（做错），
 * 是否最终确认由 reviewConfirmedAt 记录，不再按用户阈值自动升级。
 */
export type MasteryStatus = 'new' | 'reviewing' | 'mastered';

export const MASTERY_STATUSES: readonly MasteryStatus[] = ['new', 'reviewing', 'mastered'];

/** 固定已掌握阈值（百分比），设置项不再允许调整 */
export const MASTERY_THRESHOLD = 85;
export const DEFAULT_MASTERY_THRESHOLD = MASTERY_THRESHOLD;
export const MIN_MASTERY_THRESHOLD = MASTERY_THRESHOLD;
export const MAX_MASTERY_THRESHOLD = MASTERY_THRESHOLD;

/** 做对 / 做错时写入的固定掌握概率 */
export const MASTERY_PROBABILITY_CORRECT = 0.85;
export const MASTERY_PROBABILITY_WRONG = 0.15;

/** 做错后 72 小时内做对只记录、不升级；有效做对后 72 小时方可再次确认 */
export const MASTERY_LOCK_HOURS = 72;
/** 有效做对后 30 个自然日进入回访提醒 */
export const MASTERY_RETEST_DAYS = 30;

/** 每日复习建议上限 */
export const DAILY_REVIEW_BUDGET_DEFAULT = 15;
export const DAILY_REVIEW_BUDGET_MIN = 5;
export const DAILY_REVIEW_BUDGET_MAX = 30;

/** 与 schema 中 masteryLevel 的约定一致：0 待复习，1 复习中，2 已掌握 */
export function masteryLevelOf(status: MasteryStatus): number {
    return MASTERY_STATUSES.indexOf(status);
}

/** 由持久化的 masteryLevel 反推状态；未知值按待复习处理 */
/** 按概率与阈值判定状态（上游 MCP 工具兼容；整题页面以三色 level 为准） */
export function masteryStatusOf(
    practiceRecordCount: number,
    masteryProbability: number | null | undefined,
    threshold = DEFAULT_MASTERY_THRESHOLD,
): MasteryStatus {
    if (practiceRecordCount === 0) return 'new';
    return masteryProbability !== null && masteryProbability !== undefined && masteryProbability * 100 >= threshold
        ? 'mastered'
        : 'reviewing';
}

export function masteryStatusFromLevel(masteryLevel: number | null | undefined): MasteryStatus {
    if (masteryLevel === 2) return 'mastered';
    if (masteryLevel === 1) return 'reviewing';
    return 'new';
}

export function isMasteryStatus(value: unknown): value is MasteryStatus {
    return typeof value === 'string' && (MASTERY_STATUSES as readonly string[]).includes(value);
}

/**
 * 是否已掌握：只认 masteryLevel=2。旧的“概率达阈值即已掌握”口径已废弃，
 * 避免 85% 待复测被统计/组卷当成已掌握。
 */
export function isMastered(masteryLevel: number | null | undefined): boolean {
    return masteryLevel === 2;
}

/**
 * 查询某一复习状态的错题条件。threshold 参数仅为兼容旧调用方保留，不再参与判断。
 */
export function masteryStatusWhere(status: MasteryStatus, _threshold?: number): Prisma.ErrorItemWhereInput {
    void _threshold;
    return { masteryLevel: masteryLevelOf(status) };
}

/** 统计举一反三记录数，配合状态显示使用 */
export const PRACTICE_RECORD_COUNT = {
    select: { practiceRecords: { where: { result: { not: null } } } },
} satisfies Prisma.ErrorItemCountOutputTypeDefaultArgs;
