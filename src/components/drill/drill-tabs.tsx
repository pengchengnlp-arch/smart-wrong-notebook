"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

/**
 * 刷题入口的子导航：练习 / 试卷 / 真题库 三个板块的切换标签。
 * 三个板块各自是独立路由，导航栏上合并为一个「刷题」入口后，
 * 由本组件承担板块间切换；手机与桌面端均显示。
 */
export function DrillTabs() {
    const pathname = usePathname() || "/practice";
    const { t } = useLanguage();
    const tabs = [
        { href: "/practice", label: t.nav.practice, active: pathname.startsWith("/practice") },
        { href: "/exams", label: t.nav.exams, active: pathname.startsWith("/exams") },
        { href: "/banks", label: t.nav.banks, active: pathname.startsWith("/banks") },
    ];

    return (
        <nav aria-label={t.nav.drill} className="flex gap-1 rounded-xl bg-muted p-1 sm:inline-flex">
            {tabs.map((tab) => (
                <Link
                    key={tab.href}
                    href={tab.href}
                    aria-current={tab.active ? "page" : undefined}
                    className={cn(
                        "flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-medium transition-colors sm:flex-none sm:px-5",
                        tab.active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                    )}
                >
                    {tab.label}
                </Link>
            ))}
        </nav>
    );
}
