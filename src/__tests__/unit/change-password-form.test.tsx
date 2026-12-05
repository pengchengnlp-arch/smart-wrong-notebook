import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChangePasswordForm } from '@/components/change-password-form';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { apiClient, ApiError } from '@/lib/api-client';
import { translations } from '@/lib/translations';

vi.mock('@/lib/api-client', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/api-client')>();
    return { ...actual, apiClient: { patch: vi.fn() } };
});
vi.mock('@/lib/frontend-logger', () => ({ frontendLogger: { error: vi.fn() } }));

const text = translations.zh.changePassword;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

async function fill(id: string, value: string) {
    const input = container.querySelector<HTMLInputElement>(`#${id}`)!;
    await act(async () => {
        setValue.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

async function render(onSuccess: () => void | Promise<void> = vi.fn()) {
    await act(async () => {
        root.render(
            <LanguageProvider>
                <ChangePasswordForm onSuccess={onSuccess} />
            </LanguageProvider>,
        );
    });
}

async function submit() {
    await act(async () => {
        container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
}

describe('修改密码表单', () => {
    it('渲染当前密码、新密码和确认密码输入框', async () => {
        await render();
        expect(container.querySelector('#current-password')).not.toBeNull();
        expect(container.querySelector('#new-password')).not.toBeNull();
        expect(container.querySelector('#confirm-new-password')).not.toBeNull();
    });

    it('当前密码为空时不提交', async () => {
        await render();
        await fill('new-password', 'newpass123');
        await fill('confirm-new-password', 'newpass123');
        await submit();

        expect(apiClient.patch).not.toHaveBeenCalled();
        expect(container.textContent).toContain(text.currentRequired);
    });

    it('拒绝默认密码、与当前密码相同和两次不一致', async () => {
        await render();

        await fill('current-password', 'currentpass');
        await fill('new-password', '123456');
        await fill('confirm-new-password', '123456');
        await submit();
        expect(container.textContent).toContain(text.sameAsDefault);

        await fill('new-password', 'currentpass');
        await fill('confirm-new-password', 'currentpass');
        await submit();
        expect(container.textContent).toContain(text.sameAsCurrent);

        await fill('new-password', 'newpass123');
        await fill('confirm-new-password', 'newpass456');
        await submit();
        expect(container.textContent).toContain(text.mismatch);

        expect(apiClient.patch).not.toHaveBeenCalled();
    });

    it('填写正确时调用修改密码接口并触发成功回调', async () => {
        const onSuccess = vi.fn();
        vi.mocked(apiClient.patch).mockResolvedValue({ success: true });
        await render(onSuccess);

        await fill('current-password', 'currentpass');
        await fill('new-password', 'newpass123');
        await fill('confirm-new-password', 'newpass123');
        await submit();

        expect(apiClient.patch).toHaveBeenCalledWith('/api/user/password', {
            currentPassword: 'currentpass',
            newPassword: 'newpass123',
        });
        expect(onSuccess).toHaveBeenCalled();
    });

    it('当前密码错误时显示服务端错误并保留输入', async () => {
        vi.mocked(apiClient.patch).mockRejectedValue(
            new ApiError(400, 'Bad Request', { message: 'CURRENT_PASSWORD_INCORRECT' }),
        );
        const onSuccess = vi.fn();
        await render(onSuccess);

        await fill('current-password', 'wrong');
        await fill('new-password', 'newpass123');
        await fill('confirm-new-password', 'newpass123');
        await submit();

        expect(container.textContent).toContain(text.currentIncorrect);
        expect(onSuccess).not.toHaveBeenCalled();
        expect(container.querySelector<HTMLInputElement>('#current-password')!.value).toBe('wrong');
    });
});
