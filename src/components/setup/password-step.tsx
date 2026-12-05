"use client";

import { useSession } from "next-auth/react";
import { ChangePasswordForm } from "@/components/change-password-form";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "@/lib/feedback";

interface PasswordStepProps {
    onDone: () => void;
}

/** 向导第 1 步：管理员必须把默认密码改掉 */
export function PasswordStep({ onDone }: PasswordStepProps) {
    const { t } = useLanguage();
    const { update } = useSession();

    const handleSuccess = async () => {
        // 刷新会话：服务端按新密码重新判断，解除强制改密
        await update();
        toast.success(t.setup.password.success);
        onDone();
    };

    return (
        <div className="space-y-4">
            <div className="space-y-1">
                <h2 className="text-lg font-semibold">{t.setup.password.title}</h2>
                <p className="text-sm text-muted-foreground">{t.setup.password.desc}</p>
            </div>
            <ChangePasswordForm onSuccess={handleSuccess} submitLabel={t.setup.password.submit} />
        </div>
    );
}
