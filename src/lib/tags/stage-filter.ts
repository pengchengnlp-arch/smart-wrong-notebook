/** 学段与年级根节点名称的对应关系（标签树按年级名归入各学段） */
export const STAGE_GRADE_KEYWORDS: Record<string, readonly string[]> = {
    primary: ["一年级", "二年级", "三年级", "四年级", "五年级", "六年级"],
    junior_high: ["七年级", "八年级", "九年级"],
    senior_high: ["高一", "高二", "高三"],
};

/** 年级根节点名称（用于区分“年级”与真正的知识点） */
export function isGradeRootName(name: string): boolean {
    return Object.values(STAGE_GRADE_KEYWORDS).some((keywords) => keywords.some((keyword) => name.includes(keyword)));
}

/** 年级根节点是否属于指定学段；未知学段（如大学）不限制 */
export function gradeRootMatchesStage(name: string, stage?: string | null): boolean {
    const keywords = stage ? STAGE_GRADE_KEYWORDS[stage] : undefined;
    if (!keywords) return true;
    return keywords.some((keyword) => name.includes(keyword));
}
