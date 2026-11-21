/**
 * 配图 SVG 旋转：viewBox 宽高互换，内容用 transform 整体旋转，坐标不丢失
 */
import { describe, it, expect } from 'vitest';
import { rotateFigureSvg } from '@/lib/figure-svg';

const NS = 'xmlns="http://www.w3.org/2000/svg"';

describe('rotateFigureSvg', () => {
    it('顺时针旋转：viewBox 宽高互换，内容右移后转 90°', () => {
        const svg = `<svg ${NS} viewBox="0 0 200 100"><rect x="0" y="0" width="200" height="100"/></svg>`;

        const rotated = rotateFigureSvg(svg, 'right');

        expect(rotated).toContain('viewBox="0 0 100 200"');
        expect(rotated).toContain('<g transform="translate(100 0) rotate(90)">');
        expect(rotated).toContain('<rect x="0" y="0" width="200" height="100"/>');
        expect(rotated?.endsWith('</svg>')).toBe(true);
    });

    it('逆时针旋转：内容下移后转 -90°', () => {
        const rotated = rotateFigureSvg(`<svg ${NS} viewBox="0 0 200 100"><line x1="0" y1="0" x2="200" y2="100"/></svg>`, 'left');

        expect(rotated).toContain('viewBox="0 0 100 200"');
        expect(rotated).toContain('<g transform="translate(0 200) rotate(-90)">');
    });

    it('只有 width/height 时交换像素尺寸，不影响 stroke-width', () => {
        const rotated = rotateFigureSvg(`<svg ${NS} width="320" height="180" stroke-width="2"><circle cx="10" cy="10" r="5"/></svg>`, 'right');

        expect(rotated).toContain('width="180"');
        expect(rotated).toContain('height="320"');
        expect(rotated).toContain('stroke-width="2"');
        expect(rotated).toContain('rotate(90)');
    });

    it('连续旋转两次回到原宽高', () => {
        const svg = `<svg ${NS} viewBox="0 0 200 100"><rect width="200" height="100"/></svg>`;
        const twice = rotateFigureSvg(rotateFigureSvg(svg, 'right')!, 'right');

        expect(twice).toContain('viewBox="0 0 200 100"');
    });

    it('无法识别画布尺寸或不是 SVG 时返回 null', () => {
        expect(rotateFigureSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>', 'right')).toBeNull();
        expect(rotateFigureSvg('not an svg', 'right')).toBeNull();
    });

    it('保留原有属性（class、xmlns、背景兼容）', () => {
        const rotated = rotateFigureSvg(`<svg ${NS} class="figure" viewBox="0 0 10 20"><rect width="10" height="20" fill="#fff"/></svg>`, 'left');

        expect(rotated).toContain('class="figure"');
        expect(rotated).toContain(`<svg ${NS}`);
        expect(rotated).toContain('fill="#fff"');
    });
});
