import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from "@/components/providers";
import { brandIcon } from "@/lib/app-brand";
import { getAppTimeZone, getQuestionNumbering } from "@/lib/config";
import { BROWSER_COMPAT_SCRIPT } from "@/lib/browser-compat";
import { THEME_INIT_SCRIPT } from "@/lib/theme";

export const dynamic = 'force-dynamic';

const geistSans = localFont({
  src: './fonts/Geist-Variable.woff2',
  variable: "--font-geist-sans",
  weight: '100 900',
  display: 'swap',
});

const geistMono = localFont({
  src: './fonts/GeistMono-Variable.woff2',
  variable: "--font-geist-mono",
  weight: '100 900',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#4f46e5',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

// 浏览器标题由各页面通过 usePageTitle 设置，这里的 <title> 只作首屏默认值；
// 不放进 metadata，避免 Next 流式输出的 metadata 覆盖页面设置的标题
export const metadata: Metadata = {
  description: "基于AI的智能错题管理系统，帮助学生高效整理、分析和复习错题",
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: '小马错题本',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: brandIcon('/icons/icon.svg'), type: 'image/svg+xml' },
      { url: brandIcon('/icons/icon.png'), type: 'image/png' },
    ],
    apple: brandIcon('/icons/apple-touch-icon.png'),
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <title>小马错题本</title>
        {/* 旧 WebView 内核补齐 Promise.withResolvers 等新 API，必须先于页面代码执行；
            Next 自带的 polyfill 以 nomodule 注入，支持 ES Module 的浏览器一律跳过 */}
        <script dangerouslySetInnerHTML={{ __html: BROWSER_COMPAT_SCRIPT }} />
        {/* 首屏绘制前按本地缓存的主题偏好设置 dark 类，避免深色模式下先闪现浅色页面 */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
        suppressHydrationWarning={true}
      >
        <Providers timeZone={getAppTimeZone()} questionNumbering={getQuestionNumbering()}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
