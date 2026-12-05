"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { getApiErrorMessage } from "@/lib/error-message";
import { frontendLogger } from "@/lib/frontend-logger";
import { DEFAULT_ADMIN_PASSWORD } from "@/lib/default-admin";

/** 修改密码接口返回的错误码到界面文案的映射 */
const ERROR_TEXT_KEYS: Record<string, string> = {
    CURRENT_PASSWORD_INCORRECT: "currentIncorrect",
    PASSWORD_IS_DEFAULT: "sameAsDefault",
    PASSWORD_UNCHANGED: "sameAsCurrent",
    INVALID_NEW_PASSWORD: "invalid",
};

interface ChangePasswordFormProps {
    /** 修改成功后由调用方决定提示与跳转 */
    onSuccess: () => void | Promise<void>;
    /** 提交按钮文案，默认「保存新密码」 */
    submitLabel?: string;
}

/** 修改密码表单：验证当前密码、新密码规则和两次输入一致，供设置对话框与强制改密页复用 */
export function ChangePasswordForm({ onSuccess, submitLabel }: ChangePasswordFormProps) {
    const { t } = useLanguage();
    const text = t.changePassword;
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError("");

        // 前端先做基础校验，服务端仍会完整校验一次
        if (!currentPassword) {
            setError(text.currentRequired);
            return;
        }
        if (newPassword.length < 6) {
            setError(text.tooShort);
            return;
        }
        if (newPassword === DEFAULT_ADMIN_PASSWORD) {
            setError(text.sameAsDefault);
            return;
        }
        if (newPassword === currentPassword) {
            setError(text.sameAsCurrent);
            return;
        }
        if (newPassword !== confirmPassword) {
            setError(text.mismatch);
            return;
        }

        setSaving(true);
        try {
            await apiClient.patch("/api/user/password", {
                currentPassword,
                newPassword,
            });
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
            await onSuccess();
        } catch (err) {
            frontendLogger.error("[ChangePasswordForm]", "Failed to change password", { error: err });
            const message = getApiErrorMessage(err) ?? "";
            const key = ERROR_TEXT_KEYS[message] ?? "failed";
            const messages = text as Record<string, string>;
            setError(messages[key] || text.failed);
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
                <Label htmlFor="current-password">{text.currentPassword}</Label>
                <PasswordInput
                    id="current-password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                />
            </div>
            <div className="space-y-2">
                <Label htmlFor="new-password">{text.newPassword}</Label>
                <PasswordInput
                    id="new-password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                />
            </div>
            <div className="space-y-2">
                <Label htmlFor="confirm-new-password">{text.confirmPassword}</Label>
                <PasswordInput
                    id="confirm-new-password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                />
            </div>
            <p className="text-xs text-muted-foreground">{text.hint}</p>
            {error && (
                <div className="rounded-lg bg-destructive/10 px-3 py-2 text-center text-sm text-destructive">{error}</div>
            )}
            <Button type="submit" className="w-full" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {saving ? text.submitting : (submitLabel || text.submit)}
            </Button>
        </form>
    );
}
