"use client";

import { useCallback } from "react";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/contexts/LanguageContext";
import { useStoredValue } from "@/lib/hooks/use-stored-choice";

/** 大字模式的本地偏好键；练习、复习、试卷三处共用 */
export const QUESTION_TEXT_SIZE_STORAGE_KEY = "question-text-large";

function parse(raw: string | null): boolean {
    if (raw === null) return true;
    return raw !== "false";
}

/** 是否以放大字号显示题目题干（默认开启） */
export function useQuestionTextLarge(): [boolean, (value: boolean) => void] {
    return useStoredValue<boolean>(QUESTION_TEXT_SIZE_STORAGE_KEY, parse, (value) => String(value));
}

/** 题目卡片的「大字模式」开关：只影响屏幕上的题干显示，打印与导出不变 */
export function QuestionTextSizeToggle({ className }: { className?: string }) {
    const { t } = useLanguage();
    const [large, setLarge] = useQuestionTextLarge();
    const label = large
        ? t.questionTextSize.enabled
        : t.questionTextSize.disabled;
    const toggle = useCallback((value: boolean) => setLarge(value), [setLarge]);

    return (
        <label className={`flex items-center gap-2 text-xs text-muted-foreground ${className ?? ""}`}>
            <Switch
                checked={large}
                onCheckedChange={toggle}
                aria-label={label}
                className="scale-90 data-[state=checked]:bg-primary"
            />
            <span>{label}</span>
        </label>
    );
}
