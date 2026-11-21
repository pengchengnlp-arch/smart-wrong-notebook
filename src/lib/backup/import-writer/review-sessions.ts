/**
 * 导入步骤：复习会话与作答记录分组。
 * 会话引用错题，必须在错题导入之后、作答记录之前执行，作答记录据此还原 reviewSessionId。
 */
import type { ImportContext } from "./types";

/** 4.3 导入复习会话：只保留能映射到本题目标账号错题的题目 */
export async function importReviewSessions(ctx: ImportContext): Promise<void> {
    const { tx, user, importAll, normalized, stats, errorItemIdMap, errorItemOwnerMap, reviewSessionIdMap, reviewSessionOwnerMap } = ctx;
    for (const session of normalized.reviewSessions) {
        const targetUserId = importAll ? session.raw.userId : user.id;
        reviewSessionOwnerMap.set(session.raw.id, targetUserId);
        const items = session.items
            .filter((item) => errorItemOwnerMap.get(item.errorItemId) === targetUserId && errorItemIdMap.has(item.errorItemId))
            .map((item) => ({
                errorItemId: errorItemIdMap.get(item.errorItemId)!,
                order: item.order,
                result: item.result,
                durationMs: item.durationMs,
                answeredAt: item.answeredAt,
                mistakeAnalysis: item.mistakeAnalysis,
            }));
        if (items.length === 0) continue;

        const created = await tx.reviewSession.create({
            data: {
                userId: targetUserId,
                ...(session.startedAt ? { startedAt: session.startedAt } : {}),
                finishedAt: session.finishedAt ?? null,
                durationMs: session.raw.durationMs ?? null,
                items: { create: items },
            },
            select: { id: true },
        });
        reviewSessionIdMap.set(session.raw.id, created.id);
        stats.reviewSessionsCreated++;
    }
}
