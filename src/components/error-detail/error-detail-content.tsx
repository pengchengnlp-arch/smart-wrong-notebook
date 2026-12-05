"use client";

import { useState } from "react";
import { GeogebraSection } from "@/components/error-detail/geogebra-section";
import { MarkdownFieldCard } from "@/components/error-detail/markdown-field-card";
import { NotesCard } from "@/components/error-detail/notes-card";
import { QuestionCard } from "@/components/error-detail/question-card";
import { SubQuestionsCard } from "@/components/error-detail/sub-questions-card";
import { ToggleImage } from "@/components/error-detail/toggle-image";
import { WrongAnswerCard } from "@/components/error-detail/wrong-answer-card";
import { GenerateAnalysisFigureButton } from "@/components/generate-analysis-figure-button";
import { MasteryPanel } from "@/components/mastery-panel";
import { QuestionFigure } from "@/components/question-figure";
import { RegenerateAnswerButton } from "@/components/regenerate-answer-button";
import { AnalysisContent } from "@/components/self-check-list";
import { SvgAnimationExplainer } from "@/components/svg-animation-explainer";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { parseSelfCheck } from "@/lib/question/self-check";
import type { ErrorItemDetail, UpdateErrorItem } from "@/components/error-detail/types";
import type { MasteryStatus } from "@/lib/mastery-status";
import type { Language } from "@/lib/translations";

interface ErrorDetailContentProps {
    item: ErrorItemDetail;
    educationStage?: string;
    canWrite: boolean;
    collapseAnswers: boolean;
    geogebraEnabled: boolean;
    svgAnimationEnabled: boolean;
    saveFields: (fields: Partial<ErrorItemDetail>) => Promise<void>;
    onUpdate: UpdateErrorItem;
    reload: () => Promise<void>;
    onEnlarge: (src: string) => void;
    onMasteryStatusChange: (status: MasteryStatus) => void;
    onAnimationChange: (language: Language, svgAnimation: string | null) => void;
}

/** 桌面题目与解答并排，手机依次展示；只读权限与学生折叠策略传到每个内容区。 */
export function ErrorDetailContent({ item, educationStage, canWrite, collapseAnswers, geogebraEnabled, svgAnimationEnabled, saveFields, onUpdate, reload, onEnlarge, onMasteryStatusChange, onAnimationChange }: ErrorDetailContentProps) {
    const { t, language } = useLanguage();
    const [showReferenceImage, setShowReferenceImage] = useState(false);

    return (
        <>
            <div className="grid items-start gap-6 lg:grid-cols-2">
                <div className="min-w-0 space-y-6">
                    <QuestionCard item={item} educationStage={educationStage} saveFields={saveFields} onUpdate={onUpdate} reload={reload} onEnlarge={onEnlarge} readOnly={!canWrite} />
                    <SubQuestionsCard item={item} saveFields={saveFields} readOnly={!canWrite} />
                </div>
                <div className="min-w-0 space-y-6">
                    <MarkdownFieldCard
                        title={t.detail.analysis}
                        value={item.analysis}
                        onSave={(analysis) => saveFields({ analysis })}
                        logLabel="analysis"
                        rows={12}
                        placeholder={t.detail.analysisPlaceholder}
                        readOnly={!canWrite}
                        collapsible={collapseAnswers}
                        defaultCollapsed={collapseAnswers}
                        headerActions={canWrite ? (
                            <GenerateAnalysisFigureButton
                                errorItemId={item.id}
                                onDone={(analysisFigureSvg) => onUpdate({ analysisFigureSvg })}
                                onReload={reload}
                            />
                        ) : undefined}
                        viewRenderer={(analysis) => (
                            <AnalysisContent
                                content={analysis}
                                saved={parseSelfCheck(item.selfCheck)}
                                disabled={!canWrite}
                                onToggle={(line, checked) => {
                                    const next = { ...parseSelfCheck(item.selfCheck), [line]: checked };
                                    return apiClient.put(`/api/error-items/${item.id}`, { selfCheck: next })
                                        .then(() => onUpdate({ selfCheck: JSON.stringify(next) }))
                                        .catch((error) => {
                                            frontendLogger.error('[ErrorDetail]', 'Failed to save self check', { error });
                                            toast.error(t.selfCheck.saveFailed);
                                            throw error;
                                        });
                                }}
                            />
                        )}
                    >
                        {item.analysisFigureSvg && <div className="pt-3"><QuestionFigure svg={item.analysisFigureSvg} /></div>}
                    </MarkdownFieldCard>
                    <MarkdownFieldCard
                        title={t.detail.correctAnswer}
                        value={item.answerText}
                        onSave={(answerText) => saveFields({ answerText })}
                        logLabel="answer"
                        rows={5}
                        placeholder={t.detail.answerPlaceholder}
                        cardClassName="border-primary/20"
                        titleClassName="text-primary"
                        contentClassName="font-semibold"
                        readOnly={!canWrite}
                        collapsible={collapseAnswers}
                        defaultCollapsed={collapseAnswers}
                        headerActions={canWrite ? <RegenerateAnswerButton errorItemId={item.id} onDone={(updated) => onUpdate({ answerText: updated.answerText ?? "", analysis: updated.analysis ?? "" })} onReload={reload} /> : undefined}
                    >
                        {item.referenceImageUrl && (
                            <div className="pt-3">
                                <ToggleImage src={item.referenceImageUrl} alt={t.detail.referenceImageAlt} showLabel={t.detail.viewImage} hideLabel={t.detail.hideImage} visible={showReferenceImage} onVisibleChange={setShowReferenceImage} onEnlarge={onEnlarge} />
                            </div>
                        )}
                    </MarkdownFieldCard>
                    <WrongAnswerCard item={item} saveFields={saveFields} onEnlarge={onEnlarge} readOnly={!canWrite} />
                    <MarkdownFieldCard
                        title={t.detail.mistakeAnalysis}
                        value={item.mistakeAnalysis}
                        onSave={(mistakeAnalysis) => saveFields({ mistakeAnalysis })}
                        logLabel="mistake analysis"
                        rows={8}
                        editorLabel={t.editor.mistakeAnalysis}
                        emptyText={t.detail.noMistakeAnalysis}
                        readOnly={!canWrite}
                    />
                </div>
            </div>
            <MasteryPanel errorItemId={item.id} subQuestions={item.subQuestions} onMasteryStatusChange={onMasteryStatusChange} />
            {svgAnimationEnabled && (
                <SvgAnimationExplainer
                    key={language}
                    errorItemId={item.id}
                    svgAnimation={language === 'en' ? item.svgAnimationEn : item.svgAnimation}
                    hasOtherLanguage={!!(language === 'en' ? item.svgAnimation : item.svgAnimationEn)}
                    onChange={onAnimationChange}
                    readOnly={!canWrite}
                />
            )}
            {geogebraEnabled && <GeogebraSection errorItemId={item.id} commands={item.geogebraCommands} onUpdate={onUpdate} readOnly={!canWrite} />}
            <NotesCard item={item} onUpdate={onUpdate} readOnly={!canWrite} />
        </>
    );
}
