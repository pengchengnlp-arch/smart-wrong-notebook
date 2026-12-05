/**
 * 导入步骤：卷别分组（paperGroups）预导入与错题（error items）写入。
 */
import { generateUniqueShortId, isShortId } from "@/lib/short-id/short-id";
import { allocateSeqNo } from "@/lib/seq-no/seq-no";
import { findDuplicateInCandidates, loadDuplicateCandidates, recordDuplicateQuestion } from "@/lib/question/question-deduplication";
import type { DuplicateCandidateSet } from "@/lib/question/question-deduplication";
import { questionTextFingerprint } from "@/lib/question/question-fingerprint";
import { getDefaultPaperLevelGroupId, ensureDefaultPaperGroups } from "@/lib/paper-level";
import type { NormalizedErrorItem } from "@/lib/backup/import-parser";
import type { ImportContext } from "./types";

/** 4.0 预导入卷别分组（paperGroups），建立 id 映射 */
export async function importPaperGroups(ctx: ImportContext): Promise<void> {
    const { tx, user, importAll, normalized, paperGroupIdMap } = ctx;
    for (const group of normalized.paperGroups) {
        const targetUserId = importAll ? group.userId : user.id;
        const existing = await tx.paperGroup.findFirst({
            where: { id: group.id, userId: targetUserId },
        });
        if (existing) {
            paperGroupIdMap.set(group.id, existing.id);
        } else {
            // 按 name 匹配，避免重复创建
            const byName = await tx.paperGroup.findFirst({
                where: { name: group.name, userId: targetUserId },
            });
            if (byName) {
                paperGroupIdMap.set(group.id, byName.id);
            } else {
                const created = await tx.paperGroup.create({
                    data: {
                        userId: targetUserId,
                        key: group.key,
                        name: group.name,
                        order: group.order || 0,
                        isActive: group.isActive !== false,
                    },
                });
                paperGroupIdMap.set(group.id, created.id);
            }
        }
    }
}

/** 兼容旧版备份：为每个有错题的用户确保默认分组存在 */
async function ensureLegacyPaperGroups(ctx: ImportContext): Promise<void> {
    const { tx, user, importAll, normalized, legacyLevelMap } = ctx;
    for (const item of normalized.errorItems) {
        const targetUserId = importAll ? item.raw.userId : user.id;
        if (!legacyLevelMap.has(`${targetUserId}:a`)) {
            const defaults = await ensureDefaultPaperGroups(targetUserId, tx);
            legacyLevelMap.set(`${targetUserId}:a`, defaults.a || "");
            legacyLevelMap.set(`${targetUserId}:b`, defaults.b || "");
            legacyLevelMap.set(`${targetUserId}:other`, defaults.other || "");
        }
    }
}

/** 解析 paperLevel：优先查 paperGroupIdMap，其次查 legacyLevelMap，最后按星级推荐 */
async function resolvePaperLevel(
    ctx: ImportContext,
    targetUserId: string,
    rawPaperLevel: string | null,
    difficultyStars: number | null,
): Promise<string | null> {
    const { tx, paperGroupIdMap, legacyLevelMap } = ctx;
    let resolved: string | null = null;
    if (rawPaperLevel) {
        if (paperGroupIdMap.has(rawPaperLevel)) {
            resolved = paperGroupIdMap.get(rawPaperLevel)!;
        } else if (legacyLevelMap.has(`${targetUserId}:${rawPaperLevel}`)) {
            resolved = legacyLevelMap.get(`${targetUserId}:${rawPaperLevel}`) || null;
        } else {
            // 尝试按 id 直接查（同用户）
            const direct = await tx.paperGroup.findFirst({
                where: { id: rawPaperLevel, userId: targetUserId },
            });
            resolved = direct?.id || null;
        }
    }
    if (!resolved && difficultyStars !== null) {
        resolved = await getDefaultPaperLevelGroupId(targetUserId, difficultyStars, tx);
    }
    return resolved;
}

    /** 关联 tags：优先按备份 ID 还原具体节点，旧备份再按学科、体系和名字兜底。 */
async function connectErrorItemTags(ctx: ImportContext, createdId: string, item: NormalizedErrorItem): Promise<void> {
    const { tx, tagIdMap, systemTagIdMap, subjectTagSetMap, tagBySetAndName, tagNameMap, stats } = ctx;
    const raw = item.raw;
    if (!raw.tags || raw.tags.length === 0) return;
    const itemTagSet = (raw.subjectId && subjectTagSetMap.get(raw.subjectId)) || 'default';
    const tagConnections: { id: string }[] = [];
    for (const tag of raw.tags) {
        if (tagIdMap.has(tag.id)) {
            tagConnections.push({ id: tagIdMap.get(tag.id)! });
        } else if (systemTagIdMap.has(tag.id)) {
            tagConnections.push({ id: systemTagIdMap.get(tag.id)! });
        } else {
            const bySet = tagBySetAndName.get(`${tag.subject}::${itemTagSet}::${tag.name}`);
            const byName = tagNameMap.get(`${tag.subject}::${tag.name}`);
            const matched = bySet || byName;
            if (matched) {
                tagConnections.push({ id: matched });
            }
        }
    }

    if (tagConnections.length > 0) {
        await tx.errorItem.update({
            where: { id: createdId },
            data: {
                tags: { connect: tagConnections },
            },
        });
        stats.tagsLinked += tagConnections.length;
    }
}

/** 4. 导入 error items */
export async function importErrorItems(ctx: ImportContext): Promise<void> {
    const { tx, user, importAll, normalized, stats, masteryIds, evaluatedIds, errorItemIdMap, errorItemOwnerMap, subjectIdMap } = ctx;
    const candidatesByUser = new Map<string, DuplicateCandidateSet>();
    await ensureLegacyPaperGroups(ctx);
    for (const item of normalized.errorItems) {
        const { raw } = item;
        const targetUserId = importAll ? raw.userId : user.id;
        errorItemOwnerMap.set(raw.id, targetUserId);
        const newSubjectId = raw.subjectId ? subjectIdMap.get(raw.subjectId) : undefined;

        let candidateSet = candidatesByUser.get(targetUserId);
        if (!candidateSet) {
            candidateSet = await loadDuplicateCandidates(tx, targetUserId);
            candidatesByUser.set(targetUserId, candidateSet);
        }
        const duplicate = findDuplicateInCandidates(raw, candidateSet);
        if (duplicate) {
            const existing = await recordDuplicateQuestion(tx, targetUserId, duplicate, raw);
            // 后续复习计划和练习历史映射到原题，保留本次导入的错误快照。
            errorItemIdMap.set(raw.id, existing.id);
            masteryIds.add(existing.id);
            stats.duplicateErrorItems++;
            stats.practiceRecordsCreated++;
            continue;
        }

        // 尽量保留导出数据中的短 ID，冲突时重新生成
        const keepShortId = isShortId(raw.shortId)
            && !(await tx.errorItem.findUnique({ where: { shortId: raw.shortId }, select: { id: true } }));
        const resolvedPaperLevel = await resolvePaperLevel(ctx, targetUserId, raw.paperLevel, item.difficultyStars);
        // 导入时按入库文本重新计算指纹，旧版备份没有该字段也能参与索引判重
        const fingerprint = questionTextFingerprint(raw.questionText, raw.ocrText);

        const created = await tx.errorItem.create({
            data: {
                shortId: keepShortId ? raw.shortId! : await generateUniqueShortId(tx),
                // 导入后按当前用户重新编号，保持 5 位题目序号体系的连续
                seqNo: await allocateSeqNo(tx, { userId: targetUserId, subjectId: newSubjectId }),
                selfCheck: raw.selfCheck ?? null,
                userId: targetUserId,
                subjectId: newSubjectId || undefined,
                originalImageUrl: raw.originalImageUrl || '',
                ocrText: raw.ocrText,
                questionText: raw.questionText,
                normalizedHash: fingerprint?.normalizedHash ?? null,
                normalizedLength: fingerprint?.normalizedLength ?? null,
                answerText: raw.answerText,
                analysis: raw.analysis,
                analysisFigureSvg: item.analysisFigureSvg,
                wrongAnswerText: raw.wrongAnswerText,
                mistakeAnalysis: raw.mistakeAnalysis,
                mistakeStatus: raw.mistakeStatus,
                // 新版备份以 tags 关系为准；没有关系时保留旧版字段供兼容读取。
                knowledgePoints: raw.tags && raw.tags.length > 0 ? null : raw.knowledgePoints,
                source: raw.source,
                errorType: raw.errorType,
                userNotes: raw.userNotes,
                ...(!item.hasMasteryState
                    ? {
                        // 旧版备份没有三色状态字段：导入后按作答历史重算；旧手动红旗先落成 85% 待复测
                        masteryLevel: raw.masteryReason?.includes('手动标记') ? 1 : 0,
                        masteryProbability: raw.masteryReason?.includes('手动标记') ? 0.85 : null,
                        masteryReason: raw.masteryReason?.includes('手动标记') ? '家长曾标记已掌握，等待间隔复测' : null,
                        masterySource: 'rule',
                        masteryEvaluatedAt: null,
                        masteryManual: raw.masteryReason?.includes('手动标记') ?? false,
                        legacyMasteryProbability: item.masteryProbability,
                        masteryLastCorrectAt: raw.masteryReason?.includes('手动标记') ? (item.masteryEvaluatedAt ?? item.createdAt ?? item.updatedAt) : undefined,
                        retestAvailableAt: undefined,
                        retestDueAt: undefined,
                        masteryLockUntil: undefined,
                        reviewConfirmedAt: undefined,
                    }
                    : {
                        masteryLevel: item.masteryLevel,
                        masteryLastCorrectAt: item.masteryLastCorrectAt,
                        retestAvailableAt: item.retestAvailableAt,
                        retestDueAt: item.retestDueAt,
                        masteryLockUntil: item.masteryLockUntil,
                        reviewConfirmedAt: item.reviewConfirmedAt,
                        masteryManual: item.masteryManual,
                        legacyMasteryProbability: item.legacyMasteryProbability,
                    }),
                gradeSemester: raw.gradeSemester,
                paperLevel: resolvedPaperLevel,
                difficultyStars: item.difficultyStars,
                hasFigure: item.hasFigure,
                figureSvg: item.figureSvg,
                figureImage: item.figureImage,
                figureUploadImage: item.figureUploadImage,
                figureSource: item.figureSource,
                figureScale: item.figureScale,
                figureAlign: item.figureAlign,
                answerSpacePx: item.answerSpacePx,
                geogebraCommands: item.geogebraCommands,
                svgAnimation: item.svgAnimation,
                svgAnimationEn: item.svgAnimationEn,
                lastPractice: item.lastPractice,
                questionType: item.questionType,
                subQuestions: item.subQuestions,
                // 新版备份成对保留掌握概率与评估时间；旧版已在上面按历史重算
                ...(item.hasMasteryState && item.masteryProbability !== null && item.masteryEvaluatedAt ? {
                    // 新版备份也把当前概率限制在 85%，100% 只保留在 legacy 参考值里
                    masteryProbability: Math.min(item.masteryProbability, 0.85),
                    masteryReason: raw.masteryReason ?? null,
                    masterySource: raw.masterySource === 'ai' || raw.masterySource === 'rule' ? raw.masterySource : null,
                    masteryEvaluatedAt: item.masteryEvaluatedAt,
                } : {}),
                createdAt: item.createdAt,
                updatedAt: item.updatedAt,
            },
        });
        errorItemIdMap.set(raw.id, created.id);
        candidateSet.candidates.push({
            id: created.id,
            questionText: created.questionText,
            ocrText: created.ocrText,
            normalizedHash: created.normalizedHash,
            normalizedLength: created.normalizedLength,
        });
        if (item.hasMasteryState && created.masteryEvaluatedAt) evaluatedIds.add(created.id);
        // 旧版手动红旗没有作答记录：导入后刷新一次，补齐 72h/30 天时间
        if (!item.hasMasteryState && raw.masteryReason?.includes('手动标记')) masteryIds.add(created.id);
        stats.errorItemsCreated++;

        await connectErrorItemTags(ctx, created.id, item);
    }
}
