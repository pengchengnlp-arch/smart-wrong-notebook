/**
 * 复习用时的显示（前后端共用）：毫秒 → mm:ss，超过 1 小时 → h:mm:ss。
 * 负数或非数字按 0 处理，避免时钟显示 NaN。
 */
export function formatDuration(ms: number | null | undefined): string {
    const totalSeconds = Math.max(0, Math.floor((typeof ms === 'number' && Number.isFinite(ms) ? ms : 0) / 1000));
    const seconds = totalSeconds % 60;
    const minutes = Math.floor(totalSeconds / 60) % 60;
    const hours = Math.floor(totalSeconds / 3600);
    const pad = (value: number) => String(value).padStart(2, '0');
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}
