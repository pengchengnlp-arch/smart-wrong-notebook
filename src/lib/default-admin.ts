/**
 * 安装时创建的默认管理员凭据（prisma/seed.ts、scripts/seed-admin.js）。
 * 任何账号（含被管理员重置密码的普通用户）仍使用默认密码登录时，必须先修改密码才能使用其他页面。
 */
export const DEFAULT_ADMIN_EMAIL = 'admin@localhost';
export const DEFAULT_ADMIN_PASSWORD = '123456';

/** 管理员重置普通用户密码时使用的默认密码 */
export const RESET_USER_PASSWORD = '123456';

/** 是否正在使用默认密码（只看明文输入，不查库）；所有角色登录后都会被要求修改 */
export function isDefaultPassword(password: string): boolean {
    return password === DEFAULT_ADMIN_PASSWORD;
}

/** 管理员是否正在使用默认密码（保留管理员专属判断，如安装向导） */
export function isDefaultAdminPassword(role: string | null | undefined, password: string): boolean {
    return role === 'admin' && isDefaultPassword(password);
}
