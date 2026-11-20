import "server-only";

import type { Prisma } from "@prisma/client";

export { formatSeqNo, parseSeqNoQuery, questionNoLabel } from "@/lib/seq-no/seq-no-format";

/** 为用户分配下一个错题流水号；须在创建错题的同一事务内调用，计数器原子自增，并发保存不会重号 */
export async function allocateSeqNo(tx: Prisma.TransactionClient, userId: string): Promise<number> {
    const user = await tx.user.update({
        where: { id: userId },
        data: { errorItemSeq: { increment: 1 } },
        select: { errorItemSeq: true },
    });
    return user.errorItemSeq;
}

