import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RegisterPage from '@/app/register/page';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { translations } from '@/lib/translations';
import { apiClient } from '@/lib/api-client';
import { toast } from '@/lib/feedback';

const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: router.push, refresh: vi.fn() }) }));
vi.mock('next/image', () => ({
    default: ({ src, alt }: { src?: unknown; alt?: string }) => <img src={typeof src === 'string' ? src : ''} alt={alt ?? ''} />,
}));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: vi.fn(), get: vi.fn() } }));
vi.mock('@/lib/feedback', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/frontend-logger', () => ({ frontendLogger: { error: vi.fn() } }));

const text = translations.zh.auth.register;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', vi.fn(async () => ({
        json: async () => ({ allowRegistration: true, initialized: true }),
    })));
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

async function renderPage({ requireInviteCode = false }: { requireInviteCode?: boolean } = {}) {
    vi.stubGlobal('fetch', vi.fn(async () => ({
        json: async () => ({ allowRegistration: true, requireInviteCode, initialized: true }),
    })));
    await act(async () => {
        root.render(
            <LanguageProvider>
                <RegisterPage />
            </LanguageProvider>,
        );
    });
    // 等待 /api/register/status 返回并渲染表单
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    });
}

const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

async function fill(id: string, value: string) {
    const input = container.querySelector<HTMLInputElement>(`#${id}`);
    if (!input) throw new Error(`input #${id} not found`);
    await act(async () => {
        setValue.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

async function fillRequiredFields() {
    await fill('name', '测试用户');
    await fill('email', 'test@example.com');
    await fill('password', 'secret1');
    await fill('confirmPassword', 'secret1');
}

async function submitForm() {
    await act(async () => {
        container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
}

describe('注册页使用指南同意', () => {
    it('显示指南链接和同意勾选框', async () => {
        await renderPage();

        expect(container.textContent).toContain(text.viewGuide);
        expect(container.querySelector('a[href="/register-guide.html"]')).not.toBeNull();
        expect(container.querySelector('[role="checkbox"]')).not.toBeNull();
        expect(container.textContent).toContain(text.agreeLabel!);
    });

    it('保留本站不提供 AI 算力的提示', async () => {
        await renderPage();

        expect(container.textContent).toContain(text.registerNoAiNotice!);
    });

    it('未勾选同意时不提交，并提示先阅读指南', async () => {
        vi.mocked(apiClient.post).mockResolvedValue({});
        await renderPage();
        await fillRequiredFields();
        await submitForm();

        expect(apiClient.post).not.toHaveBeenCalled();
        expect(container.textContent).toContain(text.mustAgree!);
    });

    it('勾选同意后提交注册信息并跳转登录页', async () => {
        vi.mocked(apiClient.post).mockResolvedValue({});
        await renderPage();
        await fillRequiredFields();

        const checkbox = container.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
        await act(async () => checkbox.click());
        await submitForm();

        expect(apiClient.post).toHaveBeenCalledWith('/api/register', {
            name: '测试用户',
            email: 'test@example.com',
            password: 'secret1',
            educationStage: 'junior_high',
            enrollmentYear: 2025,
        });
        expect(toast.success).toHaveBeenCalledWith(text.success);
        expect(router.push).toHaveBeenCalledWith('/login');
    });
});

describe("注册页邀请码", () => {
    const inviteCodeText = translations.zh.auth.register;

    it("开启邀请码注册时显示输入框和说明", async () => {
        await renderPage({ requireInviteCode: true });

        expect(container.querySelector("#inviteCode")).not.toBeNull();
        expect(container.textContent).toContain(inviteCodeText.inviteCodeHint!);
    });

    it("未填写邀请码时不提交，并提示需要邀请码", async () => {
        await renderPage({ requireInviteCode: true });
        await fillRequiredFields();
        const checkbox = container.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
        await act(async () => checkbox.click());
        await submitForm();

        expect(apiClient.post).not.toHaveBeenCalled();
        expect(container.textContent).toContain(inviteCodeText.inviteCodeRequired!);
    });

    it("填写邀请码后提交并携带邀请码", async () => {
        vi.mocked(apiClient.post).mockResolvedValue({});
        await renderPage({ requireInviteCode: true });
        await fillRequiredFields();
        await fill("inviteCode", "ABCD-EFGH-JK");
        const checkbox = container.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
        await act(async () => checkbox.click());
        await submitForm();

        expect(apiClient.post).toHaveBeenCalledWith("/api/register", expect.objectContaining({
            inviteCode: "ABCD-EFGH-JK",
        }));
    });
});

describe("注册页默认密码", () => {
    it("使用默认密码 123456 时提示并拒绝提交", async () => {
        vi.mocked(apiClient.post).mockResolvedValue({});
        await renderPage();
        await fill("name", "测试用户");
        await fill("email", "test@example.com");
        await fill("password", "123456");
        await fill("confirmPassword", "123456");
        const checkbox = container.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
        await act(async () => checkbox.click());
        await submitForm();

        expect(apiClient.post).not.toHaveBeenCalled();
        expect(container.textContent).toContain(text.defaultPasswordNotAllowed!);
    });
});
