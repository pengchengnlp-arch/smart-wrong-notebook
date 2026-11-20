"use client";

import { useEffect } from "react";
import { frontendLogger } from "@/lib/frontend-logger";

/** 缓存名前缀，与 public/sw.js 的 VERSION 命名保持一致 */
const SW_CACHE_PREFIX = "wrong-notebook-";

/**
 * 注册 PWA Service Worker（public/sw.js）。
 * 仅生产环境注册，避免开发时缓存干扰热更新；Service Worker 需要安全上下文（HTTPS 或 localhost）。
 * 开发环境会顺手注销此前生产构建留下的 SW 并清理旧缓存：同一域名从生产切到 dev 后，
 * 旧的静态资源缓存会干扰热更新，表现为页面不水合、按钮点不动。
 */
export function ServiceWorkerRegister() {
    useEffect(() => {
        if (!("serviceWorker" in navigator)) return;
        if (process.env.NODE_ENV !== "production") {
            void navigator.serviceWorker.getRegistrations()
                .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
                .then(() => (typeof caches === "undefined" ? [] : caches.keys()))
                .then((keys) => Promise.all(
                    keys.filter((key) => key.startsWith(SW_CACHE_PREFIX)).map((key) => caches.delete(key)),
                ))
                .catch((error: unknown) => {
                    frontendLogger.warn("[PWA]", "Failed to clean up service worker in development", { error: String(error) });
                });
            return;
        }
        navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error: unknown) => {
            frontendLogger.warn("[PWA]", "Service worker registration failed", { error: String(error) });
        });
    }, []);

    return null;
}
