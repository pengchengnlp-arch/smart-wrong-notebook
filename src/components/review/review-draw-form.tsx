"use client";

import { useEffect, useState } from "react";
import { Loader2, Star, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QuestionTypeFilter } from "@/components/error-list/question-type-filter";
import { TagInput } from "@/components/tag-input";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import { usePaperGroups } from "@/lib/hooks/use-paper-groups";
import { useStoredValue } from "@/lib/hooks/use-stored-choice";
import {
    REVIEW_FORM_PREFERENCES_STORAGE_KEY,
    parseReviewFormPreferences,
    serializeReviewFormPreferences,
} from "@/lib/review/review-form-preferences";
import {
    clampReviewCount,
    MAX_REVIEW_QUESTIONS,
    REVIEW_DIFFICULTIES,
    REVIEW_LAST_RESULTS,
    REVIEW_REVIEWED_FILTERS,
    REVIEW_SCOPES,
} from "@/lib/review/review-draw";
import type { ReviewDifficulty } from "@/lib/review/review-draw";
import type { ReviewFormPreferences } from "@/lib/review/review-form-preferences";
import { NO_QUESTION_TYPE } from "@/lib/question/question-type";
import type { Notebook, ReviewDrawResponse, ReviewQuestionItem } from "@/types/api";


interface ReviewDrawFormProps {
    /** 关闭外层抽屉 */
    onClose?: () => void;
    /** 抽到的题目，交给复习会话逐题作答 */
    onDrawn: (items: ReviewQuestionItem[]) => void;
}

/** 复习抽题：按错题本、序号、知识点、卷别、题型、范围、已复习、题数、难度与上次作答结果抽题 */
export function ReviewDrawForm({ onClose, onDrawn }: ReviewDrawFormProps) {
    const { t } = useLanguage();
    const [notebooks, setNotebooks] = useState<Notebook[]>([]);
    const [subjectIds, setSubjectIds] = useState<string[]>([]);
    const [seqNoQuery, setSeqNoQuery] = useState("");
    const [tagNames, setTagNames] = useState<string[]>([]);
    const [paperLevelIds, setPaperLevelIds] = useState<string[]>([]);
    const [questionTypes, setQuestionTypes] = useState<string[]>([]);
    const [preferences, savePreferences] = useStoredValue(
        REVIEW_FORM_PREFERENCES_STORAGE_KEY,
        parseReviewFormPreferences,
        serializeReviewFormPreferences,
    );
    const { scope, reviewed, count, difficulties, lastResult } = preferences;
    const updatePreferences = (patch: Partial<ReviewFormPreferences>) => {
        savePreferences({ ...preferences, ...patch });
    };
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { groups: paperGroups, loading: groupsLoading } = usePaperGroups();

    useEffect(() => {
        apiClient.get<Notebook[]>("/api/notebooks")
            .then((data) => {
                setNotebooks(data);
                if (data.length === 1) setSubjectIds([data[0].id]);
            })
            .catch(() => setNotebooks([]));
    }, []);

    const toggleNotebook = (id: string) => {
        setSubjectIds((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));
    };

    const togglePaperGroup = (id: string) => {
        setPaperLevelIds((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));
    };

    const toggleDifficulty = (value: ReviewDifficulty) => {
        updatePreferences({
            difficulties: difficulties.includes(value)
                ? difficulties.filter((item) => item !== value)
                : [...difficulties, value],
        });
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (subjectIds.length === 0) {
            setError(t.exam.noNotebook);
            return;
        }
        setSubmitting(true);
        setError(null);
        try {
            const response = await apiClient.post<ReviewDrawResponse>("/api/review/draw", {
                subjectIds,
                tagNames,
                seqNoQuery: seqNoQuery.trim() || undefined,
                paperLevelIds: paperLevelIds.length > 0 ? paperLevelIds : undefined,
                questionTypes: questionTypes.length > 0
                    ? questionTypes.map((value) => (value === NO_QUESTION_TYPE ? "none" : value))
                    : undefined,
                scope,
                reviewed,
                difficulties: difficulties.length > 0 ? difficulties : undefined,
                lastResult,
                count,
            });
            if (response.items.length < count) {
                toast.info(t.review.drawFewer.replace("{count}", String(response.items.length)));
            }
            onClose?.();
            onDrawn(response.items);
        } catch (err) {
            const message = (err as { data?: { message?: string } })?.data?.message;
            setError(message === "NO_SOURCE_ITEMS" ? t.review.drawNoSource : t.review.drawFailed);
            setSubmitting(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <Label>{t.exam.notebooks}</Label>
                    {notebooks.length > 1 && (
                        <button
                            type="button"
                            className="text-xs text-primary hover:underline"
                            onClick={() => setSubjectIds(subjectIds.length === notebooks.length ? [] : notebooks.map((n) => n.id))}
                        >
                            {t.exam.selectAll}
                        </button>
                    )}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {notebooks.map((notebook) => (
                        <label key={notebook.id} className="flex cursor-pointer items-center gap-2 rounded-md border p-2 text-sm hover:bg-muted/50">
                            <Checkbox checked={subjectIds.includes(notebook.id)} onCheckedChange={() => toggleNotebook(notebook.id)} />
                            <span className="truncate">{notebook.name}</span>
                            <span className="ml-auto text-xs text-muted-foreground">{notebook._count?.errorItems ?? ""}</span>
                        </label>
                    ))}
                </div>
            </div>

            <div className="space-y-2">
                <Label htmlFor="review-seq-no">{t.review.drawSeqNo}</Label>
                <Input
                    id="review-seq-no"
                    value={seqNoQuery}
                    onChange={(event) => setSeqNoQuery(event.target.value)}
                    placeholder={t.review.drawSeqNoPlaceholder}
                />
                <p className="text-xs text-muted-foreground">{t.review.drawSeqNoHint}</p>
            </div>

            <div className="space-y-2">
                <Label>{t.exam.tags}</Label>
                <TagInput value={tagNames} onChange={setTagNames} placeholder={t.exam.tagsPlaceholder} />
            </div>

            {!groupsLoading && paperGroups.filter((g) => g.isActive).length > 0 && (
                <div className="space-y-2">
                    <Label>{t.filter.paperLevel}</Label>
                    <div className="flex flex-wrap gap-2">
                        {paperGroups.filter((g) => g.isActive).map((group) => (
                            <button
                                key={group.id}
                                type="button"
                                onClick={() => togglePaperGroup(group.id)}
                                className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                                    paperLevelIds.includes(group.id)
                                        ? "border-primary bg-primary text-primary-foreground"
                                        : "border-input bg-background hover:bg-muted"
                                }`}
                            >
                                {group.name}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div className="space-y-2">
                <Label>{t.questionType.label}</Label>
                <QuestionTypeFilter value={questionTypes} onChange={setQuestionTypes} />
                <p className="text-xs text-muted-foreground">{t.exam.questionTypesHint}</p>
            </div>

            <div className="space-y-2">
                <Label>{t.exam.scope}</Label>
                <div className="grid grid-cols-3 gap-1 rounded-md bg-muted p-1 sm:max-w-sm">
                    {REVIEW_SCOPES.map((value) => (
                        <button
                            key={value}
                            type="button"
                            onClick={() => updatePreferences({ scope: value })}
                            className={`rounded px-2 py-1.5 text-sm transition-colors ${scope === value ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}
                        >
                            {t.exam.scopes[value]}
                        </button>
                    ))}
                </div>
            </div>

            <div className="space-y-2">
                <Label>{t.review.drawReviewed}</Label>
                <div className="grid grid-cols-3 gap-1 rounded-md bg-muted p-1 sm:max-w-sm">
                    {REVIEW_REVIEWED_FILTERS.map((value) => (
                        <button
                            key={value}
                            type="button"
                            onClick={() => updatePreferences({ reviewed: value })}
                            className={`rounded px-2 py-1.5 text-sm transition-colors ${reviewed === value ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}
                        >
                            {t.review.drawReviewedOptions[value]}
                        </button>
                    ))}
                </div>
                <p className="text-xs text-muted-foreground">{t.review.drawReviewedHint}</p>
            </div>

            <div className="space-y-2">
                <Label htmlFor="review-count">{t.exam.count}</Label>
                <Input
                    id="review-count"
                    type="number"
                    min={1}
                    max={MAX_REVIEW_QUESTIONS}
                    value={count}
                    onChange={(event) => updatePreferences({ count: clampReviewCount(parseInt(event.target.value, 10) || 1) })}
                />
            </div>

            <div className="space-y-2">
                <Label>{t.difficulty.label}</Label>
                <div className="flex flex-wrap gap-2">
                    {REVIEW_DIFFICULTIES.filter((value) => value !== "none").map((value) => (
                        <button
                            key={value}
                            type="button"
                            onClick={() => toggleDifficulty(value)}
                            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors ${
                                difficulties.includes(value)
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : "border-input bg-background hover:bg-muted"
                            }`}
                        >
                            <Star className={`h-3.5 w-3.5 ${difficulties.includes(value) ? "fill-current" : ""}`} />
                            {t.difficulty.starsLabel.replace("{n}", value)}
                        </button>
                    ))}
                    <button
                        type="button"
                        onClick={() => toggleDifficulty("none")}
                        className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                            difficulties.includes("none")
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-input bg-background hover:bg-muted"
                        }`}
                    >
                        {t.difficulty.unrated}
                    </button>
                </div>
                <p className="text-xs text-muted-foreground">{t.review.drawDifficultyHint}</p>
            </div>

            <div className="space-y-2">
                <Label>{t.exam.lastResult}</Label>
                <div className="grid grid-cols-3 gap-1 rounded-md bg-muted p-1 sm:max-w-sm">
                    {REVIEW_LAST_RESULTS.map((value) => (
                        <button
                            key={value}
                            type="button"
                            onClick={() => updatePreferences({ lastResult: value })}
                            className={`rounded px-2 py-1.5 text-sm transition-colors ${lastResult === value ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}
                        >
                            {t.exam.lastResults[value]}
                        </button>
                    ))}
                </div>
                <p className="text-xs text-muted-foreground">{t.exam.lastResultHint}</p>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wand2 className="mr-2 h-4 w-4" />}
                {submitting ? t.review.drawDrawing : t.review.drawStart}
            </Button>
        </form>
    );
}
