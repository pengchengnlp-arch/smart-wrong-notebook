import { describe, expect, it } from 'vitest';
import {
    formatInviteCode,
    generateInviteCode,
    INVITE_CODE_EXPIRY_DAYS,
    INVITE_CODE_LENGTH,
    isValidInviteCodeFormat,
    normalizeInviteCode,
} from '@/lib/invite-code';

describe('邀请码工具', () => {
    it('规范化输入：忽略大小写、空格、连字符和全角字符', () => {
        expect(normalizeInviteCode('abcd-efgh-jk')).toBe('ABCDEFGHJK');
        expect(normalizeInviteCode('  AB CD EF GH JK  ')).toBe('ABCDEFGHJK');
        expect(normalizeInviteCode('ＡＢＣＤ－ＥＦＧＨ')).toBe('ABCDEFGH');
        expect(normalizeInviteCode('ab.cd/ef')).toBe('ABCDEF');
    });

    it('生成 10 位邀请码，只包含不易混淆的字符', () => {
        const codes = new Set<string>();
        for (let i = 0; i < 200; i++) {
            const code = generateInviteCode();
            expect(code).toHaveLength(INVITE_CODE_LENGTH);
            expect(code).toMatch(/^[A-HJ-NP-Z2-9]+$/);
            expect(code).not.toMatch(/[IO01]/);
            expect(isValidInviteCodeFormat(code)).toBe(true);
            codes.add(code);
        }
        // 200 个随机码不应大量重复
        expect(codes.size).toBeGreaterThan(195);
    });

    it('支持自定义长度', () => {
        expect(generateInviteCode(6)).toHaveLength(6);
        expect(generateInviteCode(16)).toHaveLength(16);
    });

    it('展示时每 4 位加连字符', () => {
        expect(formatInviteCode('ABCDEFGHJK')).toBe('ABCD-EFGH-JK');
        expect(formatInviteCode('abcdefgh')).toBe('ABCD-EFGH');
        expect(formatInviteCode('abc')).toBe('ABC');
    });

    it('格式校验拒绝过短、过长和易混淆字符', () => {
        expect(isValidInviteCodeFormat('ABCDEF')).toBe(true);
        expect(isValidInviteCodeFormat('ABCDE')).toBe(false);
        expect(isValidInviteCodeFormat('A'.repeat(33))).toBe(false);
        expect(isValidInviteCodeFormat('ABCDE0')).toBe(false);
        expect(isValidInviteCodeFormat('ABCDEI')).toBe(false);
        expect(isValidInviteCodeFormat('ABCDE*')).toBe(false);
    });

    it('有效期选项固定为 0/1/7/30/90 天', () => {
        expect(INVITE_CODE_EXPIRY_DAYS).toEqual([0, 1, 7, 30, 90]);
    });
});
