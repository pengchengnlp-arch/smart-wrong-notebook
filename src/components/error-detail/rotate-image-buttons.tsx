"use client";

import { useState } from "react";
import { Loader2, RotateCcw, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import type { FigureRotateDirection } from "@/lib/figure-svg";

interface RotateOriginalImagePayload {
    originalImageUrl: string;
    figureImage?: string | null;
    figureSvg?: string | null;
}

interface RotateImageButtonsProps {
    errorItemId: string;
    /** 旋转保存成功：用服务端返回的新图片更新页面状态 */
    onUpdated: (patch: RotateOriginalImagePayload) => void;
    /** 其他操作进行中时禁用 */
    disabled?: boolean;
}

/**
 * 原题图片旋转 90°（左转逆时针、右转顺时针），每次点击立即覆盖保存；
 * 裁剪原配图与 AI 重绘配图同步旋转。旋转会重新编码图片，不可撤销。
 */
export function RotateImageButtons({ errorItemId, onUpdated, disabled }: RotateImageButtonsProps) {
    const { t } = useLanguage();
    const [rotating, setRotating] = useState<FigureRotateDirection | null>(null);

    const rotate = async (direction: FigureRotateDirection) => {
        if (rotating) return;
        setRotating(direction);
        try {
            const result = await apiClient.post<RotateOriginalImagePayload>(`/api/error-items/${errorItemId}/image/rotate`, { direction });
            onUpdated(result);
            toast.success(t.figure.rotateDone);
        } catch (error) {
            const code = (error as { data?: { message?: string } })?.data?.message;
            frontendLogger.error('[RotateImage]', 'Failed to rotate original image', { code });
            toast.error(code === "NO_ORIGINAL_IMAGE" ? t.figure.rotateNoImage : t.figure.rotateFailed);
        } finally {
            setRotating(null);
        }
    };

    const busy = rotating !== null;
    return (
        <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => void rotate('left')} disabled={disabled || busy} className="flex items-center gap-2">
                {rotating === 'left' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                {t.figure.rotateLeft}
            </Button>
            <Button variant="outline" size="sm" onClick={() => void rotate('right')} disabled={disabled || busy} className="flex items-center gap-2">
                {rotating === 'right' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCw className="h-4 w-4" />}
                {t.figure.rotateRight}
            </Button>
        </div>
    );
}
