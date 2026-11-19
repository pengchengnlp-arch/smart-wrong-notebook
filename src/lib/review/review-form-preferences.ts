import {
    clampReviewCount,
    DEFAULT_REVIEW_QUESTIONS,
    REVIEW_DIFFICULTIES,
    REVIEW_LAST_RESULTS,
    REVIEW_REVIEWED_FILTERS,
    REVIEW_SCOPES,
} from "@/lib/review/review-draw";
import type { ReviewDifficulty, ReviewLastResult, ReviewReviewedFilter, ReviewScope } from "@/lib/review/review-draw";

/** 复习抽题表单在本机浏览器中记住的偏好；错题本、序号、知识点等每次不同的条件不保存 */
export const REVIEW_FORM_PREFERENCES_STORAGE_KEY = "review-form-preferences";

export interface ReviewFormPreferences {
    scope: ReviewScope;
    reviewed: ReviewReviewedFilter;
    count: number;
    difficulties: ReviewDifficulty[];
    lastResult: ReviewLastResult;
}

export const DEFAULT_REVIEW_FORM_PREFERENCES: ReviewFormPreferences = {
    scope: "unmastered",
    reviewed: "all",
    count: DEFAULT_REVIEW_QUESTIONS,
    difficulties: [],
    lastResult: "any",
};

function pick<T extends string>(options: readonly T[], value: unknown, fallback: T): T {
    return typeof value === "string" && (options as readonly string[]).includes(value) ? value as T : fallback;
}

/** 解析本机保存的复习抽题偏好；字段缺失或不合法时逐项回退默认值 */
export function parseReviewFormPreferences(raw: string | null): ReviewFormPreferences {
    const defaults = DEFAULT_REVIEW_FORM_PREFERENCES;
    if (!raw) return { ...defaults, difficulties: [] };
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return { ...defaults, difficulties: [] };
    }
    if (!parsed || typeof parsed !== "object") return { ...defaults, difficulties: [] };
    const stored = parsed as Record<string, unknown>;
    const difficulties = Array.isArray(stored.difficulties)
        ? [...new Set(stored.difficulties)].filter(
            (value): value is ReviewDifficulty => (REVIEW_DIFFICULTIES as readonly string[]).includes(value as string),
        )
        : [];
    return {
        scope: pick(REVIEW_SCOPES, stored.scope, defaults.scope),
        reviewed: pick(REVIEW_REVIEWED_FILTERS, stored.reviewed, defaults.reviewed),
        count: typeof stored.count === "number" && Number.isFinite(stored.count) ? clampReviewCount(stored.count) : defaults.count,
        difficulties,
        lastResult: pick(REVIEW_LAST_RESULTS, stored.lastResult, defaults.lastResult),
    };
}

export function serializeReviewFormPreferences(preferences: ReviewFormPreferences): string {
    return JSON.stringify(preferences);
}
