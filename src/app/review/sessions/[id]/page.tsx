"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ClipboardList } from "lucide-react";
import { ReviewSessionPlayer } from "@/components/review/review-session-player";
import { ReviewSessionSummaryView, retryReviewSession } from "@/components/review/review-session-summary";
import type { RetryRange } from "@/components/review/review-session-summary";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageLoading } from "@/components/ui/page-loading";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { usePageTitle } from "@/lib/page-title";
import type { ReviewSessionDetail } from "@/types/api";

/** 复习会话页：未结束时光答题（可任意跳题），结束后显示本次小结；历史里也可回看 */
export default function ReviewSessionPage() {
    const params = useParams();
    const router = useRouter();
    const { t } = useLanguage();
    usePageTitle(t.review.sessionTitle);
    const id = typeof params.id === "string" ? params.id : "";
    const [session, setSession] = useState<ReviewSessionDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [view, setView] = useState<"answer" | "summary">("answer");
    const [deleting, setDeleting] = useState(false);

    const fetchSession = useCallback(async () => {
        if (!id) return;
        try {
            const data = await apiClient.get<ReviewSessionDetail>(`/api/review/sessions/${id}`);
            setSession(data);
            setView(data.finished ? "summary" : "answer");
        } catch (error) {
            frontendLogger.error('[ReviewSessionPage]', 'Failed to load review session', { error });
            setFailed(true);
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：进入页面时读取会话
        void fetchSession();
    }, [fetchSession]);

    if (loading) return <PageLoading label={t.common.loading} />;

    if (failed || !session) {
        return (
            <main className="mx-auto max-w-4xl px-4 py-10 md:px-8">
                <EmptyState
                    icon={ClipboardList}
                    title={t.review.sessionNotFound}
                    action={<Link href="/review"><Button variant="outline">{t.review.summaryBack}</Button></Link>}
                />
            </main>
        );
    }

    // 题目被全部删除的空会话没有可作答内容，直接显示小结
    const showSummary = session.finished || view === "summary" || session.total === 0;

    return (
        <main className="mx-auto max-w-4xl space-y-4 px-4 py-6 md:px-8 md:py-8">
            {!showSummary && (
                <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                    <Link href="/review">
                        <Button variant="ghost" size="sm">
                            <ArrowLeft className="mr-1.5 h-4 w-4" />
                            {t.review.summaryBack}
                        </Button>
                    </Link>
                    {!session.finished && (
                        <Button variant="outline" size="sm" onClick={() => setView("summary")}>
                            <ClipboardList className="mr-1.5 h-4 w-4" />
                            {t.review.summaryViewNow}
                        </Button>
                    )}
                </div>
            )}

            {showSummary ? (
                <ReviewSessionSummaryView
                    session={session}
                    onContinue={session.finished ? undefined : () => setView("answer")}
                    deleting={deleting}
                    onRetry={async (range: RetryRange) => {
                        try {
                            const retry = await retryReviewSession(session, range);
                            if (retry.errorItemIds.length === 0) {
                                toast.info(t.review.historyRetryEmpty);
                                return;
                            }
                            const created = await retry.create();
                            router.push(`/review/sessions/${created}`);
                        } catch (error) {
                            const message = (error as { data?: { message?: string } })?.data?.message;
                            if (message === "NO_VALID_ITEMS") {
                                toast.info(t.review.historyRetryEmpty);
                            } else {
                                frontendLogger.error('[ReviewSessionPage]', 'Failed to redo session', { error });
                                toast.error(t.review.historyRetryFailed);
                            }
                        }
                    }}
                    onDelete={async () => {
                        if (!(await confirmDialog(t.review.historyDeleteConfirm, { destructive: true }))) return;
                        setDeleting(true);
                        try {
                            await apiClient.delete(`/api/review/sessions/${session.id}`);
                            toast.success(t.review.historyDeleted);
                            router.push("/review");
                        } catch (error) {
                            frontendLogger.error('[ReviewSessionPage]', 'Failed to delete session', { error });
                            toast.error(t.review.historyDeleteFailed);
                            setDeleting(false);
                        }
                    }}
                />
            ) : (
                <ReviewSessionPlayer
                    session={session}
                    onFinished={(updated) => {
                        setSession(updated);
                        setView("summary");
                    }}
                />
            )}
        </main>
    );
}
