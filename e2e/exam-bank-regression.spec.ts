import { test, expect } from './support/fixtures';
import { viewports } from './support/flows';
import { acceptConfirmDialog } from './helpers';

for (const profile of [...viewports, { name: '平板', viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true }]) {
    test.describe(profile.name, () => {
        test.use({ viewport: profile.viewport, isMobile: profile.isMobile, hasTouch: profile.hasTouch });
        test('真题库试卷可换题并手工录入错因，刷新后保留作答', async ({ page, scenario }) => {
            const bank = await scenario.db.questionBank.create({ data: {
                name: `回归题库-${scenario.id}`, stage: 'junior_high', subjectKey: 'math',
                questions: { create: [{ id: `bank-question-${scenario.id}`, stage: 'junior_high', subjectKey: 'math', grade: 8, semester: '上', text: `计算矩形面积。${scenario.marker}`, answer: '35', analysis: '长乘宽。' }] },
            } });
            try {
                const paper = await scenario.db.examPaper.create({ data: {
                    userId: scenario.user.id, title: `题库试卷-${scenario.id}`, status: 'ready', mode: 'generate', scope: 'all', difficulty: 'medium',
                    requestedCount: 1, subjectIds: '[]',
                    questions: { create: [{ order: 0, bankQuestionId: `bank-question-${scenario.id}`, sourceShortId: 'B1001', status: 'ready', questionText: `计算面积。${scenario.marker}`, answerText: '35', analysis: '长乘宽。' }] },
                }, include: { questions: true } });
                const questionId = paper.questions[0].id;
                await scenario.login(page);
                await page.goto(`/exams/${paper.id}`);
                await expect(page.getByText('真题库 · B1001', { exact: true })).toBeVisible();
                await page.getByRole('button', { name: '重新生成题目', exact: true }).click();
                await acceptConfirmDialog(page);
                await expect(page.getByText(`${scenario.marker}变式`, { exact: false })).toBeVisible();
                expect((await scenario.model()).calls.filter((call) => call.operation === 'variant')).toHaveLength(1);

                await page.getByRole('button', { name: '录入结果', exact: true }).click();
                await page.getByRole('radio', { name: '做错', exact: true }).click();
                await page.getByRole('combobox').click();
                await page.getByRole('button', { name: '运算错误', exact: true }).click();
                await page.getByRole('button', { name: '完成', exact: true }).click();
                await page.getByRole('button', { name: '保存结果', exact: true }).click();
                await expect.poll(() => scenario.db.practiceRecord.count({ where: { examQuestionId: questionId } })).toBe(1);
                const attempt = await scenario.db.practiceRecord.findFirstOrThrow({ where: { examQuestionId: questionId } });
                expect(attempt).toMatchObject({ errorItemId: null, result: 'wrong', mistakeReasonKeys: '["calculation"]', mistakeAnalysis: '运算错误' });
                await page.reload();
                await expect(page.getByText('第 1 次', { exact: true })).toBeVisible();
                await expect(page.getByRole('button', { name: '重新生成题目', exact: true })).toHaveCount(0);
                expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            } finally {
                await scenario.db.questionBank.delete({ where: { id: bank.id } });
            }
        });
    });
}
