"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { InviteCodeDialog } from "@/components/admin/invite-codes/invite-code-dialog";
import { InviteCodeList } from "@/components/admin/invite-codes/invite-code-list";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { getApiErrorMessage } from "@/lib/error-message";
import type { AppConfig, InviteCodeRecord } from "@/types/api";

/** 用户管理中的邀请码注册设置：要求邀请码开关、生成邀请码和邀请码列表 */
export function InviteCodeSettings() {
    const { t } = useLanguage();
    const text = t.admin.inviteCodes;
    const [codes, setCodes] = useState<InviteCodeRecord[]>([]);
    const [allowRegistration, setAllowRegistration] = useState(false);
    const [requireInviteCode, setRequireInviteCode] = useState(false);
    const [loading, setLoading] = useState(true);
    const [savingRequirement, setSavingRequirement] = useState(false);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const [config, list] = await Promise.all([
                apiClient.get<AppConfig>("/api/settings"),
                apiClient.get<InviteCodeRecord[]>("/api/admin/invite-codes"),
            ]);
            setAllowRegistration(config.allowRegistration === true);
            setRequireInviteCode(config.requireInviteCode === true);
            setCodes(list);
        } catch (error) {
            frontendLogger.error("[InviteCodeSettings]", "Failed to load invite codes", { error });
            toast.error(text.loadFailed);
        } finally {
            setLoading(false);
        }
    }, [text.loadFailed]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：进入页面时加载配置与邀请码列表
        void fetchData();
    }, [fetchData]);

    const handleToggleRequirement = async (checked: boolean) => {
        setSavingRequirement(true);
        try {
            await apiClient.post("/api/settings", { requireInviteCode: checked });
            setRequireInviteCode(checked);
            toast.success(text.requirementSaved);
        } catch (error) {
            frontendLogger.error("[InviteCodeSettings]", "Failed to update invite-code requirement", { error });
            toast.error(text.requirementFailed);
        } finally {
            setSavingRequirement(false);
        }
    };

    const handleToggle = async (record: InviteCodeRecord) => {
        setBusyId(record.id);
        try {
            const updated = await apiClient.patch<InviteCodeRecord>(`/api/admin/invite-codes/${record.id}`, {
                disabled: !record.disabled,
            });
            setCodes((prev) => prev.map((item) => (item.id === record.id ? { ...item, ...updated } : item)));
            toast.success(text.updated);
        } catch (error) {
            frontendLogger.error("[InviteCodeSettings]", "Failed to update invite code", { error });
            toast.error(getApiErrorMessage(error) || text.updateFailed);
        } finally {
            setBusyId(null);
        }
    };

    const handleDelete = async (record: InviteCodeRecord) => {
        if (!(await confirmDialog(text.confirmDelete, { destructive: true }))) return;
        setBusyId(record.id);
        try {
            await apiClient.delete(`/api/admin/invite-codes/${record.id}`);
            setCodes((prev) => prev.filter((item) => item.id !== record.id));
            toast.success(text.deleted);
        } catch (error) {
            frontendLogger.error("[InviteCodeSettings]", "Failed to delete invite code", { error });
            toast.error(getApiErrorMessage(error) || text.updateFailed);
        } finally {
            setBusyId(null);
        }
    };

    if (loading) {
        return (
            <div className="flex justify-center py-6">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        );
    }

    return (
        <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
            <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                    <Label className="text-base">{text.requireLabel}</Label>
                    <p className="text-sm text-muted-foreground">{text.requireDesc}</p>
                    {!allowRegistration && (
                        <p className="text-xs text-amber-600 dark:text-amber-400">{text.registrationOff}</p>
                    )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    {savingRequirement && <Loader2 className="h-4 w-4 animate-spin" />}
                    <Switch
                        checked={requireInviteCode}
                        onCheckedChange={handleToggleRequirement}
                        disabled={savingRequirement}
                    />
                </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t pt-3">
                <h4 className="text-sm font-semibold">{text.title}</h4>
                <Button size="sm" onClick={() => setDialogOpen(true)}>
                    <Plus className="mr-1 h-4 w-4" />
                    {text.generate}
                </Button>
            </div>

            <InviteCodeList
                codes={codes}
                busyId={busyId}
                onToggle={handleToggle}
                onDelete={handleDelete}
            />

            <InviteCodeDialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
                onCreated={(record) => setCodes((prev) => [record, ...prev])}
            />
        </div>
    );
}
