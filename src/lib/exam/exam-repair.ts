import "server-only";

import { isGeneratedQuestionRefusal } from "@/lib/ai/generated-question";
import { summarizePaperStatus } from "@/lib/exam/exam-status";
import { prisma } from "@/lib/prisma";

interface RefusalQuestionCandidate {
    id: string;
    status: string;
    questionText: string | null;
    error: string | null;
    practiceRecords: { id: string }[];
}

/** 历史拒绝说明改回失败；事务提交后才更新响应，已有作答与并发生成的题目保持原样。 */
export async function repairRefusedExamQuestions(
    paper: { id: string; mode: string; status: string },
    questions: RefusalQuestionCandidate[],
): Promise<string | null> {
    if (paper.mode !== 'generate' || paper.status === 'generating') return null;
    const refused = questions.filter((question) => (
        question.status === 'ready'
        && question.practiceRecords.length === 0
        && isGeneratedQuestionRefusal(question.questionText ?? '')
    ));
    if (refused.length === 0) return null;

    const repaired = await prisma.$transaction(async (tx) => {
        const repairedIds = new Set<string>();
        for (const question of refused) {
            // AI 请求与详情读取可能交错：只修复仍是同一段拒绝说明且尚未录分的题。
            const { count } = await tx.examQuestion.updateMany({
                where: {
                    id: question.id,
                    paperId: paper.id,
                    status: 'ready',
                    questionText: question.questionText,
                    practiceRecords: { none: {} },
                    paper: { mode: 'generate', status: { not: 'generating' } },
                },
                data: { status: 'failed', error: 'AI_REFUSAL_ERROR' },
            });
            if (count > 0) repairedIds.add(question.id);
        }
        if (repairedIds.size === 0) return null;
        const latest = await tx.examQuestion.findMany({ where: { paperId: paper.id }, select: { status: true } });
        const status = summarizePaperStatus(latest.map((question) => question.status));
        await tx.examPaper.update({ where: { id: paper.id }, data: { status } });
        return { repairedIds, status };
    });

    if (!repaired) return null;
    for (const question of questions) {
        if (repaired.repairedIds.has(question.id)) {
            question.status = 'failed';
            question.error = 'AI_REFUSAL_ERROR';
        }
    }
    return repaired.status;
}
