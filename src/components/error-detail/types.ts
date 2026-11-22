export { getItemTags } from "@/lib/tags/item-tags";

export interface KnowledgeTag {
    id: string;
    name: string;
}

/** 错题详情页使用的错题数据（GET /api/error-items/[id]） */
export interface ErrorItemDetail {
    /** 该题在错题本默认列表（按题目序号升序）中的页码，供详情返回定位 */
    notebookPage?: number;
    /** 自查清单勾选状态（JSON 字符串：清单行文本 → 是否勾选） */
    selfCheck?: string | null;
    id: string;
    shortId?: string | null;
    seqNo?: number | null;
    questionText: string;
    answerText: string;
    analysis: string;
    wrongAnswerText?: string | null;
    mistakeAnalysis?: string | null;
    mistakeStatus?: string | null;
    knowledgePoints: string; // 保留兼容旧数据
    tags: KnowledgeTag[]; // 新的标签关联
    masteryLevel: number;
    originalImageUrl: string;
    referenceImageUrl?: string | null;
    wrongAnswerImageUrl?: string | null;
    userNotes: string | null;
    source?: string | null;
    subjectId?: string | null;
    subject?: {
        id: string;
        name: string;
    } | null;
    gradeSemester?: string | null;
    paperLevel?: string | null;
    difficultyStars?: number | null;
    hasFigure?: boolean;
    figureSvg?: string | null;
    figureScale?: number;
    figureAlign?: 'left' | 'center' | 'right' | string;
    figureImage?: string | null;
    figureSource?: 'svg' | 'image' | string | null;
    questionType?: string | null;   // 题型，取值来自 question-type.ts
    geogebraCommands?: string | null;
    svgAnimation?: string | null;    // 中文版动画讲解
    svgAnimationEn?: string | null;  // 英文版动画讲解
}

/** 局部更新错题，同时合并到页面状态 */
export type UpdateErrorItem = (fields: Partial<ErrorItemDetail>) => void;
