"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LocateFixed, Notebook } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { locateByShortId } from "@/lib/short-id/short-id-client";
import type { LocateCandidate } from "@/lib/short-id/short-id-client";
import { isShortId } from "@/lib/short-id/short-id-format";
import { formatSeqNo, parseSeqNoQuery } from "@/lib/seq-no/seq-no-format";

/** 输入题目编号（6 位 ID 或题目序号 #00001）直接跳转到题目详情；序号在多本错题本重复时先让用户选 */
export function ShortIdLocator() {
    const { t } = useLanguage();
    const router = useRouter();
    const [value, setValue] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [candidates, setCandidates] = useState<LocateCandidate[]>([]);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const input = value.trim();
        const seqNo = parseSeqNoQuery(input);
        if (!isShortId(input) && seqNo === null) {
            setError(t.shortId.invalid);
            return;
        }
        setLoading(true);
        setError(null);
        setCandidates([]);
        // 序号去掉 # 后查询；服务端按序号在本用户范围内查找，多个错题本重复时返回候选
        const result = await locateByShortId(seqNo !== null ? String(seqNo) : input);
        setLoading(false);
        if (!result) {
            setError(t.shortId.notFound);
        } else if (result.kind === "found") {
            router.push(`/error-items/${result.id}`);
        } else {
            setCandidates(result.candidates);
        }
    };

    const candidateLabel = (candidate: LocateCandidate) => {
        const seq = formatSeqNo(candidate.seqNo);
        return [seq ? `#${seq}` : candidate.shortId, candidate.notebookName].filter(Boolean).join(" · ");
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-1">
            <div className="flex gap-2">
                <Input
                    value={value}
                    onChange={(e) => { setValue(e.target.value); setError(null); setCandidates([]); }}
                    placeholder={t.shortId.locatePlaceholder}
                    maxLength={12}
                    className="font-mono sm:max-w-xs"
                    aria-label={t.shortId.locateTitle}
                />
                <Button type="submit" variant="outline" disabled={loading || !value.trim()}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                    <span className="ml-2">{t.shortId.locate}</span>
                </Button>
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
            {candidates.length > 0 && (
                <div className="space-y-1 rounded-md border bg-card p-2">
                    <p className="text-xs text-muted-foreground">{t.shortId.ambiguous}</p>
                    <div className="flex flex-wrap gap-2">
                        {candidates.map((candidate) => (
                            <Button
                                key={candidate.id}
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => router.push(`/error-items/${candidate.id}`)}
                            >
                                <Notebook className="mr-1.5 h-3.5 w-3.5" />
                                {candidateLabel(candidate)}
                            </Button>
                        ))}
                    </div>
                </div>
            )}
        </form>
    );
}
