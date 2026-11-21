/**
 * 保存请求的字段校验：配图原图/SVG 超过限制时按入库规则丢弃，而不是整题保存失败
 */
import { describe, it, expect } from 'vitest';
import { importSchema } from '@/lib/question/question-save';
import { MAX_FIGURE_IMAGE_LENGTH } from '@/lib/figure-image';
import { MAX_FIGURE_SVG_LENGTH } from '@/lib/figure-svg';

const base = { questionText: '求阴影部分面积', originalImageUrl: '' };
const png = (length: number) => `data:image/png;base64,${'A'.repeat(Math.max(0, length - 22))}`;

describe('importSchema 配图字段', () => {
    it('识别裁剪出的配图超过长度上限时丢弃配图，整题仍可保存', () => {
        const parsed = importSchema.safeParse({ ...base, figureImage: png(MAX_FIGURE_IMAGE_LENGTH + 1000) });

        expect(parsed.success).toBe(true);
        expect(parsed.data?.figureImage).toBeNull();
    });

    it('合法的 PNG 配图原图保留', () => {
        const figureImage = 'data:image/png;base64,QUJD';
        const parsed = importSchema.safeParse({ ...base, figureImage });

        expect(parsed.success).toBe(true);
        expect(parsed.data?.figureImage).toBe(figureImage);
    });

    it('非 PNG（如 JPEG）配图原图按保存规则丢弃', () => {
        const parsed = importSchema.safeParse({ ...base, figureImage: 'data:image/jpeg;base64,QUJD' });

        expect(parsed.success).toBe(true);
        expect(parsed.data?.figureImage).toBeNull();
    });

    it('超长或无效的 SVG 配图丢弃，正常 SVG 保留', () => {
        const valid = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';
        const tooLong = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/>${' '.repeat(MAX_FIGURE_SVG_LENGTH)}</svg>`;

        expect(importSchema.safeParse({ ...base, figureSvg: tooLong }).data?.figureSvg).toBeNull();
        expect(importSchema.safeParse({ ...base, figureSvg: valid }).data?.figureSvg).toBe(valid);
        expect(importSchema.safeParse({ ...base, figureSvg: 'not an svg' }).data?.figureSvg).toBeNull();
    });
});
