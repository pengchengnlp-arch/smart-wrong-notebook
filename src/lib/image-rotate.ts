import "server-only";

import { createLogger } from "@/lib/logger";
import { loadSharp } from "@/lib/ai/figure-image";
import type { FigureRotateDirection } from "@/lib/figure-svg";

const logger = createLogger('image-rotate');

/** 原题图片的最大长度，与替换原图接口一致 */
export const MAX_ORIGINAL_IMAGE_LENGTH = 20 * 1024 * 1024;

const DATA_IMAGE_URL = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/i;

export interface RotatedImage {
    dataUrl: string;
    mimeType: string;
}

/** sharp 的 rotate() 角度为顺时针为正；left 表示逆时针 90° */
const DEGREES: Record<FigureRotateDirection, number> = { left: -90, right: 90 };

/**
 * 把内嵌的 base64 图片旋转 90°（可重复调用累计旋转）。
 * 保留原格式（GIF 转为 PNG，避免只保留第一帧）；sharp 不可用、图片无法解码或结果超长时返回 null。
 */
export async function rotateImageDataUrl(dataUrl: string, direction: FigureRotateDirection): Promise<RotatedImage | null> {
    const match = DATA_IMAGE_URL.exec(dataUrl.trim());
    if (!match) return null;
    const sharp = await loadSharp();
    if (!sharp) return null;

    const sourceFormat = match[1].toLowerCase();
    const format = sourceFormat === 'jpg' || sourceFormat === 'jpeg' ? 'jpeg' : sourceFormat === 'gif' ? 'png' : sourceFormat;
    const mimeType = `image/${format}`;

    try {
        const input = Buffer.from(match[2], 'base64');
        const pipeline = sharp(input).rotate(DEGREES[direction]);
        const output = format === 'png'
            ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
            : format === 'webp'
                ? await pipeline.webp({ quality: 90 }).toBuffer()
                : await pipeline.jpeg({ quality: 90, mozjpeg: true }).toBuffer();
        const result = `data:${mimeType};base64,${output.toString('base64')}`;
        if (result.length > MAX_ORIGINAL_IMAGE_LENGTH) return null;
        return { dataUrl: result, mimeType };
    } catch (error) {
        logger.warn({ error, direction }, 'Failed to rotate image');
        return null;
    }
}
