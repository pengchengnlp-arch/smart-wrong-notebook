"use client";

import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Checkbox } from "@/components/ui/checkbox";
import { useLanguage } from "@/contexts/LanguageContext";
import { splitSelfCheck } from "@/lib/question/self-check";

interface SelfCheckListProps {
    /** 清单条目文本（含行内公式） */
    lines: string[];
    /** 已保存的勾选状态（按行文本匹配）；不传时只保存在组件内 */
    saved?: Record<string, boolean>;
    /** 勾选/取消时回调；返回失败的 Promise 时组件还原本次勾选 */
    onToggle?: (line: string, checked: boolean) => void | Promise<void>;
    disabled?: boolean;
}

/** 解析末尾的「自查清单」：每条前面的方框渲染为可勾选的复选框 */
export function SelfCheckList({ lines, saved = {}, onToggle, disabled = false }: SelfCheckListProps) {
    const { t } = useLanguage();
    const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});

    if (lines.length === 0) return null;

    const checkedOf = (line: string) => optimistic[line] ?? saved[line] ?? false;

    const handleToggle = (line: string, checked: boolean) => {
        setOptimistic((previous) => ({ ...previous, [line]: checked }));
        if (!onToggle) return;
        void (async () => {
            try {
                await onToggle(line, checked);
            } catch {
                // 保存失败：还原本次勾选，提示由调用方给出
                setOptimistic((previous) => {
                    if (!(line in previous)) return previous;
                    const next = { ...previous };
                    delete next[line];
                    return next;
                });
            }
        })();
    };

    return (
        <div className="mt-4 rounded-lg border bg-muted/30 p-4">
            <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <ClipboardCheck className="h-4 w-4 text-primary" />
                {t.selfCheck.title}
            </h4>
            <ul className="space-y-2">
                {lines.map((line) => (
                    <li key={line} className="flex items-start gap-2">
                        <Checkbox
                            checked={checkedOf(line)}
                            disabled={disabled}
                            onCheckedChange={(value) => handleToggle(line, value === true)}
                            aria-label={line}
                            className="mt-0.5 h-4 w-4"
                        />
                        <div className="min-w-0 flex-1 text-sm">
                            <MarkdownRenderer content={line} />
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
}

interface AnalysisContentProps {
    /** 解析正文（可能包含末尾的自查清单） */
    content: string | null | undefined;
    /** 已保存的勾选状态；不传时复选框只在页面内生效 */
    saved?: Record<string, boolean>;
    /** 勾选/取消时回调；返回失败的 Promise 时组件还原本次勾选 */
    onToggle?: (line: string, checked: boolean) => void | Promise<void>;
    disabled?: boolean;
    /** 传给解析正文的样式类 */
    className?: string;
}

/** 解析正文 + 自查清单复选框（详情、练习与复习答题共用） */
export function AnalysisContent({ content, saved, onToggle, disabled = false, className }: AnalysisContentProps) {
    const split = splitSelfCheck(content);
    return (
        <>
            {split.body && <MarkdownRenderer content={split.body} className={className} />}
            <SelfCheckList lines={split.lines} saved={saved} onToggle={onToggle} disabled={disabled} />
        </>
    );
}
