/**
 * 组装备份文件内容（导出接口与定时备份共用）。
 * 管理员可导出全站数据；个人导出只包含该用户的数据与系统标签。
 */
import "server-only";

import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeFigureAlign, normalizeFigureScale } from "@/lib/figure-scale";
import { normalizeCustomAnswerSpacePx } from "@/lib/exam/exam-answer-space";
import { normalizeExamScore } from "@/lib/exam/exam-score";
import { exportSpeeches } from "@/lib/tts/speech-cache";
import { sortTagsByParent } from "@/lib/tags/tag-hierarchy";
import { collectExtensions } from "@/lib/backup-extensions";
import { BACKUP_VERSION } from "@/lib/backup/format";
import type { BackupFile } from "@/lib/backup/format";
import { createLogger } from "@/lib/logger";

const logger = createLogger('backup:export-data');

/** 构造备份文件内容；exportAll 为 true 时导出全站数据（调用方负责管理员校验） */
export async function buildBackupFile(user: User, exportAll: boolean): Promise<BackupFile> {
    const userFilter = exportAll ? {} : { userId: user.id };
    // 与流式导出接口保持相同归属：成员录入的题随所有者备份，退出共享后不能按创建者带走。
    const errorItemFilter = exportAll ? {} : {
        OR: [{ userId: user.id, subjectId: null }, { subject: { userId: user.id } }],
    };

    const subjects = await prisma.subject.findMany({
        where: userFilter,
    });

    // 系统标签按 tagSet 分组导出，避免不同体系的系统标签混淆
    const systemTags = await prisma.knowledgeTag.findMany({
        where: {
            isSystem: true,
        },
    });
    const customTags = await prisma.knowledgeTag.findMany({
        where: {
            ...userFilter,
            isSystem: false,
        },
    });

    const errorItems = await prisma.errorItem.findMany({
        where: errorItemFilter,
        include: {
            tags: true,
        },
    });

    const reviewSchedules = await prisma.reviewSchedule.findMany({
        where: { errorItem: errorItemFilter },
    });

    const practiceRecords = await prisma.practiceRecord.findMany({
        where: userFilter,
    });

    // 复习会话（第 20 版起导出）：包含题目结果与用时，导入时按题目重新关联
    const reviewSessions = await prisma.reviewSession.findMany({
        where: userFilter,
        include: {
            items: {
                orderBy: { order: 'asc' },
                select: { errorItemId: true, order: true, result: true, durationMs: true, answeredAt: true, mistakeAnalysis: true },
            },
        },
    });

    const practiceQuestions = await prisma.practiceQuestion.findMany({
        where: userFilter,
    });

    const examPapers = await prisma.examPaper.findMany({
        where: userFilter,
        include: {
            questions: { orderBy: { order: 'asc' } },
            answerSheets: {
                orderBy: { page: 'asc' },
                include: { crops: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } },
            },
        },
    });

    const paperGroups = await prisma.paperGroup.findMany({
        where: userFilter,
    });

    // 共享关系随所有者备份导出：记录成员邮箱与角色，导入时按邮箱重建（上游第 27 版起）
    const notebookShares = await prisma.notebookShare.findMany({
        where: exportAll ? {} : { subject: { userId: user.id } },
        select: {
            id: true,
            subjectId: true,
            role: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            member: { select: { email: true, name: true } },
            invitedBy: { select: { email: true } },
        },
    });

    // 自定义题型按用户隔离；备份后错题的 questionType key 才能在导入端还原名称
    const customQuestionTypes = await prisma.customQuestionType.findMany({
        where: userFilter,
    });

    // 真题库为全站共享：整站备份（all=true）包含全部题库，个人备份不包含
    const questionBanks = exportAll
        ? await prisma.questionBank.findMany({
            include: {
                questions: { orderBy: { createdAt: 'asc' } },
            },
        })
        : [];

    // 待校对任务与未完成批次不再进入备份（第 13 版）：它们带整页图片，只在原设备继续处理
    const importBatches: unknown[] = [];
    const importTasks: unknown[] = [];

    // 与动画讲解文字一致的云端语音（MP3），导入后无需重新合成
    const ttsSpeeches = await exportSpeeches(errorItems.flatMap((item) => [
        ...(item.svgAnimation ? [{ language: 'zh' as const, svg: item.svgAnimation }] : []),
        ...(item.svgAnimationEn ? [{ language: 'en' as const, svg: item.svgAnimationEn }] : []),
    ]));

    // fork 项目注册的扩展数据（上游为空对象），导出文件版本 7 起携带
    const extensions = await collectExtensions({ userIds: exportAll ? null : [user.id] });

    // 用户自备的 AI 配置（含 API Key）：只随个人备份导出；全站备份/自动备份不含任何人的 Key
    const aiConfig = exportAll ? null : await prisma.userAiConfig.findUnique({
        where: { userId: user.id },
        select: { baseUrl: true, apiKey: true, model: true },
    });

    const exportData = {
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        scope: exportAll ? 'all' : 'user',
        user: {
            id: user.id,
            email: user.email,
            name: user.name,
            educationStage: user.educationStage,
            enrollmentYear: user.enrollmentYear,
            gradeRecognitionMode: user.gradeRecognitionMode,
            fixedGradeSemester: user.fixedGradeSemester,
            role: user.role,
            confirmBeforeImport: user.confirmBeforeImport,
            questionDuplicateThreshold: user.questionDuplicateThreshold,
            masteryThreshold: 85,
            dailyReviewBudget: user.dailyReviewBudget,
            enableGeogebra: user.enableGeogebra,
            enableSvgAnimation: user.enableSvgAnimation,
            themePreference: user.themePreference,
            aiConfig,
        },
        subjects,
        systemTags: sortTagsByParent(systemTags),
        customTags: sortTagsByParent(customTags),
        errorItems: errorItems.map((item) => ({
            ...item,
            figureScale: normalizeFigureScale(item.figureScale),
            figureAlign: normalizeFigureAlign(item.figureAlign),
            answerSpacePx: normalizeCustomAnswerSpacePx(item.answerSpacePx),
        })),
        reviewSchedules,
        practiceRecords,
        reviewSessions,
        practiceQuestions,
        examPapers: examPapers.map((paper) => ({
            ...paper,
            questions: paper.questions.map((question) => ({
                ...question,
                figureScale: normalizeFigureScale(question.figureScale),
                figureAlign: normalizeFigureAlign(question.figureAlign),
                answerSpacePx: normalizeCustomAnswerSpacePx(question.answerSpacePx),
                score: normalizeExamScore(question.score ?? null),
            })),
            answerSheets: paper.answerSheets.map(({ userId: _sheetUserId, paperId: _sheetPaperId, crops, ...sheet }) => ({
                ...sheet,
                crops: crops.map(({ sheetId: _cropSheetId, ...crop }) => crop),
            })),
        })),
        paperGroups,
        notebookShares: notebookShares.map((share) => ({
            id: share.id,
            subjectId: share.subjectId,
            memberEmail: share.member.email,
            memberName: share.member.name,
            invitedByEmail: share.invitedBy.email,
            role: share.role,
            status: share.status,
            createdAt: share.createdAt,
            updatedAt: share.updatedAt,
        })),
        customQuestionTypes,
        questionBanks,
        ttsSpeeches,
        importTasks,
        importBatches,
        extensions,
    } satisfies BackupFile;

    logger.info({
        userId: user.id,
        scope: exportAll ? 'all' : 'user',
        subjectsCount: subjects.length,
        systemTagsCount: systemTags.length,
        customTagsCount: customTags.length,
        errorItemsCount: errorItems.length,
        reviewSchedulesCount: reviewSchedules.length,
        practiceRecordsCount: practiceRecords.length,
        reviewSessionsCount: reviewSessions.length,
        practiceQuestionsCount: practiceQuestions.length,
        examPapersCount: examPapers.length,
        notebookSharesCount: notebookShares.length,
        customQuestionTypesCount: customQuestionTypes.length,
        importTasksCount: importTasks.length,
        importBatchesCount: importBatches.length,
        ttsSpeechesCount: ttsSpeeches.length,
        questionBanksCount: questionBanks.length,
    }, 'Backup data built');

    return exportData;
}
