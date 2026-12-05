"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MistakeReasonPicker } from "@/components/mistake-reason-picker";
import { PracticeResultPicker } from "@/components/practice-result-picker";
import { SubQuestionResultEditor, createSubQuestionResultDraft, draftToSubResultsPayload, draftScoreTotal } from "@/components/sub-question-result-editor";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { frontendLogger } from "@/lib/frontend-logger";
import { isMistakeReasonsValid, joinMistakeReasons } from "@/lib/practice/mistake-reasons";
import type { MistakeReasonKey } from "@/lib/practice/mistake-reasons";
import { splitSubQuestions } from "@/lib/question/sub-questions";
import type { SubQuestionResultDraft } from "@/components/sub-question-result-editor";
import type { PracticeResult } from "@/types/api";

interface PracticeResultCardProps {
    errorItemId?: string;
    practiceQuestionId?: string;
    suggested: PracticeResult | null;
    question: {
        questionText: string;
        answerText: string;
        analysis: string;
        difficulty?: string;
        subject?: string | null;
        figureSvg?: string | null;
    };
    difficulty: string;
    onSaved?: () => void;
}

/** 举一反三结束后由用户确认结果并保存 */
export function PracticeResultCard({ errorItemId, practiceQuestionId, suggested, question, difficulty, onSaved }: PracticeResultCardProps) {
    const { t } = useLanguage();
    const subQuestions = splitSubQuestions(question.questionText, question.answerText);
    const [result, setResult] = useState<PracticeResult | null>(suggested);
    const [subDraft, setSubDraft] = useState<SubQuestionResultDraft[]>(() => createSubQuestionResultDraft(subQuestions));
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // 本 fork：整题做错时必须选择错因
    const [reasonKeys, setReasonKeys] = useState<MistakeReasonKey[]>([]);
    const [reasonOtherText, setReasonOtherText] = useState("");

    const subPayload = subQuestions.length > 0 ? draftToSubResultsPayload(subDraft) : null;
    const canSave = subQuestions.length > 0 ? subPayload !== null : result !== null;

    const handleSave = async () => {
        if (!canSave) return;
        if (subQuestions.length === 0 && result === "wrong" && !isMistakeReasonsValid(reasonKeys, reasonOtherText)) {
            setError(reasonKeys.length === 0 ? t.mistakeReason.required
                : t.mistakeReason.otherRequired);
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await apiClient.post("/api/practice/record", {
                ...(errorItemId ? { errorItemId } : {}),
                ...(practiceQuestionId ? { practiceQuestionId } : {}),
                ...(subQuestions.length > 0
                    ? { subResults: subPayload }
                    : {
                        result,
                        ...(result === "wrong" ? {
                            mistakeAnalysis: joinMistakeReasons(reasonKeys, reasonOtherText.trim()),
                            mistakeReasonKeys: reasonKeys,
                        } : {}),
                    }),
                difficulty,
                subject: question.subject || null,
                questionText: question.questionText,
                answerText: question.answerText,
                analysis: question.analysis,
                figureSvg: question.figureSvg ?? null,
            });
            setSaved(true);
            onSaved?.();
        } catch (err) {
            frontendLogger.error('[PracticeResultCard]', 'Failed to save result', { error: err });
            setError(t.mastery.resultSaveFailed);
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">{t.mastery.markResult}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
                {subQuestions.length > 0 ? (
                    <>
                        <SubQuestionResultEditor
                            questions={subQuestions}
                            value={subDraft}
                            onChange={setSubDraft}
                            disabled={saved || saving}
                            showAnswer
                        />
                        {draftScoreTotal(subDraft) !== null && (
                            <p className="text-xs text-muted-foreground">
                                {t.subQuestionResults.totalScore.replace("{score}", String(draftScoreTotal(subDraft)))}
                            </p>
                        )}
                        {!saved && !subPayload && (
                            <p className="text-xs text-muted-foreground">{t.subQuestionResults.needAll}</p>
                        )}
                    </>
                ) : (
                    <>
                        <PracticeResultPicker value={result} onChange={setResult} disabled={saved || saving} />
                        {result === "wrong" && !saved && (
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
                {suggested && !saved && subQuestions.length === 0 && (
                    <p className="text-xs text-muted-foreground">{t.mastery.suggested}</p>
                )}
                {saved ? (
                    <div className="space-y-2">
                        <p className="flex items-center gap-2 text-sm text-green-600">
                            <CheckCircle className="h-4 w-4" />{t.mastery.resultSaved}
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {errorItemId && (
                                <Link href={`/error-items/${errorItemId}`}>
                                    <Button variant="outline" size="sm">{t.mastery.viewQuestion || "View question"}</Button>
                                </Link>
                            )}
                        </div>
                    </div>
                ) : (
                    <Button onClick={handleSave} disabled={!canSave || saving} className="w-full sm:w-auto">
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        {t.mastery.saveResult}
                    </Button>
                )}
                {error && <p className="text-sm text-destructive">{error}</p>}
            </CardContent>
        </Card>
    );
}
