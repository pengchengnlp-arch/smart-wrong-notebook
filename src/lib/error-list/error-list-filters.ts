import { isMasteryStatus } from "@/lib/mastery-status";
import type { MasteryStatus } from "@/lib/mastery-status";

/** 复习中的两个子档：按概率 50% 为界（>=50% 已做对，<50% 含 null 未做对） */
export const REVIEWING_INCORRECT_FILTER = "reviewing_incorrect" as const;
export const REVIEWING_CORRECT_FILTER = "reviewing_correct" as const;
/** 错题列表掌握状态筛选：基础三态 + 复习中的两个子档；旧 reviewing 保留以兼容历史链接 */
export type ErrorListMasteryFilter =
    | "all"
    | MasteryStatus
    | typeof REVIEWING_INCORRECT_FILTER
    | typeof REVIEWING_CORRECT_FILTER;

export function isErrorListMasteryFilter(value: unknown): value is ErrorListMasteryFilter {
    return value === "all"
        || isMasteryStatus(value)
        || value === REVIEWING_INCORRECT_FILTER
        || value === REVIEWING_CORRECT_FILTER;
}
import { isQuestionTypeKey } from "@/lib/question/question-type";

export type PaperLevelFilter = string;
export type TimeFilter = "all" | "week" | "month";
/** 筛选「未设置题型」的占位值 */
export const QUESTION_TYPE_NONE = "none";
/** 错题列表可筛选的题型取值：内置 key、自定义 custom_N 或 none（未设置） */
export type QuestionTypeFilterValue = string;

/** 错题列表的筛选条件，列表请求和导出打印共用 */
export interface ErrorListFilters {
    subjectId?: string;
    search: string;
    mastery: ErrorListMasteryFilter;
    timeRange: TimeFilter;
    tag: string | null;
    gradeSemester: string;
    chapter: string;
    paperLevel: PaperLevelFilter;
    /** 题型多选，空数组表示不限；含 "none" 时包含未设置题型的题 */
    questionTypes: QuestionTypeFilterValue[];
}

/** 转成 /api/error-items/list 与打印预览使用的查询参数，未筛选的条件不出现 */
export function buildErrorListParams(filters: ErrorListFilters): URLSearchParams {
    const params = new URLSearchParams();
    if (filters.subjectId) params.append("subjectId", filters.subjectId);
    if (filters.search) params.append("query", filters.search);
    if (filters.mastery !== "all") params.append("mastery", filters.mastery);
    if (filters.timeRange !== "all") params.append("timeRange", filters.timeRange);
    if (filters.tag) params.append("tag", filters.tag);
    if (filters.gradeSemester) params.append("gradeSemester", filters.gradeSemester);
    if (filters.chapter) params.append("chapter", filters.chapter);
    if (filters.paperLevel !== "all") params.append("paperLevel", filters.paperLevel);
    if (filters.questionTypes.length > 0) params.append("questionTypes", filters.questionTypes.join(","));
    return params;
}

/** 从地址参数解析错题列表的初始筛选（仅首次进入时作为 useState 初始值，之后改筛选不回写 URL） */
export interface ErrorListSearchParamsFilters {
    mastery?: ErrorListMasteryFilter;
    tag?: string;
}

export function parseErrorListSearchParams(params: URLSearchParams): ErrorListSearchParamsFilters {
    const filters: ErrorListSearchParamsFilters = {};
    const mastery = params.get("mastery");
    if (mastery && mastery !== "all" && isErrorListMasteryFilter(mastery)) {
        filters.mastery = mastery;
    }
    const tag = params.get("tag");
    if (tag) {
        filters.tag = tag;
    }
    return filters;
}

/**
 * 解析题型筛选参数（逗号分隔），非法值忽略而不是报错。
 * "none" 表示未设置题型的题（questionType 为 null）。
 */
export function parseQuestionTypeFilter(raw: string | null): QuestionTypeFilterValue[] {
    if (!raw) return [];
    const values: QuestionTypeFilterValue[] = [];
    for (const part of raw.split(",")) {
        const value = part.trim();
        if (isQuestionTypeKey(value)) {
            if (!values.includes(value)) values.push(value);
        } else if (value === QUESTION_TYPE_NONE && !values.includes(QUESTION_TYPE_NONE)) {
            values.push(QUESTION_TYPE_NONE);
        }
    }
    return values;
}
