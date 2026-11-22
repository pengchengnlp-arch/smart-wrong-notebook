/**
 * 错因选择：固定原因多选 + 「其他原因」自由文本。
 * 前后端共用（合成文本写入 PracticeRecord.mistakeAnalysis），不要引入服务端模块。
 */

export const MISTAKE_REASON_KEYS = ["concept", "misread", "approach", "calculation", "careless", "other"] as const;
export type MistakeReasonKey = (typeof MISTAKE_REASON_KEYS)[number];

export const DEFAULT_MISTAKE_REASON_KEYS: readonly MistakeReasonKey[] = ["concept", "misread", "approach", "calculation", "careless"];

/** 固定原因之间用「、」连接，其他原因文本用「；」附后 */
export const MISTAKE_REASON_SEPARATOR = "、";

/** 错因显示名（与 i18n mistakeReason.options 一致；写入记录时用中文名，历史数据也是中文文本） */
export const MISTAKE_REASON_LABELS_ZH: Record<MistakeReasonKey, string> = {
    concept: "概念模糊",
    misread: "审题错误",
    approach: "思路错误",
    calculation: "运算错误",
    careless: "粗心大意",
    other: "其他原因",
};

/**
 * 把选择的固定原因与「其他原因」文本合成为保存到 mistakeAnalysis 的文本。
 * 未选任何原因时返回空字符串。
 */
export function joinMistakeReasons(keys: readonly string[], otherText: string): string {
    const parts = keys
        .filter((key) => key !== "other" && key.trim() !== "")
        .map((key) => MISTAKE_REASON_LABELS_ZH[key as MistakeReasonKey] ?? key);
    const other = otherText.trim();
    if (other) parts.push(`其他：${other}`);
    return parts.join(MISTAKE_REASON_SEPARATOR);
}

/** 保存时校验：必须至少选一个原因；选了「其他」时必须填写文字 */
export function isMistakeReasonsValid(keys: readonly string[], otherText: string): boolean {
    if (keys.length === 0) return false;
    if (keys.includes("other") && !otherText.trim()) return false;
    return true;
}
