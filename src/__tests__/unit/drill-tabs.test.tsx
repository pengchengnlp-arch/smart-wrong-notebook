/**
 * 刷题子导航组件测试：三个板块切换标签的链接与高亮状态。
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrillTabs } from '@/components/drill/drill-tabs';
import { LanguageProvider } from '@/contexts/LanguageContext';

const navigation = vi.hoisted(() => ({ pathname: '/practice' }));

vi.mock('next/navigation', () => ({ usePathname: () => navigation.pathname }));

let container: HTMLDivElement;
let root: Root;

function findTab(text: string): HTMLAnchorElement | undefined {
    return [...document.querySelectorAll('a')].find((link) => link.textContent === text) as HTMLAnchorElement | undefined;
}

beforeEach(() => {
    navigation.pathname = '/practice';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

function renderTabs() {
    act(() => {
        root.render(
            <LanguageProvider>
                <DrillTabs />
            </LanguageProvider>,
        );
    });
}

describe('DrillTabs', () => {
    it('渲染练习/试卷/真题库三个切换标签', () => {
        renderTabs();

        expect(findTab('练习')?.getAttribute('href')).toBe('/practice');
        expect(findTab('试卷')?.getAttribute('href')).toBe('/exams');
        expect(findTab('真题库')?.getAttribute('href')).toBe('/banks');
    });

    it('当前路径对应的板块高亮，其余不高亮', () => {
        navigation.pathname = '/exams';
        renderTabs();

        expect(findTab('试卷')?.getAttribute('aria-current')).toBe('page');
        expect(findTab('练习')?.getAttribute('aria-current')).toBeNull();
        expect(findTab('真题库')?.getAttribute('aria-current')).toBeNull();
    });

    it('子路径同样高亮所属板块（/exams/1 属于试卷）', () => {
        navigation.pathname = '/exams/1';
        renderTabs();

        expect(findTab('试卷')?.getAttribute('aria-current')).toBe('page');
    });
});
