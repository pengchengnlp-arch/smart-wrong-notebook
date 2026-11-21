import { apiClient } from "@/lib/api-client";

/** 题目序号在多个错题本中重复时的候选项 */
export interface LocateCandidate {
    id: string;
    shortId?: string | null;
    seqNo?: number | null;
    notebookName?: string | null;
}

export type LocateResult =
    | { kind: "found"; id: string }
    | { kind: "ambiguous"; candidates: LocateCandidate[] };

interface LocateResponse extends LocateCandidate {
    ambiguous?: boolean;
    candidates?: LocateCandidate[];
}

/**
 * 按 6 位 ID 或题目序号查找当前用户的题目。
 * 题目序号按错题本单独编号，多个错题本都有该序号时返回候选列表；找不到时返回 null。
 */
export async function locateByShortId(shortId: string): Promise<LocateResult | null> {
    try {
        const result = await apiClient.get<LocateResponse>(`/api/error-items/short/${encodeURIComponent(shortId)}`);
        if (result.ambiguous && result.candidates?.length) {
            return { kind: "ambiguous", candidates: result.candidates };
        }
        return result.id ? { kind: "found", id: result.id } : null;
    } catch {
        return null;
    }
}
