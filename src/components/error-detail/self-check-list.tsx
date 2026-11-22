"use client";

import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Checkbox } from "@/components/ui/checkbox";
import { useLanguage } from "@/contexts/LanguageContext";

interface SelfCheckListProps {
    /** 清单条目文本（含行内公式） */
    lines: string[];
    /** 已保存的勾选状态（按行文本匹配） */
    saved: Record<string, boolean>;
    /** 勾选/取消时回调（保存失败时由父组件还原） */
    onToggle: (line: string, checked: boolean) => void;
    disabled?: boolean;
}

/** 解析末尾的「自查清单」：每条前面的方框渲染为可勾选的复选框 */
export function SelfCheckList({ lines, saved, onToggle, disabled = false }: SelfCheckListProps) {
    const { t } = useLanguage();
    const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});

    if (lines.length === 0) return null;

    const checkedOf = (line: string) => optimistic[line] ?? saved[line] ?? false;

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
                            onCheckedChange={(value) => {
                                const checked = value === true;
                                setOptimistic((previous) => ({ ...previous, [line]: checked }));
                                onToggle(line, checked);
                            }}
                            aria-label={line}
                            className="mt-0.5 h-4 w-4"
                        />
                        <span className="min-w-0 flex-1 text-sm">
                            <MarkdownRenderer content={line} />
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
