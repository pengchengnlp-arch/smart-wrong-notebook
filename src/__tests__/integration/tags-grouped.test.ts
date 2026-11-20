/**
 * GET /api/tags/grouped：按学科返回按“年级 · 章节”分组的可选知识点。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    knowledgeTag: { findMany: vi.fn() },
    user: { findUnique: vi.fn() },
    session: { user: { email: "user@example.com" }, expires: "2099-01-01" } as { user: { email: string }; expires: string } | null,
}));

vi.mock("@/lib/prisma", () => ({
    prisma: {
        knowledgeTag: mocks.knowledgeTag,
        user: mocks.user,
    },
}));
vi.mock("next-auth", () => ({ getServerSession: vi.fn(() => Promise.resolve(mocks.session)) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));

import { GET } from "@/app/api/tags/grouped/route";

const group = (req: string) => GET(new Request(`http://localhost/api/tags/grouped${req}`));

function tag(id: string, name: string, parentId: string | null, isSystem = true, order = 0) {
    return { id, name, parentId, isSystem, order, createdAt: new Date(2026, 0, Number(order) + 1) };
}

const tags = [
    tag("g1", "七年级", null, true, 1),
    tag("c1", "有理数", "g1", true, 1),
    tag("l1", "正数与负数", "c1", true, 1),
    tag("l2", "数轴", "c1", true, 2),
    tag("g2", "一年级", null, true, 2),
    tag("c2", "数的认识", "g2", true, 1),
    tag("l3", "基数与序数", "c2", true, 1),
    tag("u1", "我的笔记", null, false, 0),
];

describe("GET /api/tags/grouped", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.session = { user: { email: "user@example.com" }, expires: "2099-01-01" };
        mocks.user.findUnique.mockResolvedValue({ id: "user-1" });
        mocks.knowledgeTag.findMany.mockResolvedValue(tags);
    });

    afterEach(() => {
        mocks.session = { user: { email: "user@example.com" }, expires: "2099-01-01" };
    });

    it("按学段分组返回叶子知识点，并保留自定义标签组", async () => {
        const response = await group("?subject=math&stage=junior_high&tagSet=default");

        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body).toEqual({
            groups: [
                { name: "七年级 · 有理数", tags: ["正数与负数", "数轴"] },
                { name: null, tags: ["我的笔记"] },
            ],
            total: 3,
        });
    });

    it("换学段只保留对应年级的知识点", async () => {
        const response = await group("?subject=math&stage=primary");
        const body = await response.json();
        expect(body.groups).toEqual([
            { name: "一年级 · 数的认识", tags: ["基数与序数"] },
            { name: null, tags: ["我的笔记"] },
        ]);
    });

    it("缺少学科参数时返回 400", async () => {
        expect((await group("")).status).toBe(400);
        expect(mocks.knowledgeTag.findMany).not.toHaveBeenCalled();
    });

    it("未登录返回 401", async () => {
        mocks.session = null;
        expect((await group("?subject=math")).status).toBe(401);
    });
});
