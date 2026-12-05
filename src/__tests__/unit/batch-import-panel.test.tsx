/**
 * 手工框选批量面板：创建图片批次（每题裁剪图作为草稿图片）、立即开始并进入批次页；
 * 超过单批上限时不提交。
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { BatchImportPanel } from '@/components/batch-import-panel';
import type { BatchImage } from '@/lib/hooks/use-question-import';

const mocks = vi.hoisted(() => ({
    createImportBatch: vi.fn(),
    startImportBatch: vi.fn(),
    push: vi.fn(),
    close: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/lib/import/import-batch-client', () => ({
    createImportBatch: mocks.createImportBatch,
    startImportBatch: mocks.startImportBatch,
}));
vi.mock('@/lib/frontend-logger', () => ({ frontendLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const IMAGE = (n: number): BatchImage => ({
    dataUrl: `data:image/jpeg;base64,AAAA${n}`,
    info: { sourceType: 'image/jpeg', outputWidth: 1200, outputHeight: 400, outputBytes: 20_000, quality: 0.9 },
    timings: { read: 1, convert: 2, crop: 3, compress: 4 },
});

let root: Root;
let container: HTMLDivElement;

async function render(images: BatchImage[]) {
    await act(async () => {
        root.render(
            <LanguageProvider>
                <BatchImportPanel images={images} subjectId="nb-1" source="期中试卷" onClose={mocks.close} />
            </LanguageProvider>,
        );
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    mocks.createImportBatch.mockResolvedValue({ id: 'batch-1', version: 3 });
    mocks.startImportBatch.mockResolvedValue({ id: 'batch-1' });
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

describe('手工框选批量面板', () => {
    it('创建图片批次：每题裁剪图作为草稿题目的原图，立即开始并进入批次页', async () => {
        await render([IMAGE(1), IMAGE(2)]);
        await act(async () => {});

        expect(mocks.createImportBatch).toHaveBeenCalledWith(expect.objectContaining({
            source: 'image',
            language: 'zh',
            subjectId: 'nb-1',
            targetSubjectId: 'nb-1',
            questionSource: '期中试卷',
            items: [
                { text: '', image: IMAGE(1).dataUrl },
                { text: '', image: IMAGE(2).dataUrl },
            ],
        }));
        // 手工框选不再传 mode，服务端按「导入前人工确认」决定待校对或直接入库
        expect(mocks.createImportBatch.mock.calls[0][0]).not.toHaveProperty('mode');
        expect(mocks.startImportBatch).toHaveBeenCalledWith('batch-1', 3);
        expect(mocks.push).toHaveBeenCalledWith('/import-batches/batch-1');
        // 离开录入页前清空已上传的裁剪图，浏览器后退时不会重复创建
        expect(mocks.close).toHaveBeenCalled();
    });

    it('开始失败时仍进入批次页，由批次页展示原因并允许重试', async () => {
        mocks.startImportBatch.mockRejectedValueOnce(new Error('AI_DAILY_LIMIT_EXCEEDED'));
        await render([IMAGE(1)]);
        await act(async () => {});

        expect(mocks.push).toHaveBeenCalledWith('/import-batches/batch-1');
    });

    it('超过单批 60 题时不创建批次', async () => {
        await render(Array.from({ length: 61 }, (_, index) => IMAGE(index)));
        await act(async () => {});

        expect(mocks.createImportBatch).not.toHaveBeenCalled();
        expect(mocks.push).not.toHaveBeenCalled();
    });
});
