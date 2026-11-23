"use client";

import {
    BadgeCheck,
    BookA,
    BookHeart,
    BookMarked,
    CalendarClock,
    CheckCircle2,
    Clock3,
    HeartHandshake,
    HelpCircle,
    Info,
    ListChecks,
    MessageCircleHeart,
    Palette,
    Printer,
    Route,
    Ruler,
    ShieldCheck,
    XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/lib/page-title";
import { cn } from "@/lib/utils";

interface BulletListProps {
    text: string;
    markerClassName?: string;
}

function BulletList({ text, markerClassName = "bg-primary" }: BulletListProps) {
    return (
        <ul className="space-y-2.5 text-sm leading-6">
            {text.split("\n").filter(Boolean).map((line) => (
                <li key={line} className="flex gap-2.5">
                    <span className={cn("mt-2 h-1.5 w-1.5 shrink-0 rounded-full", markerClassName)} aria-hidden="true" />
                    <span>{line}</span>
                </li>
            ))}
        </ul>
    );
}

/** 形如“术语：解释”的列表：冒号前加粗，中英文冒号都支持 */
function LabeledList({ text }: { text: string }) {
    return (
        <ul className="space-y-2.5 text-sm leading-6">
            {text.split("\n").filter(Boolean).map((line) => {
                const match = line.match(/^([^:：]+)[:：](.*)$/);
                if (!match) {
                    return <li key={line}>{line}</li>;
                }
                return (
                    <li key={line} className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                        <span className="shrink-0 font-medium">{match[1]}</span>
                        <span className="text-muted-foreground">{match[2]}</span>
                    </li>
                );
            })}
        </ul>
    );
}

function JourneyBox({ text, tone }: { text: string; tone: "primary" | "warning" | "success" }) {
    const toneClass = {
        primary: "border-primary/30 bg-primary/5",
        warning: "border-warning/40 bg-warning/5",
        success: "border-success/30 bg-success/5",
    }[tone];
    return (
        <div className={cn("rounded-lg border p-4", toneClass)}>
            <pre className="whitespace-pre-wrap font-sans text-sm leading-6">{text}</pre>
        </div>
    );
}

/** 家长帮助：用一页话解释三色掌握状态、复习节奏与家长配合方式 */
export default function ParentGuidePage() {
    const { t } = useLanguage();
    const g = t.parentGuide;
    usePageTitle(g.pageTitle);

    const colorRows = [
        {
            state: g.yellowState,
            meaning: g.yellowMeaning,
            action: g.yellowAction,
            className: "border-l-warning/70 bg-warning/5",
        },
        {
            state: g.blue15State,
            meaning: g.blue15Meaning,
            action: g.blue15Action,
            className: "border-l-primary/60 bg-primary/5",
        },
        {
            state: g.blue85State,
            meaning: g.blue85Meaning,
            action: g.blue85Action,
            className: "border-l-primary/60 bg-primary/5",
        },
        {
            state: g.greenState,
            meaning: g.greenMeaning,
            action: g.greenAction,
            className: "border-l-success/70 bg-success/5",
        },
        {
            state: g.greenManualState,
            meaning: g.greenManualMeaning,
            action: g.greenManualAction,
            className: "border-l-success/70 bg-success/5",
        },
    ];

    const faqItems = [
        { q: g.faq1Q, a: g.faq1A },
        { q: g.faq2Q, a: g.faq2A },
        { q: g.faq3Q, a: g.faq3A },
        { q: g.faq4Q, a: g.faq4A },
        { q: g.faq5Q, a: g.faq5A },
        { q: g.faq6Q, a: g.faq6A },
        { q: g.faq7Q, a: g.faq7A },
    ];

    return (
        <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 md:px-8 md:py-8">
            <PageHeader
                title={g.pageTitle}
                description={g.pageDescription}
                actions={(
                    <Button variant="outline" size="sm" className="print:hidden" onClick={() => window.print()}>
                        <Printer className="mr-1.5 h-3.5 w-3.5" />
                        {g.printButton}
                    </Button>
                )}
            />

            {/* 入口说明 */}
            <div className="flex gap-2.5 rounded-lg border border-dashed bg-muted/20 p-3 text-sm leading-6 text-muted-foreground print:hidden">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <p><span className="font-medium text-foreground">{g.entryTitle}</span>{g.entryText}</p>
            </div>

            {/* 一句话记住 */}
            <Card className="border-primary/30 bg-gradient-to-br from-primary/10 via-card to-card print:break-inside-avoid">
                <CardContent className="flex gap-3 p-5">
                    <BookHeart className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
                    <p className="text-base font-medium leading-7">{g.oneLine}</p>
                </CardContent>
            </Card>

            {/* 三色表 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <Palette className="h-4 w-4 text-primary" />
                        {g.colorsTitle}
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">{g.colorsHint}</p>
                </CardHeader>
                <CardContent>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[720px] border-collapse text-sm">
                            <thead>
                                <tr className="border-b text-left text-xs text-muted-foreground">
                                    <th className="w-44 px-3 py-2 font-medium">{g.colorColumn}</th>
                                    <th className="w-64 px-3 py-2 font-medium">{g.meaningColumn}</th>
                                    <th className="px-3 py-2 font-medium">{g.actionColumn}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {colorRows.map((row) => (
                                    <tr key={row.state} className={cn("border-b border-l-4 last:border-b-0", row.className)}>
                                        <td className="px-3 py-3 align-top font-medium">{row.state}</td>
                                        <td className="px-3 py-3 align-top text-muted-foreground">{row.meaning}</td>
                                        <td className="px-3 py-3 align-top">{row.action}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>

            {/* 一道题的旅程 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <Route className="h-4 w-4 text-primary" />
                        {g.journeyTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                    <JourneyBox text={g.journeyCorrect} tone="success" />
                    <JourneyBox text={g.journeyWrong} tone="warning" />
                    <JourneyBox text={g.journeyAfterGreen} tone="primary" />
                </CardContent>
            </Card>

            {/* 四个时间 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <CalendarClock className="h-4 w-4 text-primary" />
                        {g.timeTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                    {[g.timeNextDay, g.time72, g.time30, g.timeDaily].map((line, index) => (
                        <div key={line} className="flex gap-3 rounded-lg border bg-muted/20 p-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                                {index + 1}
                            </span>
                            <p className="text-sm leading-6">{line}</p>
                        </div>
                    ))}
                </CardContent>
            </Card>

            {/* 长步骤题 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <Ruler className="h-4 w-4 text-primary" />
                        {g.longStepsTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <BulletList text={g.longStepsItems} />
                </CardContent>
            </Card>

            {/* 什么算真的会了 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <BadgeCheck className="h-4 w-4 text-success" />
                        {g.realMasteryTitle}
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">{g.realMasteryHint}</p>
                </CardHeader>
                <CardContent>
                    <BulletList text={g.realMasteryItems} markerClassName="bg-success" />
                </CardContent>
            </Card>

            {/* 家长确认 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <ShieldCheck className="h-4 w-4 text-success" />
                        {g.manualTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm leading-6">
                    <p>{g.manualWhat}</p>
                    <div className="rounded-lg border border-success/30 bg-success/5 p-3">
                        <p className="mb-1 font-medium">{g.manualWhen}</p>
                    </div>
                    <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                        <p className="mb-1 font-medium">{g.manualAvoid}</p>
                    </div>
                    <p className="text-muted-foreground">{g.manualCancel}</p>
                </CardContent>
            </Card>

            {/* 建议 / 避免 */}
            <div className="grid gap-4 md:grid-cols-2">
                <Card className="border-success/30">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base text-success">
                            <CheckCircle2 className="h-4 w-4" />
                            {g.dosTitle}
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <BulletList text={g.dos} markerClassName="bg-success" />
                    </CardContent>
                </Card>
                <Card className="border-destructive/30">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base text-destructive">
                            <XCircle className="h-4 w-4" />
                            {g.dontsTitle}
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <BulletList text={g.donts} markerClassName="bg-destructive" />
                    </CardContent>
                </Card>
            </div>

            {/* 抵触时怎么办 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <HeartHandshake className="h-4 w-4 text-primary" />
                        {g.resistanceTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <BulletList text={g.resistanceItems} />
                </CardContent>
            </Card>

            {/* 每日 5 步 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <ListChecks className="h-4 w-4 text-primary" />
                        {g.dailyTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <ol className="space-y-2.5">
                        {g.dailySteps.split("\n").filter(Boolean).map((step, index) => (
                            <li key={step} className="flex gap-3 text-sm leading-6">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                                    {index + 1}
                                </span>
                                <span>{step}</span>
                            </li>
                        ))}
                    </ol>
                </CardContent>
            </Card>

            {/* 错因怎么选 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <BookMarked className="h-4 w-4 text-primary" />
                        {g.reasonTitle}
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">{g.reasonHint}</p>
                </CardHeader>
                <CardContent>
                    <LabeledList text={g.reasonItems} />
                </CardContent>
            </Card>

            {/* 术语小词典 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <BookA className="h-4 w-4 text-primary" />
                        {g.glossaryTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <LabeledList text={g.glossaryItems} />
                </CardContent>
            </Card>

            {/* 常见问题 */}
            <Card className="print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <HelpCircle className="h-4 w-4 text-primary" />
                        {g.faqTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                    {faqItems.map((item) => (
                        <div key={item.q} className="rounded-lg border bg-muted/20 p-3">
                            <p className="text-sm font-medium">{item.q}</p>
                            <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{item.a}</p>
                        </div>
                    ))}
                </CardContent>
            </Card>

            {/* 三句话 */}
            <Card className="border-primary/30 bg-gradient-to-br from-primary/5 via-card to-card print:break-inside-avoid">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                        <MessageCircleHeart className="h-4 w-4 text-primary" />
                        {g.wordsTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                    {g.words.split("\n").filter(Boolean).map((line) => (
                        <p key={line} className="text-base font-medium leading-7">{line}</p>
                    ))}
                </CardContent>
            </Card>

            <p className="flex items-center justify-center gap-2 pb-2 text-xs text-muted-foreground">
                <Clock3 className="h-3.5 w-3.5" />
                {g.footerHint}
            </p>
        </main>
    );
}
