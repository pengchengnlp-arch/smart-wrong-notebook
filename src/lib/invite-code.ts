/**
 * 注册邀请码的生成与规范化：纯函数，服务端校验与客户端展示共用。
 * 邀请码不区分大小写，存储和比较前统一为大写字母数字（去掉空格、连字符等分隔符）。
 */

/** 邀请码字符集：去掉容易与数字或字母混淆的 I、O、0、1 */
const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 默认生成的邀请码长度（10 位约 50 bit 随机量） */
export const INVITE_CODE_LENGTH = 10;

/** 允许的邀请码总长度范围（规范化后） */
export const INVITE_CODE_MIN_LENGTH = 6;
export const INVITE_CODE_MAX_LENGTH = 32;

/** 管理员可选的邀请码有效期（天）；0 表示不过期 */
export const INVITE_CODE_EXPIRY_DAYS = [0, 1, 7, 30, 90] as const;

/** 规范化用户输入：全角转半角、去分隔符、转大写 */
export function normalizeInviteCode(input: string): string {
    return input.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** 规范化后的格式是否合法（只允许字符集中的字符，长度在范围内） */
export function isValidInviteCodeFormat(code: string): boolean {
    if (code.length < INVITE_CODE_MIN_LENGTH || code.length > INVITE_CODE_MAX_LENGTH) return false;
    return [...code].every((char) => INVITE_CODE_ALPHABET.includes(char));
}

/** 展示用格式：每 4 位用连字符分组，便于抄写和朗读 */
export function formatInviteCode(code: string): string {
    return normalizeInviteCode(code).replace(/(.{4})(?=.)/g, '$1-');
}

/** 生成一个随机邀请码（未格式化）；使用 Web Crypto，浏览器与服务端都可调用 */
export function generateInviteCode(length: number = INVITE_CODE_LENGTH): string {
    const alphabetSize = INVITE_CODE_ALPHABET.length;
    // 拒绝采样阈值：高于此值的字节会引入取模偏差，直接丢弃
    const maxUsableByte = 256 - (256 % alphabetSize);
    const result: string[] = [];
    const buffer = new Uint8Array(Math.max(length, 16));

    while (result.length < length) {
        globalThis.crypto.getRandomValues(buffer);
        for (const byte of buffer) {
            if (byte >= maxUsableByte) continue;
            result.push(INVITE_CODE_ALPHABET[byte % alphabetSize]);
            if (result.length === length) break;
        }
    }
    return result.join('');
}
