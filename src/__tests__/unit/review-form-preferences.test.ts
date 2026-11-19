/**
 * 复习抽题表单偏好的本机保存与解析。
 */
import { describe, it, expect } from 'vitest';
import {
    DEFAULT_REVIEW_FORM_PREFERENCES,
    REVIEW_FORM_PREFERENCES_STORAGE_KEY,
    parseReviewFormPreferences,
    serializeReviewFormPreferences,
} from '@/lib/review/review-form-preferences';

describe('复习抽题偏好', () => {
    it('没有保存值时使用默认值', () => {
        expect(parseReviewFormPreferences(null)).toEqual(DEFAULT_REVIEW_FORM_PREFERENCES);
    });

    it('存储键与其他表单区分', () => {
        expect(REVIEW_FORM_PREFERENCES_STORAGE_KEY).toBe('review-form-preferences');
    });

    it('非法 JSON 与非法字段回退默认值', () => {
        expect(parseReviewFormPreferences('{')).toEqual(DEFAULT_REVIEW_FORM_PREFERENCES);
        const parsed = parseReviewFormPreferences(JSON.stringify({
            scope: 'bad',
            reviewed: 'bad',
            count: '8',
            difficulties: 'bad',
            lastResult: 'bad',
        }));
        expect(parsed).toEqual(DEFAULT_REVIEW_FORM_PREFERENCES);
    });

    it('解析合法字段并去重、过滤非法难度', () => {
        const parsed = parseReviewFormPreferences(JSON.stringify({
            scope: 'mastered',
            reviewed: 'yes',
            count: 999,
            difficulties: ['3', 'none', '3', '9'],
            lastResult: 'wrong',
        }));
        expect(parsed).toEqual({
            scope: 'mastered',
            reviewed: 'yes',
            count: 50,
            difficulties: ['3', 'none'],
            lastResult: 'wrong',
        });
    });

    it('序列化后可完整还原', () => {
        const value = {
            scope: 'all' as const,
            reviewed: 'no' as const,
            count: 7,
            difficulties: ['1', '5'] as const,
            lastResult: 'correct' as const,
        };
        expect(parseReviewFormPreferences(serializeReviewFormPreferences({ ...value, difficulties: [...value.difficulties] }))).toEqual(value);
    });
});
