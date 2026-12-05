"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareFallbackDialog } from "@/components/share-fallback-dialog";
import { WeChatShareGuide } from "@/components/wechat-share-guide";
import { useLanguage } from "@/contexts/LanguageContext";
import { shareCurrentPage } from "@/lib/share-page";
import type { ManualCopySharePayload, WeChatShareGuidePayload } from "@/lib/share-page";

/** 设置中的「分享本页」入口：本 fork 保留右上角退出按钮，把分享放到账户设置 */
export function ShareButton() {
    const { t } = useLanguage();
    const [weChatGuide, setWeChatGuide] = useState<WeChatShareGuidePayload | null>(null);
    const [manualShare, setManualShare] = useState<ManualCopySharePayload | null>(null);

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
            <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-sm font-medium">
                    <Share2 className="h-4 w-4" />
                    {t.app.share}
                </div>
                <p className="text-xs text-muted-foreground">{t.app.shareCopyManual}</p>
            </div>
            <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void shareCurrentPage({
                    fallbackTitle: t.app.title,
                    copiedMessage: t.app.shareCopied,
                    manualCopyPrompt: t.app.shareCopyManual,
                    wechatGuideMessage: t.app.shareWeChatToast,
                    onWeChatGuide: setWeChatGuide,
                    onManualCopy: setManualShare,
                })}
            >
                <Share2 className="mr-2 h-4 w-4" />
                {t.app.share}
            </Button>
            <WeChatShareGuide guide={weChatGuide} onClose={() => setWeChatGuide(null)} />
            <ShareFallbackDialog target={manualShare} onClose={() => setManualShare(null)} />
        </div>
    );
}
