import { describe, expect, it } from 'vitest';
import { computeMasteryState } from '@/lib/mastery';

const TZ = 'Asia/Shanghai';
const at = (iso: string) => new Date(iso);
const rec = (id: string, result: string, iso: string) => ({ id, result, createdAt: at(iso) });

describe('computeMasteryState', () => {
    it('没有记录时为待复习', () => {
        const state = computeMasteryState([], TZ);
        expect(state.level).toBe(0);
        expect(state.probability).toBeNull();
        expect(state.reviewConfirmedAt).toBeNull();
    });

    it('首次做对进入 85% 待复测，72 小时后可回访，30 天后到期', () => {
        const state = computeMasteryState([rec('a', 'correct', '2026-10-01T12:00:00Z')], TZ);
        expect(state.level).toBe(1);
        expect(state.probability).toBe(0.85);
        expect(state.reviewConfirmedAt).toBeNull();
        expect(state.retestAvailableAt?.toISOString()).toBe('2026-10-04T12:00:00.000Z');
        // 北京时间 10-01 加 30 天，10-31 零点
        expect(state.retestDueAt?.toISOString()).toBe('2026-10-30T16:00:00.000Z');
        expect(state.effectiveRecordIds).toEqual(['a']);
    });

    it('首次做错进入 15%，锁定 72 小时', () => {
        const state = computeMasteryState([rec('a', 'wrong', '2026-10-01T12:00:00Z')], TZ);
        expect(state.level).toBe(1);
        expect(state.probability).toBe(0.15);
        expect(state.masteryLockUntil?.toISOString()).toBe('2026-10-04T12:00:00.000Z');
        expect(state.retestAvailableAt?.toISOString()).toBe('2026-10-04T12:00:00.000Z');
        expect(state.retestDueAt).toBeNull();
        expect(state.effectiveRecordIds).toEqual([]);
    });

    it('不会做按做错处理', () => {
        const state = computeMasteryState([rec('a', 'not_attempted', '2026-10-01T12:00:00Z')], TZ);
        expect(state.level).toBe(1);
        expect(state.probability).toBe(0.15);
        expect(state.masteryLockUntil).not.toBeNull();
    });

    it('72 小时内的做对只记录，不升级', () => {
        const state = computeMasteryState([
            rec('a', 'wrong', '2026-10-01T12:00:00Z'),
            rec('b', 'correct', '2026-10-04T11:00:00Z'),
        ], TZ);
        expect(state.level).toBe(1);
        expect(state.probability).toBe(0.15);
        expect(state.effectiveRecordIds).toEqual([]);
    });

    it('72 小时后做对进入 85% 待复测', () => {
        const state = computeMasteryState([
            rec('a', 'wrong', '2026-10-01T12:00:00Z'),
            rec('b', 'correct', '2026-10-04T12:00:00Z'),
        ], TZ);
        expect(state.level).toBe(1);
        expect(state.probability).toBe(0.85);
        expect(state.reviewConfirmedAt).toBeNull();
        expect(state.effectiveRecordIds).toEqual(['b']);
    });

    it('85% 待复测后 72 小时内再做对不确认', () => {
        const state = computeMasteryState([
            rec('a', 'correct', '2026-10-01T12:00:00Z'),
            rec('b', 'correct', '2026-10-04T11:00:00Z'),
        ], TZ);
        expect(state.level).toBe(1);
        expect(state.probability).toBe(0.85);
        expect(state.reviewConfirmedAt).toBeNull();
        expect(state.effectiveRecordIds).toEqual(['a']);
    });

    it('85% 待复测后 72 小时再做对确认已掌握', () => {
        const state = computeMasteryState([
            rec('a', 'correct', '2026-10-01T12:00:00Z'),
            rec('b', 'correct', '2026-10-04T12:00:00Z'),
        ], TZ);
        expect(state.level).toBe(2);
        expect(state.probability).toBe(0.85);
        expect(state.reviewConfirmedAt?.toISOString()).toBe('2026-10-04T12:00:00.000Z');
        expect(state.retestAvailableAt).toBeNull();
        expect(state.retestDueAt).toBeNull();
    });

    it('已确认后做错回到 15%，并清除确认', () => {
        const state = computeMasteryState([
            rec('a', 'correct', '2026-10-01T12:00:00Z'),
            rec('b', 'correct', '2026-10-04T12:00:00Z'),
            rec('c', 'wrong', '2026-10-10T12:00:00Z'),
        ], TZ);
        expect(state.level).toBe(1);
        expect(state.probability).toBe(0.15);
        expect(state.reviewConfirmedAt).toBeNull();
        expect(state.masteryLockUntil?.toISOString()).toBe('2026-10-13T12:00:00.000Z');
    });

    it('锁定期间再次做错不重新计时', () => {
        const state = computeMasteryState([
            rec('a', 'wrong', '2026-10-01T12:00:00Z'),
            rec('b', 'wrong', '2026-10-02T12:00:00Z'),
        ], TZ);
        expect(state.masteryLockUntil?.toISOString()).toBe('2026-10-04T12:00:00.000Z');
    });

    it('记录顺序不影响结果', () => {
        const state = computeMasteryState([
            rec('b', 'correct', '2026-10-04T12:00:00Z'),
            rec('a', 'wrong', '2026-10-01T12:00:00Z'),
        ], TZ);
        expect(state.probability).toBe(0.85);
        expect(state.effectiveRecordIds).toEqual(['b']);
    });
});
