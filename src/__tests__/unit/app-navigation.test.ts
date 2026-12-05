import { describe, expect, it } from "vitest";
import { BRAND_ICON_VERSION } from "@/lib/app-brand";
import { APP_BRAND, BARE_PATHS, MOBILE_NAV_ITEMS, NAV_ITEMS, findActiveNavKey, isBarePath } from "@/lib/app-navigation";
import { translations } from "@/lib/translations";

describe("app-navigation", () => {
    it("BARE_PATHS 匹配无导航路径", () => {
        expect(isBarePath("/login")).toBe(true);
        expect(isBarePath("/login?callbackUrl=%2F")).toBe(true);
        expect(isBarePath("/register")).toBe(true);
        expect(isBarePath("/setup")).toBe(true);
        expect(isBarePath("/setup/abc")).toBe(true);
        expect(isBarePath("/print-preview")).toBe(true);
        expect(isBarePath("/exams/abc/print")).toBe(true);
        expect(isBarePath("/exams/123/print")).toBe(true);
    });

    it("BARE_PATHS 不匹配正常页面", () => {
        expect(isBarePath("/")).toBe(false);
        expect(isBarePath("/notebooks")).toBe(false);
        expect(isBarePath("/exams")).toBe(false);
        expect(isBarePath("/exams/abc")).toBe(false);
        expect(isBarePath("/stats")).toBe(false);
    });

    it("BARE_PATHS 前缀匹配，未锚定结尾（保持原行为）", () => {
        expect(isBarePath("/exams/abc/print-other")).toBe(true);
        expect(isBarePath("/print-preview-other")).toBe(true);
    });

    it("findActiveNavKey 高亮规则", () => {
        expect(findActiveNavKey("/")).toBe("home");
        expect(findActiveNavKey("/notebooks")).toBe("notebooks");
        expect(findActiveNavKey("/notebooks/abc")).toBe("notebooks");
        expect(findActiveNavKey("/error-items/x")).toBe("notebooks");
        expect(findActiveNavKey("/review")).toBe("review");
        expect(findActiveNavKey("/review/today")).toBe("review");
        // 刷题聚合练习/试卷/真题库，三个板块都高亮「刷题」
        expect(findActiveNavKey("/practice")).toBe("drill");
        expect(findActiveNavKey("/practice/y")).toBe("drill");
        expect(findActiveNavKey("/exams")).toBe("drill");
        expect(findActiveNavKey("/exams/1")).toBe("drill");
        expect(findActiveNavKey("/banks")).toBe("drill");
        expect(findActiveNavKey("/stats")).toBe("stats");
        expect(findActiveNavKey("/tags")).toBe("stats");
        expect(findActiveNavKey("/unknown")).toBeNull();
    });

    it("每个导航项 key 都存在于中英 translations 的 nav 中", () => {
        const enNav = translations.en.nav;
        const zhNav = translations.zh.nav;
        for (const item of NAV_ITEMS) {
            expect(enNav[item.key]).toBeDefined();
            expect(zhNav[item.key]).toBeDefined();
        }
    });

    it("导航项 icon 与 href 均存在", () => {
        for (const item of NAV_ITEMS) {
            expect(item.href).toBeTruthy();
            expect(item.icon).toBeTruthy();
        }
    });

    it("手机与桌面导航一致，均为 5 项：录入/错题本/复习/刷题/统计", () => {
        const keys = NAV_ITEMS.map((item) => item.key);
        expect(keys).toEqual(["home", "notebooks", "review", "drill", "stats"]);
        expect(MOBILE_NAV_ITEMS).toEqual(NAV_ITEMS);
    });

    it("「刷题」聚合练习/试卷/真题库，复习独立直达", () => {
        const drill = NAV_ITEMS.find((item) => item.key === "drill")!;
        expect(drill.href).toBe("/practice");
        expect(drill.match("/practice")).toBe(true);
        expect(drill.match("/practice/x")).toBe(true);
        expect(drill.match("/exams")).toBe(true);
        expect(drill.match("/banks")).toBe(true);
        expect(drill.match("/review")).toBe(false);
        expect(drill.match("/notebooks")).toBe(false);
    });

    it("APP_BRAND 默认图标路径带缓存版本", () => {
        expect(APP_BRAND.iconSrc).toBe(`/icons/icon.png?v=${BRAND_ICON_VERSION}`);
    });

    it("BARE_PATHS 与 isBarePath 行为一致", () => {
        const paths = ["/", "/login", "/print-preview", "/exams/1/print", "/notebooks", "/stats", "/unknown"];
        for (const p of paths) {
            expect(isBarePath(p)).toBe(BARE_PATHS.some((r) => r.test(p)));
        }
    });
});
