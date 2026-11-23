/**
 * 解析末尾「自查清单」的拆分与勾选状态解析。
 */
import { describe, expect, it } from "vitest";
import { parseSelfCheck, splitSelfCheck } from "@/lib/question/self-check";

const SAMPLE = `**④ 关键点与易错点**

- 每一步计算后都写上单位。

**⑥ 自查清单**

□ 我先算了一个标准篮球场的面积吗？

□ 我乘 $28$ 得到了整个冰面的面积吗？

□ 每一步都写清单位了吗？`;

describe("自查清单拆分", () => {
    it("剥离清单后的正文不含清单行，标题一并移除", () => {
        const split = splitSelfCheck(SAMPLE);
        expect(split.body).toBe("**④ 关键点与易错点**\n\n- 每一步计算后都写上单位。");
        expect(split.lines).toEqual([
            "我先算了一个标准篮球场的面积吗？",
            "我乘 $28$ 得到了整个冰面的面积吗？",
            "每一步都写清单位了吗？",
        ]);
    });

    it("没有清单时返回原文", () => {
        const split = splitSelfCheck("只有解析，没有清单。");
        expect(split.body).toBe("只有解析，没有清单。");
        expect(split.lines).toEqual([]);
    });

    it("空内容与 null 安全", () => {
        expect(splitSelfCheck(null)).toEqual({ body: "", lines: [] });
        expect(splitSelfCheck("")).toEqual({ body: "", lines: [] });
    });

    it("支持 □ 与 ▢ 两种方框符号，忽略空行", () => {
        const split = splitSelfCheck("正文\n\n□ 第一条\n\n▢ 第二条\n\n（非清单行会被忽略）\n\n□ 第三条");
        expect(split.lines).toEqual(["第一条", "第二条", "第三条"]);
    });

    it("识别带 Markdown 列表符号的清单行并去掉符号", () => {
        const split = splitSelfCheck("正文\n\n**⑥ 自查清单**\n\n- □ 第一条\n* □ 第二条\n+ ▢ 第三条\n1. □ 第四条");
        expect(split.body).toBe("正文");
        expect(split.lines).toEqual(["第一条", "第二条", "第三条", "第四条"]);
    });

    it("不把正文中的行内方框当成清单", () => {
        const content = "题目要求把数字填进方框（□.□□）里，再计算。";
        expect(splitSelfCheck(content)).toEqual({ body: content, lines: [] });
    });

    it("不把行首的填空方框当成清单", () => {
        const content = "□.□ 表示一个一位小数。";
        expect(splitSelfCheck(content)).toEqual({ body: content, lines: [] });
    });
});

describe("自查勾选状态解析", () => {
    it("解析合法 JSON，过滤非法条目", () => {
        expect(parseSelfCheck('{"审题仔细":true,"计算已验算":false,"x":1}')).toEqual({ "审题仔细": true, "计算已验算": false });
    });

    it("非法输入返回空对象", () => {
        expect(parseSelfCheck(null)).toEqual({});
        expect(parseSelfCheck("")).toEqual({});
        expect(parseSelfCheck("not json")).toEqual({});
        expect(parseSelfCheck('["a"]')).toEqual({});
    });
});
