// @vitest-environment node
/**
 * 掌握状态机与复习调度的真实 SQLite 回归：
 * - 同日做对不升级；
 * - 72 小时后做对进入 85% 待复测；
 * - 再过 72 小时做对确认已掌握；
 * - 已确认后做错回到 15%；
 * - 今日待复习受每日预算限制并返回 suggestedTotal。
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    prisma: undefined as PrismaClient | undefined,
    session: { user: { id: 'flow-user', email: 'flow@example.com', role: 'user' }, expires: '2099-01-01' },
}));

vi.mock('@/lib/prisma', () => ({ get prisma() { return mocks.prisma; } }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => mocks.session) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/config', () => ({ getAppTimeZone: () => 'Asia/Shanghai' }));
vi.mock('@/lib/logger', () => ({ createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));

import { refreshErrorItemMastery } from '@/lib/mastery';
import { GET as REVIEW_DUE } from '@/app/api/review/due/route';
import { GET as MISTAKE_REASONS } from '@/app/api/stats/mistake-reasons/route';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let database: PrismaClient;
let directory: string;
let now: number;

beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-mastery-flow-'));
    const url = `file:${join(directory, 'test.db')}`;
    execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
        env: { ...process.env, DATABASE_URL: url },
        stdio: 'pipe',
    });
    database = new PrismaClient({ datasources: { db: { url } } });
    mocks.prisma = database;
    now = Date.now();
    await database.user.create({
        data: { id: 'flow-user', email: 'flow@example.com', password: 'test-only', masteryThreshold: 85, dailyReviewBudget: 5 },
    });
    await database.subject.create({ data: { id: 'math', name: '数学', stage: 'primary', subjectKey: 'math', userId: 'flow-user' } });
}, 120000);

afterAll(async () => {
    mocks.prisma = undefined;
    await database.$disconnect();
    rmSync(directory, { recursive: true, force: true });
});

async function createItem(id: string, createdAt: number) {
    await database.errorItem.create({
        data: { id, shortId: id, userId: 'flow-user', subjectId: 'math', originalImageUrl: '', questionText: id, createdAt: new Date(createdAt) },
    });
}

async function addRecord(id: string, errorItemId: string, result: 'correct' | 'wrong' | 'not_attempted', createdAt: number) {
    await database.practiceRecord.create({
        data: { id, userId: 'flow-user', errorItemId, result, createdAt: new Date(createdAt) },
    });
}

describe('掌握状态机（真实 SQLite）', () => {
    it('同日做对不升级，72 小时后做对进入待复测，再过 72 小时确认', async () => {
        const started = now - 5 * DAY;
        await createItem('flow-a', started);
        await addRecord('r1', 'flow-a', 'wrong', started);
        await addRecord('r2', 'flow-a', 'correct', started + HOUR);
        await refreshErrorItemMastery('flow-a');

        let item = await database.errorItem.findUniqueOrThrow({ where: { id: 'flow-a' } });
        expect(item.masteryLevel).toBe(1);
        expect(item.masteryProbability).toBe(0.15);
        const early = await database.practiceRecord.findUniqueOrThrow({ where: { id: 'r2' } });
        expect(early.masteryEffective).toBe(false);
        expect(item.retestAvailableAt?.getTime()).toBe((started + 72 * HOUR));
        expect(item.retestDueAt).toBeNull();

        await addRecord('r3', 'flow-a', 'correct', started + 73 * HOUR);
        await refreshErrorItemMastery('flow-a');
        item = await database.errorItem.findUniqueOrThrow({ where: { id: 'flow-a' } });
        expect(item.masteryLevel).toBe(1);
        expect(item.masteryProbability).toBe(0.85);
        expect(item.reviewConfirmedAt).toBeNull();
        expect(item.retestAvailableAt?.getTime()).toBe(started + 73 * HOUR + 72 * HOUR);
        expect(item.retestDueAt).not.toBeNull();
        const effective = await database.practiceRecord.findUniqueOrThrow({ where: { id: 'r3' } });
        expect(effective.masteryEffective).toBe(true);

        await addRecord('r4', 'flow-a', 'correct', started + 146 * HOUR);
        await refreshErrorItemMastery('flow-a');
        item = await database.errorItem.findUniqueOrThrow({ where: { id: 'flow-a' } });
        expect(item.masteryLevel).toBe(2);
        expect(item.masteryProbability).toBe(0.85);
        expect(item.reviewConfirmedAt).not.toBeNull();
        expect(item.retestAvailableAt).toBeNull();
        expect(item.retestDueAt).toBeNull();
    });

    it('已确认后做错回到 15%，并清除确认', async () => {
        await addRecord('r5', 'flow-a', 'wrong', now - DAY);
        await refreshErrorItemMastery('flow-a');
        const item = await database.errorItem.findUniqueOrThrow({ where: { id: 'flow-a' } });
        expect(item.masteryLevel).toBe(1);
        expect(item.masteryProbability).toBe(0.15);
        expect(item.reviewConfirmedAt).toBeNull();
        expect(item.masteryLockUntil).not.toBeNull();
    });
});

describe('今日待复习预算', () => {
    it('返回全部到期数，并用 suggestedTotal 限制今日建议', async () => {
        for (let i = 0; i < 8; i++) {
            await createItem(`flow-due-${i}`, now - 10 * DAY);
            await addRecord(`flow-due-record-${i}`, `flow-due-${i}`, 'wrong', now - 5 * DAY);
            await refreshErrorItemMastery(`flow-due-${i}`);
        }

        const response = await REVIEW_DUE(new Request('http://localhost/api/review/due?page=1&pageSize=100'));
        expect(response.status).toBe(200);
        const data = await response.json();
        expect(data.total).toBeGreaterThanOrEqual(8);
        expect(data.dailyReviewBudget).toBe(5);
        expect(data.suggestedTotal).toBe(5);
        // 15% 做错题优先级为 2，排在 85% 待复测（优先级 4）前面
        expect(data.items[0].masteryStatus).toBe('reviewing');
    });
});

describe('错因统计', () => {
    it('优先使用结构化错因，旧文本可解析，无法识别归入未分类', async () => {
        await database.subject.create({ data: { id: 'reason-subject', name: '错因本', stage: 'primary', subjectKey: 'math', userId: 'flow-user' } });
        await database.errorItem.create({ data: { id: 'flow-reason', shortId: 'flow-reason', userId: 'flow-user', subjectId: 'reason-subject', originalImageUrl: '', questionText: 'reason', createdAt: new Date(now - 10 * DAY) } });
        await database.practiceRecord.createMany({
            data: [
                { id: 'flow-reason-1', userId: 'flow-user', errorItemId: 'flow-reason', result: 'wrong', createdAt: new Date(now - 2 * DAY), mistakeReasonKeys: '["concept","misread"]' },
                { id: 'flow-reason-2', userId: 'flow-user', errorItemId: 'flow-reason', result: 'wrong', createdAt: new Date(now - 2 * DAY), mistakeAnalysis: '运算错误、粗心大意' },
                { id: 'flow-reason-3', userId: 'flow-user', errorItemId: 'flow-reason', result: 'not_attempted', createdAt: new Date(now - 2 * DAY), mistakeAnalysis: '这是一段无法识别的旧分析' },
            ],
        });

        const response = await MISTAKE_REASONS(new Request('http://localhost/api/stats/mistake-reasons?range=30d&subjectId=reason-subject'));
        expect(response.status).toBe(200);
        const data = await response.json();
        expect(data.total).toBe(3);
        const counts = Object.fromEntries(data.items.map((item: { key: string; count: number }) => [item.key, item.count]));
        expect(counts.concept).toBe(1);
        expect(counts.misread).toBe(1);
        expect(counts.calculation).toBe(1);
        expect(counts.careless).toBe(1);
        expect(counts.unknown).toBe(1);
    });
});
