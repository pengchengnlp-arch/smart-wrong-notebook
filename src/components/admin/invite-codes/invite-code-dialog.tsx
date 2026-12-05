"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { formatInviteCode } from "@/lib/invite-code";
import { INVITE_CODE_EXPIRY_DAYS } from "@/lib/invite-code";
import type { InviteCodeRecord } from "@/types/api";

interface InviteCodeDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** 生成成功后把新记录交给父组件插入列表 */
    onCreated: (record: InviteCodeRecord) => void;
}

/** 生成邀请码对话框：填写备注/次数/有效期，生成后显示可复制的邀请码 */
export function InviteCodeDialog({ open, onOpenChange, onCreated }: InviteCodeDialogProps) {
    const { t } = useLanguage();
    const text = t.admin.inviteCodes;
    const [note, setNote] = useState("");
    const [maxUses, setMaxUses] = useState("1");
    const [expiresInDays, setExpiresInDays] = useState("0");
    const [creating, setCreating] = useState(false);
    const [createdCode, setCreatedCode] = useState<string | null>(null);

    const parsedMaxUses = Number(maxUses);
    const maxUsesValid = Number.isInteger(parsedMaxUses) && parsedMaxUses >= 1 && parsedMaxUses <= 100;

    const reset = () => {
        setNote("");
        setMaxUses("1");
        setExpiresInDays("0");
        setCreatedCode(null);
        setCreating(false);
    };

    const handleOpenChange = (next: boolean) => {
        if (!next) reset();
        onOpenChange(next);
    };

    const handleCreate = async () => {
        if (!maxUsesValid) return;
        setCreating(true);
        try {
            const record = await apiClient.post<InviteCodeRecord>("/api/admin/invite-codes", {
                note: note.trim() || undefined,
                maxUses: parsedMaxUses,
                expiresInDays: Number(expiresInDays),
            });
            setCreatedCode(record.code);
            onCreated(record);
            toast.success(text.created);
        } catch (error) {
            frontendLogger.error("[InviteCodeDialog]", "Failed to create invite code", { error });
            toast.error(text.createFailed);
        } finally {
            setCreating(false);
        }
    };

    const copyCreatedCode = async () => {
        if (!createdCode) return;
        try {
            await navigator.clipboard.writeText(formatInviteCode(createdCode));
            toast.success(text.copied);
        } catch (error) {
            frontendLogger.error("[InviteCodeDialog]", "Failed to copy invite code", { error });
            toast.error(text.copyFailed);
        }
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{createdCode ? text.createdTitle : text.generateTitle}</DialogTitle>
                    {createdCode && <DialogDescription>{text.createdHint}</DialogDescription>}
                </DialogHeader>

                {createdCode ? (
                    <div className="space-y-4">
                        <button
                            type="button"
                            onClick={copyCreatedCode}
                            className="w-full rounded-lg border bg-muted/40 px-4 py-6 text-center font-mono text-xl tracking-widest transition-colors hover:bg-muted"
                            title={text.copy}
                        >
                            {formatInviteCode(createdCode)}
                        </button>
                        <DialogFooter>
                            <Button type="button" onClick={() => handleOpenChange(false)} className="w-full sm:w-auto">
                                {t.common.close}
                            </Button>
                        </DialogFooter>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="invite-code-note">{text.note}</Label>
                            <Input
                                id="invite-code-note"
                                value={note}
                                onChange={(event) => setNote(event.target.value)}
                                placeholder={text.notePlaceholder}
                                maxLength={100}
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-2">
                                <Label htmlFor="invite-code-max-uses">{text.maxUses}</Label>
                                <Input
                                    id="invite-code-max-uses"
                                    type="number"
                                    min={1}
                                    max={100}
                                    step={1}
                                    inputMode="numeric"
                                    value={maxUses}
                                    onChange={(event) => setMaxUses(event.target.value)}
                                    aria-invalid={!maxUsesValid}
                                />
                                <p className="text-xs text-muted-foreground">{text.maxUsesHint}</p>
                            </div>
                            <div className="space-y-2">
                                <Label>{text.expiresInDays}</Label>
                                <Select value={expiresInDays} onValueChange={setExpiresInDays}>
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {INVITE_CODE_EXPIRY_DAYS.map((days) => (
                                            <SelectItem key={days} value={String(days)}>
                                                {days === 0 ? text.expiryNever : text.expiryDays.replace("{days}", String(days))}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={creating}>
                                {t.common.cancel}
                            </Button>
                            <Button type="button" onClick={handleCreate} disabled={creating || !maxUsesValid}>
                                {creating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                {text.generate}
                            </Button>
                        </DialogFooter>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
