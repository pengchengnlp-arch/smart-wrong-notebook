import { test, expect, type Page } from './support/fixtures';
import { ADMIN_PASSWORD } from './helpers';

async function login(page: Page) {
    await page.goto('/login');
    await page.getByLabel(/邮箱|Email/).fill('admin@localhost');
    await page.getByLabel(/^密码$|^Password$/).fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /登录|Login/ }).click();
    await page.waitForURL('**/', { timeout: 15000 });
}

test('做错的题按计划出现在今日复习中，首页显示待复习数量', async ({ page }) => {
    test.setTimeout(60000);
    await login(page);

    // 用化学学科：其他用例按「数学」查找错题本，名称匹配为子串匹配
    const notebookRes = await page.request.post('/api/notebooks', {
        data: { name: `复习测试-${Date.now()}`, stage: 'junior_high', subjectKey: 'chemistry' },
    });
    expect(notebookRes.ok()).toBeTruthy();
    const notebook = await notebookRes.json();
    const questionText = `水的化学式是什么？${Date.now() % 1000}`;
    const itemRes = await page.request.post('/api/error-items', {
        data: { subjectId: notebook.id, questionText, answerText: 'H₂O', analysis: '两个氢原子和一个氧原子。', knowledgePoints: ['化学式'] },
    });
    expect(itemRes.ok()).toBeTruthy();
    const item = await itemRes.json();

    // 三天前做错：第一轮间隔一天，前天起已到期
    const takenAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const recordRes = await page.request.post('/api/practice/record', {
        data: { errorItemId: item.id, result: 'wrong', source: 'manual', takenAt },
    });
    expect(recordRes.ok()).toBeTruthy();

    try {
        await page.goto('/');
        const dueTile = page.getByRole('link', { name: /今日待复习/ });
        await expect(dueTile).toBeVisible({ timeout: 15000 });
        await expect(dueTile).not.toContainText('–');

        await dueTile.click();
        await page.waitForURL('**/review');
        await expect(page.getByRole('heading', { name: '今日复习' })).toBeVisible();
        const entry = page.locator('div').filter({ has: page.getByText(questionText) }).filter({ has: page.getByRole('button', { name: '举一反三' }) }).last();
        await expect(entry).toBeVisible();
        await expect(entry).toContainText(/起已到期 · 第 1 \/ 6 轮/);
    } finally {
        expect((await page.request.delete(`/api/error-items/${item.id}/delete`)).ok()).toBeTruthy();
        expect((await page.request.delete(`/api/notebooks/${notebook.id}`)).ok()).toBeTruthy();
    }
});

test('复习抽题：按条件抽题并在会话中逐题作答', async ({ page }) => {
    test.setTimeout(90000);
    await login(page);

    const stamp = Date.now();
    const notebookRes = await page.request.post('/api/notebooks', {
        data: { name: `复习抽题-${stamp}`, stage: 'junior_high', subjectKey: 'chemistry' },
    });
    expect(notebookRes.ok()).toBeTruthy();
    const notebook = await notebookRes.json();
    // 题干差异足够大，避免触发重复题检测（重复题不会新建记录）
    const specs = [
        { text: `写出水的化学式（复习抽题 ${stamp}）`, answer: 'H2O', stars: 1, result: 'wrong' },
        { text: `碳在氧气中充分燃烧会生成什么（复习抽题 ${stamp}）？`, answer: 'CO2', stars: 2, result: 'correct' },
        { text: `计算 12 与 30 的最大公约数（复习抽题 ${stamp}）`, answer: '6', stars: null, result: null },
    ];
    const items: { id: string }[] = [];
    try {
        for (const spec of specs) {
            const itemRes = await page.request.post('/api/error-items', {
                data: { subjectId: notebook.id, questionText: spec.text, answerText: spec.answer },
            });
            expect(itemRes.ok()).toBeTruthy();
            const item = await itemRes.json();
            expect(item.duplicate).not.toBe(true);
            items.push(item);
            if (spec.stars !== null) {
                expect((await page.request.put(`/api/error-items/${item.id}`, { data: { difficultyStars: spec.stars } })).ok()).toBeTruthy();
            }
            if (spec.result) {
                expect((await page.request.post('/api/practice/record', {
                    data: { errorItemId: item.id, result: spec.result, source: 'manual' },
                })).ok()).toBeTruthy();
            }
        }

        // 没有到期错题时也能主动抽题
        await page.goto('/review');
        const drawButton = page.getByRole('button', { name: '复习抽题' });
        await expect(drawButton).toBeVisible({ timeout: 15000 });
        await drawButton.click();

        const drawer = page.getByRole('dialog');
        await expect(drawer.getByRole('heading', { name: '复习试题' })).toBeVisible();
        await expect(drawer.getByLabel('题目序号')).toBeVisible();
        await expect(drawer.getByText('已复习', { exact: true })).toBeVisible();
        await expect(drawer.getByText('上次作答结果')).toBeVisible();

        const notebookCheckbox = drawer.locator('label').filter({ hasText: notebook.name }).getByRole('checkbox');
        if (!(await notebookCheckbox.isChecked())) await notebookCheckbox.click();
        await drawer.locator('#review-count').fill('3');
        await drawer.getByRole('button', { name: '开始复习' }).click();

        // 抽到的题按题目序号升序，会话逐题作答
        await expect(page.getByText('顺序复习', { exact: true })).toBeVisible({ timeout: 15000 });
        await expect(page.getByText('第 1 / 3 题')).toBeVisible();
        await page.getByRole('button', { name: '查看答案与解析' }).click();
        await expect(page.getByText('参考答案').first()).toBeVisible();
        await page.getByRole('button', { name: '做对了' }).click();
        await expect(page.getByText('第 2 / 3 题')).toBeVisible();
        await page.getByRole('button', { name: '跳过本题' }).click();
        await expect(page.getByText('第 3 / 3 题')).toBeVisible();
        await page.getByRole('button', { name: '跳过本题' }).click();
        await expect(page.getByText('本轮复习完成')).toBeVisible();
        await page.getByRole('button', { name: '返回复习列表' }).last().click();
        await expect(page.getByRole('button', { name: '复习抽题' })).toBeVisible();
    } finally {
        for (const item of items) {
            expect((await page.request.delete(`/api/error-items/${item.id}/delete`)).ok()).toBeTruthy();
        }
        expect((await page.request.delete(`/api/notebooks/${notebook.id}`)).ok()).toBeTruthy();
    }
});
