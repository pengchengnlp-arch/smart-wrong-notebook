"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, RotateCcw, PieChart } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useStatsData } from "@/lib/hooks/use-stats-data";

interface MistakeReasonItem {
    key: string;
    count: number;
}

export interface MistakeReasonStatsData {
    total: number;
    items: MistakeReasonItem[];
}

interface MistakeReasonsCardProps {
    url: string;
}

/** 错因分布：统计所选范围内做错/不会的记录里各错因出现次数 */
export function MistakeReasonsCard({ url }: MistakeReasonsCardProps) {
    const { t } = useLanguage();
    const { data, loading, error, reload } = useStatsData<MistakeReasonStatsData>(url);
    const labels = t.mistakeReason.options as Record<string, string>;

    const labelOf = (key: string) => key === "unknown" ? t.mistakeReason.unknown : labels[key] ?? key;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base font-semibold">
                    <PieChart className="h-4 w-4" />
                    {t.mistakeReason.statsTitle}
                </CardTitle>
                <p className="text-sm text-muted-foreground">{t.mistakeReason.statsSubtitle}</p>
            </CardHeader>
            <CardContent>
                {loading ? (
                    <div className="flex justify-center py-8">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    </div>
                ) : error ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <span>{t.statsState?.errorDesc || "Failed to load data"}</span>
                        <Button variant="ghost" size="sm" onClick={reload}>
                            <RotateCcw className="mr-1 h-3.5 w-3.5" />
                            {t.statsState?.retry || "Retry"}
                        </Button>
                    </div>
                ) : !data || data.items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t.mistakeReason.statsEmpty}</p>
                ) : (
                    <ul className="space-y-3">
                        {data.items.map((item) => {
                            const maxCount = Math.max(...data.items.map((entry) => entry.count), 1);
                            const percent = Math.round((item.count / maxCount) * 100);
                            return (
                                <li key={item.key} className="space-y-1.5">
                                    <div className="flex items-center justify-between gap-2 text-sm">
                                        <span className="font-medium">{labelOf(item.key)}</span>
                                        <span className="tabular-nums text-muted-foreground">{item.count}</span>
                                    </div>
                                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                                        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.min(100, percent)}%` }} />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </CardContent>
        </Card>
    );
}
