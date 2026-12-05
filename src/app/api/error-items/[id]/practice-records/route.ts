import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { forbidden, notFound, internalError } from "@/lib/api-errors";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { createLogger } from "@/lib/logger";
import { getAppTimeZone } from "@/lib/config";
import { computeMasteryState } from "@/lib/mastery";
import { masteryStatusFromLevel } from "@/lib/mastery-status";
import { errorItemAccessSelect, resolveErrorItemRole } from "@/lib/notebook-access";

const logger = createLogger('api:error-items:practice-records');

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/error-items/:id/practice-records
 * 返回错题的掌握概率与举一反三历史（按时间倒序）
 */
export const GET = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;

    try {
        const item = await prisma.errorItem.findUnique({
            where: { id },
            select: {
                ...errorItemAccessSelect(user.id),
                createdAt: true,
                masteryLevel: true,
                masteryProbability: true,
                masteryReason: true,
                masterySource: true,
                masteryEvaluatedAt: true,
                reviewConfirmedAt: true,
                masteryManual: true,
                legacyMasteryProbability: true,
                retestAvailableAt: true,
                retestDueAt: true,
                masteryLockUntil: true,
                practiceRecords: {
                    where: { result: { not: null } },
                    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                    select: {
                        id: true,
                        result: true,
                        difficulty: true,
                        source: true,
                        questionText: true,
                        answerText: true,
                        analysis: true,
                        wrongAnswerText: true,
                        mistakeAnalysis: true,
                        mistakeReasonKeys: true,
                        masteryEffective: true,
                        originalImageUrl: true,
                        figureSvg: true,
                        subResults: true,
                        score: true,
                        createdAt: true,
                        recordedAt: true,
                        examQuestion: { select: { paperId: true, order: true, paper: { select: { title: true } } } },
                    },
                },
            },
        });

        if (!item) {
            return notFound("Item not found");
        }
        if (!resolveErrorItemRole(user.id, item)) {
            return forbidden("Not authorized to access this item");
        }

        const { userId: _userId, subjectId: _subjectId, subject: _subject, practiceRecords, ...mastery } = item;
        // 历史记录的 masteryEffective 可能未经严格回填；按完整历史即时重算，保证“提前做对”标记准确
        const { effectiveRecordIds } = computeMasteryState(
            practiceRecords.map((record) => ({ id: record.id, result: record.result, createdAt: record.createdAt })),
            getAppTimeZone(),
            item.createdAt,
        );
        const effectiveIds = new Set(effectiveRecordIds);
        return NextResponse.json({
            ...mastery,
            masteryStatus: masteryStatusFromLevel(mastery.masteryLevel),
            masteryThreshold: user.masteryThreshold,
            records: practiceRecords.map(({ examQuestion, ...record }) => ({
                ...record,
                masteryEffective: effectiveIds.has(record.id),
                exam: examQuestion
                    ? { paperId: examQuestion.paperId, order: examQuestion.order, title: examQuestion.paper.title }
                    : null,
            })),
        });
    } catch (error) {
        logger.error({ error }, 'Error fetching practice records');
        return internalError("Failed to fetch practice records");
    }
});
