-- 本地 fork 增加的按错题本索引（上游迁移未包含；合并后 schema 已声明）
CREATE INDEX "ErrorItem_subjectId_idx" ON "ErrorItem"("subjectId");
