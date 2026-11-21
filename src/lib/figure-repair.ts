import "server-only";

import { prisma } from "@/lib/prisma";
import { getAIService } from "@/lib/ai";
import { prepareFigureImage } from "@/lib/ai/figure-image";
import { sanitizeFigureImage } from "@/lib/figure-image";
import { createLogger } from "@/lib/logger";
import { startBackgroundTask } from "@/lib/background-tasks";
import type { BackgroundTaskHandle } from "@/lib/background-tasks";

const logger = createLogger('figure-repair');

// 批量修复配图时同时处理的题目数
const CONCURRENCY = 2;

/** 题干提到配图的关键词：识别时漏判配图的题目也纳入修复范围（如「如图」「如下左图」「图示」） */
const FIGURE_HINT = /如.{0,2}图|图示|图中/;

const DATA_IMAGE_URL = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i;

export interface FigureRepairJobStatus {
    subjectId: string;
    total: number;
    done: number;
    failed: number;
    running: boolean;
    startedAt: string;
    finishedAt: string | null;
}

/** 待修复的题目：已有裁剪原配图时只需切换来源，其余用 AI 在原图中重新定位 */
interface RepairTarget {
    id: string;
    questionText: string | null;
    figureImage: string | null;
    originalImageUrl: string;
}

/**
 * 修复一道题的配图：已有裁剪原配图时直接切换来源为「原图」；
 * 否则在原题图片中用 AI 定位配图区域，服务端裁剪后保存为原配图并切换来源。
 * 不修改题目文字、解答和已有的 AI 重绘，失败时保持原样。
 */
async function repairFigure(userId: string, item: RepairTarget): Promise<void> {
    const existing = sanitizeFigureImage(item.figureImage);
    if (existing) {
        await prisma.errorItem.update({ where: { id: item.id }, data: { figureSource: 'image' } });
        return;
    }

    const match = item.originalImageUrl.match(DATA_IMAGE_URL);
    if (!match) throw new Error('NO_ORIGINAL_IMAGE');

    const ai = await getAIService({ userId, kind: 'figure' });
    const { box } = await ai.locateFigureBox(match[2], match[1], item.questionText);
    if (!box) throw new Error('FIGURE_NOT_FOUND');

    const image = await prepareFigureImage(match[2], match[1], box);
    // sharp 不可用或图片无法解码时不保存，避免把整张原图错当成配图
    if (!image.cropped) throw new Error('FIGURE_CROP_UNAVAILABLE');
    const figureImage = sanitizeFigureImage(`data:image/png;base64,${image.base64}`);
    if (!figureImage) throw new Error('FIGURE_IMAGE_TOO_LARGE');

    await prisma.errorItem.update({
        where: { id: item.id },
        data: { hasFigure: true, figureImage, figureSource: 'image' },
    });
}

// 后台批量任务：按「用户 + 错题本」记录，进程重启后丢失（可重新发起）
const jobs = new Map<string, FigureRepairJobStatus>();
const jobKey = (userId: string, subjectId: string) => `${userId}:${subjectId}`;

export function getFigureRepairJob(userId: string, subjectId: string): FigureRepairJobStatus | null {
    return jobs.get(jobKey(userId, subjectId)) ?? null;
}

/**
 * 在后台批量修复错题本中的配图：只处理有配图或题干提到图形的题目，
 * 逐题重新定位并保存裁剪出的原配图（配图来源切为「原图」）。
 *
 * taskHandle 为路由层用 reserveBackgroundTask 预占的句柄（按 target 防重复），
 * 传入时用它替代内部自建的后台任务登记，便于路由层在额度不足等场景统一 cancel。
 */
export async function startFigureRepairJob(userId: string, subjectId: string, taskHandle?: BackgroundTaskHandle): Promise<FigureRepairJobStatus> {
    const key = jobKey(userId, subjectId);
    const existing = jobs.get(key);
    if (existing?.running) {
        taskHandle?.cancel();
        return existing;
    }

    const items = await prisma.errorItem.findMany({
        where: { userId, subjectId, originalImageUrl: { not: '' } },
        select: { id: true, hasFigure: true, questionText: true, figureImage: true, originalImageUrl: true },
        orderBy: { createdAt: 'asc' },
    });
    const targets: RepairTarget[] = items.filter((item) => item.hasFigure || FIGURE_HINT.test(item.questionText ?? ''));
    const status: FigureRepairJobStatus = {
        subjectId,
        total: targets.length,
        done: 0,
        failed: 0,
        running: targets.length > 0,
        startedAt: new Date().toISOString(),
        finishedAt: targets.length > 0 ? null : new Date().toISOString(),
    };
    jobs.set(key, status);

    const notebook = await prisma.subject.findUnique({ where: { id: subjectId }, select: { name: true } });
    const task = taskHandle ?? startBackgroundTask({ userId, kind: 'figure_repair', subject: notebook?.name ?? null, link: `/notebooks/${subjectId}`, total: targets.length });
    if (targets.length === 0) {
        // 没有需要修复的题目：立即成功结束
        task.succeed();
    }

    const queue = [...targets];
    const worker = async () => {
        while (queue.length > 0) {
            const item = queue.shift()!;
            try {
                await repairFigure(userId, item);
            } catch (error) {
                status.failed++;
                logger.warn({ errorItemId: item.id, error: error instanceof Error ? error.message : String(error) }, 'Figure repair failed');
            } finally {
                status.done++;
                task.setProgress(status.done, status.total, status.failed);
            }
        }
    };
    void Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker)).finally(() => {
        status.running = false;
        status.finishedAt = new Date().toISOString();
        if (status.total > 0 && status.failed === status.total) task.fail('ALL_FAILED');
        else task.succeed();
        logger.info({ subjectId, total: status.total, failed: status.failed }, 'Figure repair job finished');
    });

    return status;
}
