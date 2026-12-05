// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const source = resolve('prisma');
const groupMigration = '20261031195209_add_paper_group';
const scaleMigration = '20261031204515_add_question_figure_scale';
const relationMigration = '20261101000000_add_paper_group_relation';
const bankNameMigration = '20261210000000_question_bank_name_unique';
const migrations = readdirSync(join(source, 'migrations'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
const relatedTables = ['User', 'Subject', 'KnowledgeTag', '_ErrorItemToKnowledgeTag', 'ReviewSchedule', 'PracticeRecord', 'ExamPaper', 'ExamQuestion'];

let directory: string;
let databasePath: string;
let schemaPath: string;
let database: DatabaseSync | undefined;

function deploy(names = migrations) {
    for (const name of names) {
        cpSync(join(source, 'migrations', name), join(directory, 'migrations', name), { recursive: true });
    }
    return execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy', '--schema', schemaPath], {
        env: { ...process.env, DATABASE_URL: 'file:' + databasePath },
        encoding: 'utf8', stdio: 'pipe', timeout: 120000,
    });
}

function openDatabase() {
    database = new DatabaseSync(databasePath);
    database.exec('PRAGMA foreign_keys=ON');
    return database;
}

function closeDatabase() {
    database?.close();
    database = undefined;
}

function rows(table: string) {
    return database!.prepare('SELECT * FROM "' + table + '" ORDER BY rowid').all();
}

function seedLegacyData() {
    database!.exec(`
        INSERT INTO "User" (id, email, password, updatedAt) VALUES
            ('user-1', 'migration-one@example.com', 'test-only', '2026-10-01'),
            ('user-2', 'migration-two@example.com', 'test-only', '2026-10-02');
        INSERT INTO "Subject" (id, name, userId, updatedAt) VALUES ('math', '数学', 'user-1', '2026-10-01');
        INSERT INTO "KnowledgeTag" (id, name, subject, userId, updatedAt) VALUES ('tag', '方程', 'math', 'user-1', '2026-10-01');
        INSERT INTO "ErrorItem" (id, shortId, userId, subjectId, originalImageUrl, questionText, paperLevel, updatedAt) VALUES
            ('item-a', 'ShortA', 'user-1', 'math', 'image-a', '题目 A', 'a', '2026-10-01'),
            ('item-b', 'ShortB', 'user-1', 'math', 'image-b', '题目 B', 'b', '2026-10-02'),
            ('item-other', NULL, 'user-1', 'math', 'image-other', '其他题目', 'other', '2026-10-03'),
            ('item-invalid', NULL, 'user-1', 'math', 'image-invalid', '未知卷别', 'unknown', '2026-10-04'),
            ('item-null', NULL, 'user-1', 'math', 'image-null', '未分类', NULL, '2026-10-05'),
            ('item-user-2', NULL, 'user-2', NULL, 'image-two', '另一用户的题目', 'a', '2026-10-06');
        UPDATE "ErrorItem" SET answerText='答案', analysis='解析', wrongAnswerText='错误答案', mistakeAnalysis='错因',
            userNotes='保留笔记', difficultyStars=4, hasFigure=true, figureSvg='<svg/>', svgAnimation='<svg>动画</svg>',
            svgAnimationEn='<svg>animation</svg>', lastPractice='{"questionText":"变式题"}', masteryProbability=0.65,
            masteryReason='复习记录', masterySource='ai', masteryEvaluatedAt='2026-10-20';
        INSERT INTO "_ErrorItemToKnowledgeTag" (A, B) VALUES ('item-a', 'tag');
        INSERT INTO "ReviewSchedule" (id, errorItemId, scheduledFor) VALUES ('review', 'item-a', '2026-11-01');
        INSERT INTO "ExamPaper" (id, userId, title, scope, difficulty, requestedCount, subjectIds, updatedAt)
            VALUES ('exam', 'user-1', '迁移前的试卷', 'all', 'medium', 1, '["math"]', '2026-10-01');
        INSERT INTO "ExamQuestion" (id, paperId, "order", errorItemId, sourceShortId)
            VALUES ('exam-question', 'exam', 0, 'item-a', 'ShortA');
        INSERT INTO "PracticeRecord" (id, userId, errorItemId, examQuestionId, result, source, wrongAnswerText)
            VALUES ('practice', 'user-1', 'item-a', 'exam-question', 'wrong', 'duplicate_import', '原始作答');
    `);
}

function expectConstraints() {
    expect(database!.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(database!.prepare('PRAGMA foreign_key_list("ErrorItem")').all())
        .toContainEqual(expect.objectContaining({ table: 'PaperGroup', from: 'paperLevel', on_delete: 'SET NULL' }));
    expect(database!.prepare('PRAGMA index_list("ErrorItem")').all().map((index) => index.name))
        .toEqual(expect.arrayContaining(['ErrorItem_shortId_key', 'ErrorItem_userId_createdAt_idx', 'ErrorItem_subjectId_idx', 'ErrorItem_subjectId_seqNo_key']));
    expect(database!.prepare('PRAGMA index_list("PaperGroup")').all().map((index) => index.name))
        .toEqual(expect.arrayContaining(['PaperGroup_userId_key_key', 'PaperGroup_userId_name_key', 'PaperGroup_userId_order_idx']));
    // 删除错题置空试卷外键时按 errorItemId 定位，不再全表扫描
    expect(database!.prepare('PRAGMA index_list("ExamQuestion")').all().map((index) => index.name))
        .toContain('ExamQuestion_errorItemId_idx');
    // AiDailyUsage 只保留唯一索引；AiCompletion 保留按创建时间清理用的索引
    expect(database!.prepare('PRAGMA index_list("AiDailyUsage")').all().map((index) => index.name))
        .not.toContain('AiDailyUsage_userId_day_idx');
    expect(database!.prepare('PRAGMA index_list("AiCompletion")').all().map((index) => index.name))
        .toContain('AiCompletion_createdAt_idx');
    // 共享错题本按 subjectId + createdAt DESC 查询时命中复合索引，无临时排序
    const plan = database!.prepare('EXPLAIN QUERY PLAN SELECT id FROM "ErrorItem" WHERE "subjectId" = ? ORDER BY "createdAt" DESC')
        .all('math') as { detail: string }[];
    expect(plan.map((row) => row.detail).join('\n')).not.toContain('USE TEMP B-TREE FOR ORDER BY');
    // 掌握度评估队列、题库分页与标签筛选均命中新增索引
    const plans = [
        ['SELECT id FROM "ErrorItem" WHERE "userId" = ? AND "masteryEvaluatedAt" IS NOT NULL ORDER BY "masteryEvaluatedAt"', ['user-1']],
        ['SELECT id FROM "BankQuestion" WHERE "bankId" = ? ORDER BY "createdAt"', ['bank-1']],
        ['SELECT id FROM "KnowledgeTag" WHERE "subject" = ? AND "tagSet" = ? AND "isSystem" = 1', ['math', 'default']],
    ] as const;
    for (const [sql, params] of plans) {
        const detail = (database!.prepare('EXPLAIN QUERY PLAN ' + sql).all(...params) as { detail: string }[])
            .map((row) => row.detail).join('\n');
        expect(detail).toContain('USING');
        expect(detail).not.toContain('USE TEMP B-TREE FOR ORDER BY');
    }
}

beforeEach(() => {
    // 迁移文件、Prisma 迁移记录和数据都写入系统临时目录。
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-migrations-'));
    databasePath = join(directory, 'test.db');
    schemaPath = join(directory, 'schema.prisma');
    mkdirSync(join(directory, 'migrations'));
    cpSync(join(source, 'schema.prisma'), schemaPath);
    cpSync(join(source, 'migrations/migration_lock.toml'), join(directory, 'migrations/migration_lock.toml'));
});

afterEach(() => {
    closeDatabase();
    rmSync(directory, { recursive: true, force: true });
});

describe('真实 Prisma 数据库迁移', () => {
    it('全新数据库完整迁移后与 Prisma 模型一致，重复部署不再修改数据库', () => {
        deploy();
        openDatabase();
        expectConstraints();
        expect(database!.prepare('PRAGMA table_info("ErrorItem")').all())
            .toEqual(expect.arrayContaining([
                expect.objectContaining({ name: 'figureScale', dflt_value: '100' }),
                expect.objectContaining({ name: 'figureAlign', dflt_value: "'center'" }),
                expect.objectContaining({ name: 'answerSpacePx', notnull: 0, dflt_value: null }),
                expect.objectContaining({ name: 'questionType', notnull: 0, dflt_value: null }),
            ]));
        expect(database!.prepare('PRAGMA table_info("ExamQuestion")').all())
            .toEqual(expect.arrayContaining([
                expect.objectContaining({ name: 'figureScale', dflt_value: '100' }),
                expect.objectContaining({ name: 'figureAlign', dflt_value: "'center'" }),
                expect.objectContaining({ name: 'answerSpacePx', notnull: 0, dflt_value: null }),
                expect.objectContaining({ name: 'bankQuestionId', notnull: 0, dflt_value: null }),
                expect.objectContaining({ name: 'printRegions', notnull: 0, dflt_value: null }),
                expect.objectContaining({ name: 'qrMarkers', notnull: 0, dflt_value: null }),
            ]));
        closeDatabase();

        expect(() => execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'diff',
            '--from-url', 'file:' + databasePath, '--to-schema-datamodel', schemaPath, '--exit-code'], { stdio: 'pipe' })).not.toThrow();
        expect(deploy()).toContain('No pending migrations');
    }, 120000);

    it.each([false, true])('旧库升级保留全部数据与关联（已应用配图比例迁移：%s）', (hasScale) => {
        // 模拟卷别分支合入前，主线已先发布时间戳更晚的配图比例迁移。
        deploy(migrations.filter((name) => name < groupMigration || (hasScale && name <= scaleMigration && name !== groupMigration)));
        openDatabase();
        seedLegacyData();
        if (hasScale) database!.exec('UPDATE "ErrorItem" SET figureScale=65');
        interface LegacyRow { [key: string]: unknown; userId?: string; subjectId?: string | null; paperLevel?: string; id?: string; createdAt?: unknown; }
        const beforeItems = rows('ErrorItem').map((row) => ({ ...(row as LegacyRow), questionType: (row as LegacyRow).questionType ?? null }));
        // 题目序号按错题本（没有错题本时按用户）、创建时间（同时间按 id）从 1 起补齐
        const expectedSeqNo = new Map<string, number>();
        const subjectSeqCounts = new Map<string, number>();
        const userSeqCounts = new Map<string, number>();
        const scopeOf = (item: LegacyRow) => item.subjectId ? `subject:${item.subjectId}` : `user:${item.userId}`;
        for (const item of [...beforeItems].sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)) || String(left.id).localeCompare(String(right.id)))) {
            const counts = item.subjectId ? subjectSeqCounts : userSeqCounts;
            const scope = scopeOf(item);
            const count = (counts.get(scope) ?? 0) + 1;
            counts.set(scope, count);
            expectedSeqNo.set(String(item.id), count);
        }
        const beforeRelated = relatedTables.map((table) => rows(table).map((row) => {
            // 新增的 AI 数据授权列：旧用户升级后为空，需重新授权；识别默认改为先人工核对，旧用户一并升级
            if (table === 'User') return { ...row, aiDataConsentAt: row.aiDataConsentAt ?? null, allowSharedAi: 0, confirmBeforeImport: 1, errorItemSeq: userSeqCounts.get(`user:${row.id}`) ?? 0, masteryThreshold: 85, dailyReviewBudget: 15 };
            // 错题本新增计数器：升级后为本书已分配的最大题目序号
            if (table === 'Subject') return { ...row, tagSet: row.tagSet ?? 'default', errorItemSeq: subjectSeqCounts.get(`subject:${row.id}`) ?? 0 };
            if (table === 'KnowledgeTag') return { ...row, tagSet: row.tagSet ?? 'default' };
            if (table === 'ExamQuestion') return { ...row, figureImage: null, figureUploadImage: null, figureSource: 'svg', figureScale: row.figureScale ?? 100, figureAlign: row.figureAlign ?? 'center', answerSpacePx: null, score: null, questionType: null, bankQuestionId: null, printRegions: null, qrMarkers: null };
            if (table === 'ExamPaper') return { ...row, mode: row.mode ?? 'generate', groupByType: row.groupByType ?? 0 };
            if (table === 'PracticeRecord') return { ...row, practiceQuestionId: null, reviewSessionId: null, mistakeReasonKeys: null, masteryEffective: row.result === 'correct' ? 1 : 0, recordedAt: null, score: null, subResults: null };
            return row;
        }));
        closeDatabase();

        deploy();
        openDatabase();
        expectConstraints();
        const groups = rows('PaperGroup');
        expect(groups).toHaveLength(4);
        for (const item of beforeItems) {
            const group = groups.find((entry) => entry.userId === item.userId && entry.key === item.paperLevel);
            const { masteryLevel: _oldLevel, masteryProbability: oldProbability, ...oldItem } = item as { masteryLevel?: unknown; masteryProbability?: unknown; [key: string]: unknown };
            const migrated = rows('ErrorItem').find((entry) => entry.id === item.id);
            expect(migrated).toMatchObject({
                ...oldItem, paperLevel: group?.id ?? null, figureScale: hasScale ? 65 : 100, figureAlign: 'center', answerSpacePx: null,
                figureImage: null, figureSource: 'svg', seqNo: expectedSeqNo.get(String(item.id)),
            });
            // 旧概率保留为只读参考；状态按最后一条作答记录重新推导
            expect(migrated?.legacyMasteryProbability).toBe(oldProbability);
            expect([0, 1]).toContain(migrated?.masteryLevel);
        }
        const actualRelated = relatedTables.map((table) => rows(table).map((row) => (table === 'PracticeRecord' ? { ...row, recordedAt: null } : row)));
        expect(actualRelated).toEqual(beforeRelated);
        expect(() => database!.exec('UPDATE "ErrorItem" SET paperLevel=\'missing-group\' WHERE id=\'item-a\''))
            .toThrow(/FOREIGN KEY/);
        expect(() => database!.exec('UPDATE "ErrorItem" SET shortId=\'ShortA\' WHERE id=\'item-b\''))
            .toThrow(/UNIQUE/);
        // 同一错题本内的题目序号唯一
        expect(() => database!.exec('UPDATE "ErrorItem" SET seqNo=1 WHERE id=\'item-b\''))
            .toThrow(/UNIQUE/);
        // 不同错题本可以各自从 1 开始编号
        database!.exec('INSERT INTO "Subject" (id, name, userId, updatedAt) VALUES (\'chinese\', \'语文\', \'user-1\', \'2026-10-01\')');
        expect(() => database!.exec('UPDATE "ErrorItem" SET subjectId=\'chinese\', seqNo=1 WHERE id=\'item-user-2\''))
            .not.toThrow();
        database!.exec('UPDATE "ErrorItem" SET seqNo=NULL, subjectId=NULL WHERE id=\'item-user-2\'');
        database!.exec('DELETE FROM "Subject" WHERE id=\'chinese\'');
        const group = groups.find((entry) => entry.userId === 'user-1' && entry.key === 'a')!;
        database!.prepare('DELETE FROM "PaperGroup" WHERE id=?').run(group.id);
        expect(database!.prepare('SELECT paperLevel FROM "ErrorItem" WHERE id=\'item-a\'').get()).toEqual({ paperLevel: null });
        expect(relatedTables.map((table) => rows(table).map((row) => (table === 'PracticeRecord' ? { ...row, recordedAt: null } : row)))).toEqual(beforeRelated);
    }, 120000);

    it('题库名称唯一约束迁移兼容历史重名并保留题目', () => {
        deploy(migrations.filter((name) => name < bankNameMigration));
        openDatabase();
        database!.exec(`
            INSERT INTO "QuestionBank" (id, name, stage, questionCount, createdAt, updatedAt) VALUES
                ('bank-old', '同名题库', 'primary', 1, '2026-10-01', '2026-10-01'),
                ('bank-new', '同名题库', 'primary', 1, '2026-10-02', '2026-10-02');
            INSERT INTO "BankQuestion" (id, bankId, stage, text) VALUES
                ('q-old', 'bank-old', 'primary', '旧题目'),
                ('q-new', 'bank-new', 'primary', '新题目');
        `);
        closeDatabase();

        deploy();
        openDatabase();

        expect(database!.prepare('PRAGMA index_list("QuestionBank")').all().map((index) => index.name))
            .toContain('QuestionBank_name_key');
        // 保留最早题库原名，后来的重名题库追加唯一 ID 后缀，题目仍归属各自题库
        expect(rows('QuestionBank').map((bank) => bank.name)).toEqual([
            '同名题库',
            '同名题库（重复-bank-new）',
        ]);
        expect(rows('BankQuestion').map((question) => `${question.bankId}:${question.text}`).sort()).toEqual([
            'bank-new:新题目',
            'bank-old:旧题目',
        ]);
        expect(() => database!.exec('INSERT INTO "QuestionBank" (id, name, stage, updatedAt) VALUES (\'bank-dup\', \'同名题库\', \'primary\', \'2026-10-03\')'))
            .toThrow(/UNIQUE/);
    }, 120000);

    it('补齐外键时保留已有的自定义分组、停用状态和配图比例', () => {
        deploy(migrations.filter((name) => name < relationMigration));
        openDatabase();
        database!.exec(`
            INSERT INTO "User" (id, email, password, updatedAt) VALUES ('existing-user', 'existing@example.com', 'test-only', '2026-10-01');
            INSERT INTO "PaperGroup" (id, userId, key, name, "order", isActive, updatedAt) VALUES
                ('custom-group', 'existing-user', NULL, '期中考试', 5, false, '2026-10-01');
            INSERT INTO "ErrorItem" (id, userId, originalImageUrl, paperLevel, figureScale, updatedAt)
                VALUES ('existing-item', 'existing-user', 'original', 'custom-group', 175, '2026-10-01');
        `);
        interface LegacyRow { [key: string]: unknown; questionType?: unknown; }
        const beforeItems = rows('ErrorItem').map((item) => ({ ...(item as LegacyRow), figureAlign: 'center', answerSpacePx: null, figureImage: null, figureSource: 'svg', questionType: (item as LegacyRow).questionType ?? null, seqNo: 1 }));
        const beforeGroups = rows('PaperGroup');
        closeDatabase();

        deploy();
        openDatabase();
        expectConstraints();
        expect(rows('ErrorItem')).toHaveLength(beforeItems.length);
        expect(rows('ErrorItem')[0]).toMatchObject(beforeItems[0]);
        expect(rows('PaperGroup')).toEqual(beforeGroups);
    }, 120000);
});
