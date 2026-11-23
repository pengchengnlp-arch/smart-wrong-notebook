"use client";

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLanguage } from '@/contexts/LanguageContext';
import { MASTERY_THRESHOLD } from '@/lib/mastery-status';

/**
 * 已掌握阈值固定为 85%。最终是否掌握由间隔复测确认决定，
 * 因此这里只展示不可编辑，避免误以为提高阈值就能更严格。
 */
export function MasteryThresholdSetting() {
    const { t } = useLanguage();

    return (
        <div className="space-y-2 border-t pt-4">
            <Label htmlFor="mastery-threshold">{t.mastery.thresholdLabel}</Label>
            <div className="flex flex-wrap items-center gap-2">
                <Input
                    id="mastery-threshold"
                    type="number"
                    value={MASTERY_THRESHOLD}
                    disabled
                    readOnly
                    className="w-28"
                    aria-describedby="mastery-threshold-hint"
                />
                <span aria-hidden="true">%</span>
            </div>
            <p id="mastery-threshold-hint" className="text-xs text-muted-foreground">{t.mastery.thresholdDescription}</p>
        </div>
    );
}
