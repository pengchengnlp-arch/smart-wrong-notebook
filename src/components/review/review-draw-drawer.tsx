"use client";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ReviewDrawForm } from "@/components/review/review-draw-form";
import { useLanguage } from "@/contexts/LanguageContext";
import type { ReviewQuestionItem } from "@/types/api";

interface ReviewDrawDrawerProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** 抽到题目后交给复习会话 */
    onDrawn: (items: ReviewQuestionItem[]) => void;
}

/** 右侧抽屉式复习抽题面板：与组卷抽屉保持一致的交互 */
export function ReviewDrawDrawer({ open, onOpenChange, onDrawn }: ReviewDrawDrawerProps) {
    const { t } = useLanguage();
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="inset-y-0 left-auto right-0 m-0 flex h-full max-h-none w-full max-w-xl flex-col gap-0 rounded-none border-l p-0 data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right">
                <div className="border-b px-4 py-3 pr-12">
                    <DialogTitle className="text-lg">{t.review.drawTitle}</DialogTitle>
                    <p className="mt-1 text-sm text-muted-foreground">{t.review.drawSubtitle}</p>
                </div>
                <div className="flex-1 overflow-y-auto p-4">
                    <ReviewDrawForm onClose={() => onOpenChange(false)} onDrawn={onDrawn} />
                </div>
            </DialogContent>
        </Dialog>
    );
}
