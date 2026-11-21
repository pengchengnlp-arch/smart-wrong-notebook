import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { gzipSync } from "node:zlib";
import { unauthorized, internalError, forbidden } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { getAppTimeZone } from "@/lib/config";
import { buildBackupFile } from "@/lib/backup/export-data";
import { formatDateTime } from "@/lib/date-time";
import { rowsBucket } from "@/lib/telemetry/schema";
import { recordEvent } from "@/lib/telemetry/server";

const logger = createLogger('api:export');

export async function GET(req: Request) {
    const session = await getServerSession(authOptions);

    if (!session?.user?.email) {
        return unauthorized("Not authenticated");
    }

    const user = await prisma.user.findUnique({
        where: { email: session.user.email },
    });

    if (!user) {
        return unauthorized("User not found");
    }

    const { searchParams } = new URL(req.url);
    const exportAll = searchParams.get('all') === 'true';
    // 备份含题目原图与云端语音，网页导出默认请求 gzip 压缩，导入时自动解压
    const compress = searchParams.get('compress') === 'gzip';

    // 只有管理员可以导出全部数据
    if (exportAll && session.user.role !== 'admin') {
        return forbidden("Admin role required");
    }

    try {
        const exportData = await buildBackupFile(user, exportAll);

        logger.info({ userId: user.id, scope: exportAll ? 'all' : 'user', rows: exportData.errorItems.length }, 'Data export completed');

        void recordEvent("data_exported", { scope: exportAll ? "all" : "user", rows: rowsBucket(exportData.errorItems.length) });
        const jsonString = JSON.stringify(exportData, null, 2);
        const body = compress ? gzipSync(Buffer.from(jsonString, 'utf8')) : jsonString;
        const filename = exportAll
            ? `wrong-notebook-export-all-${formatDateTime(new Date(), 'yyyy-MM-dd', getAppTimeZone())}.json`
            : `wrong-notebook-export-${formatDateTime(new Date(), 'yyyy-MM-dd', getAppTimeZone())}.json`;

        return new NextResponse(body, {
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Disposition': `attachment; filename="${filename}"`,
            },
        });
    } catch (error) {
        logger.error({ error, userId: user.id }, 'Export failed');
        return internalError("Failed to export data", { error, scope: "api:export" });
    }
}
