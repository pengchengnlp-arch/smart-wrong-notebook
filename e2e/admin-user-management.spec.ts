import { compareSync } from 'bcryptjs';
import { test, expect } from './support/fixtures';
import { ADMIN_PASSWORD, acceptConfirmDialog } from './helpers';

/** 管理操作统一从设置进入：修改角色、重置密码、保存 AI 每日次数。 */
test('管理员在设置中管理角色、重置密码并保存额度', async ({ page, scenario }) => {
    test.setTimeout(120000);
    await page.goto('/login');
    await page.locator('input[name="email"]').fill('admin@localhost');
    await page.locator('input[name="password"]').fill(ADMIN_PASSWORD);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => url.pathname === '/', { timeout: 15000 });
    await page.getByRole('button', { name: /设置|Settings/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('tab', { name: /用户管理|User Management/ }).click();
    const row = dialog.getByTestId('admin-user-table').locator('tr').filter({ hasText: scenario.user.email });
    await expect(row).toBeVisible();

    await row.getByTestId('admin-role-select').click();
    await page.getByRole('option', { name: /^(管理员|Admin)$/ }).click();
    await expect(row.getByTestId('admin-role-select')).toContainText(/管理员|Admin/);
    await expect.poll(async () => (await scenario.db.user.findUniqueOrThrow({ where: { id: scenario.user.id } })).role).toBe('admin');

    // 默认管理员受保护，普通账户的密码重置为临时密码并要求下次登录修改。
    await row.getByTestId('admin-role-select').click();
    await page.getByRole('option', { name: /^(普通用户|User)$/ }).click();
    await expect(row.getByTestId('admin-role-select')).toContainText(/普通用户|User/);
    await row.getByTestId('admin-reset-password').click();
    await acceptConfirmDialog(page);
    await expect.poll(async () => compareSync('123456', (await scenario.db.user.findUniqueOrThrow({ where: { id: scenario.user.id } })).password)).toBe(true);

    await dialog.locator('#ai-daily-limit').fill('3');
    await dialog.getByTestId('ai-daily-limit-save').click();
    await expect(page.getByRole('status').filter({ hasText: /每日 AI 次数已保存|Daily AI limit saved/ })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: /设置|Settings/ }).click();
    const reloaded = page.getByRole('dialog');
    await reloaded.getByRole('tab', { name: /用户管理|User Management/ }).click();
    await expect(reloaded.locator('#ai-daily-limit')).toHaveValue('3');
    await page.keyboard.press('Escape');

    await page.context().clearCookies();
    await scenario.login(page, true);
    await page.goto('/');
    await page.getByRole('button', { name: /设置|Settings/ }).click();
    await expect(page.getByRole('dialog').getByRole('tab', { name: /用户管理|User Management/ })).toHaveCount(0);
    const denied = await page.request.get('/api/admin/users');
    expect(denied.status()).toBe(403);
});
