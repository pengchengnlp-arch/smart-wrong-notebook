import "server-only";

import { prisma } from "@/lib/prisma";
import { bankQuestionGradeSemester, composeBankQuestionText } from "@/lib/question-bank/import";

/** 题库来源在首次生成与单题换题时使用相同的题干、年级与配图。 */
export async function getBankExamQuestionSource(bankQuestionId: string) {
    const question = await prisma.bankQuestion.findUnique({
        where: { id: bankQuestionId },
        select: {
            text: true,
            material: true,
            optionsJson: true,
            knowledgePoints: true,
            grade: true,
            semester: true,
            figureSvg: true,
        },
    });
    if (!question) return null;
    return {
        questionText: composeBankQuestionText(question),
        knowledgePoints: question.knowledgePoints,
        tags: [],
        gradeSemester: bankQuestionGradeSemester(question),
        figureSvg: question.figureSvg,
        figureImage: null,
        figureUploadImage: null,
        figureSource: 'svg',
    };
}
