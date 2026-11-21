/**
 * 题目配图（AI 生成的 SVG）的净化与显示。前后端共用，不要引入服务端模块。
 *
 * 显示时始终通过 <img src="data:image/svg+xml,..."> 渲染，浏览器不会执行其中的脚本；
 * 保存前仍做净化，防止导出的 HTML 或其他用途中出现脚本和外部资源。
 */

/** 单个配图的最大长度（字符）；内嵌位图的 SVG 与 figureImage 上限一致 */
export const MAX_FIGURE_SVG_LENGTH = 2_000_000;

const SVG_NS = 'http://www.w3.org/2000/svg';

// 可执行或可嵌入外部内容的元素，连同内容一起删除；<image> 保留，但只允许内嵌位图 data URI
const DANGEROUS_ELEMENTS = /<(script|foreignObject|iframe|object|embed|audio|video)\b[\s\S]*?(<\/\1\s*>|\/>)/gi;
const DANGEROUS_OPEN_TAGS = /<\/?(script|foreignObject|iframe|object|embed|audio|video)\b[^>]*>/gi;

// <image href> 允许的位图 data URI（不执行脚本，渲染时通过 <img> 加载整张 SVG）
const IMAGE_DATA_URI = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i;

const MAX_SANITIZE_PASSES = 10;

// 属性值都带引号的开始标签；不带引号的写法不处理，原样保留
const START_TAG = /<([a-zA-Z][\w:.-]*)((?:\s+[^\s=>/"']+\s*=\s*(?:"[^"]*"|'[^']*'))+)\s*(\/?)>/g;
const ATTRIBUTE = /([^\s=>/"']+)\s*=\s*("[^"]*"|'[^']*')/g;

/**
 * 修复同一元素中重复出现的属性。XML 不允许重复属性，<img> 加载这样的 SVG 时整张图都不显示。
 * 模型画折线时常把 <line> 写成 x1 y1 x2 y2 x2 y2…，此时按原意改成 <polyline>；其他重复属性只保留第一个。
 */
export function repairDuplicateSvgAttributes(svg: string): string {
    return svg.replace(START_TAG, (tag: string, name: string, attrText: string, selfClosing: string) => {
        const attributes = [...attrText.matchAll(ATTRIBUTE)].map(([, key, value]) => ({ key, value }));
        const counts = new Map<string, number>();
        for (const { key } of attributes) counts.set(key, (counts.get(key) ?? 0) + 1);
        if (![...counts.values()].some((count) => count > 1)) return tag;

        const close = selfClosing ? '/>' : '>';
        const kept = new Map<string, string>();
        for (const { key, value } of attributes) {
            if (!kept.has(key)) kept.set(key, value);
        }
        const unquote = (value: string) => value.slice(1, -1).trim();
        const xs = attributes.filter((attr) => attr.key === 'x2').map((attr) => unquote(attr.value));
        const ys = attributes.filter((attr) => attr.key === 'y2').map((attr) => unquote(attr.value));
        if (name.toLowerCase() === 'line' && xs.length > 1 && xs.length === ys.length && kept.has('x1') && kept.has('y1')) {
            const points = [`${unquote(kept.get('x1')!)},${unquote(kept.get('y1')!)}`, ...xs.map((x, i) => `${x},${ys[i]}`)];
            const rest = [...kept].filter(([key]) => !['x1', 'y1', 'x2', 'y2', 'fill'].includes(key));
            // line 本身没有填充，改成折线后要显式不填充，否则默认填成黑色
            const attrs = [`points="${points.join(' ')}"`, 'fill="none"', ...rest.map(([key, value]) => `${key}=${value}`)];
            return `<polyline ${attrs.join(' ')}${close}`;
        }
        return `<${name} ${[...kept].map(([key, value]) => `${key}=${value}`).join(' ')}${close}`;
    });
}

/**
 * 从 AI 回复中取出 <svg>…</svg> 并净化；没有有效 SVG、超长或净化后为空时返回 null
 */
export function sanitizeFigureSvg(raw: unknown, maxLength: number = MAX_FIGURE_SVG_LENGTH): string | null {
    if (typeof raw !== 'string') return null;
    const start = raw.search(/<svg[\s>]/i);
    const end = raw.toLowerCase().lastIndexOf('</svg>');
    if (start === -1 || end === -1 || end < start) return null;

    let svg = raw.slice(start, end + '</svg>'.length);
    if (svg.length > maxLength) return null;

    // 删除一处可能拼出新的危险片段（如 <scr<script>ipt>），反复净化直到结果不再变化
    let previous: string;
    let pass = 0;
    do {
        if (pass++ > MAX_SANITIZE_PASSES) return null;
        previous = svg;
        svg = svg.replace(/<!--[\s\S]*?-->/g, '');
        svg = svg.replace(/<!DOCTYPE[^>]*>/gi, '');
        svg = svg.replace(/<\?[\s\S]*?\?>/g, '');
        svg = svg.replace(DANGEROUS_ELEMENTS, '');
        svg = svg.replace(DANGEROUS_OPEN_TAGS, '');
        // 事件属性（onload 等）
        svg = svg.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
        // 只允许指向本文档内部的链接（#id）和内嵌位图的 data URI，去掉外部与 javascript: 链接
        svg = svg.replace(/\s+(?:xlink:)?href\s*=\s*("[^"]*"|'[^']*'|[^\s>"']+)/gi, (attribute, raw: string) => {
            const value = raw.replace(/^["']|["']$/g, '').trim();
            return value.startsWith('#') || IMAGE_DATA_URI.test(value) ? attribute : '';
        });
        // 样式中的外部资源与脚本
        svg = svg.replace(/@import[^;]*;?/gi, '');
        svg = svg.replace(/url\(\s*(['"]?)(?!#)[^)]*\)/gi, 'none');
        svg = svg.replace(/(?:javascript|vbscript)\s*:/gi, '');
        // 保留 <image href> 的 data:image URI，其他 data: 内容去掉
        svg = svg.replace(/\bdata\s*:(?!image\/)/gi, '');
    } while (svg !== previous);

    // 没有内嵌位图 href 的 <image> 显示不出来，去掉
    svg = svg.replace(/<image\b[^>]*>/gi, (tag) => /\s(?:xlink:)?href\s*=\s*["']?data:image\//i.test(tag) ? tag : '');
    svg = repairDuplicateSvgAttributes(svg);
    if (!/<svg[^>]*\sxmlns\s*=/i.test(svg)) {
        svg = svg.replace(/<svg/i, `<svg xmlns="${SVG_NS}"`);
    }
    // 至少要有一个可见的图形元素（含内嵌位图的 <image>）
    if (!/<(line|polyline|polygon|rect|circle|ellipse|path|text|image)\b/i.test(svg)) return null;
    return svg;
}

/** 用于 <img src> 的 data URI；同时修复已保存配图中的重复属性，旧数据不必重新生成 */
export function figureSvgToDataUri(svg: string): string {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(repairDuplicateSvgAttributes(svg))}`;
}

/** 旋转方向：left 逆时针 90°，right 顺时针 90° */
export type FigureRotateDirection = 'left' | 'right';

const SVG_OPEN = /^\s*(<svg\b[^>]*>)([\s\S]*?)(<\/svg>\s*)$/i;

/** 读取 viewBox 宽高；缺失时退回 width/height 的像素值 */
function svgCanvasSize(openTag: string): { width: number; height: number; viewBox: boolean } | null {
    const viewBox = /\bviewBox\s*=\s*"([^"]*)"/i.exec(openTag)?.[1]
        ?? /\bviewBox\s*=\s*'([^']*)'/i.exec(openTag)?.[1];
    if (viewBox) {
        const numbers = viewBox.trim().split(/[\s,]+/).map(Number);
        if (numbers.length === 4 && numbers.every(Number.isFinite) && numbers[2] > 0 && numbers[3] > 0) {
            return { width: numbers[2], height: numbers[3], viewBox: true };
        }
    }
    const width = Number(/\bwidth\s*=\s*"([\d.]+)"/i.exec(openTag)?.[1]);
    const height = Number(/\bheight\s*=\s*"([\d.]+)"/i.exec(openTag)?.[1]);
    if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
        return { width, height, viewBox: false };
    }
    return null;
}

/** 交换 SVG 根元素上的 width/height 数值（只匹配独立属性，避开 stroke-width 等） */
function swapSvgSizeAttributes(openTag: string, size: { width: number; height: number }): string {
    return openTag
        .replace(/(\s)width\s*=\s*"[\d.]+"/i, `$1width="${size.width}"`)
        .replace(/(\s)height\s*=\s*"[\d.]+"/i, `$1height="${size.height}"`);
}

/**
 * 把配图整体旋转 90°：viewBox 宽高互换，内容包进一层带 transform 的 <g>，坐标与图形保持一致。
 * 无法识别画布尺寸时返回 null，由调用方保留原图。
 */
export function rotateFigureSvg(svg: string, direction: FigureRotateDirection): string | null {
    const match = SVG_OPEN.exec(svg);
    if (!match) return null;
    const [, openTag, inner, closeTag] = match;
    const size = svgCanvasSize(openTag);
    if (!size) return null;

    // 旋转后画布宽高互换；顺时针绕左上角转 90° 后内容落在 x∈[0,h]，需向右平移 h
    const nextWidth = size.height;
    const nextHeight = size.width;
    const transform = direction === 'right'
        ? `translate(${size.height} 0) rotate(90)`
        : `translate(0 ${size.width}) rotate(-90)`;

    let root = openTag.replace(/\bviewBox\s*=\s*(["'])[^"']*\1/i, `viewBox="0 0 ${nextWidth} ${nextHeight}"`);
    root = swapSvgSizeAttributes(root, { width: nextWidth, height: nextHeight });

    return `${root}<g transform="${transform}">${inner}</g>${closeTag}`;
}
