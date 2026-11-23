import type { NextConfig } from "next";

/**
 * 所有响应都带的安全头。
 * 不设置 HSTS（局域网常用 HTTP 访问），也不限制脚本来源（GeoGebra、KaTeX 等需要），
 * 只收紧不影响功能的部分：禁止被其他站点嵌入、禁止插件和改写 base/表单目标。
 */
export const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // 上传题目需要摄像头和屏幕截图，其余敏感能力一律关闭
  { key: "Permissions-Policy", value: "camera=(self), display-capture=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'" },
];

/**
 * AI 账户扩展：构建时用环境变量 AI_ACCOUNT_EXTENSION（相对项目根目录的文件路径）替换默认实现，见 doc/FORK_EXTENSION_POINTS.md。
 */
export function aiAccountExtensionPath(value = process.env.AI_ACCOUNT_EXTENSION): string {
  const path = value?.trim();
  if (!path) return './src/lib/ai/account-default.ts';
  return path.startsWith('.') || path.startsWith('/') ? path : `./${path}`;
}

/** 额外的 dev 来源（如局域网 IP），逗号分隔放在 .env 的 DEV_ALLOWED_ORIGINS 中，避免把内网地址写进仓库 */
const extraDevOrigins = process.env.DEV_ALLOWED_ORIGINS
  ?.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean) ?? [];

const nextConfig: NextConfig = {
  experimental: {
    // Next.js 官方安全升级通道（next upgrade --agent=security）标记
    agentUpgrade: 'security',
  },
  output: 'standalone',
  // dev 服务器会经多种来源访问（本机、反向代理域名），
  // Next 15.2+ 默认拦截跨来源的 dev 资源请求（/_next/hmr 等），不加白名单会导致页面无法水合；
  // 局域网 IP 等额外来源不入库，放在 .env 的 DEV_ALLOWED_ORIGINS（逗号分隔）中
  allowedDevOrigins: ['localhost', '127.0.0.1', 'ctb.whode.xyz', ...extraDevOrigins],
  turbopack: {
    resolveAlias: {
      '@wrong-notebook/ai-account': aiAccountExtensionPath(),
    },
  },
  serverExternalPackages: ['@prisma/client', 'bcryptjs'],
  // 禁止 next dev 自动向 AGENTS.md / CLAUDE.md 写入 agent-rules 段落
  agentRules: false,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
