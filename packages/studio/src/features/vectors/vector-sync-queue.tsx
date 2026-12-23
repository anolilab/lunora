import { useLunora } from "@lunora/react";
import type { ReactElement } from "react";
import { useState } from "react";

import CursorPager from "../../components/cursor-pager";
import { ShardInput } from "../../components/shard-input";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { useAdminQuery } from "../../hooks/use-admin-query";
import { useAutoRefresh } from "../../hooks/use-auto-refresh";
import { useShardKey } from "../../hooks/use-shard-key";
import { useT } from "../../i18n/i18n-context";
import type { VectorSyncEntry, VectorSyncQueueResult } from "../../lib/admin";
import { ADMIN_FUNCTIONS } from "../../lib/admin";
import { adminRef, callOptions, errorMessage, fireAndForget, formatTimestamp } from "../../lib/internal";

const RETRY_SYNC = adminRef(ADMIN_FUNCTIONS.retryVectorSync);

/** One row to re-sync, or `undefined` for every row the shard holds. */
type RetryTarget = { id: string; table: string } | undefined;

interface VectorSyncTableProps {
    readonly entries: ReadonlyArray<VectorSyncEntry>;
    readonly onRetry: (target: RetryTarget) => Promise<void>;
}

const VectorSyncTable = ({ entries, onRetry }: VectorSyncTableProps): ReactElement => {
    const t = useT();

    return (
        <Card className="overflow-hidden py-0">
            <CardContent className="px-0">
                <Table data-testid="vector-sync-table">
                    <TableHeader>
                        <TableRow>
                            <TableHead>{t("table")}</TableHead>
                            <TableHead>{t("id")}</TableHead>
                            <TableHead>{t("state")}</TableHead>
                            <TableHead>{t("attempts")}</TableHead>
                            <TableHead>{t("next attempt")}</TableHead>
                            <TableHead>{t("error")}</TableHead>
                            <TableHead aria-label={t("Actions")} />
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {entries.map(({ attempts, error, id, nextAttemptAt, parked, table }) => (
                            <TableRow data-testid={`vector-sync-row-${id}`} key={`${table}:${id}`}>
                                <TableCell className="font-mono text-xs">{table}</TableCell>
                                <TableCell className="font-mono text-xs">{id}</TableCell>
                                <TableCell>
                                    <Badge variant={parked ? "destructive" : "secondary"}>{parked ? t("parked") : t("pending")}</Badge>
                                </TableCell>
                                <TableCell className="tabular-nums">{attempts}</TableCell>
                                <TableCell className="text-muted-foreground tabular-nums">{parked ? "—" : formatTimestamp(nextAttemptAt, "—")}</TableCell>
                                <TableCell className="max-w-md truncate text-xs" title={error}>
                                    {error ?? "—"}
                                </TableCell>
                                <TableCell className="text-right">
                                    <Button
                                        data-testid={`vector-sync-retry-${id}`}
                                        onClick={() => {
                                            fireAndForget(onRetry({ id, table }));
                                        }}
                                        size="sm"
                                        type="button"
                                        variant="outline"
                                    >
                                        {t("Retry now")}
                                    </Button>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );
};

/**
 * The rows of one shard whose vectors are not known to match them: a sync that has
 * not run yet, failed and is being retried, or ran out of retries. The retry loop
 * writes the list without a live push, so this polls on the shared auto-refresh
 * interval and refetches after each action.
 */
const VectorSyncQueue = (): ReactElement => {
    const client = useLunora();
    const t = useT();
    const { queryShardKey, setShardKey, shardKey } = useShardKey(undefined);

    // A cursor belongs to the shard it was read from, so a shard change opens on page one.
    const [page, setPage] = useState<{ cursor: string | undefined; shardKey: string }>({ cursor: undefined, shardKey: queryShardKey });

    if (page.shardKey !== queryShardKey) {
        setPage({ cursor: undefined, shardKey: queryShardKey });
    }

    const cursor = page.shardKey === queryShardKey ? page.cursor : undefined;
    // While the debounce settles the input names a shard the rows on screen do not belong to.
    const settling = shardKey.trim() !== queryShardKey;

    const { data, error, poll, refetch } = useAdminQuery<VectorSyncQueueResult>(ADMIN_FUNCTIONS.getVectorSyncQueue, cursor === undefined ? {} : { cursor }, {
        shardKey: queryShardKey,
    });
    const entries = settling ? undefined : data?.entries;
    const nextCursor = settling ? undefined : data?.nextCursor;

    // Tagged with the shard it came from: a reply that lands after the operator moved on is not about the shard on screen.
    const [actionError, setActionError] = useState<{ message: string; shardKey: string } | undefined>(undefined);
    const shownError = error ?? (actionError?.shardKey === queryShardKey ? actionError.message : undefined);

    useAutoRefresh(poll, true);

    const retry = async (target: RetryTarget): Promise<void> => {
        setActionError(undefined);

        try {
            await client.query(RETRY_SYNC, target ?? {}, callOptions(queryShardKey));
            refetch();
        } catch (error_) {
            setActionError({ message: errorMessage(error_), shardKey: queryShardKey });
        }
    };

    return (
        <section className="flex flex-col gap-3" data-testid="lunora-vector-sync-queue">
            <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                    <h3 className="text-sm font-medium">{t("Rows waiting for a vector sync")}</h3>
                    <p className="text-xs text-muted-foreground">{t("Their write committed, but the index may still hold the old vector.")}</p>
                </div>
                {entries !== undefined && entries.length > 0 && (
                    <Button
                        data-testid="vector-sync-retry-all"
                        onClick={() => {
                            fireAndForget(retry(undefined));
                        }}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {t("Retry all")}
                    </Button>
                )}
            </div>

            <ShardInput onChange={setShardKey} testId="vector-sync-shard-input" value={shardKey} />

            {shownError !== undefined && (
                <p className="text-sm text-destructive" data-testid="vector-sync-error" role="alert">
                    {shownError}
                </p>
            )}

            {entries?.length === 0 && cursor === undefined && (
                <p className="text-sm text-muted-foreground" data-testid="vector-sync-empty">
                    {t("Every vector on this shard is in sync.")}
                </p>
            )}
            {entries !== undefined && entries.length > 0 && <VectorSyncTable entries={entries} onRetry={retry} />}

            <CursorPager
                cursor={cursor}
                nextCursor={nextCursor}
                onFirst={() => {
                    setPage({ cursor: undefined, shardKey: queryShardKey });
                }}
                onNext={(next) => {
                    setPage({ cursor: next, shardKey: queryShardKey });
                }}
                testId="vector-sync"
            />
        </section>
    );
};

export default VectorSyncQueue;
