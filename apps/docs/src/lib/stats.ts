// Emitted by Vite as a hashed static asset, so the packages pages read the
// prebuilt numbers from the CDN instead of calling a server function on every
// visit (each such call would hit a Worker cold start).
import statsUrl from "@/data/stats.json?url";

/** Deadline for reading the prebuilt stats asset, body included. */
const STATS_TIMEOUT_MS = 10_000;

export interface MonthlyDataPoint {
    downloads: number;
    month: string;
}

export interface DownloadStats {
    contributors: number;
    monthlyChart: Record<string, MonthlyDataPoint[]>;
    stars: number;
    totalDownloads: Record<string, number>;
    weeklyDownloads: Record<string, number>;
}

export const getStats = async (): Promise<DownloadStats> => {
    const response = await fetch(statsUrl, { signal: AbortSignal.timeout(STATS_TIMEOUT_MS) });

    if (!response.ok) {
        throw new Error(`Failed to load download stats: HTTP ${String(response.status)}`);
    }

    return (await response.json()) as DownloadStats;
};
