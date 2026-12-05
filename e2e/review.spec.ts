import { test, expect, type Page } from './support/fixtures';
import { ADMIN_PASSWORD } from './helpers';

async function login(page: Page) {
    await page.goto('/login');
    await page.getByLabel(/邮箱|Email/).fill('admin@localhost');
    await page.getByLabel(/^密码$|^Password$/).fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /登录|Login/ }).click();
    await page.waitForURL((url) => url.pathname === '/', { timeout: 15000 });
}

test('做错的题计入今日建议复习数量，复习页显示历史记录', async ({ page }) => {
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
        data: { subjectId: notebook.id, questionText, answerText: 'H₂O', analysis: '两个氢原子和一个氧原子。', knowledgePoints: ['化学式'],
            originalImageUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' },
    });
    expect(itemRes.ok()).toBeTruthy();
    const item = await itemRes.json();

    // 三天前做错：72 小时锁定已到期
    const takenAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const recordRes = await page.request.post('/api/practice/record', {
        data: { errorItemId: item.id, result: 'wrong', source: 'manual', takenAt, mistakeReasonKeys: ['concept'] },
    });
    expect(recordRes.ok()).toBeTruthy();

    try {
        await page.goto('/');
        const dueTile = page.getByRole('link', { name: /今日建议复习/ });
        await expect(dueTile).toBeVisible({ timeout: 15000 });
        await expect(dueTile).not.toContainText('–');

        await dueTile.click();
        await page.waitForURL('**/review');
        await expect(page.getByRole('heading', { name: '复习记录' })).toBeVisible();
        // 到期错题不再在复习页列出，只在顶部显示数量
        await expect(page.getByText(/今日建议 \d+ 道/)).toBeVisible();
        await expect(page.getByText(questionText)).toHaveCount(0);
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
                    data: { errorItemId: item.id, result: spec.result, source: 'manual', ...(spec.result === 'wrong' ? { mistakeReasonKeys: ['concept'] } : {}) },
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

        // 抽题后创建复习记录并进入答题面板：可跳题、每题独立计时
        await expect(page.getByText('复习答题', { exact: true })).toBeVisible({ timeout: 15000 });
        await expect(page.getByText('已做 0/3 题')).toBeVisible();
        await expect(page.getByTestId('review-question-clock')).toBeVisible();

        // 第 1 题做对后自动进入第 2 题
        await page.getByRole('button', { name: '查看答案与解析' }).click();
        await expect(page.getByText('参考答案').first()).toBeVisible();
        await page.getByRole('button', { name: '做对了' }).click();
        await expect(page.getByRole('tab', { name: '跳到第 1 题' })).toHaveAttribute('aria-selected', 'false');
        await expect(page.getByRole('tab', { name: '跳到第 2 题' })).toHaveAttribute('aria-selected', 'true');

        // 跳过第 2 题直接做第 3 题：点题号跳转
        await page.getByRole('tab', { name: '跳到第 3 题' }).click();
        await page.getByRole('button', { name: '查看答案与解析' }).click();
        await page.getByRole('button', { name: '做对了' }).click();
        // 剩下一道未作答，自动回到第 2 题
        await expect(page.getByRole('tab', { name: '跳到第 2 题' })).toHaveAttribute('aria-selected', 'true');

        // 第 2 题做错并从错因下拉中选择
        await page.getByRole('button', { name: '查看答案与解析' }).click();
        await page.getByRole('button', { name: '做错了' }).click();
        const reasonTrigger = page.getByRole('combobox');
        await reasonTrigger.click();
        await page.waitForTimeout(300);
        await page.locator('[role="combobox"][aria-expanded="true"]').locator('xpath=following-sibling::div').getByRole('button', { name: '概念模糊', exact: true }).click();
        await page.locator('[role="combobox"][aria-expanded="true"]').locator('xpath=following-sibling::div').getByRole('button', { name: '完成', exact: true }).click();
        await page.getByRole('button', { name: '记录错因并继续' }).click();

        // 全部作答后结束复习，进入本次小结
        await page.getByRole('button', { name: '结束本次复习' }).click();
        await expect(page.getByText('本次复习已完成')).toBeVisible();
        await expect(page.getByText('67%')).toBeVisible();
        await expect(page.getByText('做错 1 题').first()).toBeVisible();

        // 返回复习记录，能看到这次会话的正确率与用时
        await page.getByRole('button', { name: '返回复习记录' }).click();
        await page.waitForURL('**/review');
        await expect(page.getByText(/3 题 · 正确率 67% · 用时 \d{2}:\d{2}/)).toBeVisible();
    } finally {
        for (const item of items) {
            expect((await page.request.delete(`/api/error-items/${item.id}/delete`)).ok()).toBeTruthy();
        }
        expect((await page.request.delete(`/api/notebooks/${notebook.id}`)).ok()).toBeTruthy();
    }
});
