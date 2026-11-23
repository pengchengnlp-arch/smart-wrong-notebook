import "server-only";

import { prisma } from "@/lib/prisma";

/** 错题本统计：总题数、已复习（至少一条作答记录）、已掌握（间隔复测确认或家长确认） */
export interface NotebookStats {
    total: number;
    reviewed: number;
    mastered: number;
}

/** 单条查询的错题本统计；subjectId 为空时统计该用户全部错题 */
export async function getNotebookStats(userId: string, subjectId?: string | null): Promise<NotebookStats> {
    const scope = { userId, ...(subjectId ? { subjectId } : {}) };
    const [total, reviewed, mastered] = await Promise.all([
        prisma.errorItem.count({ where: { userId, ...(subjectId ? { subjectId } : {}) } }),
        prisma.errorItem.count({ where: { ...scope, practiceRecords: { some: { result: { not: null } } } } }),
        // 已掌握：只有间隔复测确认或家长手动确认才会写入 masteryLevel=2
        prisma.errorItem.count({ where: { ...scope, masteryLevel: 2 } }),
    ]);
    return { total, reviewed, mastered };
}

/** 按错题本批量统计（列表页一次取完，避免每个卡片单独请求） */
export async function getNotebookStatsMap(userId: string, subjectIds: string[]): Promise<Map<string, NotebookStats>> {
    const result = new Map<string, NotebookStats>();
    if (subjectIds.length === 0) return result;
    const [totals, reviewed, mastered] = await Promise.all([
        prisma.errorItem.groupBy({ by: ['subjectId'], where: { userId, subjectId: { in: subjectIds } }, _count: { _all: true } }),
        prisma.errorItem.groupBy({
            by: ['subjectId'],
            where: { userId, subjectId: { in: subjectIds }, practiceRecords: { some: { result: { not: null } } } },
            _count: { _all: true },
        }),
        prisma.errorItem.groupBy({
            by: ['subjectId'],
            where: { userId, subjectId: { in: subjectIds }, masteryLevel: 2 },
            _count: { _all: true },
        }),
    ]);
    for (const id of subjectIds) result.set(id, { total: 0, reviewed: 0, mastered: 0 });
    for (const row of totals) {
        if (!row.subjectId) continue;
        const stats = result.get(row.subjectId);
        if (stats) stats.total = row._count._all;
    }
    for (const row of reviewed) {
        if (!row.subjectId) continue;
        const stats = result.get(row.subjectId);
        if (stats) stats.reviewed = row._count._all;
    }
    for (const row of mastered) {
        if (!row.subjectId) continue;
        const stats = result.get(row.subjectId);
        if (stats) stats.mastered = row._count._all;
    }
    return result;
}
