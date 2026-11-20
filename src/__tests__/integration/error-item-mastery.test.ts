/**
 * POST /api/error-items/:id/mastery：错题卡片小红旗的标记/取消已掌握。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    errorItem: { findUnique: vi.fn(), update: vi.fn() },
    practiceRecord: { count: vi.fn() },
    user: { findUnique: vi.fn() },
    scheduleMasteryEvaluation: vi.fn(),
    session: { user: { email: "user@example.com" }, expires: "2099-01-01" } as { user: { email: string }; expires: string } | null,
}));

vi.mock("@/lib/prisma", () => ({
    prisma: {
        errorItem: mocks.errorItem,
        practiceRecord: mocks.practiceRecord,
        user: mocks.user,
    },
}));
vi.mock("@/lib/ai", () => ({ getAIService: vi.fn() }));
vi.mock("@/lib/mastery", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/mastery")>()),
    scheduleMasteryEvaluation: mocks.scheduleMasteryEvaluation,
}));
vi.mock("next-auth", () => ({ getServerSession: vi.fn(() => Promise.resolve(mocks.session)) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));

import { POST } from "@/app/api/error-items/[id]/mastery/route";

const params = { params: Promise.resolve({ id: "item-1" }) };

function call(body: object) {
    return POST(new Request("http://localhost/api/error-items/item-1/mastery", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
    }), params);
}

describe("POST /api/error-items/:id/mastery", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.session = { user: { email: "user@example.com" }, expires: "2099-01-01" };
        mocks.user.findUnique.mockResolvedValue({ id: "user-1" });
        mocks.errorItem.findUnique.mockResolvedValue({ userId: "user-1" });
        mocks.errorItem.update.mockResolvedValue({});
    });

    afterEach(() => {
        mocks.session = { user: { email: "user@example.com" }, expires: "2099-01-01" };
    });

    it("标记为已掌握：直接写入掌握概率与原因，不新增练习记录", async () => {
        const response = await call({ mastered: true });

        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ mastered: true, masteryStatus: "mastered", masteryProbability: 1 });
        expect(mocks.errorItem.update).toHaveBeenCalledWith({
            where: { id: "item-1" },
            data: expect.objectContaining({
                masteryProbability: 1,
                masteryLevel: 2,
                masterySource: "rule",
                masteryReason: "手动标记为已掌握",
            }),
        });
        expect(mocks.practiceRecord.count).not.toHaveBeenCalled();
        expect(mocks.scheduleMasteryEvaluation).not.toHaveBeenCalled();
    });

    it("取消已掌握且有过作答记录：按历史重新评估，状态回到复习中", async () => {
        mocks.practiceRecord.count.mockResolvedValue(2);

        const response = await call({ mastered: false });

        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ mastered: false, masteryStatus: "reviewing", masteryProbability: null });
        expect(mocks.errorItem.update).toHaveBeenCalledWith({
            where: { id: "item-1" },
            data: expect.objectContaining({
                masteryProbability: null,
                masteryLevel: 1,
                masteryEvaluatedAt: null,
            }),
        });
        expect(mocks.scheduleMasteryEvaluation).toHaveBeenCalledWith(["item-1"]);
    });

    it("取消已掌握且没有作答记录：回到待复习", async () => {
        mocks.practiceRecord.count.mockResolvedValue(0);

        const response = await call({ mastered: false });

        expect(await response.json()).toMatchObject({ mastered: false, masteryStatus: "new", masteryProbability: null });
        expect(mocks.errorItem.update).toHaveBeenCalledWith({
            where: { id: "item-1" },
            data: expect.objectContaining({ masteryLevel: 0 }),
        });
        expect(mocks.scheduleMasteryEvaluation).not.toHaveBeenCalled();
    });

    it("不能标记他人的题目", async () => {
        mocks.errorItem.findUnique.mockResolvedValue({ userId: "user-2" });
        const response = await call({ mastered: true });
        expect(response.status).toBe(404);
        expect(mocks.errorItem.update).not.toHaveBeenCalled();
    });

    it("未登录返回 401", async () => {
        mocks.session = null;
        expect((await call({ mastered: true })).status).toBe(401);
    });

    it("参数非法时返回 400", async () => {
        expect((await call({ mastered: "yes" })).status).toBe(400);
        expect(mocks.errorItem.update).not.toHaveBeenCalled();
    });
});
