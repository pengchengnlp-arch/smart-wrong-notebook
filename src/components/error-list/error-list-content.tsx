"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ErrorListView } from "@/components/error-list/error-list-view";
import { useLanguage } from "@/contexts/LanguageContext";
import { useErrorListBatch } from "@/lib/hooks/use-error-list-batch";
import { useErrorListFilters } from "@/lib/hooks/use-error-list-filters";
import { useErrorListPosition } from "@/lib/hooks/use-error-list-position";
import { useStoredChoice } from "@/lib/hooks/use-stored-choice";
import { toast } from "@/lib/feedback";
import { locateByShortId } from "@/lib/short-id/short-id-client";
import { isShortId } from "@/lib/short-id/short-id-format";
import { parseSeqNoQuery } from "@/lib/seq-no/seq-no-format";
import type { ErrorListMasteryFilter } from "@/lib/error-list/error-list-filters";

interface ErrorListContentProps {
    subjectId?: string;
    subjectName?: string;
    tagSet?: string;
    /** 只读成员隐藏批量操作与掌握状态写入口 */
    readOnly?: boolean;
    canDelete?: boolean;
    initialMastery?: ErrorListMasteryFilter;
    initialTag?: string;
    initialPage?: number;
    onPageChange?: (page: number) => void;
}

/** 列表入口统一连接筛选、分页恢复与批量操作，避免旧渲染层遗漏共享权限。 */
export function ErrorListContent({ subjectId, subjectName, tagSet = 'default', readOnly = false, canDelete = true, initialMastery, initialTag, initialPage, onPageChange }: ErrorListContentProps) {
    const { t } = useLanguage();
    const router = useRouter();
    const pathname = usePathname() || (subjectId ? `/notebooks/${subjectId}` : '/notebooks');
    const [viewMode, setViewMode] = useStoredChoice<'card' | 'list'>('notebook-view-mode', ['card', 'list'], 'card');
    const resetPageRef = useRef<() => void>(() => {});
    const resetPage = useCallback(() => resetPageRef.current(), []);
    const filters = useErrorListFilters({ subjectId, initialMastery, initialTag, resetPage });
    const position = useErrorListPosition({
        subjectId, initialMastery, initialTag, initialPage, onPageChange,
        filters: filters.filters, applyFilters: filters.applyFilters, pathname,
    });
    useEffect(() => {
        resetPageRef.current = position.resetPage;
    }, [position.resetPage]);
    const batch = useErrorListBatch({ filters: filters.filters, fetchItems: position.fetchItems });

    const submitSearch = async (value: string) => {
        if (!value) return;
        const seqNo = parseSeqNoQuery(value);
        if (!isShortId(value) && seqNo === null) return;
        const found = await locateByShortId(seqNo !== null ? String(seqNo) : value);
        if (found?.kind === 'found') {
            position.handleOpenDetail(found.id);
            router.push(`/error-items/${found.id}`);
        } else if (found?.kind === 'ambiguous') toast.info(t.shortId.ambiguous);
        else toast.info(t.shortId.notFound);
    };

    return (
        <ErrorListView
            filters={filters}
            position={position}
            batch={batch}
            subjectName={subjectName}
            tagSet={tagSet}
            readOnly={readOnly}
            canDelete={canDelete}
            viewMode={viewMode}
            onToggleView={() => setViewMode(viewMode === 'card' ? 'list' : 'card')}
            onSearchSubmit={submitSearch}
            onPrint={(params) => router.push(`/print-preview?${params.toString()}`)}
        />
    );
}
