import { describe, expect, it } from 'vitest';
import {
    isMistakeReasonKey,
    joinMistakeReasons,
    normalizeMistakeReasonKeys,
    parseMistakeReasonKeys,
    parseMistakeReasonText,
    serializeMistakeReasonKeys,
} from '@/lib/practice/mistake-reasons';

describe('mistake reason helpers', () => {
    it('join 固定原因与其他文本', () => {
        expect(joinMistakeReasons(['concept', 'calculation'], '')).toBe('概念模糊、运算错误');
        expect(joinMistakeReasons(['concept', 'other'], '看错单位')).toBe('概念模糊、其他：看错单位');
    });

    it('结构化 keys 去重、过滤未知值', () => {
        expect(normalizeMistakeReasonKeys(['concept', 'concept', 'unknown', 'other'])).toEqual(['concept', 'other']);
        expect(isMistakeReasonKey('misread')).toBe(true);
        expect(isMistakeReasonKey('unknown')).toBe(false);
    });

    it('序列化空数组为 null，并能往返解析', () => {
        expect(serializeMistakeReasonKeys([])).toBeNull();
        expect(serializeMistakeReasonKeys(['concept', 'other'])).toBe('["concept","other"]');
        expect(parseMistakeReasonKeys('["concept","other"]')).toEqual(['concept', 'other']);
        expect(parseMistakeReasonKeys('not-json')).toEqual([]);
    });

    it('从历史中文文本反推 keys', () => {
        expect(parseMistakeReasonText('概念模糊、审题错误')).toEqual(['concept', 'misread']);
        expect(parseMistakeReasonText('其他：单位看错')).toEqual(['other']);
        expect(parseMistakeReasonText('一段无法识别的旧分析')).toEqual([]);
        expect(parseMistakeReasonText(null)).toEqual([]);
    });
});
