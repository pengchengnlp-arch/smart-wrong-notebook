/**
 * 解析文本中的「自查清单」拆分：AI 在解析末尾生成以 □ 开头的清单行
 * （有时带 Markdown 列表符号，如「- □ …」），渲染时剥离出来交给复选框组件，
 * 勾选状态按行文本保存。前后端共用（不依赖 React），可独立测试。
 */

export interface SelfCheckSplit {
    /** 剥离清单后的解析正文（保留原换行） */
    body: string;
    /** 清单条目文本（含行内公式，trim 后） */
    lines: string[];
}

const CHECK_LINE = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?[□▢☐]\s+(.+)$/;

/**
 * 拆分解析文本：从第一行方框开头的清单开始截断；
 * 若清单前的最后一行是「自查清单」标题（如 **⑥ 自查清单**），一并从正文移除。
 */
export function splitSelfCheck(content: string | null | undefined): SelfCheckSplit {
    if (!content) return { body: content ?? "", lines: [] };
    const lines = content.split("\n");
    const start = lines.findIndex((line) => CHECK_LINE.test(line));
    if (start < 0) return { body: content, lines: [] };

    // 清单前的标题行（如 **⑥ 自查清单**）与标题后的空行一并从正文移除
    let bodyEnd = start;
    while (bodyEnd > 0 && lines[bodyEnd - 1].trim() === "") bodyEnd -= 1;
    if (bodyEnd > 0 && /自查清单/.test(lines[bodyEnd - 1])) bodyEnd -= 1;

    const items = lines
        .slice(start)
        .map((line) => CHECK_LINE.exec(line)?.[1]?.trim() ?? "")
        .filter((line) => line.length > 0);

    return { body: lines.slice(0, bodyEnd).join("\n").trimEnd(), lines: items };
}

/** 解析保存的勾选状态 JSON；非法时返回空对象 */
export function parseSelfCheck(raw: string | null | undefined): Record<string, boolean> {
    if (!raw) return {};
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
        const result: Record<string, boolean> = {};
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof value === "boolean") result[key] = value;
        }
        return result;
    } catch {
        return {};
    }
}
