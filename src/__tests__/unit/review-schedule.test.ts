import { describe, expect, it } from 'vitest';
import { compareReviewPlans, getReviewPlan, isReviewDue } from '@/lib/review-schedule';

const TZ = 'Asia/Shanghai';
const created = new Date('2026-10-01T12:00:00Z');
const at = (iso: string) => new Date(iso);

const base = {
    createdAt: created,
    masteryLevel: 0,
    masteryProbability: null,
    masteryLockUntil: null,
    retestAvailableAt: null,
    retestDueAt: null,
};

describe('getReviewPlan', () => {
    it('没有作答记录时，录入次日到期', () => {
        const plan = getReviewPlan(base, TZ, at('2026-10-01T15:00:00Z'));
        expect(plan.stage).toBe(0);
        expect(plan.priority).toBe(3);
        // 北京时间 2026-10-02 零点
        expect(plan.nextReviewAt?.toISOString()).toBe('2026-10-01T16:00:00.000Z');
    });

    it('15% 复习中按做错后 72 小时进入待复习', () => {
        const plan = getReviewPlan({
            ...base,
            masteryLevel: 1,
            masteryProbability: 0.15,
            masteryLockUntil: at('2026-10-04T12:00:00Z'),
        }, TZ, at('2026-10-03T00:00:00Z'));
        expect(plan.priority).toBe(2);
        expect(plan.availableAt?.toISOString()).toBe('2026-10-04T12:00:00.000Z');
    });

    it('85% 待复测在 72 小时后进入待复习池，30 天前优先级较低', () => {
        const plan = getReviewPlan({
            ...base,
            masteryLevel: 1,
            masteryProbability: 0.85,
            retestAvailableAt: at('2026-10-04T12:00:00Z'),
            retestDueAt: at('2026-10-30T16:00:00Z'),
        }, TZ, at('2026-10-05T00:00:00Z'));
        expect(plan.priority).toBe(4);
        expect(plan.availableAt?.toISOString()).toBe('2026-10-04T12:00:00.000Z');
        expect(plan.dueAt?.toISOString()).toBe('2026-10-30T16:00:00.000Z');
    });

    it('30 天到期后升级为最高优先级', () => {
        const plan = getReviewPlan({
            ...base,
            masteryLevel: 1,
            masteryProbability: 0.85,
            retestAvailableAt: at('2026-10-04T12:00:00Z'),
            retestDueAt: at('2026-10-30T16:00:00Z'),
        }, TZ, at('2026-10-31T00:00:00Z'));
        expect(plan.priority).toBe(1);
    });

    it('已掌握不再安排复习', () => {
        const plan = getReviewPlan({ ...base, masteryLevel: 2, masteryProbability: 0.85 }, TZ);
        expect(plan.availableAt).toBeNull();
        expect(plan.nextReviewAt).toBeNull();
        expect(plan.priority).toBe(99);
    });
});

describe('isReviewDue', () => {
    it('可复习时间到达才算到期', () => {
        const plan = getReviewPlan({
            ...base,
            masteryLevel: 1,
            masteryProbability: 0.15,
            masteryLockUntil: at('2026-10-04T12:00:00Z'),
        }, TZ);
        expect(isReviewDue(plan, at('2026-10-04T11:59:59Z'))).toBe(false);
        expect(isReviewDue(plan, at('2026-10-04T12:00:00Z'))).toBe(true);
    });

    it('已掌握不会到期', () => {
        const plan = getReviewPlan({ ...base, masteryLevel: 2, masteryProbability: 0.85 }, TZ);
        expect(isReviewDue(plan, at('2026-12-01T00:00:00Z'))).toBe(false);
    });
});

describe('compareReviewPlans', () => {
    it('优先级高的排前面，同优先级按到期时间升序', () => {
        const early = getReviewPlan({ ...base, masteryLevel: 2 }, TZ);
        const newItem = getReviewPlan(base, TZ, at('2026-10-01T15:00:00Z'));
        const retestDue = getReviewPlan({
            ...base,
            masteryLevel: 1,
            masteryProbability: 0.85,
            retestAvailableAt: at('2026-10-04T12:00:00Z'),
            retestDueAt: at('2026-10-30T16:00:00Z'),
        }, TZ, at('2026-10-31T00:00:00Z'));
        expect([early, newItem, retestDue].sort(compareReviewPlans)[0]).toBe(retestDue);
    });
});
