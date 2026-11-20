import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";
import { internalError, validationError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { gradeRootMatchesStage, isGradeRootName } from "@/lib/tags/stage-filter";

const logger = createLogger("api:tags:grouped");

const querySchema = z.object({
    subject: z.string().trim().min(1).max(50),
    stage: z.string().trim().max(30).optional(),
    tagSet: z.string().trim().min(1).max(50).optional(),
});

interface GroupedTag {
    name: string | null;
    tags: string[];
}

interface TagRow {
    id: string;
    name: string;
    parentId: string | null;
    isSystem: boolean;
    order: number;
    createdAt: Date;
}

/**
 * GET /api/tags/grouped
 * 按学科返回可选知识点（系统的叶子标签 + 用户自定义标签），按“年级 · 章节”分组。
 * Query: subject（必填）、stage（可选，按学段过滤年级）、tagSet（可选，默认 default）
 */
export const GET = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const { searchParams } = new URL(req.url);
        const parsed = querySchema.safeParse({
            subject: searchParams.get("subject") ?? undefined,
            stage: searchParams.get("stage") ?? undefined,
            tagSet: searchParams.get("tagSet") ?? undefined,
        });
        if (!parsed.success) {
            return validationError("Invalid tag query", parsed.error.issues);
        }
        const { subject, stage } = parsed.data;
        const tagSet = parsed.data.tagSet ?? "default";

        const tags: TagRow[] = await prisma.knowledgeTag.findMany({
            where: {
                subject,
                OR: [
                    { isSystem: true, tagSet },
                    { userId: user.id },
                ],
            },
            select: { id: true, name: true, parentId: true, isSystem: true, order: true, createdAt: true },
            orderBy: [{ order: "asc" }, { createdAt: "asc" }, { name: "asc" }],
        });
        if (tags.length === 0) {
            return NextResponse.json({ groups: [], total: 0 });
        }

        const byId = new Map(tags.map((tag) => [tag.id, tag]));
        const parents = new Set(tags.flatMap((tag) => (tag.parentId ? [tag.parentId] : [])));
        const groups: GroupedTag[] = [];
        const groupIndex = new Map<string | null, number>();
        const seenNames = new Set<string>();

        for (const tag of tags) {
            // 只取叶子：有子节点的章节/年级不作为知识点；系统年级根节点（如大学的大一）也不是知识点
            if (parents.has(tag.id)) continue;
            if (tag.isSystem && !tag.parentId && isGradeRootName(tag.name)) continue;

            const path: TagRow[] = [tag];
            let parent = tag.parentId ? byId.get(tag.parentId) : undefined;
            while (parent) {
                path.unshift(parent);
                parent = parent.parentId ? byId.get(parent.parentId) : undefined;
            }
            // 系统标签按年级根节点归入学段；自定义标签始终保留
            if (tag.isSystem && !gradeRootMatchesStage(path[0].name, stage)) continue;
            if (seenNames.has(tag.name)) continue;
            seenNames.add(tag.name);

            const ancestors = path.slice(0, -1);
            const groupName = ancestors.length >= 2
                ? `${ancestors[0].name} · ${ancestors[1].name}`
                : ancestors[0]?.name ?? null;
            let index = groupIndex.get(groupName);
            if (index === undefined) {
                index = groups.length;
                groups.push({ name: groupName, tags: [] });
                groupIndex.set(groupName, index);
            }
            groups[index].tags.push(tag.name);
        }

        return NextResponse.json({ groups, total: seenNames.size });
    } catch (error) {
        logger.error({ error }, "Failed to list grouped tags");
        return internalError("Failed to list grouped tags", { error, scope: "api:tags:grouped" });
    }
});
