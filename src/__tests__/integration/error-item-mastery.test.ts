/**
 * POST /api/error-items/:id/mastery：错题卡片小红旗的标记/取消已掌握。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    errorItem: { findUnique: vi.fn(), update: vi.fn() },
    practiceRecord: { count: vi.fn() },
    user: { findUnique: vi.fn() },
    scheduleMasteryEvaluation: vi.fn(),
    refreshErrorItemMastery: vi.fn(),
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
    refreshErrorItemMastery: mocks.refreshErrorItemMastery,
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
        mocks.errorItem.findUnique.mockResolvedValue({
            userId: "user-1",
            masteryLevel: 1,
            masteryProbability: 0.85,
            practiceRecords: [{ result: "correct", createdAt: new Date("2026-10-01T00:00:00Z"), masteryEffective: true }],
        });
        mocks.errorItem.update.mockResolvedValue({});
    });

    afterEach(() => {
        mocks.session = { user: { email: "user@example.com" }, expires: "2099-01-01" };
    });

    it("标记为已掌握：要求最近一次做对，直接写入 confirmed，不新增练习记录", async () => {
        const response = await call({ mastered: true });

        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ mastered: true, masteryStatus: "mastered", masteryProbability: 0.85 });
        expect(mocks.errorItem.update).toHaveBeenCalledWith({
            where: { id: "item-1" },
            data: expect.objectContaining({
                masteryProbability: 0.85,
                masteryLevel: 2,
                masterySource: "rule",
                masteryManual: true,
                reviewConfirmedAt: expect.any(Date),
            }),
        });
        expect(mocks.practiceRecord.count).not.toHaveBeenCalled();
        expect(mocks.scheduleMasteryEvaluation).not.toHaveBeenCalled();
    });

    it("同日做对但未计入复测时拒绝手动确认", async () => {
        mocks.errorItem.findUnique.mockResolvedValue({
            userId: "user-1",
            masteryLevel: 1,
            masteryProbability: 0.15,
            practiceRecords: [{ result: "correct", createdAt: new Date("2026-10-01T00:00:00Z"), masteryEffective: false }],
        });
        const response = await call({ mastered: true });
        expect(response.status).toBe(400);
        expect(mocks.errorItem.update).not.toHaveBeenCalled();
    });

    it("最近一次不是做对时拒绝标记", async () => {
        mocks.errorItem.findUnique.mockResolvedValue({
            userId: "user-1",
            masteryLevel: 1,
            masteryProbability: 0.15,
            practiceRecords: [{ result: "wrong", createdAt: new Date("2026-10-01T00:00:00Z"), masteryEffective: false }],
        });
        const response = await call({ mastered: true });
        expect(response.status).toBe(400);
        expect(mocks.errorItem.update).not.toHaveBeenCalled();
    });

    it("取消已掌握：清除手动确认并按历史重算", async () => {
        mocks.errorItem.findUnique
            .mockResolvedValueOnce({
                userId: "user-1",
                masteryLevel: 2,
                practiceRecords: [{ result: "correct", createdAt: new Date("2026-10-01T00:00:00Z") }],
            })
            .mockResolvedValueOnce({ masteryLevel: 1, masteryProbability: 0.15 });

        const response = await call({ mastered: false });

        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ mastered: false, masteryStatus: "reviewing", masteryProbability: 0.15 });
        expect(mocks.errorItem.update).toHaveBeenCalledWith({
            where: { id: "item-1" },
            data: { masteryManual: false, reviewConfirmedAt: null },
        });
        expect(mocks.refreshErrorItemMastery).toHaveBeenCalledWith("item-1");
    });

    it("取消已掌握且没有作答记录：重算后回到待复习", async () => {
        mocks.errorItem.findUnique
            .mockResolvedValueOnce({ userId: "user-1", masteryLevel: 2, practiceRecords: [] })
            .mockResolvedValueOnce({ masteryLevel: 0, masteryProbability: null });

        const response = await call({ mastered: false });

        expect(await response.json()).toMatchObject({ mastered: false, masteryStatus: "new", masteryProbability: null });
        expect(mocks.refreshErrorItemMastery).toHaveBeenCalledWith("item-1");
    });

    it("不能标记他人的题目", async () => {
        mocks.errorItem.findUnique.mockResolvedValue({ userId: "user-2", masteryLevel: 1, practiceRecords: [] });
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
