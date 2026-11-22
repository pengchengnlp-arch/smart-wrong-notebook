"use client";

import Link from "next/link";
import { CheckCircle2, Clock, PlayCircle, RotateCcw, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { useTimeZone } from "@/contexts/TimeZoneContext";
import { formatDateTime } from "@/lib/date-time";
import { formatDuration } from "@/lib/review/duration";
import type { ReviewSessionDetail, ReviewSessionItem, ReviewSessionSummary } from "@/types/api";

interface ReviewSessionSummaryProps {
    session: ReviewSessionDetail;
    /** 未完成的会话可以回到答题面板继续 */
    onContinue?: () => void;
    /** 再次作答：按范围开新会话并跳转 */
    onRetry?: (range: RetryRange) => void;
    /** 删除这条复习记录 */
    onDelete?: () => void;
    deleting?: boolean;
}

const RESULT_STYLE = {
    correct: { icon: CheckCircle2, className: "text-green-600" },
    wrong: { icon: XCircle, className: "text-red-600" },
    not_attempted: { icon: Clock, className: "text-muted-foreground" },
} as const;

/** 一道题的题号摘要 */
function itemLabel(item: ReviewSessionItem) {
    return item.seqNo ? `#${String(item.seqNo).padStart(5, "0")}` : item.shortId ?? "";
}

/** 重做范围：全部 / 只重做做错的 / 只重做未作答的 */
export type RetryRange = "all" | "wrong" | "not_attempted";

/** 用一条复习记录的题目开一次新的复习会话 */
export async function retryReviewSession(
    session: { items: { errorItemId: string; result: string | null }[] },
    range: RetryRange,
): Promise<{ errorItemIds: string[]; create: () => Promise<string> }> {
    const errorItemIds = session.items
        .filter((item) => range === "all"
            || (range === "wrong" && item.result === "wrong")
            || (range === "not_attempted" && item.result !== "correct" && item.result !== "wrong"))
        .map((item) => item.errorItemId);
    return {
        errorItemIds,
        create: async () => {
            const created = await apiClient.post<{ id: string }>("/api/review/sessions", { errorItemIds });
            return created.id;
        },
    };
}

/** 本次复习小结：题数、正确率、总用时，以及做错和未作答的题目清单 */
export function ReviewSessionSummaryView({ session, onContinue, onRetry, onDelete, deleting = false }: ReviewSessionSummaryProps) {
    const { t } = useLanguage();
    const { timeZone } = useTimeZone();
    const wrong = session.items.filter((item) => item.result === "wrong");
    const notAttempted = session.items.filter((item) => item.result !== "correct" && item.result !== "wrong");
    const correct = session.items.filter((item) => item.result === "correct");

    const stats = [
        { label: t.review.summaryTotal, value: String(session.total) },
        { label: t.review.summaryAccuracy, value: session.accuracy === null ? "—" : `${session.accuracy}%` },
        { label: t.review.summaryTime, value: formatDuration(session.durationMs) },
    ];

    const itemList = (items: ReviewSessionItem[], result: "wrong" | "not_attempted") => (
        <ul className="space-y-1">
            {items.map((item) => {
                const style = RESULT_STYLE[result];
                const Icon = style.icon;
                return (
                    <li key={item.errorItemId}>
                        <Link
                            href={`/error-items/${item.errorItemId}`}
                            className="flex items-start gap-2 rounded-md border px-3 py-2 text-sm transition-colors hover:bg-muted/60"
                        >
                            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.className}`} />
                            <span className="font-mono text-xs text-muted-foreground">{itemLabel(item)}</span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate">{(item.questionText || t.review.sessionNoQuestion).replace(/\s+/g, " ")}</span>
                                {item.mistakeAnalysis && (
                                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                        {t.review.historyMistakeReason}：{item.mistakeAnalysis}
                                    </span>
                                )}
                            </span>
                            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{formatDuration(item.durationMs ?? 0)}</span>
                        </Link>
                    </li>
                );
            })}
        </ul>
    );

    return (
        <div className="space-y-4">
            <Card>
                <CardContent className="space-y-4 pt-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-xl font-semibold">
                                {session.finished ? t.review.summaryFinished : t.review.summaryUnfinished}
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                {formatDateTime(session.startedAt, "yyyy/MM/dd HH:mm", timeZone)}
                                {" · "}
                                {t.review.summaryResultLine
                                    .replace("{correct}", String(session.correct))
                                    .replace("{wrong}", String(session.wrong))
                                    .replace("{skipped}", String(session.notAttempted))}
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {onContinue && !session.finished && (
                                <Button onClick={onContinue}>
                                    <PlayCircle className="mr-2 h-4 w-4" />
                                    {t.review.summaryContinue}
                                </Button>
                            )}
                            {onRetry && (
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button variant="outline">
                                            <RotateCcw className="mr-2 h-4 w-4" />
                                            {t.review.historyRetry}
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        <DropdownMenuItem onClick={() => onRetry("all")}>{t.review.historyRetryAll}</DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => onRetry("wrong")}>{t.review.historyRetryWrong}</DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => onRetry("not_attempted")}>{t.review.historyRetrySkipped}</DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            )}
                            {onDelete && (
                                <Button variant="outline" onClick={onDelete} disabled={deleting}
                                    className="text-red-600 hover:text-red-700 dark:text-red-400">
                                    <Trash2 className="mr-2 h-4 w-4" />
                                    {t.review.historyDelete}
                                </Button>
                            )}
                            <Link href="/review">
                                <Button variant="outline">{t.review.summaryBack}</Button>
                            </Link>
                        </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                        {stats.map((stat) => (
                            <div key={stat.label} className="rounded-xl border bg-muted/30 p-4 text-center">
                                <div className="text-2xl font-bold tabular-nums">{stat.value}</div>
                                <div className="mt-1 text-xs text-muted-foreground">{stat.label}</div>
                            </div>
                        ))}
                    </div>

                    <div className="flex flex-wrap gap-3 text-sm">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-3 py-1 text-green-700 dark:bg-green-950/40 dark:text-green-300">
                            <CheckCircle2 className="h-4 w-4" />
                            {t.review.summaryCorrect.replace("{count}", String(correct.length))}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-red-700 dark:bg-red-950/40 dark:text-red-300">
                            <XCircle className="h-4 w-4" />
                            {t.review.summaryWrongCount.replace("{count}", String(wrong.length))}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-muted-foreground">
                            <Clock className="h-4 w-4" />
                            {t.review.summarySkippedCount.replace("{count}", String(notAttempted.length))}
                        </span>
                    </div>
                </CardContent>
            </Card>

            {wrong.length > 0 && (
                <Card>
                    <CardContent className="space-y-2 pt-6">
                        <h3 className="font-semibold">{t.review.summaryWrongList}</h3>
                        {itemList(wrong, "wrong")}
                    </CardContent>
                </Card>
            )}

            {notAttempted.length > 0 && (
                <Card>
                    <CardContent className="space-y-2 pt-6">
                        <h3 className="font-semibold">{t.review.summarySkippedList}</h3>
                        {itemList(notAttempted, "not_attempted")}
                    </CardContent>
                </Card>
            )}

            <Card>
                <CardContent className="space-y-2 pt-6">
                    <h3 className="font-semibold">{t.review.summaryAllList}</h3>
                    <ul className="space-y-1">
                        {session.items.map((item) => {
                            const result = item.result ?? "not_attempted";
                            const style = RESULT_STYLE[result];
                            const Icon = style.icon;
                            return (
                                <li key={item.errorItemId}>
                                    <Link
                                        href={`/error-items/${item.errorItemId}`}
                                        className="flex items-start gap-2 rounded-md border px-3 py-2 text-sm transition-colors hover:bg-muted/60"
                                    >
                                        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.className}`} />
                                        <span className="font-mono text-xs text-muted-foreground">{itemLabel(item)}</span>
                                        <span className="min-w-0 flex-1 truncate">{(item.questionText || t.review.sessionNoQuestion).replace(/\s+/g, " ")}</span>
                                        <span className="shrink-0 text-xs text-muted-foreground">{t.review.summaryResults[result]}</span>
                                        <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{formatDuration(item.durationMs ?? 0)}</span>
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                </CardContent>
            </Card>
        </div>
    );
}

/** 复习历史列表卡片：时间、题数、正确率与用时，支持再次作答与删除 */
export function ReviewHistoryCard({ session, onRetry, onDelete, deleting }: {
    session: ReviewSessionSummary;
    onRetry?: (range: RetryRange) => void;
    onDelete?: () => void;
    deleting?: boolean;
}) {
    const { t } = useLanguage();
    const { timeZone } = useTimeZone();
    return (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 shadow-sm transition-all hover:border-primary/40 hover:shadow-md">
            <Link href={`/review/sessions/${session.id}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                {session.finished ? <CheckCircle2 className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
            </Link>
            <Link href={`/review/sessions/${session.id}`} className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{formatDateTime(session.startedAt, "yyyy/MM/dd HH:mm", timeZone)}</span>
                    {!session.finished && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                            {t.review.historyUnfinished.replace("{done}", String(session.answered)).replace("{total}", String(session.total))}
                        </span>
                    )}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                    {(session.accuracy === null ? t.review.historySummaryNoAccuracy : t.review.historySummary)
                        .replace("{total}", String(session.total))
                        .replace("{accuracy}", String(session.accuracy ?? 0))
                        .replace("{duration}", formatDuration(session.durationMs))}
                </p>
            </Link>
            <span className="hidden shrink-0 items-center gap-1 text-sm text-primary sm:flex">
                {t.review.historyOpen}
            </span>
            {onRetry && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm" className="shrink-0">
                            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                            {t.review.historyRetry}
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onRetry("all")}>{t.review.historyRetryAll}</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onRetry("wrong")}>{t.review.historyRetryWrong}</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onRetry("not_attempted")}>{t.review.historyRetrySkipped}</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
            {onDelete && (
                <Button variant="ghost" size="sm" className="shrink-0 text-red-600 hover:text-red-700 dark:text-red-400" onClick={onDelete} disabled={deleting}>
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    {t.review.historyDelete}
                </Button>
            )}
        </div>
    );
}
