import { z } from "zod";
import { INVITE_CODE_EXPIRY_DAYS } from "@/lib/invite-code";

/** PATCH /api/admin/users/[id] 的请求体：启用或禁用用户，或单独开关其站内 AI 共用权限 */
export const adminUserUpdateSchema = z.object({
    isActive: z.boolean().optional(),
    /** 管理员单独授权普通用户共用站内（管理员配置的）AI */
    allowSharedAi: z.boolean().optional(),
}).refine(
    (data) => data.isActive !== undefined || data.allowSharedAi !== undefined,
    "At least one field is required",
);

/** POST /api/admin/invite-codes 的请求体：生成邀请码 */
export const inviteCodeCreateSchema = z.object({
    /** 备注，如「给张三」 */
    note: z.string().trim().max(100).optional(),
    /** 可用次数，默认 1 */
    maxUses: z.number().int().min(1).max(100).optional(),
    /** 有效天数，0 或省略表示不过期 */
    expiresInDays: z.number().int().refine(
        (days) => (INVITE_CODE_EXPIRY_DAYS as readonly number[]).includes(days),
        "Invalid expiry",
    ).optional(),
});

/** PATCH /api/admin/invite-codes/[id] 的请求体：启用或停用 */
export const inviteCodeUpdateSchema = z.object({
    disabled: z.boolean(),
});
