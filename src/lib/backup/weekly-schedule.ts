/**
 * 每周自动备份的时间计算、文件命名与保留策略。纯函数，前后端与测试共用。
 * 「每周一凌晨 2 点」按应用时区（设置中的时区）计算，跨夏令时也按当地日历时间。
 */
import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { formatDateTime } from "@/lib/date-time";

/** 备份运行时间：每周一 02:00（应用时区） */
export const WEEKLY_BACKUP_WEEKDAY = 1;
export const WEEKLY_BACKUP_HOUR = 2;

/** 默认保留份数：约 3 个月 */
export const DEFAULT_BACKUP_RETENTION = 12;
/** 一次读取目录时最多考虑的备份文件数 */
const MAX_RETENTION = 104;
const BACKUP_FILE_NAME = /^backup-all-\d{8}-\d{6}\.json$/;

/** 指定日期所在周的周一 02:00（应用时区），offsetWeeks 为相对当前周的周数偏移 */
function weeklyRunAt(date: Date, timeZone: string, offsetWeeks: number): Date {
    // 转到目标时区后按当地日历调整到周一 02:00，再转回真实时间
    const zoned = toZonedTime(date, timeZone);
    const daysUntilMonday = (WEEKLY_BACKUP_WEEKDAY - zoned.getDay() + 7) % 7;
    const wallTime = new Date(zoned);
    wallTime.setDate(wallTime.getDate() + daysUntilMonday + offsetWeeks * 7);
    wallTime.setHours(WEEKLY_BACKUP_HOUR, 0, 0, 0);
    return fromZonedTime(wallTime, timeZone);
}

/** 下一次自动备份时间：严格晚于 now */
export function nextWeeklyRunDate(now: Date, timeZone: string): Date {
    const candidate = weeklyRunAt(now, timeZone, 0);
    return candidate.getTime() > now.getTime() ? candidate : weeklyRunAt(now, timeZone, 1);
}

/** 最近一次应当执行的自动备份时间（含 now 之前已过的那次） */
export function mostRecentWeeklyRunDate(now: Date, timeZone: string): Date {
    const candidate = weeklyRunAt(now, timeZone, 0);
    return candidate.getTime() <= now.getTime() ? candidate : weeklyRunAt(now, timeZone, -1);
}

/** 是否需要一个新备份：从未备份过，或最近一次备份早于本应执行的周一 02:00 */
export function isWeeklyBackupDue(now: Date, timeZone: string, lastBackupAt: number | null): boolean {
    return lastBackupAt === null || lastBackupAt < mostRecentWeeklyRunDate(now, timeZone).getTime();
}

/** 自动备份文件名：backup-all-20261123-020000.json（应用时区） */
export function backupFileName(now: Date, timeZone: string): string {
    return `backup-all-${formatDateTime(now, "yyyyMMdd-HHmmss", timeZone)}.json`;
}

/** 解析保留份数：非法值回退默认值，限制在 1~104 份 */
export function parseBackupRetention(raw: string | undefined): number {
    const value = Number.parseInt(raw?.trim() ?? "", 10);
    if (!Number.isFinite(value) || value < 1) return DEFAULT_BACKUP_RETENTION;
    return Math.min(value, MAX_RETENTION);
}

/** 从目录文件列表中挑出超过保留份数、应删除的备份（按文件名时间倒序，新的保留） */
export function selectExpiredBackups(names: string[], retention: number): string[] {
    return names
        .filter((name) => BACKUP_FILE_NAME.test(name))
        .sort()
        .reverse()
        .slice(Math.max(1, retention));
}
