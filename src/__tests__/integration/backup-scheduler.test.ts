/**
 * 自动备份调度：无管理员时跳过；有管理员时写出 JSON，并沿用保留策略
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const mocks = vi.hoisted(() => ({
    findFirst: vi.fn(),
    buildBackupFile: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ prisma: { user: { findFirst: mocks.findFirst } } }));
vi.mock('@/lib/backup/export-data', () => ({ buildBackupFile: mocks.buildBackupFile }));
vi.mock('@/lib/config', () => ({ getAppTimeZone: () => 'Asia/Shanghai' }));

import { runScheduledBackup } from '@/lib/backup/scheduler';

let directory: string;

beforeEach(() => {
    vi.clearAllMocks();
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-backup-scheduler-'));
    process.env.BACKUP_DIR = directory;
    process.env.BACKUP_RETENTION = '12';
});

afterEach(() => {
    delete process.env.BACKUP_DIR;
    delete process.env.BACKUP_RETENTION;
    rmSync(directory, { recursive: true, force: true });
});

describe('runScheduledBackup', () => {
    it('没有可用管理员时跳过，不写文件', async () => {
        mocks.findFirst.mockResolvedValue(null);

        await expect(runScheduledBackup(new Date('2026-11-22T18:00:00Z'))).resolves.toBeNull();
        expect(mocks.buildBackupFile).not.toHaveBeenCalled();
        expect(readdirSync(directory)).toEqual([]);
    });

    it('有管理员时导出全部数据并写成按周一命名的 JSON', async () => {
        const admin = { id: 'admin-1', email: 'admin@example.com', role: 'admin' };
        mocks.findFirst.mockResolvedValue(admin);
        mocks.buildBackupFile.mockResolvedValue({ version: 20, scope: 'all', errorItems: [] });

        const file = await runScheduledBackup(new Date('2026-11-22T18:00:00Z'));

        expect(mocks.buildBackupFile).toHaveBeenCalledWith(admin, true);
        expect(file).toBe(join(directory, 'backup-all-20261123-020000.json'));
        expect(JSON.parse(readFileSync(file!, 'utf8'))).toMatchObject({ version: 20, scope: 'all' });
    });
});
