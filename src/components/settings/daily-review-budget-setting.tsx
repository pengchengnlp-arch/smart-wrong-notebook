"use client";

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiClient } from '@/lib/api-client';
import { frontendLogger } from '@/lib/frontend-logger';
import { DAILY_REVIEW_BUDGET_DEFAULT, DAILY_REVIEW_BUDGET_MAX, DAILY_REVIEW_BUDGET_MIN } from '@/lib/mastery-status';
import type { UserProfile } from '@/types/api';

/** 每日复习建议上限：到期题仍全部排队，只有“今日建议”按此数量截断 */
export function DailyReviewBudgetSetting() {
    const { t } = useLanguage();
    const [value, setValue] = useState(String(DAILY_REVIEW_BUDGET_DEFAULT));
    const [saved, setSaved] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const number = Number(value);
    const valid = value.trim() !== '' && Number.isInteger(number) && number >= DAILY_REVIEW_BUDGET_MIN && number <= DAILY_REVIEW_BUDGET_MAX;

    const load = useCallback(async () => {
        setLoading(true);
        setMessage(null);
        try {
            const user = await apiClient.get<UserProfile>('/api/user');
            const budget = user.dailyReviewBudget ?? DAILY_REVIEW_BUDGET_DEFAULT;
            setValue(String(budget));
            setSaved(budget);
        } catch (error) {
            setMessage(t.mastery.budgetLoadFailed);
            frontendLogger.error('[Settings]', '加载每日复习预算失败', { error: error instanceof Error ? error.message : String(error) });
        } finally {
            setLoading(false);
        }
    }, [t.mastery.budgetLoadFailed]);

    // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：进入页面时加载
    useEffect(() => { void load(); }, [load]);

    const save = async () => {
        if (!valid || saved === null) return;
        setSaving(true);
        setMessage(null);
        try {
            const user = await apiClient.patch<UserProfile>('/api/user', { dailyReviewBudget: number });
            const budget = user.dailyReviewBudget ?? number;
            setSaved(budget);
            setValue(String(budget));
            setMessage(t.mastery.budgetSaved);
        } catch (error) {
            setMessage(t.mastery.budgetSaveFailed);
            frontendLogger.error('[Settings]', '保存每日复习预算失败', { error: error instanceof Error ? error.message : String(error) });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-2 border-t pt-4">
            <Label htmlFor="daily-review-budget">{t.mastery.budgetLabel}</Label>
            <div className="flex flex-wrap items-center gap-2">
                <Input
                    id="daily-review-budget"
                    type="number"
                    min={DAILY_REVIEW_BUDGET_MIN}
                    max={DAILY_REVIEW_BUDGET_MAX}
                    step={1}
                    value={value}
                    onChange={(event) => { setValue(event.target.value); setMessage(null); }}
                    disabled={loading || saving || saved === null}
                    className="w-28"
                    aria-describedby="daily-review-budget-hint"
                />
                <span aria-hidden="true">{t.mastery.budgetUnit}</span>
                <Button type="button" size="sm" variant="outline" onClick={save} disabled={loading || saving || saved === null || !valid || number === saved}>
                    {(loading || saving) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {t.importFlow.saveThreshold}
                </Button>
                {!loading && saved === null && <Button type="button" size="sm" variant="outline" onClick={load}>{t.importFlow.retryLoad}</Button>}
            </div>
            <p id="daily-review-budget-hint" className="text-xs text-muted-foreground">{t.mastery.budgetDescription}</p>
            {saved !== null && !valid && <p className="text-xs text-destructive" role="alert">{t.mastery.budgetInvalid}</p>}
            {message && <p className="text-xs text-muted-foreground" role="status">{message}</p>}
        </div>
    );
}
