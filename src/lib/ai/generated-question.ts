import type { ParsedQuestion } from './types';

const CIRCLED_NUMBERS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'] as const;

// 小问编号：全角（1）任意位置，半角 (1) 只认行首或句读之后，避免把 f(1) 当作小问
const PART_MARK_FULL = /（\s*(\d{1,2})\s*）/g;
const PART_MARK_HALF = /(^|[\n。；;：:？?！!]\s*)\(\s*(\d{1,2})\s*\)/g;

/** 收集题干中的小问编号；同一编号重复出现只计一次 */
function collectPartNumbers(text: string): number[] {
    const numbers = new Set<number>();
    for (const match of text.matchAll(PART_MARK_FULL)) numbers.add(Number(match[1]));
    for (const match of text.matchAll(PART_MARK_HALF)) numbers.add(Number(match[2]));
    return Array.from(numbers);
}

/** 把括号编号换成圈码；编号超出 ①～⑩ 时保留原文 */
function replacePartMarks(text: string): string {
    return text
        .replace(PART_MARK_FULL, (match, number: string) => CIRCLED_NUMBERS[Number(number) - 1] ?? match)
        .replace(PART_MARK_HALF, (match, prefix: string, number: string) => `${prefix}${CIRCLED_NUMBERS[Number(number) - 1] ?? `(${number})`}`);
}

/**
 * 多小问题目统一在每问前加 ①②③… 序号，单小问保持原文。
 * 答案和解析使用同一套序号，保证与小问一一对应。
 */
export function numberSubQuestions(questionText: string, answerText: string, analysis: string): Pick<ParsedQuestion, 'questionText' | 'answerText' | 'analysis'> {
    const numbers = collectPartNumbers(questionText);
    const alreadyCircled = /[①②③④⑤⑥⑦⑧⑨⑩]/u.test(questionText);
    // 单小问、已带圈码或编号超出 ①～⑩ 时不改写，避免重复编号或出现不一致的序号
    if (numbers.length < 2 || alreadyCircled || numbers.some((number) => number < 1 || number > CIRCLED_NUMBERS.length)) {
        return { questionText, answerText, analysis };
    }
    return {
        questionText: replacePartMarks(questionText),
        answerText: replacePartMarks(answerText),
        analysis: replacePartMarks(analysis),
    };
}

/**
 * 模型拒绝出题时的常见表述。典型场景：自定义「举一反三」提示词要求模型从题库候选里选题，
 * 但请求没有附带候选（或候选为空），模型按提示词回复「本次不生成」等说明文字。
 * 命中说明返回的不是题目，按生成失败处理，避免把说明文字当成题干保存成「已生成」的题目。
 */
const REFUSAL_PATTERNS: RegExp[] = [
    /本次不生成/,
    /不生成(?:新题|题目)/,
    /(?:真题?库|题库)中暂无/,
    /暂无[^。；\n]{0,12}同类型/,
    /(?:未|没有)(?:收到|找到|抽到|挑选)[^。；\n]{0,16}(?:候选|题库|题目)/,
    /没有可(?:挑选|选择|生成)/,
    /(?:无法|不能|拒绝)生成(?:新题|新题目|题目)/,
    /no (?:matching |similar )?questions? (?:found|available)/i,
    /cannot generate (?:a )?(?:new )?question/i,
];

/** 拒绝说明一般很短；超过该长度的长题干即使包含个别关键词也按正常题目处理 */
const MAX_REFUSAL_LENGTH = 120;

function isRefusalText(questionText: string): boolean {
    const text = questionText.trim();
    if (text.length === 0 || text.length > MAX_REFUSAL_LENGTH) return false;
    return REFUSAL_PATTERNS.some((pattern) => pattern.test(text));
}

/** 去掉生成题目的分值、题号等排版标记，便于识别拒绝说明 */
function cleanGeneratedQuestionText(questionText: string): string {
    return questionText
        .replace(/[（(【\[]\s*(?:(?:本题|共|满分)\s*)?\d+(?:\.\d+)?\s*(?:分|points?|marks?|pts?\.?)\s*[）)】\]]/giu, '')
        .replace(/^\s*(?:#{1,6}\s*)?(?:第\s*\d+\s*题\s*[:：.、]?|(?:Question|Problem)\s*\d+\s*[:：.、]?|\d+\s*(?:[、．]|\.(?!\d)))\s*/iu, '')
        .trim();
}

/**
 * 题干是否其实是模型拒绝出题的说明文字。
 * 除生成时直接拒绝保存外，也用于识别历史数据中已保存成 ready 的拒绝说明（打开试卷时改回失败）。
 */
export function isGeneratedQuestionRefusal(questionText: string): boolean {
    return isRefusalText(cleanGeneratedQuestionText(questionText));
}

/** 只清理生成题目的排版标记，原题识别保持原文。 */
export function normalizeGeneratedQuestion(question: ParsedQuestion): ParsedQuestion {
    const questionText = cleanGeneratedQuestionText(question.questionText);

    // 不能靠删除选项把选择题变成填空题；不合规输出交给现有的生成失败/重试流程处理。
    const hasOptionLine = /^\s*(?:[-*]\s*)?(?:[A-DＡ-Ｄ][.．、:：)）]|[（(][A-DＡ-Ｄ][）)])\s*\S/imu.test(questionText);
    const inlineOptions = questionText.match(/(?:^|\s)(?:[A-DＡ-Ｄ][.．、:：)）]|[（(][A-DＡ-Ｄ][）)])/giu) || [];

    // 圈码检测：区分"候选选项"和"条件编号"
    // 多个信号综合判断，避免单一信号失效导致误判
    const hasChoiceLeadIn = /(?:下列|以下|选择|答案|哪项|哪一|正确的是|正确的是)/u.test(questionText);
    const circledItems = questionText.match(/[①②③④⑤⑥⑦⑧⑨⑩][^①②③④⑤⑥⑦⑧⑨⑩]*/gu) || [];

    const isChoiceWithCircled = (() => {
        if (circledItems.length < 2) return false;
        // 有引导词时：≥2 个圈码即可判为选项（引导词是强信号）
        if (hasChoiceLeadIn) return true;
        // 无引导词时：要求 ≥4 个圈码（对应 ABCD 四项），避免把条件编号误判为选项；
        // 但四个小问也常用圈码，句子带句读或作答要求动词时按小问处理
        if (circledItems.length >= 4) {
            const partLike = circledItems.filter((item) =>
                /[。；;]|求|证明|计算|说明|化简|解|画|写出|比较|讨论|判断/u.test(item.slice(1))
            ).length;
            return partLike < 3;
        }
        return false;
    })();

    if (isRefusalText(questionText)) {
        throw new Error('AI_REFUSAL_ERROR: 模型未生成新题，返回了拒绝说明文字（请检查自定义提示词与该功能是否匹配）');
    }

    if (!questionText || hasOptionLine || inlineOptions.length >= 2 || isChoiceWithCircled) {
        throw new Error('AI_RESPONSE_ERROR: 生成题目必须为不含选项的填空题或解答题');
    }

    return {
        ...question,
        ...numberSubQuestions(questionText, question.answerText, question.analysis),
    };
}
