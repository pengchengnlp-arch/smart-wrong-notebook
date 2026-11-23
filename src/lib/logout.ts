import { frontendLogger } from "@/lib/frontend-logger";

/** 等待服务端清除会话 cookie 的最长时间；超时后直接跳转，避免退出按钮一直转圈 */
const LOGOUT_TIMEOUT_MS = 3000;

/**
 * 退出登录：请求服务端清除 NextAuth 会话 cookie，然后进入登录页。
 *
 * 不使用 signOut() 返回的重定向地址：该地址由 NextAuth 根据请求头或 NEXTAUTH_URL 推断，
 * 经过反向代理、Cloudflare Tunnel 或 App WebView 时可能指向用户设备无法访问的主机
 * （例如 localhost:3001），表现为退出转圈很久、停在原页面或跳到系统浏览器。
 *
 * 进入登录页时先本地替换地址再 reload：完整导航会被旧版安卓 App 的同源判断当成外部链接
 * （用户填 http:// 而页面经代理升级为 https://）交给系统浏览器，reload 不会触发该回调。
 */
function goToLogin(): void {
    try {
        window.history.replaceState(null, '', '/login');
        window.location.reload();
    } catch {
        window.location.replace('/login');
    }
}

export async function logoutToLogin(): Promise<void> {
    try {
        await Promise.race([
            fetch("/api/logout", { method: "POST" }),
            new Promise((resolve) => setTimeout(resolve, LOGOUT_TIMEOUT_MS)),
        ]);
    } catch (error) {
        frontendLogger.error("[logout]", "failed to clear session cookie", { error });
    } finally {
        goToLogin();
    }
}
