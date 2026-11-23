import { getDayRange, shiftCalendarDate } from "@/lib/date-time";

/**
 * 复习计划：由错题当前状态推导，不再使用每题六档艾宾浩斯。
 * - 待复习：录入后次日进入待复习池；
 * - 复习中 15%：做错后 72 小时进入待复习池；
 * - 复习中 85%：有效做对后 72 小时进入待复习池，30 个自然日升级为到期回访；
 * - 已掌握：不再进入待复习池。
 */
export interface ReviewPlanItem {
    createdAt: Date;
    masteryLevel: number;
    masteryProbability: number | null;
    masteryLockUntil: Date | null;
    retestAvailableAt: Date | null;
    retestDueAt: Date | null;
}

export interface ReviewPlan {
    /** 最早可复习时间；为空表示不再安排复习 */
    availableAt: Date | null;
    /** 30 天回访到期时间；为空表示没有回访提醒 */
    dueAt: Date | null;
    /** 优先级：1 到期回访，2 做错 72h 到期，3 新错题，4 85% 待复测未到期，99 已掌握 */
    priority: number;
    /** 兼容旧接口：0 待复习，1 做错复习中，2 做对待复测，3 已掌握 */
    stage: number;
    /** 兼容旧接口：到期时间或最早可复习时间 */
    nextReviewAt: Date | null;
}

/** 根据错题状态计算复习计划；timeZone 用于 30 个自然日的边界 */
export function getReviewPlan(item: ReviewPlanItem, timeZone: string, now = new Date()): ReviewPlan {
    if (item.masteryLevel === 2) {
        return { availableAt: null, dueAt: null, priority: 99, stage: 3, nextReviewAt: null };
    }

    if (item.masteryLevel === 0) {
        const availableAt = getDayRange(shiftCalendarDate(item.createdAt, timeZone, 1), timeZone).start;
        return { availableAt, dueAt: availableAt, priority: 3, stage: 0, nextReviewAt: availableAt };
    }

    if (item.masteryProbability !== null && item.masteryProbability >= 0.85) {
        const availableAt = item.retestAvailableAt ?? item.createdAt;
        const dueAt = item.retestDueAt;
        const isRetestDue = dueAt !== null && dueAt.getTime() <= now.getTime();
        return {
            availableAt,
            dueAt,
            priority: isRetestDue ? 1 : 4,
            stage: 2,
            nextReviewAt: dueAt ?? availableAt,
        };
    }

    const availableAt = item.masteryLockUntil ?? item.createdAt;
    return { availableAt, dueAt: availableAt, priority: 2, stage: 1, nextReviewAt: availableAt };
}

/** 最早可复习时间已到即进入待复习池 */
export function isReviewDue(plan: ReviewPlan, now = new Date()): boolean {
    return plan.availableAt !== null && plan.availableAt.getTime() <= now.getTime();
}

/** 待复习池排序：优先级升序，再按到期/可复习时间升序 */
export function compareReviewPlans(a: ReviewPlan, b: ReviewPlan): number {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aTime = a.dueAt?.getTime() ?? a.availableAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bTime = b.dueAt?.getTime() ?? b.availableAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return aTime - bTime;
}
