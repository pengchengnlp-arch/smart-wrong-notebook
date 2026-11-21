/**
 * 每周自动备份：周一 02:00（应用时区）的时间计算、文件命名与保留策略
 */
import { describe, it, expect } from 'vitest';
import {
    backupFileName,
    isWeeklyBackupDue,
    mostRecentWeeklyRunDate,
    nextWeeklyRunDate,
    parseBackupRetention,
    selectExpiredBackups,
    DEFAULT_BACKUP_RETENTION,
} from '@/lib/backup/weekly-schedule';

const TZ = 'Asia/Shanghai';
/** 2026-11-23 是周一；北京时间 02:00 = UTC 前一天 18:00 */
const MONDAY_2AM = new Date('2026-11-22T18:00:00.000Z');

describe('nextWeeklyRunDate', () => {
    it('周一 02:00 之前返回当天 02:00', () => {
        const now = new Date('2026-11-22T17:00:00.000Z'); // 周一 01:00
        expect(nextWeeklyRunDate(now, TZ).toISOString()).toBe(MONDAY_2AM.toISOString());
    });

    it('周一 02:00 之后返回下周一', () => {
        const now = new Date('2026-11-22T19:00:00.000Z'); // 周一 03:00
        expect(nextWeeklyRunDate(now, TZ).toISOString()).toBe('2026-11-29T18:00:00.000Z');
    });

    it('周日晚上返回第二天凌晨', () => {
        const now = new Date('2026-11-22T15:00:00.000Z'); // 周日 23:00
        expect(nextWeeklyRunDate(now, TZ).toISOString()).toBe(MONDAY_2AM.toISOString());
    });

    it('严格晚于当前时间：正好 02:00 时跳到下周', () => {
        expect(nextWeeklyRunDate(MONDAY_2AM, TZ).toISOString()).toBe('2026-11-29T18:00:00.000Z');
    });
});

describe('mostRecentWeeklyRunDate', () => {
    it('周一 02:00 之前取上周一', () => {
        const now = new Date('2026-11-22T17:00:00.000Z');
        expect(mostRecentWeeklyRunDate(now, TZ).toISOString()).toBe('2026-11-15T18:00:00.000Z');
    });

    it('周一 02:00 之后取本周一', () => {
        const now = new Date('2026-11-22T19:00:00.000Z');
        expect(mostRecentWeeklyRunDate(now, TZ).toISOString()).toBe(MONDAY_2AM.toISOString());
    });
});

describe('isWeeklyBackupDue', () => {
    it('从未备份过时需要备份', () => {
        expect(isWeeklyBackupDue(MONDAY_2AM, TZ, null)).toBe(true);
    });

    it('本周一 02:00 之后已有备份时不需要', () => {
        expect(isWeeklyBackupDue(new Date('2026-11-25T00:00:00.000Z'), TZ, MONDAY_2AM.getTime())).toBe(false);
    });

    it('备份早于本周一 02:00 时需要补做', () => {
        expect(isWeeklyBackupDue(new Date('2026-11-25T00:00:00.000Z'), TZ, MONDAY_2AM.getTime() - 1)).toBe(true);
    });
});

describe('backupFileName', () => {
    it('按应用时区命名，文件可被保留策略识别', () => {
        expect(backupFileName(MONDAY_2AM, TZ)).toBe('backup-all-20261123-020000.json');
    });
});

describe('保留策略', () => {
    it('默认保留 12 份，非法值回退，最大值 104', () => {
        expect(parseBackupRetention(undefined)).toBe(DEFAULT_BACKUP_RETENTION);
        expect(parseBackupRetention('abc')).toBe(DEFAULT_BACKUP_RETENTION);
        expect(parseBackupRetention('0')).toBe(DEFAULT_BACKUP_RETENTION);
        expect(parseBackupRetention('3')).toBe(3);
        expect(parseBackupRetention('999')).toBe(104);
    });

    it('只删除超出保留份数的自动备份，按文件名从旧到新删除', () => {
        const names = [
            'backup-all-20261102-020000.json',
            'backup-all-20261116-020000.json',
            'backup-all-20261123-020000.json',
            'wrong-notebook-export-2026-11-23.json',
            'backup-all-20261109-020000.json',
        ];
        // 保留最新 2 份（11-23、11-16），其余 2 份删除
        expect(selectExpiredBackups(names, 2)).toEqual([
            'backup-all-20261109-020000.json',
            'backup-all-20261102-020000.json',
        ]);
        expect(selectExpiredBackups(names, 12)).toEqual([]);
    });
});
