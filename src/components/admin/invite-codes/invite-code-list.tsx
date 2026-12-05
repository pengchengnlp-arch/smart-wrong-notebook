"use client";

import { Ban, CheckCircle, Copy, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimeZone } from "@/contexts/TimeZoneContext";
import { formatDateTime } from "@/lib/date-time";
import { formatInviteCode } from "@/lib/invite-code";
import { toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import type { InviteCodeRecord } from "@/types/api";

export type InviteCodeState = "active" | "disabled" | "expired" | "usedUp";

export function inviteCodeState(record: InviteCodeRecord, now: Date = new Date()): InviteCodeState {
    if (record.disabled) return "disabled";
    if (record.expiresAt && new Date(record.expiresAt) <= now) return "expired";
    if (record.usedCount >= record.maxUses) return "usedUp";
    return "active";
}

const STATE_BADGE_VARIANT: Record<InviteCodeState, "default" | "secondary" | "destructive" | "outline"> = {
    active: "default",
    disabled: "secondary",
    expired: "destructive",
    usedUp: "outline",
};

interface InviteCodeListProps {
    codes: InviteCodeRecord[];
    /** 正在停用/删除的邀请码 id，用于禁用该行按钮 */
    busyId: string | null;
    onToggle: (record: InviteCodeRecord) => void;
    onDelete: (record: InviteCodeRecord) => void;
}

/** 邀请码列表：展示状态、使用次数、有效期和最近使用记录，提供复制/停用/删除 */
export function InviteCodeList({ codes, busyId, onToggle, onDelete }: InviteCodeListProps) {
    const { t } = useLanguage();
    const { timeZone } = useTimeZone();
    const text = t.admin.inviteCodes;

    if (codes.length === 0) {
        return (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                {text.empty}
            </p>
        );
    }

    const copyCode = async (code: string) => {
        try {
            await navigator.clipboard.writeText(formatInviteCode(code));
            toast.success(text.copied);
        } catch (error) {
            frontendLogger.error("[InviteCodeList]", "Failed to copy invite code", { error });
            toast.error(text.copyFailed);
        }
    };

    return (
        <div className="divide-y rounded-lg border">
            {codes.map((record) => {
                const state = inviteCodeState(record);
                const busy = busyId === record.id;
                return (
                    <div key={record.id} className="space-y-3 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <code className="break-all font-mono text-base font-semibold">{formatInviteCode(record.code)}</code>
                                    <Badge variant={STATE_BADGE_VARIANT[state]} className="text-xs">
                                        {text[state]}
                                    </Badge>
                                </div>
                                <div className="text-sm text-muted-foreground">
                                    {text.usage}：{record.usedCount} / {record.maxUses}
                                    {record.note && <span className="ml-3">{text.noteLabel}：{record.note}</span>}
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => void copyCode(record.code)}
                                    title={text.copy}
                                >
                                    <Copy className="h-4 w-4" />
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => onToggle(record)}
                                    disabled={busy}
                                    title={record.disabled ? text.enable : text.disable}
                                >
                                    {record.disabled ? (
                                        <CheckCircle className="h-4 w-4 text-green-500" />
                                    ) : (
                                        <Ban className="h-4 w-4 text-orange-500" />
                                    )}
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => onDelete(record)}
                                    disabled={busy}
                                    title={text.delete}
                                >
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            <span>{text.createdAt}：{formatDateTime(record.createdAt, "yyyy-MM-dd HH:mm", timeZone)}</span>
                            <span>
                                {text.expiresAt}：
                                {record.expiresAt
                                    ? formatDateTime(record.expiresAt, "yyyy-MM-dd HH:mm", timeZone)
                                    : text.neverExpires}
                            </span>
                        </div>

                        {record.uses?.length > 0 && (
                            <details className="text-sm">
                                <summary className="cursor-pointer text-muted-foreground">
                                    {text.recentUses}（{record.uses.length}）
                                </summary>
                                <ul className="mt-1 space-y-1 text-muted-foreground">
                                    {record.uses.map((use) => (
                                        <li key={`${use.email}-${use.usedAt}`}>
                                            {use.name ? `${use.name} · ` : ""}
                                            {use.email} · {formatDateTime(use.usedAt, "yyyy-MM-dd HH:mm", timeZone)}
                                        </li>
                                    ))}
                                </ul>
                            </details>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
