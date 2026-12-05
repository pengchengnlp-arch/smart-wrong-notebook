import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({
    default: ({ src, alt }: { src?: unknown; alt?: string }) => (
        <img src={typeof src === "string" ? src : ""} alt={alt ?? ""} />
    ),
}));

import { BrandLogo } from "@/components/brand-logo";
import { APP_BRAND, BRAND_ICON_VERSION } from "@/lib/app-brand";
import { APP_BRAND as NAV_APP_BRAND } from "@/lib/app-navigation";

const componentsDir = path.resolve(__dirname, '../../components');

describe('BrandLogo', () => {
    it('渲染统一且带缓存版本的品牌图标', () => {
        const html = renderToStaticMarkup(<BrandLogo size={32} className="rounded-lg" priority />);
        expect(html).toContain(`src="${APP_BRAND.iconSrc}"`);
        expect(APP_BRAND.iconSrc).toBe(NAV_APP_BRAND.iconSrc);
        expect(APP_BRAND.iconSrc).toBe(`/icons/icon.png?v=${BRAND_ICON_VERSION}`);
    });

    it('顶栏与登录壳都使用 BrandLogo，不再各自写死图标路径', () => {
        for (const file of ['app-shell.tsx', 'auth-shell.tsx']) {
            const source = fs.readFileSync(path.join(componentsDir, file), 'utf8');
            expect(source).toContain('<BrandLogo');
            expect(source).not.toMatch(/src=["']\/icons\//);
        }
    });
});
