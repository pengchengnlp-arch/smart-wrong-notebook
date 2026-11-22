"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";
import { MISTAKE_REASON_KEYS } from "@/lib/practice/mistake-reasons";
import type { MistakeReasonKey } from "@/lib/practice/mistake-reasons";

interface MistakeReasonPickerProps {
    keys: MistakeReasonKey[];
    otherText: string;
    onKeysChange: (keys: MistakeReasonKey[]) => void;
    onOtherTextChange: (text: string) => void;
    disabled?: boolean;
    className?: string;
}

/** 错因多选下拉：固定原因 + 「其他原因」自由文本 */
export function MistakeReasonPicker({ keys, otherText, onKeysChange, onOtherTextChange, disabled, className }: MistakeReasonPickerProps) {
    const { t } = useLanguage();
    const texts = t.mistakeReason;
    const panelId = useId();
    const wrapperRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);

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

    const toggle = (key: MistakeReasonKey) => {
        onKeysChange(keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key]);
    };

    const summary = keys.length === 0
        ? texts.placeholder
        : keys.map((key) => texts.options[key]).join("、");

    return (
        <div ref={wrapperRef} className={cn("relative", className)}>
            <button
                type="button"
                role="combobox"
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                disabled={disabled}
                onClick={() => setOpen((previous) => !previous)}
                className={cn(
                    "flex min-h-9 w-full items-center gap-2 rounded-md border bg-background px-3 py-1.5 text-sm text-left",
                    disabled ? "cursor-not-allowed opacity-60" : "hover:bg-muted/40",
                    open && "ring-2 ring-ring/40",
                    keys.length === 0 && "text-muted-foreground",
                )}
            >
                <span className="min-w-0 flex-1 truncate">{summary}</span>
                <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
            </button>

            {open && !disabled && (
                <div id={panelId} className="absolute z-50 mt-1 w-full min-w-56 rounded-md border bg-popover p-1 shadow-lg">
                    {MISTAKE_REASON_KEYS.map((key) => {
                        const checked = keys.includes(key);
                        return (
                            <button
                                key={key}
                                type="button"
                                onClick={() => toggle(key)}
                                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                            >
                                <span className={cn(
                                    "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                                    checked ? "border-primary bg-primary text-primary-foreground" : "border-input",
                                )}>
                                    {checked && <Check className="h-3 w-3" />}
                                </span>
                                <span className="truncate">{texts.options[key]}</span>
                            </button>
                        );
                    })}
                    {keys.includes("other") && (
                        <div className="px-2 py-1.5">
                            <Input
                                autoFocus
                                value={otherText}
                                onChange={(event) => onOtherTextChange(event.target.value)}
                                placeholder={texts.otherPlaceholder}
                                className="h-8 text-sm"
                                onClick={(event) => event.stopPropagation()}
                            />
                        </div>
                    )}
                    <div className="border-t px-2 py-1.5 text-right">
                        <button
                            type="button"
                            className="text-xs font-medium text-primary hover:underline"
                            onClick={() => setOpen(false)}
                        >
                            {texts.done}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
