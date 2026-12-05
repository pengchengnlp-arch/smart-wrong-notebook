import Image from "next/image";
import { APP_BRAND } from "@/lib/app-brand";

interface BrandLogoProps {
    /** 图标边长（像素）：页面顶栏 32，登录页 64 */
    size: number;
    /** 附加样式，如圆角、阴影 */
    className?: string;
    /** 首屏可见时设为 true，让浏览器优先加载 */
    priority?: boolean;
}

/** 全站唯一的品牌图标入口：所有页面都从这里取图，避免各页面写死不同路径或旧图标 */
export function BrandLogo({ size, className, priority = false }: BrandLogoProps) {
    return (
        <Image
            src={APP_BRAND.iconSrc}
            alt=""
            width={size}
            height={size}
            className={className}
            priority={priority}
            unoptimized
        />
    );
}
