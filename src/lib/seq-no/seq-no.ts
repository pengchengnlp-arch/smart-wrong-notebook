import "server-only";

import type { Prisma } from "@prisma/client";

export { formatSeqNo, parseSeqNoQuery, questionNoLabel } from "@/lib/seq-no/seq-no-format";

/**
 * 分配错题本内的下一个题目序号；须在创建错题的同一事务内调用，计数器原子自增，并发保存不会重号。
 * 不同错题本各自从 1 开始编号；没有错题本的题目（少见）退回用户级计数器。
 */
export async function allocateSeqNo(
    tx: Prisma.TransactionClient,
    target: { userId: string; subjectId?: string | null },
): Promise<number> {
    if (target.subjectId) {
        const notebook = await tx.subject.update({
            where: { id: target.subjectId },
            data: { errorItemSeq: { increment: 1 } },
            select: { errorItemSeq: true },
        });
        return notebook.errorItemSeq;
    }
    const user = await tx.user.update({
        where: { id: target.userId },
        data: { errorItemSeq: { increment: 1 } },
        select: { errorItemSeq: true },
    });
    return user.errorItemSeq;
}
