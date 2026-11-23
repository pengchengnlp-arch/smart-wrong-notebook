"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle, ChevronLeft, ChevronRight, Clock, Eye, FastForward, Loader2, XCircle } from "lucide-react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { MistakeReasonPicker } from "@/components/mistake-reason-picker";
import { QuestionTextSizeToggle, useQuestionTextLarge } from "@/components/question-text-size-toggle";
import { QuestionFigure } from "@/components/question-figure";
import { AnalysisContent } from "@/components/self-check-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { isMistakeReasonsValid, joinMistakeReasons } from "@/lib/practice/mistake-reasons";
import type { MistakeReasonKey } from "@/lib/practice/mistake-reasons";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { formatDuration } from "@/lib/review/duration";
import { parseSelfCheck } from "@/lib/question/self-check";
import type { ReviewSessionDetail, ReviewSessionItem } from "@/types/api";

interface ReviewSessionPlayerProps {
    session: ReviewSessionDetail;
    /** 会话结束：用服务端返回的最新统计进入小结 */
    onFinished: (session: ReviewSessionDetail) => void;
}

type ItemResult = ReviewSessionItem["result"];

/** 题号导航的配色：做对、做错、未作答（或结束时标记的未作答） */
const CHIP_STYLE: Record<Exclude<ItemResult, null>, string> = {
    correct: "border-green-500/60 bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300",
    wrong: "border-red-500/60 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300",
    not_attempted: "border-dashed text-muted-foreground",
};

/**
 * 复习答题面板：顶部题号导航可任意跳转，不必按顺序作答；
 * 每题显示独立用时，随时可以结束本次复习，结束后进入小结。
 */
export function ReviewSessionPlayer({ session, onFinished }: ReviewSessionPlayerProps) {
    const { t } = useLanguage();
    const [questionTextLarge] = useQuestionTextLarge();
    const items = session.items;
    const [index, setIndex] = useState(() => {
        const firstUnanswered = items.findIndex((item) => !item.result || item.result === "not_attempted");
        return firstUnanswered >= 0 ? firstUnanswered : 0;
    });
    const [results, setResults] = useState<Record<string, ItemResult>>(() =>
        Object.fromEntries(items.map((item) => [item.errorItemId, item.result])));
    const [durations, setDurations] = useState<Record<string, number>>(() =>
        Object.fromEntries(items.map((item) => [item.errorItemId, item.durationMs ?? 0])));
    // 自查清单勾选状态：按题目分别保存，切换题目时保留本页操作结果
    const [selfChecks, setSelfChecks] = useState<Record<string, Record<string, boolean>>>(() =>
        Object.fromEntries(items.map((item) => [item.errorItemId, parseSelfCheck(item.selfCheck)])));
    const [revealed, setRevealed] = useState(false);
    const [wrongMode, setWrongMode] = useState(false);
    const [reasonKeys, setReasonKeys] = useState<MistakeReasonKey[]>([]);
    const [reasonOtherText, setReasonOtherText] = useState("");
    const [reasonError, setReasonError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [finishing, setFinishing] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    // now 为当前时间戳，visitStartedAt 为本题本次停留的开始时间；进入页面后在 effect 中初始化
    const [now, setNow] = useState(0);
    const [visitStartedAt, setVisitStartedAt] = useState(0);

    // 每秒刷新本题与本次复习的用时；首次更新放在定时回调里，避免在 effect 主体直接改状态
    useEffect(() => {
        const tick = () => {
            setNow(Date.now());
            setVisitStartedAt((previous) => previous || Date.now());
        };
        const first = setTimeout(tick, 0);
        const timer = setInterval(tick, 1000);
        return () => {
            clearTimeout(first);
            clearInterval(timer);
        };
    }, []);

    const current = items[index];
    const currentId = current?.errorItemId ?? "";
    const currentVisitMs = now > 0 && visitStartedAt > 0 ? Math.max(0, now - visitStartedAt) : 0;
    const currentDuration = (durations[currentId] ?? 0) + currentVisitMs;
    const totalDuration = useMemo(
        () => Object.values(durations).reduce((sum, value) => sum + value, 0) + currentVisitMs,
        [durations, currentVisitMs],
    );
    const answered = Object.values(results).filter((value) => value === "correct" || value === "wrong").length;
    const remaining = items.length - answered;
    const savedResult = results[currentId] ?? null;
    const nextUnanswered = findNextUnansweredLate(results, currentId, index, items);

    /** 切换题目：把本题当前停留时间记入本地累计 */
    const goTo = useCallback((nextIndex: number) => {
        const leaving = items[index];
        const elapsed = visitStartedAt > 0 ? Math.max(0, Date.now() - visitStartedAt) : 0;
        if (leaving) {
            setDurations((previous) => ({
                ...previous,
                [leaving.errorItemId]: (previous[leaving.errorItemId] ?? 0) + elapsed,
            }));
        }
        setVisitStartedAt(Date.now());
        setRevealed(false);
        setWrongMode(false);
        setReasonKeys([]);
        setReasonOtherText("");
        setReasonError(null);
        setSaveError(null);
        setNow(Date.now());
        setIndex(nextIndex);
    }, [index, items, visitStartedAt]);

    /** 记录结果后，从当前题之后找下一道未作答的题 */
    const findNextUnanswered = useCallback((resultMap: Record<string, ItemResult>, excludeId: string) => {
        for (let step = 1; step <= items.length; step++) {
            const candidate = (Math.max(0, items.findIndex((item) => item.errorItemId === excludeId)) + step) % items.length;
            const item = items[candidate];
            if (!item || item.errorItemId === excludeId) continue;
            const result = resultMap[item.errorItemId];
            if (!result || result === "not_attempted") return candidate;
        }
        return -1;
    }, [items]);

    const saveSelfCheck = async (line: string, checked: boolean) => {
        if (!current) return;
        const previous = selfChecks[currentId] ?? {};
        const next = { ...previous, [line]: checked };
        setSelfChecks((previousChecks) => ({ ...previousChecks, [currentId]: next }));
        try {
            await apiClient.put(`/api/error-items/${current.errorItemId}`, { selfCheck: next });
        } catch (error) {
            setSelfChecks((previousChecks) => ({ ...previousChecks, [currentId]: previous }));
            frontendLogger.error('[ReviewSession]', 'Failed to save self check', { error });
            toast.error(t.selfCheck.saveFailed);
            throw error;
        }
    };

    const record = async (result: "correct" | "wrong", mistakeAnalysis?: string, mistakeReasonKeys?: MistakeReasonKey[]) => {
        if (!current) return;
        setSaving(true);
        setSaveError(null);
        const durationMs = currentDuration;
        try {
            await apiClient.post("/api/practice/record", {
                errorItemId: current.errorItemId,
                result,
                source: "review",
                reviewSessionId: session.id,
                durationMs,
                ...(mistakeAnalysis ? { mistakeAnalysis } : {}),
                ...(mistakeReasonKeys ? { mistakeReasonKeys } : {}),
            });
            const nextResults = { ...results, [currentId]: result };
            setResults(nextResults);
            setDurations((previous) => ({ ...previous, [currentId]: durationMs }));
            setNow(Date.now());
            setVisitStartedAt(Date.now());
            toast.success(result === "correct" ? t.review.sessionCorrectSaved : t.review.sessionWrongSaved);
            // 自动跳到下一道未作答的题；没有剩余题目时留在本题（可改判）
            const next = findNextUnanswered(nextResults, currentId);
            if (next >= 0) {
                setVisitStartedAt(Date.now());
                setIndex(next);
                setRevealed(false);
                setWrongMode(false);
                setReasonKeys([]);
                setReasonOtherText("");
                setReasonError(null);
                setSaveError(null);
            } else {
                setRevealed(true);
                setWrongMode(false);
                setReasonKeys([]);
                setReasonOtherText("");
                setReasonError(null);
            }
        } catch (error) {
            frontendLogger.error('[ReviewSession]', 'Failed to save review result', { error });
            setSaveError(t.review.sessionSaveFailed);
        } finally {
            setSaving(false);
        }
    };

    const finish = async () => {
        if (finishing) return;
        if (remaining > 0 && !(await confirmDialog(t.review.sessionFinishConfirm.replace("{count}", String(remaining))))) {
            return;
        }
        setFinishing(true);
        try {
            const updated = await apiClient.post<ReviewSessionDetail>(`/api/review/sessions/${session.id}/finish`, {
                durationMs: Math.round(totalDuration),
            });
            onFinished(updated);
        } catch (error) {
            frontendLogger.error('[ReviewSession]', 'Failed to finish review session', { error });
            toast.error(t.review.sessionFinishFailed);
        } finally {
            setFinishing(false);
        }
    };

    if (!current) {
        return <p className="p-6 text-center text-sm text-muted-foreground">{t.review.sessionEmpty}</p>;
    }

    const showAnswer = revealed || savedResult === "correct" || savedResult === "wrong";
    const progress = items.length > 0 ? Math.round((answered / items.length) * 100) : 0;

    return (
        <div className="space-y-4">
            {/* 顶部导航：题号可任意跳转，滚动时固定在顶部 */}
            <div className="sticky top-0 z-20 -mx-4 space-y-3 border-b bg-background/90 px-4 py-3 backdrop-blur md:-mx-8 md:px-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                        <h1 className="text-lg font-semibold">{t.review.sessionTitle}</h1>
                        <span className="text-sm text-muted-foreground">
                            {t.review.sessionProgress
                                .replace("{done}", String(answered))
                                .replace("{total}", String(items.length))}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 font-mono text-sm tabular-nums shadow-sm">
                            <Clock className="h-3.5 w-3.5 text-primary" />
                            {formatDuration(totalDuration)}
                        </span>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => void finish()} disabled={finishing || saving}>
                        {finishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        {t.review.sessionFinish}
                    </Button>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={answered} aria-valuemin={0} aria-valuemax={items.length}>
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={t.review.sessionJumpLabel}>
                    {items.map((item, itemIndex) => {
                        const result = results[item.errorItemId];
                        const isCurrent = itemIndex === index;
                        return (
                            <button
                                key={item.errorItemId}
                                type="button"
                                role="tab"
                                aria-selected={isCurrent}
                                aria-label={t.review.sessionJumpTo.replace("{number}", String(itemIndex + 1))}
                                onClick={() => goTo(itemIndex)}
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-mono text-sm tabular-nums transition-all ${chipClass(result)} ${isCurrent ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : "hover:border-primary/50"}`}
                            >
                                {itemIndex + 1}
                            </button>
                        );
                    })}
                </div>
            </div>

            <Card className="border-primary/30">
                <CardHeader>
                    <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                            {t.review.sessionQuestionNo.replace("{current}", String(index + 1)).replace("{total}", String(items.length))}
                            {savedResult === "correct" && <CheckCircle className="h-5 w-5 text-green-600" />}
                            {savedResult === "wrong" && <XCircle className="h-5 w-5 text-red-600" />}
                        </span>
                        <QuestionTextSizeToggle />
                        <span
                            data-testid="review-question-clock"
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-sm tabular-nums shadow-sm ${currentDuration >= 3 * 60 * 1000 ? "border-amber-400/60 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" : "border-primary/25 bg-gradient-to-r from-primary/10 to-transparent"}`}
                            title={t.review.sessionQuestionElapsedHint}
                        >
                            <Clock className="h-3.5 w-3.5" />
                            <span className="text-xs font-sans text-muted-foreground">{t.review.sessionQuestionElapsedLabel}</span>
                            {formatDuration(currentDuration)}
                        </span>
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="space-y-2">
                        <MarkdownRenderer content={current.questionText} className={`font-medium ${questionTextLarge ? "text-2xl" : ""}`} />
                        <QuestionFigure
                            svg={current.figureSvg}
                            image={current.figureImage}
                            source={current.figureSource}
                            scale={current.figureScale}
                            align={current.figureAlign}
                        />
                        {!current.questionText && current.originalImageUrl && (
                            <img
                                src={current.originalImageUrl}
                                alt={t.detail.originalProblem || "Original Problem"}
                                className="mx-auto max-h-96 max-w-full rounded border bg-white object-contain"
                            />
                        )}
                        {!current.questionText && !current.originalImageUrl && (
                            <p className="text-sm text-muted-foreground italic">{t.review.sessionNoQuestion}</p>
                        )}
                    </div>

                    {!showAnswer ? (
                        <div className="flex justify-center">
                            <Button variant="outline" onClick={() => setRevealed(true)}>
                                <Eye className="mr-2 h-4 w-4" />
                                {t.review.sessionReveal}
                            </Button>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="rounded-lg border bg-muted/40 p-4">
                                <h4 className="mb-1 font-semibold text-green-600">{t.practice.correctAnswer}</h4>
                                <MarkdownRenderer content={current.answerText} className="font-semibold" />
                            </div>
                            {current.analysis && (
                                <div className="rounded-lg border p-4">
                                    <h4 className="mb-1 font-semibold">{t.practice.detailedAnalysis}</h4>
                                    <AnalysisContent
                                        key={current.errorItemId}
                                        content={current.analysis}
                                        saved={selfChecks[currentId] ?? {}}
                                        onToggle={saveSelfCheck}
                                    />
                                </div>
                            )}
                            <div className="flex flex-col justify-center gap-2 sm:flex-row">
                                <Button
                                    onClick={() => void record("correct")}
                                    disabled={saving}
                                    className="bg-green-600 hover:bg-green-700"
                                >
                                    <CheckCircle className="mr-2 h-4 w-4" />
                                    {savedResult === "correct" ? t.review.sessionMarkedCorrect : t.review.sessionCorrect}
                                </Button>
                                <Button
                                    variant="outline"
                                    onClick={() => setWrongMode(true)}
                                    disabled={saving}
                                    className="border-red-300 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40"
                                >
                                    <XCircle className="mr-2 h-4 w-4" />
                                    {savedResult === "wrong" ? t.review.sessionMarkedWrong : t.review.sessionWrong}
                                </Button>
                            </div>
                            {savedResult && (
                                <p className="text-center text-xs text-muted-foreground">
                                    {savedResult === "correct" ? t.review.sessionCorrectSavedHint : t.review.sessionWrongSavedHint}
                                </p>
                            )}
                            {wrongMode && (
                                <div className="space-y-2 rounded-md border bg-muted/20 p-3">
                                    <label htmlFor="review-wrong-reason" className="text-sm font-medium">
                                        {t.review.sessionReason}
                                    </label>
                                    <MistakeReasonPicker
                                        keys={reasonKeys}
                                        otherText={reasonOtherText}
                                        onKeysChange={(keys) => {
                                            setReasonKeys(keys);
                                            setReasonError(null);
                                        }}
                                        onOtherTextChange={(text) => {
                                            setReasonOtherText(text);
                                            setReasonError(null);
                                        }}
                                        disabled={saving}
                                    />
                                    {reasonError && <p className="text-xs text-destructive">{reasonError}</p>}
                                    <Button
                                        onClick={() => {
                                            const keys = reasonKeys;
                                            const otherText = reasonOtherText.trim();
                                            if (!isMistakeReasonsValid(keys, otherText)) {
                                                setReasonError(
                                                    keys.length === 0 ? t.mistakeReason.required
                                                        : keys.includes("other") ? t.mistakeReason.otherRequired
                                                            : t.mistakeReason.required,
                                                );
                                                return;
                                            }
                                            void record("wrong", joinMistakeReasons(keys, otherText), keys);
                                        }}
                                        disabled={saving}
                                    >
                                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                        {t.review.sessionSaveWrong}
                                    </Button>
                                </div>
                            )}
                        </div>
                    )}

                    {saveError && <p className="text-sm text-destructive">{saveError}</p>}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                        <Button variant="ghost" size="sm" onClick={() => goTo(index - 1)} disabled={index === 0 || saving}>
                            <ChevronLeft className="mr-1 h-4 w-4" />
                            {t.review.sessionPrev}
                        </Button>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    if (nextUnanswered >= 0) goTo(nextUnanswered);
                                }}
                                disabled={saving || nextUnanswered < 0}
                            >
                                <FastForward className="mr-1.5 h-4 w-4" />
                                {t.review.sessionLater}
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => goTo(Math.min(index + 1, items.length - 1))} disabled={index >= items.length - 1 || saving}>
                                {t.review.sessionNext}
                                <ChevronRight className="ml-1 h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

/** 从当前题之后找下一道未作答的题（环绕），没有时返回 -1 */
function findNextUnansweredLate(
    results: Record<string, ItemResult>,
    currentId: string,
    index: number,
    items: ReviewSessionItem[],
): number {
    for (let step = 1; step <= items.length; step++) {
        const candidate = (index + step) % items.length;
        const item = items[candidate];
        if (!item || item.errorItemId === currentId) continue;
        const result = results[item.errorItemId];
        if (!result || result === "not_attempted") return candidate;
    }
    return -1;
}

/** 题号导航的颜色：按结果取色，未作答保持默认 */
function chipClass(result: ItemResult): string {
    return result ? CHIP_STYLE[result] : "text-muted-foreground";
}
