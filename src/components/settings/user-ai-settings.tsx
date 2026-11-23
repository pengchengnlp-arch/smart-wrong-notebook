"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Trash2, XCircle, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLanguage } from "@/contexts/LanguageContext";
import { MASKED_API_KEY, USER_AI_CUSTOM_PRESET, USER_AI_PRESETS } from "@/lib/ai/user-ai-settings";
import type { UserAiConfigStatus } from "@/lib/ai/user-ai-settings";
import { apiClient } from "@/lib/api-client";
import { getApiErrorMessage, getErrorMessage } from "@/lib/error-message";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";

interface TestResult {
    success: boolean;
    textSupport: boolean;
    visionSupport: boolean;
    textError?: string;
    visionError?: string;
    textErrorDetail?: string;
    visionErrorDetail?: string;
    modelInfo?: string;
}

interface FormState {
    preset: string;
    baseUrl: string;
    apiKey: string;
    model: string;
}

const EMPTY_FORM: FormState = { preset: USER_AI_CUSTOM_PRESET, baseUrl: "", apiKey: "", model: "" };

/** 根据已保存的地址找到匹配的预设，找不到时按自定义处理 */
function presetForBaseUrl(baseUrl: string): string {
    return USER_AI_PRESETS.find((preset) => preset.baseUrl === baseUrl)?.id ?? USER_AI_CUSTOM_PRESET;
}

/** 「我的 AI」：普通用户填写自己的 OpenAI 兼容接口地址、API Key 和模型；管理员不显示此页 */
export function UserAiSettings() {
    const { t, language } = useLanguage();
    const text = t.settings.myAi;
    const [status, setStatus] = useState<UserAiConfigStatus | null>(null);
    const [form, setForm] = useState<FormState>(EMPTY_FORM);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [result, setResult] = useState<TestResult | null>(null);
    const errorText = (code: string) => (t.settings?.ai?.errors as Record<string, string>)?.[code] || code;

    const fetchStatus = useCallback(async () => {
        setLoading(true);
        try {
            const data = await apiClient.get<UserAiConfigStatus>("/api/user/ai-config");
            setStatus(data);
            setForm(data.configured
                ? { preset: presetForBaseUrl(data.baseUrl), baseUrl: data.baseUrl, apiKey: MASKED_API_KEY, model: data.model }
                : EMPTY_FORM);
        } catch (error) {
            frontendLogger.error('[UserAiSettings]', 'Failed to fetch AI config', { error });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：进入页面时加载当前配置
        fetchStatus();
    }, [fetchStatus]);

    /** 选择预设时带出地址和常用模型；自定义时保留用户已填内容 */
    const handlePresetChange = (presetId: string) => {
        const preset = USER_AI_PRESETS.find((item) => item.id === presetId);
        if (!preset) {
            setForm((prev) => ({ ...prev, preset: USER_AI_CUSTOM_PRESET }));
            return;
        }
        setForm((prev) => ({ ...prev, preset: presetId, baseUrl: preset.baseUrl, model: preset.model }));
    };

    const validate = (): boolean => {
        if (!form.baseUrl.trim() || !form.model.trim() || !form.apiKey.trim()) {
            toast.error(text.required);
            return false;
        }
        try {
            const url = new URL(form.baseUrl.trim());
            if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('invalid protocol');
        } catch {
            toast.error(text.invalidUrl);
            return false;
        }
        return true;
    };

    const handleSave = async () => {
        if (!validate()) return;
        setSaving(true);
        try {
            const saved = await apiClient.put<UserAiConfigStatus>("/api/user/ai-config", {
                baseUrl: form.baseUrl.trim(),
                apiKey: form.apiKey.trim(),
                model: form.model.trim(),
            });
            setStatus(saved);
            setForm((prev) => ({ ...prev, apiKey: MASKED_API_KEY }));
            toast.success(text.saved);
        } catch (error) {
            frontendLogger.error('[UserAiSettings]', 'Failed to save AI config', { error });
            toast.error(getApiErrorMessage(error) || text.saveFailed);
        } finally {
            setSaving(false);
        }
    };

    const handleTest = async () => {
        if (!validate()) return;
        setTesting(true);
        setResult(null);
        try {
            const data = await apiClient.post<TestResult>("/api/user/ai-config/test", {
                baseUrl: form.baseUrl.trim(),
                apiKey: form.apiKey.trim(),
                model: form.model.trim(),
                language,
            });
            setResult(data);
        } catch (error) {
            frontendLogger.error('[UserAiSettings]', 'AI connection test failed', { error });
            toast.error(getErrorMessage(error) || text.testFailed);
        } finally {
            setTesting(false);
        }
    };

    const handleClear = async () => {
        if (!(await confirmDialog(text.clearConfirm, { destructive: true }))) return;
        setSaving(true);
        try {
            const cleared = await apiClient.delete<UserAiConfigStatus>("/api/user/ai-config");
            setStatus(cleared);
            setForm(EMPTY_FORM);
            setResult(null);
            toast.success(text.cleared);
        } catch (error) {
            frontendLogger.error('[UserAiSettings]', 'Failed to clear AI config', { error });
            toast.error(getErrorMessage(error) || text.saveFailed);
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="flex justify-center py-8">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    return (
        <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
            <div className="space-y-1">
                <h4 className="text-sm font-bold">{text.title}</h4>
                <p className="text-xs text-muted-foreground">{text.desc}</p>
            </div>

            {status?.allowSharedAi ? (
                <p className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    {text.sharedAllowed}
                </p>
            ) : !status?.configured ? (
                <p className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    {text.missing}
                </p>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="user-ai-preset">{text.preset}</Label>
                    <Select value={form.preset} onValueChange={handlePresetChange}>
                        <SelectTrigger id="user-ai-preset">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {USER_AI_PRESETS.map((preset) => (
                                <SelectItem key={preset.id} value={preset.id}>
                                    {language === 'en' ? preset.nameEn : preset.name}
                                </SelectItem>
                            ))}
                            <SelectItem value={USER_AI_CUSTOM_PRESET}>{text.presetCustom}</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="user-ai-base-url">{text.baseUrl}</Label>
                    <Input
                        id="user-ai-base-url"
                        value={form.baseUrl}
                        onChange={(e) => setForm((prev) => ({ ...prev, baseUrl: e.target.value, preset: presetForBaseUrl(e.target.value) }))}
                        placeholder={text.baseUrlPlaceholder}
                        autoComplete="off"
                    />
                </div>

                <div className="space-y-2">
                    <Label htmlFor="user-ai-api-key">{text.apiKey}</Label>
                    <PasswordInput
                        id="user-ai-api-key"
                        value={form.apiKey}
                        onChange={(e) => setForm((prev) => ({ ...prev, apiKey: e.target.value }))}
                        placeholder={text.apiKeyPlaceholder}
                        autoComplete="off"
                        onFocus={(e) => {
                            // 已保存的掩码在聚焦时清空，避免用户把掩码当成真实 Key 提交
                            if (e.target.value === MASKED_API_KEY) setForm((prev) => ({ ...prev, apiKey: '' }));
                        }}
                    />
                </div>

                <div className="space-y-2">
                    <Label htmlFor="user-ai-model">{text.model}</Label>
                    <Input
                        id="user-ai-model"
                        value={form.model}
                        onChange={(e) => setForm((prev) => ({ ...prev, model: e.target.value }))}
                        placeholder={text.modelPlaceholder}
                        autoComplete="off"
                    />
                </div>
            </div>

            <p className="text-xs text-muted-foreground">{text.visionHint}</p>

            <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="button" variant="outline" onClick={handleTest} disabled={testing || saving} className="flex-1">
                    {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Zap className="mr-2 h-4 w-4" />}
                    {testing ? text.testing : text.test}
                </Button>
                <Button type="button" onClick={handleSave} disabled={saving || testing} className="flex-1">
                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {text.save}
                </Button>
                {status?.configured && (
                    <Button type="button" variant="outline" onClick={handleClear} disabled={saving || testing} className="text-destructive">
                        <Trash2 className="mr-2 h-4 w-4" />
                        {text.clear}
                    </Button>
                )}
            </div>

            {result && (
                <div className={`space-y-1 rounded-md border p-3 text-xs ${result.success ? 'border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950/40' : 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40'}`}>
                    <div className={`flex items-center gap-2 font-medium ${result.success ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>
                        {result.success ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <XCircle className="h-4 w-4 text-red-600" />}
                        {result.success ? (result.visionSupport ? text.testSuccess : text.testTextOnly) : text.testFailed}
                    </div>
                    {result.success && result.modelInfo && (
                        <p className="text-muted-foreground">{text.currentModel}: {result.modelInfo}</p>
                    )}
                    {!result.success && result.textError && (
                        <p className="text-red-600">{errorText(result.textError)}</p>
                    )}
                    {!result.success && result.textErrorDetail && (
                        <p className="text-muted-foreground break-all">{t.settings?.ai?.providerErrorDetail}{result.textErrorDetail}</p>
                    )}
                    {result.success && !result.visionSupport && result.visionError && (
                        <p className="text-amber-600">{errorText(result.visionError)}</p>
                    )}
                </div>
            )}
        </div>
    );
}
