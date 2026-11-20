"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Loader2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { frontendLogger } from "@/lib/frontend-logger";
import { cn } from "@/lib/utils";
import type { GroupedTagsResponse, KnowledgeTagGroup, Notebook } from "@/types/api";

/** 自定义标签（无上级）在分组列表中的占位 key */
const CUSTOM_GROUP_KEY = "__custom__";

interface KnowledgePointSelectProps {
    value: string[];
    onChange: (value: string[]) => void;
    /** 仅当恰好选中一个错题本时传入；否则为 null，下拉禁用 */
    notebook: Notebook | null;
    placeholder?: string;
    className?: string;
}

/**
 * 知识点多选下拉：只显示所选错题本对应学科的知识点，按“年级 · 章节”分组。
 * 支持搜索、多选以及输入不在列表中的自定义知识点。
 */
export function KnowledgePointSelect({ value, onChange, notebook, placeholder, className }: KnowledgePointSelectProps) {
    const { t } = useLanguage();
    const texts = t.knowledgeSelect;
    const panelId = useId();
    const wrapperRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const [groups, setGroups] = useState<KnowledgeTagGroup[]>([]);
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const [query, setQuery] = useState("");
    const [expanded, setExpanded] = useState<Set<string>>(new Set());

    const disabled = !notebook?.subjectKey;

    const load = useCallback(async () => {
        if (!notebook?.subjectKey) {
            setGroups([]);
            return;
        }
        setLoading(true);
        setFailed(false);
        try {
            const params = new URLSearchParams({ subject: notebook.subjectKey });
            if (notebook.stage) params.set("stage", notebook.stage);
            if (notebook.tagSet) params.set("tagSet", notebook.tagSet);
            const data = await apiClient.get<GroupedTagsResponse>(`/api/tags/grouped?${params.toString()}`);
            setGroups(data.groups);
        } catch (error) {
            frontendLogger.error("[KnowledgePointSelect]", "Failed to load grouped tags", { error });
            setFailed(true);
        } finally {
            setLoading(false);
        }
    }, [notebook]);

    // 点击组件外部时收起下拉
    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event: PointerEvent) => {
            if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(false);
        };
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open]);

    const openPanel = () => {
        setOpen(true);
        setQuery("");
        setExpanded(new Set());
        void load();
    };

    const toggleTag = (tag: string) => {
        onChange(value.includes(tag) ? value.filter((item) => item !== tag) : [...value, tag]);
        // 选中后收起下拉，避免展开的面板遮住表单其余部分；已选知识点在触发区可见，可再次打开继续多选
        setOpen(false);
    };

    const addCustom = () => {
        const name = query.trim();
        if (!name) return;
        if (!value.includes(name)) onChange([...value, name]);
        setQuery("");
    };

    const toggleGroup = (key: string) => {
        setExpanded((previous) => {
            const next = new Set(previous);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

    const normalizedQuery = query.trim().toLowerCase();
    const filteredGroups = useMemo(() => {
        if (!normalizedQuery) return groups;
        return groups
            .map((group) => ({
                name: group.name,
                tags: group.tags.filter((tag) => tag.toLowerCase().includes(normalizedQuery)),
            }))
            .filter((group) => group.tags.length > 0);
    }, [groups, normalizedQuery]);

    const exactMatch = normalizedQuery.length > 0
        && groups.some((group) => group.tags.some((tag) => tag.toLowerCase() === normalizedQuery));
    const showAddCustom = normalizedQuery.length > 0 && !exactMatch && !value.some((tag) => tag.toLowerCase() === normalizedQuery);

    const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        const exact = groups.flatMap((group) => group.tags).find((tag) => tag.toLowerCase() === normalizedQuery);
        if (exact) {
            toggleTag(exact);
            setQuery("");
        } else {
            addCustom();
        }
    };

    return (
        <div ref={wrapperRef} className={cn("relative", className)}>
            <div
                role="combobox"
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                aria-disabled={disabled}
                tabIndex={disabled ? -1 : 0}
                onClick={() => { if (disabled) return; if (open) setOpen(false); else openPanel(); }}
                onKeyDown={(event) => {
                    if (disabled) return;
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        if (open) setOpen(false);
                        else openPanel();
                    }
                }}
                className={cn(
                    "flex min-h-9 w-full cursor-pointer flex-wrap items-center gap-1 rounded-md border bg-background px-3 py-1.5 text-sm",
                    disabled ? "cursor-not-allowed opacity-60" : "hover:bg-muted/40",
                    open && "ring-2 ring-ring/40",
                )}
            >
                {value.length === 0 ? (
                    <span className="text-muted-foreground">
                        {!notebook ? texts.selectNotebookFirst : !notebook.subjectKey ? texts.noSubject : (placeholder || t.exam.tagsPlaceholder)}
                    </span>
                ) : (
                    value.map((tag) => (
                        <span key={tag} className="inline-flex max-w-full items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-xs">
                            <span className="truncate">{tag}</span>
                            <button
                                type="button"
                                className="shrink-0 rounded-sm text-muted-foreground hover:text-destructive"
                                aria-label={texts.remove.replace("{name}", tag)}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    toggleTag(tag);
                                }}
                            >
                                <X className="h-3 w-3" />
                            </button>
                        </span>
                    ))
                )}
                <ChevronDown className="ml-auto h-4 w-4 shrink-0 opacity-50" />
            </div>

            {open && !disabled && (
                <div id={panelId} className="absolute z-50 mt-1 w-full min-w-64 rounded-md border bg-popover shadow-lg">
                    <div className="border-b p-2">
                        <Input
                            autoFocus
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={handleSearchKeyDown}
                            placeholder={texts.searchPlaceholder}
                            className="h-8"
                        />
                    </div>
                    <div className="max-h-80 overflow-y-auto p-1">
                        {loading && (
                            <div className="flex items-center justify-center py-6 text-sm text-muted-foreground">
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                {texts.loading}
                            </div>
                        )}
                        {!loading && failed && (
                            <div className="px-2 py-4 text-center text-sm text-destructive">
                                {texts.loadFailed}
                                <button type="button" className="ml-1 underline" onClick={() => void load()}>{texts.retry}</button>
                            </div>
                        )}
                        {!loading && !failed && groups.length === 0 && (
                            <p className="px-2 py-4 text-center text-sm text-muted-foreground">{texts.empty}</p>
                        )}
                        {!loading && !failed && groups.length > 0 && filteredGroups.length === 0 && (
                            <p className="px-2 py-4 text-center text-sm text-muted-foreground">{texts.noMatch}</p>
                        )}

                        {!loading && !failed && filteredGroups.map((group) => {
                            const key = group.name ?? CUSTOM_GROUP_KEY;
                            const isExpanded = normalizedQuery.length > 0 || expanded.has(key)
                                || (!normalizedQuery && group.tags.some((tag) => value.includes(tag)));
                            const selectedCount = group.tags.filter((tag) => value.includes(tag)).length;
                            return (
                                <div key={key}>
                                    <button
                                        type="button"
                                        onClick={() => toggleGroup(key)}
                                        className="flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-xs font-medium text-muted-foreground hover:bg-muted"
                                    >
                                        {isExpanded ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                                        <span className="truncate">{group.name ?? texts.customGroup}</span>
                                        {selectedCount > 0 && <span className="rounded bg-primary/10 px-1 text-primary">{selectedCount}</span>}
                                        <span className="ml-auto shrink-0 text-muted-foreground/70">{group.tags.length}</span>
                                    </button>
                                    {isExpanded && group.tags.map((tag) => {
                                        const checked = value.includes(tag);
                                        return (
                                            <button
                                                key={tag}
                                                type="button"
                                                onClick={() => toggleTag(tag)}
                                                className="flex w-full items-center gap-2 rounded px-2 py-1.5 pl-7 text-left text-sm hover:bg-muted"
                                            >
                                                <span className={cn(
                                                    "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                                                    checked ? "border-primary bg-primary text-primary-foreground" : "border-input",
                                                )}>
                                                    {checked && <Check className="h-3 w-3" />}
                                                </span>
                                                <span className="truncate">{tag}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            );
                        })}

                        {showAddCustom && (
                            <button
                                type="button"
                                onClick={addCustom}
                                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-primary hover:bg-muted"
                            >
                                <span className="text-base leading-none">+</span>
                                {texts.addCustom.replace("{name}", query.trim())}
                            </button>
                        )}
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t px-2 py-1.5 text-xs text-muted-foreground">
                        <span>{texts.selectedCount.replace("{count}", String(value.length))}</span>
                        {value.length > 0 && (
                            <button type="button" className="hover:text-foreground" onClick={() => onChange([])}>
                                {texts.clear}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
