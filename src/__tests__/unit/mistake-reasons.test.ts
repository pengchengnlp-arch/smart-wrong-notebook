/**
 * 错因多选与「其他原因」文本的合成与校验。
 */
import { describe, expect, it } from "vitest";
import { isMistakeReasonsValid, joinMistakeReasons } from "@/lib/practice/mistake-reasons";

describe("错因合成", () => {
    it("固定原因用顿号连接", () => {
        expect(joinMistakeReasons(["concept", "careless"], "")).toBe("概念模糊、粗心大意");
    });

    it("其他原因文本附在末尾", () => {
        expect(joinMistakeReasons(["approach", "other"], " 计算时抄错了数 ")).toBe("思路错误、其他：计算时抄错了数");
    });

    it("过滤无效键与空文本", () => {
        expect(joinMistakeReasons(["", "misread"], "  ")).toBe("审题错误");
        expect(joinMistakeReasons([], "")).toBe("");
    });

    it("校验：必须选原因，选其他必须填文字", () => {
        expect(isMistakeReasonsValid([], "")).toBe(false);
        expect(isMistakeReasonsValid(["concept"], "")).toBe(true);
        expect(isMistakeReasonsValid(["other"], "")).toBe(false);
        expect(isMistakeReasonsValid(["other"], "   ")).toBe(false);
        expect(isMistakeReasonsValid(["other", "misread"], "笔误")).toBe(true);
    });
});
