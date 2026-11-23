/**
 * 家长帮助页：三色规则、错因说明、术语表等关键内容在中英文下都能渲染。
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translations } from '@/lib/translations';

const mocks = vi.hoisted(() => ({
    t: null as unknown,
}));

vi.mock('@/contexts/LanguageContext', () => ({
    useLanguage: () => ({ language: 'zh', setLanguage: () => {}, t: mocks.t }),
}));

import ParentGuidePage from '@/app/help/parents/page';

let container: HTMLDivElement;

beforeEach(() => {
    mocks.t = translations.zh;
    container = document.createElement('div');
    document.body.appendChild(container);
});

afterEach(() => {
    container?.remove();
});

function render() {
    const root = createRoot(container);
    act(() => root.render(<ParentGuidePage />));
    return root;
}

describe('家长帮助页', () => {
    it('中文：三色表、长步骤、真的会了、抵触、错因、术语都显示', () => {
        render();
        const text = container.textContent ?? '';
        const g = translations.zh.parentGuide;

        expect(text).toContain(g.oneLine);
        expect(container.querySelectorAll('tbody tr')).toHaveLength(5);
        for (const heading of [
            g.colorsTitle,
            g.journeyTitle,
            g.timeTitle,
            g.longStepsTitle,
            g.realMasteryTitle,
            g.manualTitle,
            g.resistanceTitle,
            g.dailyTitle,
            g.reasonTitle,
            g.glossaryTitle,
            g.faqTitle,
            g.wordsTitle,
        ]) {
            expect(text).toContain(heading);
        }

        // A1：六个错因都要出现
        for (const label of ['概念模糊', '审题错误', '思路错误', '运算错误', '粗心大意', '其他']) {
            expect(text).toContain(label);
        }
    });

    it('英文：切换到英文文案后不残留中文标题', () => {
        mocks.t = translations.en;
        render();
        const text = container.textContent ?? '';
        const g = translations.en.parentGuide;

        expect(text).toContain(g.oneLine);
        expect(text).toContain(g.glossaryTitle);
        expect(text).toContain(g.reasonTitle);
        expect(text).not.toContain(translations.zh.parentGuide.glossaryTitle);
    });
});
