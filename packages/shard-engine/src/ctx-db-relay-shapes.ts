/**
 * The `__lunora_relay_shapes` table: the durable relay-shape registry an owner
 * multicasts from.
 *
 * Durable because an owner in relay mode holds no sockets of its own, so it is
 * freely evictable between writes: with an in-memory registry the multicast would
 * silently stop for every relayed subscriber until each one reconnected.
 *
 * The rows are also the relayed-subscriber input to the op-log retention floor
 * (`OwnerRelay.minShapeCursor`), so a changelog sweep cannot delete a range the
 * next relayed diff still has to read.
 *
 * A PROXY row is dropped when its socket unsubscribes or closes (the relay
 * sends `relay_shape_unsubscribe`, see `relay.ts`), when its relay detaches, and
 * when the relay set empties. The per-socket signal is the load-bearing one:
 * `connectionId` is minted fresh per upgrade, so tying reclamation to relay
 * lifetime would leak one row per connection on a relay that stays up, each
 * pinning `__cdc_log` retention at its cursor.
 *
 * COHORT rows have no socket to key on, so they are reclaimed only on detach /
 * full drain; their count is bounded by the app's distinct relayed shapes.
 *
 * No staleness heuristic is used for either: an age cut-off or an idle cursor
 * would trade a bounded leak for a silent delete of a live subscriber's range.
 */

import { decodeWire, encodeWire } from "@lunora/wire";
import { sql as dsql } from "drizzle-orm";

import type { SqlExec } from "./ctx-db";
import { runDrizzle } from "./do-exec";
import { relayProxyKey } from "./relay";
import type { SubscriptionIdentity } from "./types";

const RELAY_SHAPES_TABLE = "__lunora_relay_shapes";

/** SQL has no `undefined`: a cohort row's relay/connection columns are genuinely NULL, and binding `undefined` is a driver error rather than a NULL. */
// eslint-disable-next-line unicorn/no-null -- the bound value for an absent column; see above
const SQL_NULL = null;

/**
 * One registered relayed shape. A COHORT row (relay-uniform: one delta is
 * correct for every subscriber) leaves `connectionId`/`relayIndex`/`identity`
 * absent — it belongs to the whole relay set. A PROXY row (identity-scoped)
 * carries all three, since its delta is computed under that one socket's
 * identity and addressed to that one connection.
 */
interface RelayShapeRow {
    args: Record<string, unknown>;
    connectionId?: string;
    cursor: number;
    identity?: SubscriptionIdentity;
    /** The registry key: the `(name, args)` routing key for a cohort row, `relayIndex:connectionId:subId` for a proxy row. */
    key: string;
    name: string;
    relayIndex?: number;
}

/**
 * Create the `__lunora_relay_shapes` table. Keyed by the registry key, so a
 * re-subscribe upserts rather than duplicating. Created alongside the CDC
 * log/epoch (gated the same way, `options.cdc`) since a relayed op-log shape
 * cannot exist without CDC enabled — and the `__lunora` prefix keeps it out of
 * the data browser, like `__lunora_relays`.
 */
const migrateRelayShapes = (sql: SqlExec): void => {
    runDrizzle(
        sql,
        dsql`CREATE TABLE IF NOT EXISTS ${dsql.identifier(RELAY_SHAPES_TABLE)} (
            key TEXT PRIMARY KEY,
            relay_idx INTEGER,
            connection_id TEXT,
            name TEXT NOT NULL,
            args TEXT NOT NULL,
            identity TEXT NOT NULL,
            cursor INTEGER NOT NULL
        )`,
    );
};

/** The stored column shape, before the JSON/wire columns are decoded back into a {@link RelayShapeRow}. */
interface StoredRelayShape {
    args: string;
    connection_id: null | string;
    cursor: bigint | number;
    identity: string;
    key: string;
    name: string;
    relay_idx: bigint | null | number;
}

/**
 * Codec for both structured columns: `args` and `identity` must go through this
 * same pair. A `bigint` in the wire-encoded `args` would make bare
 * `JSON.stringify` throw, and `identity` is the claim set RLS resolves against.
 */
const encodeColumn = (value: unknown): string => JSON.stringify(encodeWire(value));

/** The read half of {@link encodeColumn}. */
const decodeColumn = (raw: string): unknown => decodeWire(JSON.parse(raw));

/** Every registered relayed shape, for an owner rehydrating its registry after an eviction. */
const readRelayShapes = (sql: SqlExec): RelayShapeRow[] => {
    const rows = runDrizzle<StoredRelayShape>(
        sql,
        dsql`SELECT key, relay_idx, connection_id, name, args, identity, cursor FROM ${dsql.identifier(RELAY_SHAPES_TABLE)}`,
    ).toArray();

    return rows.map((row) => {
        return {
            args: decodeColumn(row.args) as Record<string, unknown>,
            connectionId: row.connection_id ?? undefined,
            cursor: Number(row.cursor),
            identity: decodeColumn(row.identity) as SubscriptionIdentity,
            key: row.key,
            name: row.name,
            relayIndex: row.relay_idx === null ? undefined : Number(row.relay_idx),
        };
    });
};

/** Upsert a shape registration. Called on the seed path, once per `(name, args)` cohort or per relayed socket subscription. */
const writeRelayShape = (sql: SqlExec, row: RelayShapeRow): void => {
    runDrizzle(
        sql,
        dsql`INSERT INTO ${dsql.identifier(RELAY_SHAPES_TABLE)} (key, relay_idx, connection_id, name, args, identity, cursor)
             VALUES (${row.key}, ${row.relayIndex ?? SQL_NULL}, ${row.connectionId ?? SQL_NULL}, ${row.name}, ${encodeColumn(row.args)}, ${encodeColumn(row.identity ?? {})}, ${row.cursor})
             ON CONFLICT(key) DO UPDATE SET
                relay_idx = excluded.relay_idx,
                connection_id = excluded.connection_id,
                name = excluded.name,
                args = excluded.args,
                identity = excluded.identity,
                cursor = excluded.cursor`,
    );
};

/**
 * Move a registration's cursor. Written on the same statement-run as the
 * in-memory advance (and its rewind), so a rehydrated registry resumes from the
 * frontier the live one held rather than replaying — or skipping — a range.
 */
const writeRelayShapeCursor = (sql: SqlExec, key: string, cursor: number): void => {
    runDrizzle(sql, dsql`UPDATE ${dsql.identifier(RELAY_SHAPES_TABLE)} SET cursor = ${cursor} WHERE key = ${key}`);
};

/**
 * Drop the proxy rows one relay socket owns — `subId` scopes it to a single
 * subscription, and omitting it covers every shape the connection held (its
 * socket closed). The per-socket reclamation the table lacked: a relay that
 * stays up across many short-lived sockets otherwise accumulates one permanent
 * row per connection, each one pinning the op-log retention floor.
 */
const deleteRelayShapesForConnection = (sql: SqlExec, relayIndex: number, connectionId: string, subId?: string): void => {
    const scope = subId === undefined ? dsql`` : dsql` AND key = ${relayProxyKey(relayIndex, connectionId, subId)}`;

    runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(RELAY_SHAPES_TABLE)} WHERE relay_idx = ${relayIndex} AND connection_id = ${connectionId}${scope}`);
};

/** Drop every proxy row belonging to one relay (on `relay_detach` — its last socket closed, so its per-socket proxies are dead). Cohort rows have no `relay_idx` and are untouched. */
const deleteRelayShapesForRelay = (sql: SqlExec, relayIndex: number): void => {
    runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(RELAY_SHAPES_TABLE)} WHERE relay_idx = ${relayIndex}`);
};

/** Drop one registration by its key. */
const deleteRelayShape = (sql: SqlExec, key: string): void => {
    runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(RELAY_SHAPES_TABLE)} WHERE key = ${key}`);
};

/** Drop every registration (on full drain — the relay set is empty, so no relayed subscriber exists to strand). */
const deleteAllRelayShapes = (sql: SqlExec): void => {
    runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(RELAY_SHAPES_TABLE)}`);
};

export type { RelayShapeRow };
export {
    deleteAllRelayShapes,
    deleteRelayShape,
    deleteRelayShapesForConnection,
    deleteRelayShapesForRelay,
    migrateRelayShapes,
    readRelayShapes,
    writeRelayShape,
    writeRelayShapeCursor,
};
