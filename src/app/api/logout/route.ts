import { NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";

const logger = createLogger('api:logout');

/**
 * POST /api/logout：清除 NextAuth 的 JWT 会话 cookie。
 * 会话是无状态 JWT，删除浏览器 cookie 即完成退出；前端收到响应后跳转 /login。
 * cookie 名与 src/lib/auth.ts 和 src/proxy.ts 中固定的 next-auth.session-token 一致。
 */
export async function POST() {
    const response = new NextResponse(null, { status: 204 });
    response.cookies.set('next-auth.session-token', '', {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
    });
    logger.info('User signed out');
    return response;
}
