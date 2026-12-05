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
    /** 服务端最后更新时间；保存时用作并发编辑校验 */
    updatedAt?: string;
    /** 当前用户对该题所属错题本的角色；无错题本的旧数据按创建者判定 */
    role?: 'owner' | 'edit' | 'read';
    /** 是否可修改；只读共享成员为 false */
    canWrite?: boolean;
    /** 仅错题本所有者或管理员可删除 */
    canDelete?: boolean;
    shortId?: string | null;
    seqNo?: number | null;
    questionText: string;
    answerText: string;
    analysis: string;
    analysisFigureSvg?: string | null;
    wrongAnswerText?: string | null;
    mistakeAnalysis?: string | null;
    mistakeStatus?: string | null;
    knowledgePoints: string; // 保留兼容旧数据
    tags: KnowledgeTag[]; // 新的标签关联
    masteryLevel: number;
    originalImageUrl: string;
    figureUploadImage?: string | null;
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
    /** 多小问结构化内容（JSON：index/stem/answer）；旧单问题目为空 */
    subQuestions?: string | null;
    geogebraCommands?: string | null;
    svgAnimation?: string | null;    // 中文版动画讲解
    svgAnimationEn?: string | null;  // 英文版动画讲解
}

/** 局部更新错题，同时合并到页面状态 */
export type UpdateErrorItem = (fields: Partial<ErrorItemDetail>) => void;
