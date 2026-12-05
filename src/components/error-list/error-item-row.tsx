"use client";

import { useState } from "react";
import Link from "next/link";
import { Flag } from "lucide-react";
import { DifficultyStars } from "@/components/difficulty-stars";
import { MASTERY_STATUS_BORDER, MasteryStatusBadge } from "@/components/mastery-status-badge";
import { QuestionSummary } from "@/components/error-list/question-summary";
import { useLanguage } from "@/contexts/LanguageContext";
import { useQuestionNo } from "@/contexts/QuestionNumberingContext";
import { useTimeZone } from "@/contexts/TimeZoneContext";
import { apiClient } from "@/lib/api-client";
import { formatDateTime } from "@/lib/date-time";
import { toast } from "@/lib/feedback";
import { cn } from "@/lib/utils";
import type { MasteryStatus } from "@/lib/mastery-status";
import type { ErrorItemSummary } from "@/types/api";

interface ErrorListItemRowProps {
    item: ErrorItemSummary;
    /** 当前列表页码，详情返回时带回 */
    page?: number;
    selectMode?: boolean;
    selected?: boolean;
    onToggleSelect?: () => void;
    onOpenDetail?: (itemId: string) => void;
    readOnly?: boolean;
}

/** 错题本列表视图的一行：红旗、编号、题干摘要、状态、星级与日期一行排开 */
export function ErrorListItemRow({ item, page, selectMode = false, selected = false, onToggleSelect, onOpenDetail, readOnly = false }: ErrorListItemRowProps) {
    const { t } = useLanguage();
    const questionNo = useQuestionNo()(item);
    const { timeZone } = useTimeZone();
    const [status, setStatus] = useState<MasteryStatus>(item.masteryStatus ?? "new");
    const [flagSaving, setFlagSaving] = useState(false);
    const mastered = status === "mastered";

    const toggleMastery = async () => {
        if (flagSaving) return;
        setFlagSaving(true);
        try {
            const response = await apiClient.post<{ masteryStatus: MasteryStatus }>(`/api/error-items/${item.id}/mastery`, { mastered: !mastered });
            setStatus(response.masteryStatus);
        } catch {
            toast.error(t.mastery.flagFailed);
        } finally {
            setFlagSaving(false);
        }
    };

    const detailHref = page ? `/error-items/${item.id}?page=${page}` : `/error-items/${item.id}`;

    return (
        <div className={`flex items-center gap-3 rounded-lg border px-3 py-2 transition-colors hover:bg-muted/50 ${MASTERY_STATUS_BORDER[status]} ${selected ? "ring-2 ring-primary" : ""}`}>
            {selectMode && (
                <button
                    type="button"
                    aria-label={t.questionSimilarity.selectQuestion.replace("{id}", questionNo || item.id)}
                    onClick={onToggleSelect}
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${selected ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background"}`}
                >
                    {selected && <span className="text-xs">✓</span>}
                </button>
            )}
            {!readOnly && <span
                role="button"
                tabIndex={0}
                aria-label={mastered ? t.mastery.flagUnmark : t.mastery.flagMark}
                title={mastered ? t.mastery.flagUnmark : t.mastery.flagMark}
                className={cn("-m-1 shrink-0 rounded p-1 hover:bg-muted", flagSaving && "opacity-50")}
                onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void toggleMastery();
                }}
                onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    event.stopPropagation();
                    void toggleMastery();
                }}
            >
                <Flag className={cn("h-4 w-4", mastered ? "fill-red-500 text-red-500" : "text-muted-foreground/50")} />
            </span>}
            <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">{questionNo}</span>
            <Link href={detailHref} className="min-w-0 flex-1" onClick={() => onOpenDetail?.(item.id)}>
                <QuestionSummary text={item.questionText} maxLength={120} className="truncate text-sm" />
            </Link>
            <MasteryStatusBadge status={status} className="hidden shrink-0 sm:inline-flex" />
            <DifficultyStars value={item.difficultyStars} showUnrated={false} className="hidden shrink-0 md:inline-flex" />
            <span className="hidden w-14 shrink-0 text-right text-xs text-muted-foreground md:inline">
                {formatDateTime(item.createdAt, "MM/dd", timeZone)}
            </span>
        </div>
    );
}
