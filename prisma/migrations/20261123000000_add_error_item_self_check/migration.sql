-- 自查清单勾选状态：每道题的解析末尾有 AI 生成的「自查清单」，
-- 用户勾选后以 JSON 对象（清单行文本 → 是否勾选）保存在这里。
ALTER TABLE "ErrorItem" ADD COLUMN "selfCheck" TEXT;
