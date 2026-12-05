"use client";

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { ChangePasswordForm } from "@/components/change-password-form";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "@/lib/feedback";

interface ChangePasswordDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

/** 设置中的修改密码对话框：成功提示后关闭，不刷新页面 */
export function ChangePasswordDialog({ open, onOpenChange }: ChangePasswordDialogProps) {
    const { t } = useLanguage();

    const handleSuccess = () => {
        toast.success(t.changePassword.success);
        onOpenChange(false);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{t.changePassword.title}</DialogTitle>
                    <DialogDescription>{t.changePassword.desc}</DialogDescription>
                </DialogHeader>
                <ChangePasswordForm onSuccess={handleSuccess} />
            </DialogContent>
        </Dialog>
    );
}
