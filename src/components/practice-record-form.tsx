"use client";

import { useState } from "react";
import { useTimeZone } from "@/contexts/TimeZoneContext";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MistakeReasonPicker } from "@/components/mistake-reason-picker";
import { PracticeResultPicker } from "@/components/practice-result-picker";
import {
    SubQuestionResultEditor,
    createSubQuestionResultDraft,
    draftToSubResultsPayload,
    draftScoreTotal,
} from "@/components/sub-question-result-editor";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { answeredDateToISOString, formatDateTime } from "@/lib/date-time";
import { isMistakeReasonsValid, joinMistakeReasons } from "@/lib/practice/mistake-reasons";
import type { MistakeReasonKey } from "@/lib/practice/mistake-reasons";
import { parseSubQuestions } from "@/lib/question/sub-questions";
import type { SubQuestionResultDraft } from "@/components/sub-question-result-editor";
import type { PracticeResult } from "@/types/api";

interface PracticeRecordFormProps {
    errorItemId: string;
    /** 错题的小问 JSON；多小问题目按问录入，单问题目沿用整题结果 */
    subQuestions?: string | null;
    onSaved: () => void;
    onCancel: () => void;
}

/** 手动录入时的逐小问 AI 判题超时，与练习判题一致 */
const MANUAL_SUB_GRADE_TIMEOUT = 180000;

/** 在错题详情中直接录入一次做对 / 做错 / 不会做的结果 */
export function PracticeRecordForm({ errorItemId, subQuestions, onSaved, onCancel }: PracticeRecordFormProps) {
    const { t, language } = useLanguage();
    const { timeZone } = useTimeZone();
    const today = formatDateTime(new Date(), "yyyy-MM-dd", timeZone);
    const questions = parseSubQuestions(subQuestions);
    const [result, setResult] = useState<PracticeResult | null>(null);
    const [subDraft, setSubDraft] = useState<SubQuestionResultDraft[]>(() => createSubQuestionResultDraft(questions));
    const [date, setDate] = useState(today);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // 本 fork：整题做错时必须选择错因
    const [reasonKeys, setReasonKeys] = useState<MistakeReasonKey[]>([]);
    const [reasonOtherText, setReasonOtherText] = useState("");

    const subPayload = questions.length > 0 ? draftToSubResultsPayload(subDraft) : null;
    const canSave = questions.length > 0 ? subPayload !== null : result !== null;

    const save = async () => {
        if (!canSave || !date) return;
        if (questions.length === 0 && result === "wrong" && !isMistakeReasonsValid(reasonKeys, reasonOtherText)) {
            setError(reasonKeys.length === 0 ? t.mistakeReason.required : t.mistakeReason.otherRequired);
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await apiClient.post("/api/practice/record", {
                errorItemId,
                ...(questions.length > 0
                    ? { subResults: subPayload }
                    : {
                        result,
                        ...(result === "wrong" ? {
                            mistakeAnalysis: joinMistakeReasons(reasonKeys, reasonOtherText.trim()),
                            mistakeReasonKeys: reasonKeys,
                        } : {}),
                    }),
                source: "manual",
                takenAt: answeredDateToISOString(date, timeZone),
            });
            onSaved();
        } catch {
            setError(t.mastery.resultSaveFailed);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-3 rounded-md border bg-muted/30 p-3">
            {questions.length > 0 ? (
                <>
                    <SubQuestionResultEditor
                        questions={questions}
                        value={subDraft}
                        onChange={setSubDraft}
                        disabled={saving}
                        showAnswer
                        showScore
                        onGradeSub={async (subQuestionIndex, userAnswer) => {
                            const graded = await apiClient.post<{ correct: boolean; reason: string }>("/api/practice/grade", {
                                errorItemId,
                                subQuestionIndex,
                                userAnswer,
                                language,
                            }, { timeout: MANUAL_SUB_GRADE_TIMEOUT, recoverable: true });
                            return graded;
                        }}
                    />
                    {draftScoreTotal(subDraft) !== null && (
                        <p className="text-xs text-muted-foreground">
                            {t.subQuestionResults.totalScore.replace("{score}", String(draftScoreTotal(subDraft)))}
                        </p>
                    )}
                    {!subPayload && <p className="text-xs text-muted-foreground">{t.subQuestionResults.needAll}</p>}
                </>
            ) : (
                <>
                    <PracticeResultPicker value={result} onChange={setResult} disabled={saving} />
                    {result === "wrong" && (
                        <div className="space-y-2">
                            <label className="text-sm font-medium">{t.mistakeReason.label}</label>
                            <MistakeReasonPicker
                                keys={reasonKeys}
                                otherText={reasonOtherText}
                                onKeysChange={setReasonKeys}
                                onOtherTextChange={setReasonOtherText}
                                disabled={saving}
                            />
                        </div>
                    )}
                </>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label htmlFor={`practice-date-${errorItemId}`} className="text-sm font-medium">{t.mastery.recordDate}</label>
                <Input
                    id={`practice-date-${errorItemId}`}
                    type="date"
                    value={date}
                    max={today}
                    onChange={(e) => setDate(e.target.value)}
                    className="sm:w-48"
                />
                <div className="flex gap-2 sm:ml-auto">
                    <Button variant="outline" size="sm" onClick={onCancel} disabled={saving} className="flex-1 sm:flex-none">{t.exam.cancel}</Button>
                    <Button size="sm" onClick={save} disabled={saving || !canSave || !date} className="flex-1 sm:flex-none">
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        {t.mastery.saveResult}
                    </Button>
                </div>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
    );
}
