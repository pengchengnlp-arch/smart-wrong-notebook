import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InviteCodeList, inviteCodeState } from '@/components/admin/invite-codes/invite-code-list';
import { LanguageProvider } from '@/contexts/LanguageContext';
import type { InviteCodeRecord } from '@/types/api';

function makeCode(overrides: Partial<InviteCodeRecord> = {}): InviteCodeRecord {
    return {
        id: 'code-1',
        code: 'ABCDEFGHJK',
        note: null,
        maxUses: 1,
        usedCount: 0,
        expiresAt: null,
        disabled: false,
        createdAt: '2026-11-25T00:00:00.000Z',
        lastUsedAt: null,
        uses: [],
        ...overrides,
    };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

function renderList(codes: InviteCodeRecord[], handlers: { onToggle?: (record: InviteCodeRecord) => void; onDelete?: (record: InviteCodeRecord) => void } = {}) {
    act(() => {
        root.render(
            <LanguageProvider>
                <InviteCodeList
                    codes={codes}
                    busyId={null}
                    onToggle={handlers.onToggle ?? vi.fn()}
                    onDelete={handlers.onDelete ?? vi.fn()}
                />
            </LanguageProvider>,
        );
    });
}

describe('邀请码列表', () => {
    it('没有邀请码时显示空状态', () => {
        renderList([]);
        expect(container.textContent).toContain('还没有邀请码');
    });

    it('显示格式化后的邀请码、使用次数、备注和永久有效', () => {
        renderList([makeCode({ note: '给张三', maxUses: 3, usedCount: 1 })]);
        expect(container.textContent).toContain('ABCD-EFGH-JK');
        expect(container.textContent).toContain('给张三');
        expect(container.textContent).toContain('1 / 3');
        expect(container.textContent).toContain('永久有效');
        expect(container.textContent).toContain('可用');
    });

    it('按状态显示已停用、已过期和已用完', () => {
        renderList([
            makeCode({ id: 'a', disabled: true }),
            makeCode({ id: 'b', expiresAt: '2020-01-01T00:00:00.000Z' }),
            makeCode({ id: 'c', usedCount: 1 }),
        ]);
        expect(container.textContent).toContain('已停用');
        expect(container.textContent).toContain('已过期');
        expect(container.textContent).toContain('已用完');
    });

    it('最近使用记录显示使用者邮箱', () => {
        renderList([makeCode({
            uses: [{ email: 'user@example.com', name: '小明', usedAt: '2026-11-25T02:00:00.000Z' }],
        })]);
        expect(container.textContent).toContain('最近使用');
        expect(container.textContent).toContain('user@example.com');
    });

    it('点击操作按钮回调对应记录', () => {
        const onToggle = vi.fn();
        const onDelete = vi.fn();
        const record = makeCode();
        renderList([record], { onToggle, onDelete });

        const buttons = [...container.querySelectorAll('button')];
        act(() => buttons[1].click());
        expect(onToggle).toHaveBeenCalledWith(record);

        act(() => buttons[2].click());
        expect(onDelete).toHaveBeenCalledWith(record);
    });
});

describe('inviteCodeState', () => {
    it('依次判断停用、过期和用完', () => {
        const now = new Date('2026-11-25T00:00:00.000Z');
        expect(inviteCodeState(makeCode(), now)).toBe('active');
        expect(inviteCodeState(makeCode({ disabled: true }), now)).toBe('disabled');
        expect(inviteCodeState(makeCode({ expiresAt: '2026-11-24T00:00:00.000Z' }), now)).toBe('expired');
        expect(inviteCodeState(makeCode({ usedCount: 1 }), now)).toBe('usedUp');
    });
});
