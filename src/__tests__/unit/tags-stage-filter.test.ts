/**
 * 学段与年级根节点的匹配规则。
 */
import { describe, expect, it } from "vitest";
import { gradeRootMatchesStage, isGradeRootName } from "@/lib/tags/stage-filter";

describe("学段年级匹配", () => {
    it("识别年级根节点名称", () => {
        expect(isGradeRootName("七年级")).toBe(true);
        expect(isGradeRootName("一年级上")).toBe(true);
        expect(isGradeRootName("高二")).toBe(true);
        expect(isGradeRootName("数轴")).toBe(false);
        expect(isGradeRootName("大一")).toBe(false);
    });

    it("年级根节点按学段匹配", () => {
        expect(gradeRootMatchesStage("七年级", "junior_high")).toBe(true);
        expect(gradeRootMatchesStage("一年级", "junior_high")).toBe(false);
        expect(gradeRootMatchesStage("高二", "senior_high")).toBe(true);
        expect(gradeRootMatchesStage("大一", "university")).toBe(true);
        expect(gradeRootMatchesStage("随便", undefined)).toBe(true);
    });
});
