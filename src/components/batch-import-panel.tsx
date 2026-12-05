"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Layers, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { frontendLogger } from "@/lib/frontend-logger";
import { getAnalysisErrorMessage } from "@/lib/question/analysis-error";
import { createImportBatch, startImportBatch } from "@/lib/import/import-batch-client";
import { MAX_SPLIT_QUESTIONS } from "@/lib/question-split/text";
import type { BatchImage } from "@/lib/hooks/use-question-import";

interface BatchImportPanelProps {
    /** 已从原图裁剪并压缩好的各题图片 */
    images: BatchImage[];
    /** 指定错题本；为空时按 AI 识别的学科匹配或新建错题本 */
    subjectId?: string | null;
    /** 错题来源（选填），写入各题 */
    source?: string | null;
    onClose: () => void;
}

/**
 * 手工框选的多题：每题一张裁剪图 → 创建图片批次并立即开始解析 → 进入批次页。
 * 解析完成后按「导入前人工确认」进入待校对（逐题核对 AI 识别的题干与答案）或直接入库，
 * 识别在服务端进行，离开页面后仍可从「识别任务」取回同一批结果。
 */
export function BatchImportPanel({ images, subjectId, source, onClose }: BatchImportPanelProps) {
    const { t, language } = useLanguage();
    const router = useRouter();
    const [creating, setCreating] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const startedRef = useRef(false);
    // 创建成功但开始失败时保留批次编号，重试不再重复创建
    const batchRef = useRef<{ id: string; version: number } | null>(null);

    const run = useCallback(async () => {
        // 一次最多创建一批题（与服务端上限一致），超限时不提交，提示分次框选
        if (images.length === 0 || images.length > MAX_SPLIT_QUESTIONS) {
            setCreating(false);
            return;
        }
        setCreating(true);
        setError(null);
        try {
            let batch = batchRef.current;
            if (!batch) {
                const created = await createImportBatch({
                    source: "image",
                    language,
                    subjectId,
                    targetSubjectId: subjectId,
                    questionSource: source,
                    items: images.map((image) => ({ text: "", image: image.dataUrl })),
                });
                batch = { id: created.id, version: created.version };
                batchRef.current = batch;
            }
            // 开始失败（如额度不足）时仍进入批次页：由页面展示原因并允许重试或放弃
            try {
                await startImportBatch(batch.id, batch.version);
            } catch (startError) {
                frontendLogger.warn("[BatchImport]", "Start manual batch failed", { error: startError, batchId: batch.id });
            }
            // 先清空已上传的裁剪图：浏览器后退回到录入页时不会重复创建同一批
            onClose();
            router.push(`/import-batches/${batch.id}`);
        } catch (err) {
            frontendLogger.error("[BatchImport]", "Create manual batch failed", { error: err, questions: images.length });
            setCreating(false);
            setError(getAnalysisErrorMessage(err, t));
        }
    }, [images, language, subjectId, source, router, t, onClose]);

    useEffect(() => {
        if (startedRef.current) return;
        startedRef.current = true;
        void run();
    }, [run]);

    const tooMany = images.length > MAX_SPLIT_QUESTIONS;

    return (
        <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
                <CardTitle className="text-base">{t.batchImport.title}</CardTitle>
                <span className="text-sm text-muted-foreground">
                    {t.batchImport.regionCount.replace("{count}", String(images.length))}
                </span>
            </CardHeader>
            <CardContent className="space-y-4">
                <p className="text-xs text-muted-foreground" data-testid="batch-upload-progress">
                    {creating ? t.batchImport.creating.replace("{count}", String(images.length)) : error}
                </p>
                {tooMany && <p className="text-sm text-destructive">{t.batchImport.tooMany.replace("{count}", String(MAX_SPLIT_QUESTIONS))}</p>}
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {images.map((image, index) => (
                        <li key={index} className="flex gap-3 rounded-lg border p-3">
                            <img src={image.dataUrl} alt="" className="h-20 w-20 shrink-0 rounded object-contain bg-muted" />
                            <div className="min-w-0 flex-1 space-y-1 text-sm">
                                <div className="font-medium">{t.batchImport.question.replace("{index}", String(index + 1))}</div>
                                <span className="flex items-center gap-1 text-muted-foreground">
                                    {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                                    {error ? <AlertCircle className="h-4 w-4 text-destructive" /> : null}
                                    {error ? t.batchImport.status.failed : t.batchImport.status.uploading}
                                </span>
                            </div>
                        </li>
                    ))}
                </ul>
                {!creating && (
                    <p className="flex items-start gap-1 text-xs text-muted-foreground">
                        <Layers className="mt-0.5 h-3 w-3 shrink-0" />
                        {t.batchImport.manualBatchHint}
                    </p>
                )}
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    {error && (
                        <Button onClick={() => void run()} disabled={creating}>
                            <RotateCcw className="mr-2 h-4 w-4" />
                            {t.batchImport.retry}
                        </Button>
                    )}
                    <Button variant="outline" onClick={onClose} disabled={creating}>
                        {t.common.cancel}
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}
