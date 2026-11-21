import "server-only";

import fs from "node:fs/promises";
import path from "node:path";
import { createLogger } from "@/lib/logger";
import { backupFileName, parseBackupRetention, selectExpiredBackups } from "./weekly-schedule";

const logger = createLogger('backup:file');

/** 默认备份目录：项目目录下的 backup/；安装包可用 BACKUP_DIR 指向可写的数据目录 */
export function getBackupDir(): string {
    const configured = process.env.BACKUP_DIR?.trim();
    return configured ? path.resolve(configured) : path.join(process.cwd(), "backup");
}

/** 备份文件名前缀，与 weekly-schedule 的命名规则一致 */
const BACKUP_PREFIX = "backup-all-";
const BACKUP_SUFFIX = ".json";

export interface WrittenBackup {
    file: string;
    bytes: number;
    /** 因超过保留份数而删除的旧备份 */
    pruned: string[];
}

/** 目录中最新的自动备份修改时间；没有备份或目录不存在时返回 null */
export async function latestBackupMtime(dir = getBackupDir()): Promise<number | null> {
    try {
        const names = await fs.readdir(dir);
        const backups = names.filter((name) => name.startsWith(BACKUP_PREFIX) && name.endsWith(BACKUP_SUFFIX));
        if (backups.length === 0) return null;
        const stats = await Promise.all(backups.map((name) => fs.stat(path.join(dir, name)).catch(() => null)));
        const times = stats.map((stat) => stat?.mtimeMs ?? 0);
        return Math.max(...times);
    } catch {
        return null;
    }
}

/**
 * 把备份写入目录并清理超过保留份数的旧文件。
 * 文件先写临时文件再重命名，避免备份过程中被读到半截 JSON；
 * 备份含全部题目原图与账户数据，目录与文件分别限制为 0700 / 0600。
 */
export async function writeBackupSnapshot(
    data: unknown,
    options: { dir?: string; now?: Date; timeZone: string; retention?: number },
): Promise<WrittenBackup> {
    const dir = options.dir ?? getBackupDir();
    const now = options.now ?? new Date();
    const retention = options.retention ?? parseBackupRetention(process.env.BACKUP_RETENTION);

    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, backupFileName(now, options.timeZone));
    const temp = `${file}.${process.pid}.tmp`;
    const json = JSON.stringify(data);
    try {
        await fs.writeFile(temp, json, { mode: 0o600 });
        // 某些文件系统会忽略 writeFile 的 mode（受 umask 影响），再显式设置一次
        await fs.chmod(temp, 0o600).catch(() => undefined);
        await fs.rename(temp, file);
    } catch (error) {
        await fs.rm(temp, { force: true }).catch(() => undefined);
        throw error;
    }

    const names = await fs.readdir(dir).catch(() => [] as string[]);
    const expired = selectExpiredBackups(names, retention);
    const pruned: string[] = [];
    for (const name of expired) {
        try {
            await fs.rm(path.join(dir, name), { force: true });
            pruned.push(name);
        } catch (error) {
            logger.warn({ error, name }, 'Failed to remove expired backup');
        }
    }

    return { file, bytes: Buffer.byteLength(json), pruned };
}
