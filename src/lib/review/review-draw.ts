/**
 * 复习抽题的选项、序号解析与偏好默认值（前端表单与后端接口共用，不要引入服务端模块）。
 */

import { isShortId } from "@/lib/short-id/short-id-format";
import { parseSeqNoQuery } from "@/lib/seq-no/seq-no-format";

/** 抽题范围与组卷一致：未掌握 / 已掌握 / 全部 */
export const REVIEW_SCOPES = ["unmastered", "mastered", "all"] as const;
export type ReviewScope = (typeof REVIEW_SCOPES)[number];

/** 是否已复习：不限 / 是（有过作答记录）/ 否（从未作答） */
export const REVIEW_REVIEWED_FILTERS = ["all", "yes", "no"] as const;
export type ReviewReviewedFilter = (typeof REVIEW_REVIEWED_FILTERS)[number];

/** 上次作答结果与组卷一致：不限 / 上次答对 / 上次答错 */
export const REVIEW_LAST_RESULTS = ["any", "correct", "wrong"] as const;
export type ReviewLastResult = (typeof REVIEW_LAST_RESULTS)[number];

/** 难度筛选取值：1~5 星与「未评定」（difficultyStars 为空） */
export const REVIEW_DIFFICULTIES = ["1", "2", "3", "4", "5", "none"] as const;
export type ReviewDifficulty = (typeof REVIEW_DIFFICULTIES)[number];

export const MAX_REVIEW_QUESTIONS = 50;
export const DEFAULT_REVIEW_QUESTIONS = 10;

/** 序号区间一次最多展开的条数，避免输入超大区间拖慢查询 */
export const MAX_REVIEW_SEQ_NOS = 500;
/** 一次最多匹配的短 ID 数量 */
export const MAX_REVIEW_SHORT_IDS = 50;

export interface ReviewSeqNoQuery {
    /** 流水号（seqNo），如 #1000 */
    seqNos: number[];
    /** 6 位短 ID */
    shortIds: string[];
}

const TOKEN_SEPARATOR = /[\s,，、;；]+/;
const RANGE_PATTERN = /^([#＃]?\s*\d{1,9})\s*[-~～—–]\s*([#＃]?\s*\d{1,9})$/;

/**
 * 解析「题目序号」输入：支持单个流水号（可带 #）、闭区间（如 1000-1010）和 6 位短 ID，
 * 用逗号、顿号、分号或空格分隔；无法识别的片段忽略。
 */
export function parseReviewSeqNoInput(raw: string | null | undefined): ReviewSeqNoQuery {
    const seqNos: number[] = [];
    const shortIds: string[] = [];
    if (typeof raw !== "string" || !raw.trim()) return { seqNos, shortIds };

    const addSeqNo = (value: number | null) => {
        if (value !== null && seqNos.length < MAX_REVIEW_SEQ_NOS && !seqNos.includes(value)) {
            seqNos.push(value);
        }
    };
    const addShortId = (value: string) => {
        if (shortIds.length < MAX_REVIEW_SHORT_IDS && !shortIds.includes(value)) {
            shortIds.push(value);
        }
    };

    for (const token of raw.trim().split(TOKEN_SEPARATOR)) {
        if (!token) continue;
        // 纯数字的 6 位输入既可能是流水号也可能是短 ID，两者都加入匹配
        if (isShortId(token)) addShortId(token);
        const range = RANGE_PATTERN.exec(token);
        if (range) {
            const start = parseSeqNoQuery(range[1]);
            const end = parseSeqNoQuery(range[2]);
            if (start !== null && end !== null) {
                const from = Math.min(start, end);
                const to = Math.max(start, end);
                const limit = Math.min(to, from + MAX_REVIEW_SEQ_NOS - seqNos.length - 1);
                for (let value = from; value <= limit && seqNos.length < MAX_REVIEW_SEQ_NOS; value += 1) {
                    addSeqNo(value);
                }
                continue;
            }
        }
        addSeqNo(parseSeqNoQuery(token));
    }
    return { seqNos, shortIds };
}

/** 题数限制在 1–50 的整数 */
export function clampReviewCount(value: number): number {
    return Math.min(MAX_REVIEW_QUESTIONS, Math.max(1, Math.round(value)));
}

/** 序号框里是否已包含某个序号（区间会展开判断） */
export function isReviewSeqNoSelected(raw: string | null | undefined, seqNo: number): boolean {
    return parseReviewSeqNoInput(raw).seqNos.includes(seqNo);
}

/** 把序号追加到输入框；已包含时不重复添加 */
export function addReviewSeqNo(raw: string | null | undefined, seqNo: number): string {
    const current = raw ?? "";
    if (isReviewSeqNoSelected(current, seqNo)) return current;
    const trimmed = current.trim();
    return trimmed ? `${trimmed}, ${seqNo}` : String(seqNo);
}

/** 从输入框移除单独列出的序号；区间写法不拆分 */
export function removeReviewSeqNo(raw: string | null | undefined, seqNo: number): string {
    if (!raw) return "";
    const tokens = raw.trim().split(TOKEN_SEPARATOR).filter(Boolean);
    const kept = tokens.filter((token) => RANGE_PATTERN.test(token) || parseSeqNoQuery(token) !== seqNo);
    return kept.join(", ");
}
