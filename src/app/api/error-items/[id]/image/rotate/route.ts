import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { badRequest, internalError, notFound } from "@/lib/api-errors";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { createLogger } from "@/lib/logger";
import { rotateFigureSvg } from "@/lib/figure-svg";
import { rotateImageDataUrl } from "@/lib/image-rotate";
import { sanitizeFigureImage } from "@/lib/figure-image";

const logger = createLogger('api:error-items:image-rotate');

const bodySchema = z.object({ direction: z.enum(['left', 'right']) });

const DATA_IMAGE_URL = /^data:image\/(?:png|jpe?g|webp|gif);base64,/i;

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/error-items/:id/image/rotate
 * 把原题图片旋转 90° 并覆盖保存；裁剪出的原配图与 AI 重绘的 SVG 同步旋转，保持与题干一致。
 * 旋转会重新编码图片，不可撤销。
 */
export const POST = withUser(async (req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;

    try {
        const parsed = bodySchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) {
            return badRequest("INVALID_DIRECTION");
        }

        const item = await prisma.errorItem.findUnique({
            where: { id },
            select: { userId: true, originalImageUrl: true, figureImage: true, figureSvg: true },
        });
        if (!item || item.userId !== user.id) {
            return notFound("Item not found");
        }
        if (!DATA_IMAGE_URL.test(item.originalImageUrl)) {
            return badRequest("NO_ORIGINAL_IMAGE");
        }

        const rotated = await rotateImageDataUrl(item.originalImageUrl, parsed.data.direction);
        if (!rotated) {
            return badRequest("IMAGE_ROTATE_FAILED");
        }

        // 配图跟着转：裁剪原图按同一方向旋转，SVG 通过 viewBox 互换 + transform 旋转
        const rotatedFigure = item.figureImage ? await rotateImageDataUrl(item.figureImage, parsed.data.direction) : null;
        // 旋转后的裁剪原图仍按配图长度上限校验；无法旋转或超长时清空，避免显示方向错误的旧配图
        const figureImage = rotatedFigure ? sanitizeFigureImage(rotatedFigure.dataUrl) : null;
        if (item.figureImage && !figureImage) {
            logger.warn({ errorItemId: id }, 'Failed to rotate cropped figure, clearing it');
        }
        const figureSvg = item.figureSvg ? rotateFigureSvg(item.figureSvg, parsed.data.direction) : null;
        if (item.figureSvg && !figureSvg) {
            logger.warn({ errorItemId: id }, 'Failed to rotate figure SVG, keeping the original');
        }

        const updated = await prisma.errorItem.update({
            where: { id },
            data: {
                originalImageUrl: rotated.dataUrl,
                // 原本有裁剪配图时把旋转结果（可能为空）写回，避免旧方向配图残留
                ...(item.figureImage ? { figureImage } : {}),
                ...(figureSvg ? { figureSvg } : {}),
            },
            select: { originalImageUrl: true, figureImage: true, figureSvg: true },
        });

        logger.info({ errorItemId: id, direction: parsed.data.direction }, 'Original image rotated');
        return NextResponse.json(updated);
    } catch (error) {
        logger.error({ error }, 'Error rotating original image');
        return internalError("Failed to rotate image");
    }
});
