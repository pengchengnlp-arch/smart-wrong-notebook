"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ListOrdered, Loader2 } from "lucide-react";
import { ReviewDrawDrawer } from "@/components/review/review-draw-drawer";
import { ReviewHistoryCard } from "@/components/review/review-session-summary";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { usePageTitle } from "@/lib/page-title";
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

    const fetchHistory = useCallback(async (targetPage: number) => {
        try {
            setHistory(await apiClient.get<ReviewHistoryResponse>(`/api/review/sessions?page=${targetPage}&pageSize=${HISTORY_PAGE_SIZE}`));
        } catch (error) {
            frontendLogger.error('[Review]', 'Failed to fetch review history', { error });
        }
    }, []);

    const fetchDueTotal = useCallback(async () => {
        try {
            const data = await apiClient.get<PaginatedResponse<unknown>>("/api/review/due?page=1&pageSize=1");
            setDueTotal(data.total);
        } catch (error) {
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
                        <ReviewHistoryCard key={session.id} session={session} />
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
