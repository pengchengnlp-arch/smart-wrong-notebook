/**
 * 自动备份文件写入：命名、权限、原子写入与保留份数清理
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getBackupDir, latestBackupMtime, writeBackupSnapshot } from '@/lib/backup/backup-file';

const TZ = 'Asia/Shanghai';
let directory: string;

beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-backup-'));
});

afterEach(() => {
    delete process.env.BACKUP_DIR;
    rmSync(directory, { recursive: true, force: true });
});

describe('自动备份文件', () => {
    it('按应用时区命名、写入 JSON 并限制为仅本人可读写', async () => {
        process.env.BACKUP_DIR = directory;
        const data = { version: 20, scope: 'all', errorItems: [{ id: 'e1' }] };

        const written = await writeBackupSnapshot(data, {
            dir: directory,
            now: new Date('2026-11-22T18:00:00.000Z'), // 周一 02:00（北京时间）
            timeZone: TZ,
            retention: 12,
        });

        expect(written.file).toBe(join(directory, 'backup-all-20261123-020000.json'));
        expect(JSON.parse(readFileSync(written.file, 'utf8'))).toEqual(data);
        expect(statSync(written.file).size).toBe(written.bytes);
        // 备份含全部用户数据，不能给其他用户读取
        expect(statSync(written.file).mode & 0o077).toBe(0);
        expect(readdirSync(directory)).toEqual(['backup-all-20261123-020000.json']);
        expect(await latestBackupMtime(directory)).toBeGreaterThan(0);
    });

    it('超过保留份数时删除最旧的自动备份，不动其他文件', async () => {
        process.env.BACKUP_DIR = directory;
        const times = [
            new Date('2026-11-08T18:00:00.000Z'),
            new Date('2026-11-15T18:00:00.000Z'),
            new Date('2026-11-22T18:00:00.000Z'),
        ];
        for (const now of times) {
            await writeBackupSnapshot({ now: now.toISOString() }, { dir: directory, now, timeZone: TZ, retention: 3 });
        }
        writeFileSync(join(directory, 'keep-me.txt'), 'other');
        const last = await writeBackupSnapshot({ version: 20 }, {
            dir: directory,
            now: new Date('2026-11-29T18:00:00.000Z'),
            timeZone: TZ,
            retention: 2,
        });

        const names = readdirSync(directory).sort();
        expect(names).toEqual(['backup-all-20261123-020000.json', 'backup-all-20261130-020000.json', 'keep-me.txt']);
        expect(last.pruned).toEqual([
            'backup-all-20261116-020000.json',
            'backup-all-20261109-020000.json',
        ]);
        // 没有遗留临时文件
        expect(names.some((name) => name.endsWith('.tmp'))).toBe(false);
    });

    it('默认目录为项目目录下的 backup/，可用 BACKUP_DIR 覆盖', () => {
        delete process.env.BACKUP_DIR;
        expect(getBackupDir()).toBe(join(process.cwd(), 'backup'));
        process.env.BACKUP_DIR = directory;
        expect(getBackupDir()).toBe(directory);
    });

    it('目录不存在时最新备份时间为 null', async () => {
        expect(await latestBackupMtime(join(directory, 'missing'))).toBeNull();
    });
});
