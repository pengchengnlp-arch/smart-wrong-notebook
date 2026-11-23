import { describe, expect, it } from 'vitest';
import {
    MASTERY_THRESHOLD,
    isMastered,
    isMasteryStatus,
    masteryLevelOf,
    masteryStatusFromLevel,
    masteryStatusWhere,
} from '@/lib/mastery-status';

describe('masteryStatusFromLevel', () => {
    it('0 待复习、1 复习中、2 已掌握', () => {
        expect(masteryStatusFromLevel(0)).toBe('new');
        expect(masteryStatusFromLevel(1)).toBe('reviewing');
        expect(masteryStatusFromLevel(2)).toBe('mastered');
        expect(masteryStatusFromLevel(null)).toBe('new');
        expect(masteryStatusFromLevel(99)).toBe('new');
    });

    it('isMastered 只认 level=2，85% 待复测仍是复习中', () => {
        expect(isMastered(2)).toBe(true);
        expect(isMastered(1)).toBe(false);
        expect(isMastered(0)).toBe(false);
        expect(isMastered(null)).toBe(false);
    });
});

describe('masteryStatusWhere', () => {
    it('按 masteryLevel 过滤，不再使用概率阈值', () => {
        expect(masteryStatusWhere('new')).toEqual({ masteryLevel: 0 });
        expect(masteryStatusWhere('reviewing')).toEqual({ masteryLevel: 1 });
        expect(masteryStatusWhere('mastered')).toEqual({ masteryLevel: 2 });
        // 旧调用方传阈值也不影响结果
        expect(masteryStatusWhere('mastered', 80)).toEqual({ masteryLevel: 2 });
    });
});

describe('辅助函数', () => {
    it('masteryLevelOf 与 schema 约定一致', () => {
        expect(masteryLevelOf('new')).toBe(0);
        expect(masteryLevelOf('reviewing')).toBe(1);
        expect(masteryLevelOf('mastered')).toBe(2);
    });

    it('isMasteryStatus 只接受三种状态', () => {
        expect(isMasteryStatus('reviewing')).toBe(true);
        expect(isMasteryStatus('1')).toBe(false);
        expect(isMasteryStatus(null)).toBe(false);
    });

    it('阈值固定为 85', () => {
        expect(MASTERY_THRESHOLD).toBe(85);
    });
});
