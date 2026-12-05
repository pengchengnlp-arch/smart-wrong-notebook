import { ParsedQuestion } from "@/lib/ai/types";
import type { QuestionNumbering } from "@/lib/seq-no/seq-no-format";
import type { AiProviderId } from "@/lib/config/types";
import type { VendorConfig, VendorProviderId } from "@/lib/ai/vendor-presets";
import type { MiniMaxCodeConfig } from "@/lib/minimax-code/constants";
import type { MasteryStatus } from "@/lib/mastery-status";
import type { QuestionType } from "@/lib/question/question-type";
import type { TtsConfig } from "@/lib/tts/constants";

// 通用分页响应类型
export interface PaginatedResponse<T> {
    items: T[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    /** 今日建议数（受每日复习预算限制时返回） */
    suggestedTotal?: number;
    dailyReviewBudget?: number;
}

/** 按学科分组的可选知识点（name 为空表示自定义标签组） */
export interface KnowledgeTagGroup {
    name: string | null;
    tags: string[];
}

/** GET /api/tags/grouped 的返回 */
export interface GroupedTagsResponse {
    groups: KnowledgeTagGroup[];
    total: number;
}

/** 今日待复习列表中的错题，附带复习计划 */
export interface DueReviewItem extends ErrorItem {
    /** 当前所在轮次（从 0 开始），等于末尾连续做对的次数 */
    reviewStage: number;
    nextReviewAt: string;
}

/** 复习抽题返回的题目：顺序复习会话显示与记录所需的字段 */
export type ReviewQuestionItem = Pick<ErrorItem,
    'id' | 'shortId' | 'seqNo' | 'subjectId' | 'questionText' | 'answerText' | 'analysis' |
    'originalImageUrl' | 'figureSvg' | 'figureImage' | 'figureSource' | 'figureScale' | 'figureAlign' |
    'hasFigure' | 'questionType' | 'difficultyStars'>;

/** 一次「复习抽题」会话的统计（复习历史列表） */
export interface ReviewSessionSummary {
    id: string;
    startedAt: string;
    finishedAt: string | null;
    finished: boolean;
    total: number;
    answered: number;
    correct: number;
    wrong: number;
    notAttempted: number;
    /** 正确率（只统计已作答的题），没有作答时为 null */
    accuracy: number | null;
    /** 作答用时（毫秒） */
    durationMs: number;
}

/** 复习会话中的一道题：结果、用时与题干配图 */
export interface ReviewSessionItem {
    errorItemId: string;
    order: number;
    result: "correct" | "wrong" | "not_attempted" | null;
    durationMs: number | null;
    mistakeAnalysis: string | null;
    seqNo: number | null;
    shortId: string | null;
    questionText: string | null;
    answerText: string | null;
    analysis: string | null;
    /** 自查清单勾选状态（JSON 字符串） */
    selfCheck: string | null;
    originalImageUrl: string;
    figureSvg: string | null;
    figureImage: string | null;
    figureSource: string;
    figureScale: number;
    figureAlign: string;
    hasFigure: boolean;
    subjectName: string | null;
}

export interface ReviewSessionDetail extends ReviewSessionSummary {
    items: ReviewSessionItem[];
}

/** 复习历史统计（累计值，不受筛选影响） */
export interface ReviewHistoryStats {
    sessions: number;
    items: number;
    accuracy: number | null;
    durationMs: number;
}

/** GET /api/review/sessions 的返回 */
export interface ReviewHistoryResponse {
    items: ReviewSessionSummary[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    stats: ReviewHistoryStats;
}

/** 智能推荐的一条题目序号 */
export interface ReviewRecommendation {
    seqNo: number;
    shortId?: string | null;
    questionText?: string | null;
    /** 已录入结果的作答次数，0 表示没做过 */
    practiceCount: number;
}

/** POST /api/review/recommend-seq 的返回 */
export interface ReviewRecommendResponse {
    items: ReviewRecommendation[];
    candidateCount: number;
    requestedCount: number;
}

/** POST /api/review/draw 的返回：抽到的题目与符合条件的题目总数 */
export interface ReviewDrawResponse {
    items: ReviewQuestionItem[];
    candidateCount: number;
    requestedCount: number;
}

export interface Tag {
    id: string;
    name: string;
    category: string;
    subject: string;
    subcategory?: string | null;
    createdAt: string;
    updatedAt: string;
    _count?: {
        errorItems: number;
    };
}

// AI Model types
export interface AIModel {
    id: string;
    name: string;
    owned_by?: string;
}

export interface ModelsResponse {
    models: AIModel[];
    error?: string;
}

export interface Notebook {
    id: string;
    name: string;
    stage?: string;              // 学段：primary / junior_high / senior_high
    subjectKey?: string | null;  // 学科：math / english 等
    tagSet?: string | null;      // 标签体系：default / cn-math-taxonomy 等
    userId: string;
    createdAt: string;
    updatedAt: string;
    _count?: {
        errorItems: number;
    };
    /** 总题数、已复习（有作答记录）、已掌握（做对或手动标记） */
    stats?: {
        total: number;
        reviewed: number;
        mastered: number;
    };
}

export interface ErrorItem {
    id: string;
    shortId?: string | null;
    /** 用户内的错题流水号 */
    seqNo?: number | null;
    userId: string;
    subjectId?: string | null;
    subject?: Notebook | null;
    originalImageUrl: string;
    ocrText?: string | null;
    questionText?: string | null;
    answerText?: string | null;
    analysis?: string | null;
    wrongAnswerText?: string | null;
    mistakeAnalysis?: string | null;
    mistakeStatus?: 'not_attempted' | 'wrong_attempt' | 'unknown' | string | null;
    knowledgePoints?: string | null;

    source?: string | null;
    errorType?: string | null;
    userNotes?: string | null;
    tags?: Tag[];

    masteryLevel: number;
    /** 列表接口根据举一反三记录与掌握概率推导的复习状态 */
    masteryStatus?: MasteryStatus;
    masteryProbability?: number | null;
    masteryReason?: string | null;
    masterySource?: 'ai' | 'rule' | string | null;
    masteryEvaluatedAt?: string | null;
    gradeSemester?: string | null;
    paperLevel?: string | null;
    difficultyStars?: number | null; // 难度星级 1~5
    hasFigure?: boolean;             // 是否有配图
    figureSvg?: string | null;       // AI 重绘的 SVG 配图
    figureImage?: string | null;     // 识别时裁剪的原配图（PNG data URI）
    figureSource?: 'svg' | 'image' | string | null; // 配图显示来源
    figureScale?: number;            // 配图显示与打印比例，默认 100%
    figureAlign?: 'left' | 'center' | 'right' | string; // 配图显示与打印位置，默认 center
    answerSpacePx?: number | null;   // 打印时手动设置的题下留白（px），为空时按全局档位
    questionType?: string | null;    // 题型，取值来自 question-type.ts

    createdAt: string;
    updatedAt: string;
}

/** 列表卡片数据；不包含原图、解答和动画等详情字段。 */
export type ErrorItemSummary = Pick<ErrorItem,
    'id' | 'shortId' | 'seqNo' | 'questionText' | 'mistakeStatus' | 'knowledgePoints' |
    'difficultyStars' | 'masteryStatus' | 'masteryProbability' | 'createdAt' | 'questionType'
> & { tags?: Pick<Tag, 'name'>[] };

/** 打印所需内容，独立于完整详情与列表卡片的数据类型。 */
export type PrintableErrorItem = ErrorItemSummary & Pick<ErrorItem,
    'originalImageUrl' | 'answerText' | 'analysis' | 'figureSvg' | 'figureImage' | 'figureSource' | 'figureScale' | 'figureAlign' | 'answerSpacePx' | 'gradeSemester' | 'paperLevel'
> & { subject?: Pick<Notebook, 'name'> | null };

// For creation/updates
export interface CreateErrorItemRequest extends ParsedQuestion {
    originalImageUrl: string;
    figureScale?: number;
    figureAlign?: 'left' | 'center' | 'right';
    subjectId?: string;
    gradeSemester?: string | null;
    recognizedGradeSemester?: string | null;
    paperLevel?: string;
}

export type AnalyzeResponse = ParsedQuestion;

export interface QuestionSimilarityResponse {
    similarity: number;
    threshold: number;
    duplicate: boolean;
    items: { id: string; shortId: string | null; questionText: string; notebookName: string | null }[];
}

export interface UserProfile {
    id: string;
    email: string;
    name?: string | null;
    educationStage?: string | null;
    enrollmentYear?: number | null;
    role: string;
    isActive: boolean;
    confirmBeforeImport?: boolean;
    gradeRecognitionMode?: 'fixed' | 'ai';
    fixedGradeSemester?: string | null;
    enableGeogebra?: boolean;
    enableSvgAnimation?: boolean;
    /** 界面主题偏好：system / light / dark */
    themePreference?: string;
    questionDuplicateThreshold?: number;
    masteryThreshold?: number;
    dailyReviewBudget?: number;
}

export interface UpdateUserProfileRequest {
    gradeRecognitionMode?: 'fixed' | 'ai';
    fixedGradeSemester?: string | null;
    questionDuplicateThreshold?: number;
    masteryThreshold?: number;
    dailyReviewBudget?: number;
    name?: string;
    email?: string;
    educationStage?: string;
    enrollmentYear?: number;
}

export interface OpenAIInstance {
    id: string;           // 唯一标识 (UUID)
    name: string;         // 用户自定义名称
    apiKey: string;
    baseUrl: string;
    model: string;
}

// MiniMax、GLM 等国产大模型官方渠道，每个渠道一组 { apiKey, baseUrl, model }
type VendorConfigs = { [K in VendorProviderId]?: VendorConfig };

export interface AppConfig extends VendorConfigs {
    aiProvider: AiProviderId;
    allowRegistration?: boolean;
    /** 注册时是否必须填写邀请码；默认关闭，管理员可在用户管理中开启 */
    requireInviteCode?: boolean;
    /** 普通用户每天可发起的 AI 调用次数，0 表示不限制；管理员不受限制 */
    aiDailyLimit?: number;
    /** 允许普通用户使用站内（管理员配置的）AI；默认关闭，普通用户需在「我的 AI」中填写自己的配置 */
    allowSharedAi?: boolean;
    /** 同一模型同时进行的 AI 调用上限，超出的调用排队；默认 5 */
    aiConcurrencyLimit?: number;
    timeZone?: string;
    /** 题目编号显示方式：shortId 为 6 位随机 ID（默认），seqNo 为用户内的流水号 #123 */
    questionNumbering?: QuestionNumbering;
    /** AI 配图比对校正：重绘配图后把原图与结果并排交给 AI 比对并修正差异；默认关闭 */
    figureReview?: boolean;
    /** 管理员完成（或跳过）安装向导的时间，ISO 字符串；未设置时新安装会自动进入向导 */
    setupCompletedAt?: string;
    openai?: {
        instances?: OpenAIInstance[];
        activeInstanceId?: string;
    };
    gemini?: {
        apiKey?: string;
        baseUrl?: string;
        model?: string;
    };
    azure?: {
        apiKey?: string;
        endpoint?: string;       // Azure 资源端点 (https://xxx.openai.azure.com)
        deploymentName?: string; // 部署名称
        apiVersion?: string;     // API 版本 (如 2024-02-15-preview)
        model?: string;          // 显示用模型名 (如 gpt-4o)
    };
    anthropic?: {
        apiKey?: string;
        baseUrl?: string;        // 不含 /v1，如 https://api.anthropic.com
        model?: string;
    };
    minimaxCode?: MiniMaxCodeConfig;
    minimaxCodeGlobal?: MiniMaxCodeConfig;
    /** 渠道分工：识别与文本分析可分开使用不同渠道，额度用完时改用备用渠道 */
    routing?: {
        vision?: AiProviderId | '';
        text?: AiProviderId | '';
        fallback?: AiProviderId | '';
    };
    prompts?: {
        analyze?: string;
        similar?: string;
        reanswer?: string;
    };
    timeouts?: {
        analyze?: number; // 毫秒
    };
    /** 动画语音讲解的朗读方式：浏览器本地语音或云端语音合成 */
    tts?: TtsConfig;
}


export type StatsRange = '7d' | '30d' | '6m' | 'all';

export interface AnalyticsData {
    totalErrors: number;
    newCount: number;
    reviewingCount: number;
    masteredCount: number;
    masteryRate: number;
    subjectStats: { name: string; value: number }[];
    /** 错因分布：按 mistakeStatus 分组（not_attempted / wrong_attempt / unknown） */
    mistakeStatusStats: { name: string; value: number }[];
    /** 错误类型分布：按 errorType 分组，自由文本取前 7 个，其余合并为 __other__ */
    errorTypeStats: { name: string; value: number }[];
    /** 难度分布：按 difficultyStars 分组，始终返回 1~5 星，未评定（null）数量大于 0 时附加 */
    difficultyStarsStats: { stars: number | null; total: number; mastered: number }[];
    activityData: { date: string; count: number; added: number; mastered: number }[];
    range: StatsRange;
    granularity: 'day' | 'month';
}

export interface PracticeStatsData {
    subjectStats: { name: string; value: number }[];
    activityStats: { date: string; total: number; correct: number;[key: string]: number | string }[];
    difficultyStats: { name: string; value: number }[];
    overallStats: { total: number; correct: number; attempted: number; rate: string };
    activeDays: number;
    range: StatsRange;
    granularity: 'day' | 'month';
}

/** 学习活动热力图数据 */
export interface ActivityStatsData {
    days: { date: string; errors: number; practices: number }[];
    currentStreak: number;
    longestStreak: number;
    totalActiveDays: number;
    subjectId?: string;
    subjectName?: string;
}

/** 薄弱知识点排行中的一条 */
export interface WeakTagItem {
    tag: string;
    tagSet: string;
    subjectId: string | null;
    subjectName: string;
    total: number;
    unmastered: number;
    recentAttempted: number;
    recentCorrect: number;
    recentErrorRate: number;
    unmasteredRatio: number;
}

export interface WeakTagsData {
    weakTags: WeakTagItem[];
    range: StatsRange;
    subjectId?: string;
    subjectName?: string;
}

export interface TagStats {
    tag: string;
    count: number;
    /** 学科标识，如 math */
    subject: string;
    /** 标签体系，default 为内置体系 */
    tagSet: string;
    /** 计入该条统计的标签 ID（同一体系、学科下的同名标签） */
    tagIds: string[];
}

export interface TagStatsResponse {
    stats: TagStats[];
}

export interface TagSuggestionsResponse {
    suggestions: string[];
}

export interface AdminUser extends UserProfile {
    createdAt: string;
    _count: {
        errorItems: number;
        practiceRecords: number;
    };
    /** 今日发起的 AI 调用次数 */
    aiUsageToday: number;
    /** 今日 AI 补全消耗的输入、输出 token（含后台掌握概率评估） */
    aiTokensToday: { input: number; output: number };
    /** 是否已填写自己的 AI 配置（管理员始终使用站内配置，不受此字段影响） */
    aiConfigured: boolean;
    /** 管理员是否单独授权该用户共用站内 AI（实例级开关开启时对所有普通用户生效） */
    allowSharedAi: boolean;
}

/** 邀请码的一次使用记录（用户删除后仍保留） */
export interface InviteCodeUseRecord {
    email: string;
    name: string | null;
    usedAt: string;
}

/** GET /api/admin/invite-codes 返回的邀请码 */
export interface InviteCodeRecord {
    id: string;
    code: string;
    note: string | null;
    maxUses: number;
    usedCount: number;
    expiresAt: string | null;
    disabled: boolean;
    createdAt: string;
    lastUsedAt: string | null;
    /** 最近 5 条使用记录 */
    uses: InviteCodeUseRecord[];
}

export interface AdminDashboardData {
    overview: {
        totalUsers: number;
        totalErrorItems: number;
        totalPracticeRecords: number;
        totalSubjects: number;
    };
    userStats: AdminUserStats[];
    subjectDistribution: { name: string; count: number }[];
    dailyTrend: { date: string; count: number }[];
    masteryDistribution: {
        new: number;
        reviewing: number;
        mastered: number;
    };
}

export interface AdminUserStats {
    id: string;
    name: string | null;
    email: string;
    role: string;
    isActive: boolean;
    createdAt: string;
    educationStage: string | null;
    enrollmentYear: number | null;
    errorCount: number;
    practiceCount: number;
    notebookCount: number;
}

export interface AdminUserDetail {
    user: {
        id: string;
        name: string | null;
        email: string;
        role: string;
        isActive: boolean;
        createdAt: string;
        educationStage: string | null;
        enrollmentYear: number | null;
    };
    notebooks: { id: string; name: string; errorCount: number }[];
    errorCount: number;
    practiceCount: number;
    notebookCount: number;
    recent7DaysCount: number;
    masteryDistribution: {
        new: number;
        reviewing: number;
        mastered: number;
    };
    subjectDistribution: { name: string; count: number }[];
    recentErrorItems: {
        id: string;
        questionText: string | null;
        ocrText: string | null;
        masteryStatus: MasteryStatus;
        createdAt: string;
        subject: { name: string } | null;
    }[];
}

export interface RegisterRequest {
    name: string;
    email: string;
    password: string;
    educationStage: string;
    enrollmentYear: number;
    /** 实例开启邀请码注册时必填 */
    inviteCode?: string;
}

// ============ 举一反三记录与掌握概率 ============

export type PracticeResult = 'correct' | 'wrong' | 'not_attempted';

export interface PracticeHistoryRecord {
    id: string;
    result: PracticeResult | string;
    difficulty?: string | null;
    source: string;
    questionText?: string | null;
    answerText?: string | null;
    analysis?: string | null;
    wrongAnswerText?: string | null;
    mistakeAnalysis?: string | null;
    /** 结构化错因 JSON 数组字符串 */
    mistakeReasonKeys?: string | null;
    /** 本次做对是否计入间隔复测 */
    masteryEffective?: boolean;
    originalImageUrl?: string | null;
    figureSvg?: string | null;
    createdAt: string;
    /** 服务端写入时间，用于判断后台重算是否完成 */
    recordedAt?: string;
    exam: { paperId: string; order: number; title: string } | null;
}

export interface PracticeHistoryResponse {
    masteryLevel: number;
    masteryStatus: MasteryStatus;
    masteryProbability: number | null;
    masteryReason: string | null;
    masterySource: string | null;
    masteryEvaluatedAt: string | null;
    /** 当前用户的已掌握阈值（百分比） */
    masteryThreshold: number;
    reviewConfirmedAt: string | null;
    masteryManual: boolean;
    legacyMasteryProbability: number | null;
    retestAvailableAt: string | null;
    retestDueAt: string | null;
    masteryLockUntil: string | null;
    records: PracticeHistoryRecord[];
}

/** 智能练习历史题（独立生成题实体） */
export interface PracticeQuestionSummary {
    id: string;
    questionText: string;
    difficulty: string | null;
    source: string;
    generatedAt: string;
    createdAt: string;
    errorItem: {
        id: string;
        shortId: string | null;
        seqNo: number | null;
        questionText: string | null;
        subject: { id: string; name: string } | null;
    } | null;
    attemptCount: number;
    lastAttempt: { id: string; result: string | null; isCorrect: boolean | null; createdAt: string } | null;
}

export interface PracticeQuestionListResponse {
    page: number;
    pageSize: number;
    total: number;
    hasMore: boolean;
    items: PracticeQuestionSummary[];
}

export interface PracticeQuestionAttempt {
    id: string;
    result: string | null;
    isCorrect: boolean | null;
    createdAt: string;
}

export interface PracticeQuestionDetail {
    id: string;
    subject: string | null;
    difficulty: string | null;
    source: string;
    questionText: string;
    answerText: string;
    analysis: string;
    figureSvg: string | null;
    generatedAt: string;
    createdAt: string;
    errorItem: PracticeQuestionSummary["errorItem"];
    attempts: PracticeQuestionAttempt[];
}

// ============ 错题试卷 ============

export type ExamScope = 'unmastered' | 'mastered' | 'all';
export type ExamPickRule = 'least_practiced' | 'random';
export type ExamStatus = 'generating' | 'ready' | 'partial' | 'failed';
export type ExamMode = 'generate' | 'original';

export interface ExamPaperSummary {
    id: string;
    title: string;
    status: ExamStatus;
    scope: ExamScope;
    difficulty: string;
    mode: ExamMode;
    requestedCount: number;
    questionCount: number;
    readyCount: number;
    recordedCount: number;
    resultsRecordedAt: string | null;
    createdAt: string;
}

export interface ExamQuestionDetail {
    id: string;
    order: number;
    errorItemId: string | null;
    sourceShortId: string;
    status: 'pending' | 'ready' | 'failed';
    questionText: string | null;
    answerText: string | null;
    analysis: string | null;
    figureSvg?: string | null;
    /** 来源错题识别时裁剪的原配图快照（PNG data URI） */
    figureImage?: string | null;
    /** 配图显示来源：svg（AI 重绘）| image（裁剪原图） */
    figureSource?: 'svg' | 'image' | string | null;
    figureScale?: number;
    figureAlign?: 'left' | 'center' | 'right' | string;
    /** 打印时手动设置的题下留白（px），为空时按全局档位 */
    answerSpacePx?: number | null;
    /** 每题分值（最多一位小数），空表示未设分值 */
    score?: number | null;
    /** 创建时快照的题型 key（标准 key），空表示旧数据未快照 */
    questionType?: QuestionType | null;
    /** 关联错题当前的题型 key（原题可能已删除，为 null）；分组时 questionType 为空回退使用 */
    errorItemQuestionType?: QuestionType | null;
    error: string | null;
    notebookName: string | null;
    /** 历次录入的结果，按时间正序 */
    attempts: ExamQuestionAttempt[];
}

export interface ExamQuestionAttempt {
    id: string;
    result: PracticeResult;
    createdAt: string;
}

export interface ExamPaperDetail {
    id: string;
    title: string;
    status: ExamStatus;
    scope: ExamScope;
    difficulty: string;
    mode: ExamMode;
    requestedCount: number;
    /** 是否按题型分大题显示与打印 */
    groupByType: boolean;
    resultsRecordedAt: string | null;
    createdAt: string;
    questions: ExamQuestionDetail[];
}
