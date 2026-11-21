/**
 * 原题图片旋转接口：覆盖保存原图，并同步旋转裁剪原配图与 SVG 配图
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
    user: { findUnique: vi.fn() },
    errorItem: { findUnique: vi.fn(), update: vi.fn() },
    rotateImageDataUrl: vi.fn(),
    session: { user: { email: 'user@example.com' }, expires: '2099-01-01' } as { user: { email: string }; expires: string } | null,
}));

vi.mock('@/lib/prisma', () => ({ prisma: { user: mocks.user, errorItem: mocks.errorItem } }));
vi.mock('@/lib/image-rotate', async (importOriginal) => {
    const original = await importOriginal<typeof import('@/lib/image-rotate')>();
    return { ...original, rotateImageDataUrl: mocks.rotateImageDataUrl };
});
vi.mock('next-auth', () => ({ getServerSession: vi.fn(() => Promise.resolve(mocks.session)) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));

import { POST } from '@/app/api/error-items/[id]/image/rotate/route';

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (body: unknown) => POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify(body) }), params('e1'));

const original = 'data:image/jpeg;base64,QUJD';
const figureImage = 'data:image/png;base64,UE5H';
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><rect width="100" height="50"/></svg>';

describe('POST /api/error-items/:id/image/rotate', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
        mocks.user.findUnique.mockResolvedValue({ id: 'user-1' });
        mocks.errorItem.findUnique.mockResolvedValue({
            userId: 'user-1',
            originalImageUrl: original,
            figureImage,
            figureSvg: svg,
        });
        mocks.errorItem.update.mockImplementation(async ({ data }) => data);
        mocks.rotateImageDataUrl.mockImplementation(async (dataUrl: string) =>
            dataUrl === original
                ? { dataUrl: 'data:image/jpeg;base64,Uk9U', mimeType: 'image/jpeg' }
                : { dataUrl: 'data:image/png;base64,Uk9U', mimeType: 'image/png' });
    });

    it('旋转原图并覆盖保存，同时旋转裁剪原配图与 SVG', async () => {
        const response = await post({ direction: 'right' });

        expect(response.status).toBe(200);
        expect(mocks.rotateImageDataUrl).toHaveBeenCalledWith(original, 'right');
        expect(mocks.rotateImageDataUrl).toHaveBeenCalledWith(figureImage, 'right');
        const data = mocks.errorItem.update.mock.calls[0][0].data;
        expect(data.originalImageUrl).toBe('data:image/jpeg;base64,Uk9U');
        expect(data.figureImage).toBe('data:image/png;base64,Uk9U');
        expect(data.figureSvg).toContain('viewBox="0 0 50 100"');
        expect(data.figureSvg).toContain('rotate(90)');
        expect(await response.json()).toMatchObject({ originalImageUrl: 'data:image/jpeg;base64,Uk9U' });
    });

    it('没有配图时只旋转原图', async () => {
        mocks.errorItem.findUnique.mockResolvedValue({ userId: 'user-1', originalImageUrl: original, figureImage: null, figureSvg: null });

        const response = await post({ direction: 'left' });

        expect(response.status).toBe(200);
        expect(mocks.errorItem.update).toHaveBeenCalledWith(expect.objectContaining({
            data: { originalImageUrl: 'data:image/jpeg;base64,Uk9U' },
        }));
    });

    it('裁剪配图无法旋转时清空，避免显示旧方向的配图；SVG 无法旋转时保留原图', async () => {
        mocks.errorItem.findUnique.mockResolvedValue({
            userId: 'user-1',
            originalImageUrl: original,
            figureImage,
            figureSvg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
        });
        mocks.rotateImageDataUrl
            .mockResolvedValueOnce({ dataUrl: 'data:image/jpeg;base64,Uk9U', mimeType: 'image/jpeg' })
            .mockResolvedValueOnce(null);

        const response = await post({ direction: 'right' });

        expect(response.status).toBe(200);
        const data = mocks.errorItem.update.mock.calls[0][0].data;
        expect(data).toHaveProperty('figureImage', null);
        // 没有 viewBox 的 SVG 无法确定画布尺寸，保留原 SVG
        expect(data).not.toHaveProperty('figureSvg');
    });

    it('非法方向返回 400；他人题目 404；外部链接原图 400；旋转失败 400', async () => {
        expect((await post({ direction: 'up' })).status).toBe(400);

        mocks.errorItem.findUnique.mockResolvedValueOnce({ userId: 'other', originalImageUrl: original });
        expect((await post({ direction: 'right' })).status).toBe(404);

        mocks.errorItem.findUnique.mockResolvedValueOnce({ userId: 'user-1', originalImageUrl: 'https://example.com/a.png' });
        const external = await post({ direction: 'right' });
        expect(external.status).toBe(400);
        expect((await external.json()).message).toBe('NO_ORIGINAL_IMAGE');

        mocks.errorItem.findUnique.mockResolvedValueOnce({ userId: 'user-1', originalImageUrl: original, figureImage: null, figureSvg: null });
        mocks.rotateImageDataUrl.mockResolvedValueOnce(null);
        const failed = await post({ direction: 'right' });
        expect(failed.status).toBe(400);
        expect((await failed.json()).message).toBe('IMAGE_ROTATE_FAILED');

        expect(mocks.errorItem.update).not.toHaveBeenCalled();
    });

    it('未登录 401', async () => {
        mocks.session = null;
        expect((await post({ direction: 'right' })).status).toBe(401);
        expect(mocks.rotateImageDataUrl).not.toHaveBeenCalled();
    });
});
