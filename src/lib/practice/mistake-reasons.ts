/**
 * 错因选择：固定原因多选 + 「其他原因」自由文本。
 * 前后端共用（合成文本写入 PracticeRecord.mistakeAnalysis，结构化键写入 mistakeReasonKeys），
 * 不要引入服务端模块。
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

const LABEL_TO_KEY = new Map<string, MistakeReasonKey>(
    (Object.entries(MISTAKE_REASON_LABELS_ZH) as [MistakeReasonKey, string][]).map(([key, label]) => [label, key]),
);

export function isMistakeReasonKey(value: unknown): value is MistakeReasonKey {
    return typeof value === "string" && (MISTAKE_REASON_KEYS as readonly string[]).includes(value);
}

/** 去重并过滤未知 key，保持用户选择顺序 */
export function normalizeMistakeReasonKeys(keys: readonly string[] | null | undefined): MistakeReasonKey[] {
    if (!keys) return [];
    const seen = new Set<MistakeReasonKey>();
    for (const key of keys) {
        if (isMistakeReasonKey(key)) seen.add(key);
    }
    return [...seen];
}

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

/** 把结构化 keys 序列化为 JSON；空数组返回 null，避免数据库里出现 "[]" */
export function serializeMistakeReasonKeys(keys: readonly string[] | null | undefined): string | null {
    const normalized = normalizeMistakeReasonKeys(keys);
    return normalized.length > 0 ? JSON.stringify(normalized) : null;
}

/** 解析数据库中的 JSON 数组；格式不合法时返回空数组 */
export function parseMistakeReasonKeys(raw: string | null | undefined): MistakeReasonKey[] {
    if (!raw) return [];
    try {
        const parsed: unknown = JSON.parse(raw);
        return Array.isArray(parsed) ? normalizeMistakeReasonKeys(parsed.filter((value): value is string => typeof value === "string")) : [];
    } catch {
        return [];
    }
}

/**
 * 从历史中文文本反推结构化 key，用于迁移与旧客户端兼容。
 * 只识别固定标签和「其他：xxx」；无法识别的文本忽略，不参与错因统计。
 */
export function parseMistakeReasonText(text: string | null | undefined): MistakeReasonKey[] {
    if (!text) return [];
    const found = new Set<MistakeReasonKey>();
    // 按分隔符拆段后整段匹配，避免旧 AI 分析文本里偶然出现“审题错误”等词被误统计
    for (const raw of text.split(/[、；;，,]/)) {
        const segment = raw.trim();
        if (!segment) continue;
        if (/^其他\s*[：:]/.test(segment)) {
            found.add("other");
            continue;
        }
        for (const [label, key] of LABEL_TO_KEY) {
            if (segment === label || segment.startsWith(`${label}：`) || segment.startsWith(`${label}:`)) {
                found.add(key);
                break;
            }
        }
    }
    return [...found];
}
