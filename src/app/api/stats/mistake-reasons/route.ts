import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { getAppTimeZone } from "@/lib/config";
import { getRangeStart, parseStatsRange } from "@/lib/stats/stats-range";
import { MISTAKE_REASON_KEYS, parseMistakeReasonKeys, parseMistakeReasonText } from "@/lib/practice/mistake-reasons";
import type { MistakeReasonKey } from "@/lib/practice/mistake-reasons";

const logger = createLogger('api:stats:mistake-reasons');

export interface MistakeReasonStat {
    key: MistakeReasonKey | 'unknown';
    count: number;
}

/**
 * GET /api/stats/mistake-reasons?range=&subjectId=
 * 按错因统计做错/不会的记录数。历史记录只有中文文本时即时解析；
 * 无法识别的旧文本归入 unknown，不参与固定错因排行。
 */
async function handleGet(req: Request, { user }: AuthenticatedContext) {
    const { searchParams } = new URL(req.url);
    const range = parseStatsRange(searchParams.get('range'));
    const subjectId = searchParams.get('subjectId') ?? undefined;

    try {
        const timeZone = getAppTimeZone();
        const start = getRangeStart(range, new Date(), timeZone);
        const records = await prisma.practiceRecord.findMany({
            where: {
                userId: user.id,
                errorItemId: { not: null },
                result: { in: ['wrong', 'not_attempted'] },
                ...(start ? { createdAt: { gte: start } } : {}),
            },
            select: {
                mistakeReasonKeys: true,
                mistakeAnalysis: true,
                errorItem: { select: { subjectId: true } },
            },
        });

        const counts = new Map<MistakeReasonKey | 'unknown', number>();
        let total = 0;
        for (const record of records) {
            if (subjectId && record.errorItem?.subjectId !== subjectId) continue;
            total += 1;
            const keys = parseMistakeReasonKeys(record.mistakeReasonKeys);
            const resolved = keys.length > 0 ? keys : parseMistakeReasonText(record.mistakeAnalysis);
            if (resolved.length === 0) {
                counts.set('unknown', (counts.get('unknown') ?? 0) + 1);
                continue;
            }
            for (const key of new Set(resolved)) {
                counts.set(key, (counts.get(key) ?? 0) + 1);
            }
        }

        const allKeys: (MistakeReasonKey | 'unknown')[] = [...MISTAKE_REASON_KEYS, 'unknown'];
        const items: MistakeReasonStat[] = allKeys
            .map((key) => ({ key, count: counts.get(key) ?? 0 }))
            .filter((item) => item.count > 0)
            .sort((a, b) => b.count - a.count);

        return NextResponse.json({ total, items });
    } catch (error) {
        logger.error({ error }, 'Failed to load mistake reason stats');
        return internalError("Failed to load mistake reason stats");
    }
}

export const GET = withUser(handleGet);
