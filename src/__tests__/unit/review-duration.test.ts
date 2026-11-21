/**
 * 复习用时格式化：mm:ss，超过 1 小时显示 h:mm:ss
 */
import { describe, it, expect } from 'vitest';
import { formatDuration } from '@/lib/review/duration';

describe('formatDuration', () => {
    it('按分秒显示并补零', () => {
        expect(formatDuration(0)).toBe('00:00');
        expect(formatDuration(5_000)).toBe('00:05');
        expect(formatDuration(65_000)).toBe('01:05');
        expect(formatDuration(3_599_000)).toBe('59:59');
    });

    it('超过 1 小时显示小时', () => {
        expect(formatDuration(3_600_000)).toBe('1:00:00');
        expect(formatDuration(3_661_000)).toBe('1:01:01');
    });

    it('空值、负数和非法数字按 0 处理', () => {
        expect(formatDuration(null)).toBe('00:00');
        expect(formatDuration(undefined)).toBe('00:00');
        expect(formatDuration(-500)).toBe('00:00');
        expect(formatDuration(Number.NaN)).toBe('00:00');
    });
});
