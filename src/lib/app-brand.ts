/**
 * 品牌图标版本：public/icons 下的文件名固定，浏览器与 Service Worker 会长期缓存旧图。
 * 替换图标设计（或从上游同步新图标）时把版本号 +1，顶栏、登录页、PWA 清单、离线页与预缓存会同时换新。
 * public/sw.js 与 public/offline.html 是静态文件，无法导入本常量，改版本时需一并同步（pwa.test.ts 会检查）。
 */
export const BRAND_ICON_VERSION = "3";

/** 给 public/icons 下的图标路径加版本参数，避免旧设备继续使用缓存中的旧图标 */
export function brandIcon(path: `/icons/${string}`): string {
    return `${path}?v=${BRAND_ICON_VERSION}`;
}

/** 品牌配置：所有页面共用同一图标，fork 项目只需替换 public/icons 下的文件 */
export const APP_BRAND = { iconSrc: brandIcon("/icons/icon.png") } as const;
