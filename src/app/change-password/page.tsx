"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { ChangePasswordForm } from "@/components/change-password-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "@/lib/feedback";
import { logoutToLogin } from "@/lib/logout";
import { usePageTitle } from "@/lib/page-title";

/**
 * 修改密码页：普通用户使用默认密码登录后被 proxy 强制跳到这里，修改成功才能继续使用。
 * 未处于强制状态的登录用户也可以直接打开此页修改密码。
 */
export default function ChangePasswordPage() {
    const { t } = useLanguage();
    usePageTitle(t.changePassword.title);
    const router = useRouter();
    const { data: session, status, update } = useSession();
    const forced = session?.user?.mustChangePassword === true;
    const [changed, setChanged] = useState(false);

    useEffect(() => {
        if (status === "unauthenticated") {
            router.replace("/login");
        }
    }, [status, router]);

    const handleSuccess = async () => {
        // 刷新会话：服务端按新密码重新判断，解除强制改密标记
        await update();
        toast.success(t.changePassword.success);
        if (forced) {
            // 整页导航：确保携带刚刷新过的会话 Cookie，避免再次被强制改密拦截
            window.location.replace("/");
        } else {
            setChanged(true);
        }
    };

    if (status === "loading") {
        return (
            <AuthShell>
                <div className="flex justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
            </AuthShell>
        );
    }

    return (
        <AuthShell>
            <Card className="rounded-2xl border-0 shadow-xl shadow-indigo-500/5 ring-1 ring-border">
                <CardHeader>
                    <CardTitle>{forced ? t.changePassword.forceTitle : t.changePassword.title}</CardTitle>
                    <CardDescription>
                        {forced ? t.changePassword.forceDesc : t.changePassword.desc}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {changed ? (
                        <div className="space-y-3 text-center">
                            <p className="font-medium">{t.changePassword.changedTitle}</p>
                            <p className="text-sm text-muted-foreground">{t.changePassword.changedDesc}</p>
                            <Button type="button" className="w-full" onClick={() => router.push("/")}>
                                {t.changePassword.backHome}
                            </Button>
                        </div>
                    ) : (
                        <>
                            <ChangePasswordForm onSuccess={handleSuccess} />
                            {!forced && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    className="w-full"
                                    onClick={() => router.push("/")}
                                >
                                    {t.changePassword.backHome}
                                </Button>
                            )}
                        </>
                    )}
                    <button
                        type="button"
                        onClick={() => void logoutToLogin()}
                        className="w-full text-center text-sm text-muted-foreground hover:text-foreground"
                    >
                        {t.changePassword.logout}
                    </button>
                </CardContent>
            </Card>
        </AuthShell>
    );
}
