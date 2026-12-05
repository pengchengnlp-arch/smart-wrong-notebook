"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ListOrdered, Loader2 } from "lucide-react";
import { ReviewDrawDrawer } from "@/components/review/review-draw-drawer";
import { ReviewHistoryCard, retryReviewSession } from "@/components/review/review-session-summary";
import type { RetryRange } from "@/components/review/review-session-summary";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadErrorState } from "@/components/ui/load-error-state";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { usePageTitle } from "@/lib/page-title";
import { formatDuration } from "@/lib/review/duration";
import type { PaginatedResponse, ReviewQuestionItem, ReviewSessionSummary } from "@/types/api";

const HISTORY_PAGE_SIZE = 10;

/** 页码保存在 ?page= 中，翻页后返回或刷新仍停留在当前页 */
function parsePage(value: string | null): number {
    const page = Number(value);
    return Number.isInteger(page) && page > 0 ? page : 1;
}

interface ReviewHistoryResponse {
    items: ReviewSessionSummary[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    stats: { sessions: number; items: number; accuracy: number | null; durationMs: number };
}

function ReviewContent() {
    const { t } = useLanguage();
    usePageTitle(t.review.historyTitle);
    const router = useRouter();
    const searchParams = useSearchParams();
    const page = parsePage(searchParams.get("page"));
    const [history, setHistory] = useState<ReviewHistoryResponse | null>(null);
    const [dueTotal, setDueTotal] = useState<number | null>(null);
    const [drawOpen, setDrawOpen] = useState(false);
    const [starting, setStarting] = useState(false);
    const [historyFilter, setHistoryFilter] = useState<"all" | "unfinished" | "lowAccuracy">("all");
    const [historyRange, setHistoryRange] = useState<"all" | "7" | "30">("all");
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [retrying, setRetrying] = useState(false);

    const fetchHistory = useCallback(async (targetPage: number) => {
        try {
            const params = new URLSearchParams({ page: String(targetPage), pageSize: String(HISTORY_PAGE_SIZE) });
            if (historyFilter !== "all") params.set("filter", historyFilter);
            if (historyRange !== "all") params.set("range", historyRange);
            setHistory(await apiClient.get<ReviewHistoryResponse>(`/api/review/sessions?${params.toString()}`));
        } catch (error) {
            frontendLogger.error('[Review]', 'Failed to fetch review history', { error });
        }
    }, [historyFilter, historyRange]);

    const fetchDueTotal = useCallback(async () => {
        try {
            const data = await apiClient.get<PaginatedResponse<unknown>>("/api/review/due?page=1&pageSize=1");
            setDueTotal(data.suggestedTotal ?? data.total);
        } catch (error) {
            setLoadError(true);
            frontendLogger.error('[Review]', 'Failed to fetch due reviews', { error });
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：进入页面或翻页时加载
        void fetchHistory(page);
    }, [page, fetchHistory]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：进入页面时读取今日到期数量
        void fetchDueTotal();
    }, [fetchDueTotal]);

    const changePage = (targetPage: number) => {
        const params = new URLSearchParams(searchParams.toString());
        if (targetPage === 1) params.delete("page");
        else params.set("page", String(targetPage));
        const query = params.toString();
        router.replace(query ? `/review?${query}` : "/review", { scroll: false });
    };

    // 删除记录或筛选后当前页变空且不是第一页时，回退到上一页
    useEffect(() => {
        if (history && history.total > 0 && history.items.length === 0 && page > 1) {
            changePage(page - 1);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅在列表加载完成后判断一次，changePage 会再次触发加载
    }, [history, page]);

    const changeFilter = (filter: "all" | "unfinished" | "lowAccuracy") => {
        setHistoryFilter(filter);
        if (page !== 1) changePage(1);
    };

    const changeRange = (range: "all" | "7" | "30") => {
        setHistoryRange(range);
        if (page !== 1) changePage(1);
    };

    /** 用一条复习记录的题目按范围开新会话并进入答题页 */
    const handleRetry = async (session: ReviewSessionSummary, range: RetryRange) => {
        if (retrying) return;
        setRetrying(true);
        try {
            const detail = await apiClient.get<{ items: { errorItemId: string; result: string | null }[] }>(`/api/review/sessions/${session.id}`);
            const retry = await retryReviewSession(detail, range);
            if (retry.errorItemIds.length === 0) {
                toast.info(t.review.historyRetryEmpty);
                return;
            }
            const id = await retry.create();
            router.push(`/review/sessions/${id}`);
        } catch (error) {
            const message = (error as { data?: { message?: string } })?.data?.message;
            if (message === "NO_VALID_ITEMS") {
                // 所选范围里的题目都已被删除
                toast.info(t.review.historyRetryEmpty);
            } else {
                frontendLogger.error('[Review]', 'Failed to redo review session', { error });
                toast.error(t.review.historyRetryFailed);
            }
        } finally {
            setRetrying(false);
        }
    };

    /** 删除一条复习记录（确认后） */
    const handleDelete = async (session: ReviewSessionSummary) => {
        if (!(await confirmDialog(t.review.historyDeleteConfirm, { destructive: true }))) return;
        setDeletingId(session.id);
        try {
            await apiClient.delete(`/api/review/sessions/${session.id}`);
            toast.success(t.review.historyDeleted);
            void fetchHistory(page);
        } catch (error) {
            frontendLogger.error('[Review]', 'Failed to delete review session', { error });
            toast.error(t.review.historyDeleteFailed);
        } finally {
            setDeletingId(null);
        }
    };

    /**
     * 抽题成功：先创建一次复习会话（保存题目顺序与时间），再进入答题页。
     * 每次「复习抽题」都是一条独立记录，未做完也能在历史里继续。
     */
    const startSession = async (items: ReviewQuestionItem[]) => {
        if (items.length === 0 || starting) return;
        setStarting(true);
        try {
            const created = await apiClient.post<{ id: string }>("/api/review/sessions", {
                errorItemIds: items.map((item) => item.id),
            });
            setDrawOpen(false);
            router.push(`/review/sessions/${created.id}`);
        } catch (error) {
            frontendLogger.error('[Review]', 'Failed to create review session', { error });
            toast.error(t.review.sessionCreateFailed);
        } finally {
            setStarting(false);
        }
    };

    /** 复习卡片的知识点标签跳转到所属错题本，并按标签筛选 */
    const openTag = (item: DueReviewItem, tag: string) => {
        const query = `tag=${encodeURIComponent(tag)}`;
        router.push(item.subjectId ? `/notebooks/${item.subjectId}?${query}` : `/notebooks?${query}`);
    };

    return (
        <>
            <PageHeader
                title={t.review.historyTitle}
                description={t.review.historyDesc}
                actions={(
                    <div className="flex flex-wrap items-center gap-2">
                        {dueTotal !== null && dueTotal > 0 && (
                            <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
                                {t.review.dueCount.replace("{count}", String(dueTotal))}
                            </span>
                        )}
                        <Button size="sm" onClick={() => setDrawOpen(true)} disabled={starting}>
                            {starting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <ListOrdered className="mr-1.5 h-3.5 w-3.5" />}
                            {t.review.drawButton}
                        </Button>
                    </div>
                )}
            />

            <ReviewDrawDrawer open={drawOpen} onOpenChange={setDrawOpen} onDrawn={(items) => void startSession(items)} />

            {history && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border bg-card p-4 text-center">
                        <div className="text-2xl font-bold tabular-nums">{history.stats.sessions}</div>
                        <div className="mt-1 text-xs text-muted-foreground">{t.review.historyStats.sessions}</div>
                    </div>
                    <div className="rounded-xl border bg-card p-4 text-center">
                        <div className="text-2xl font-bold tabular-nums">{history.stats.items}</div>
                        <div className="mt-1 text-xs text-muted-foreground">{t.review.historyStats.items}</div>
                    </div>
                    <div className="rounded-xl border bg-card p-4 text-center">
                        <div className="text-2xl font-bold tabular-nums">{history.stats.accuracy === null ? "—" : `${history.stats.accuracy}%`}</div>
                        <div className="mt-1 text-xs text-muted-foreground">{t.review.historyStats.accuracy}</div>
                    </div>
                    <div className="rounded-xl border bg-card p-4 text-center">
                        <div className="text-2xl font-bold tabular-nums">{formatDuration(history.stats.durationMs)}</div>
                        <div className="mt-1 text-xs text-muted-foreground">{t.review.historyStats.duration}</div>
                    </div>
                </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">{t.review.historyFilter}</span>
                <select
                    value={historyFilter}
                    onChange={(event) => changeFilter(event.target.value as "all" | "unfinished" | "lowAccuracy")}
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                >
                    <option value="all">{t.review.historyFilterAll}</option>
                    <option value="unfinished">{t.review.historyFilterUnfinished}</option>
                    <option value="lowAccuracy">{t.review.historyFilterLowAccuracy}</option>
                </select>
                <select
                    value={historyRange}
                    onChange={(event) => changeRange(event.target.value as "all" | "7" | "30")}
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                >
                    <option value="all">{t.review.historyRangeAll}</option>
                    <option value="7">{t.review.historyRange7d}</option>
                    <option value="30">{t.review.historyRange30d}</option>
                </select>
            </div>

            {!history && (
                <div className="space-y-3">
                    {Array.from({ length: 4 }, (_, index) => (
                        <div key={index} className="h-20 animate-pulse rounded-2xl bg-muted" />
                    ))}
                </div>
            )}

            {history && history.total === 0 && (
                <EmptyState icon={ListOrdered} title={t.review.historyEmpty} description={t.review.historyEmptyHint} />
            )}

            {history && history.items.length > 0 && (
                <div className="space-y-3">
                    {history.items.map((session) => (
                        <ReviewHistoryCard
                            key={session.id}
                            session={session}
                            deleting={deletingId === session.id}
                            onRetry={(range) => void handleRetry(session, range)}
                            onDelete={() => void handleDelete(session)}
                        />
                    ))}
                    <Pagination
                        page={history.page}
                        totalPages={history.totalPages}
                        total={history.total}
                        pageSize={HISTORY_PAGE_SIZE}
                        onPageChange={changePage}
                    />
                </div>
            )}
        </>
    );
}

export default function ReviewPage() {
    return (
        <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 md:px-8 md:py-8">
            <Suspense fallback={
                <div className="flex justify-center p-8">
                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
            }>
                <ReviewContent />
            </Suspense>
        </main>
    );
}
