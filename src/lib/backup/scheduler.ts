/**
 * 每周自动备份：周一凌晨 2 点（应用时区）把全部用户数据导出为 JSON，写入项目目录的 backup/。
 *
 * 调度方式与遥测、识别任务清理一致：服务启动后定时检查，不依赖用户打开页面。
 * 服务在周一 2 点时未运行、之后才启动时，会在启动后补做一次；已有本周备份时不重复执行。
 * 备份内容与管理员「导出全部数据」完全一致，保留最近 BACKUP_RETENTION 份（默认 12）。
 */
import "server-only";

import { prisma } from "@/lib/prisma";
import { getAppTimeZone } from "@/lib/config";
import { createLogger } from "@/lib/logger";
import { buildBackupFile } from "./export-data";
import { getBackupDir, latestBackupMtime, writeBackupSnapshot } from "./backup-file";
import { isWeeklyBackupDue, nextWeeklyRunDate, parseBackupRetention } from "./weekly-schedule";

const logger = createLogger('backup:scheduler');

/** 启动后等 2 分钟再检查，避开启动迁移与初始化；之后每 10 分钟检查一次 */
const FIRST_CHECK_DELAY_MS = 2 * 60 * 1000;
const CHECK_INTERVAL_MS = 10 * 60 * 1000;

const scheduler = globalThis as typeof globalThis & {
    __weeklyBackupSchedulerStarted?: boolean;
    __weeklyBackupRunning?: boolean;
};

/**
 * 执行一次全量备份并写入文件。
 * 没有可用管理员时跳过（全量导出需要一个管理员作为导出主体），返回 null。
 */
export async function runScheduledBackup(now = new Date()): Promise<string | null> {
    const admin = await prisma.user.findFirst({
        where: { role: "admin", isActive: true },
        orderBy: { createdAt: "asc" },
    });
    if (!admin) {
        logger.warn("Skipped scheduled backup: no active admin account");
        return null;
    }

    const timeZone = getAppTimeZone();
    const data = await buildBackupFile(admin, true);
    const written = await writeBackupSnapshot(data, {
        dir: getBackupDir(),
        now,
        timeZone,
        retention: parseBackupRetention(process.env.BACKUP_RETENTION),
    });
    logger.info({
        file: written.file,
        bytes: written.bytes,
        pruned: written.pruned.length,
        errorItems: data.errorItems.length,
    }, 'Scheduled backup written');
    return written.file;
}

/** 是否到了该备份的时间；已有本周备份时跳过 */
async function backupDue(now = new Date()): Promise<boolean> {
    const last = await latestBackupMtime(getBackupDir());
    return isWeeklyBackupDue(now, getAppTimeZone(), last);
}

async function checkAndRun(): Promise<void> {
    if (scheduler.__weeklyBackupRunning) return;
    scheduler.__weeklyBackupRunning = true;
    try {
        if (!(await backupDue())) return;
        await runScheduledBackup();
    } catch (error) {
        // 失败后保留本周未完成状态，下一次检查（10 分钟后）重试
        logger.warn({ error }, 'Scheduled backup failed');
    } finally {
        scheduler.__weeklyBackupRunning = false;
    }
}

/** 在常驻进程中启动自动备份；重复调用无副作用，构建阶段与 Vercel 等无持久文件系统的环境跳过 */
export function startWeeklyBackupScheduler(): void {
    if (scheduler.__weeklyBackupSchedulerStarted) return;
    if (process.env.NEXT_PHASE === "phase-production-build" || process.env.VERCEL) return;
    scheduler.__weeklyBackupSchedulerStarted = true;

    const timeZone = getAppTimeZone();
    const next = nextWeeklyRunDate(new Date(), timeZone);
    logger.info({ dir: getBackupDir(), timeZone, nextRunAt: next.toISOString(), retention: parseBackupRetention(process.env.BACKUP_RETENTION) }, 'Weekly backup scheduler started');

    setTimeout(() => void checkAndRun(), FIRST_CHECK_DELAY_MS).unref?.();
    setInterval(() => void checkAndRun(), CHECK_INTERVAL_MS).unref?.();
}
