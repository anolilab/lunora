import { createContext, use } from "react";

import { loadJsonArray, removeJson, saveJson } from "./browser-storage";

/**
 * Recently-used shard keys, persisted in `sessionStorage` so every shard-scoped
 * panel can offer them as autocomplete. Cloudflare Durable Objects aren't
 * externally enumerable, so the studio can't discover shards server-side;
 * this remembers the ones the operator actually visited instead. The guarded
 * load/persist path is shared via {@link ./browser-storage} so a missing/throwing
 * storage (SSR, privacy mode) degrades to "no history" in one place.
 */
const STORAGE_PREFIX = "lunora-studio-recent-shards:";

/**
 * Whose shard keys a panel reads and records: the connection's id, which holds no token. Empty for a
 * panel mounted outside `StudioApp`, or over a client the host supplied.
 */
const ShardScopeContext = createContext("");

const useShardScope = (): string => use(ShardScopeContext);

/** Cap the list so it stays a short, useful menu rather than an unbounded log. */
const MAX_RECENTS = 10;

/** Recent shard keys in `scope`, most-recently-used first. Empty when storage is unavailable. */
const loadRecentShards = (scope: string): string[] =>
    loadJsonArray<unknown>(STORAGE_PREFIX + scope, "session").filter((entry): entry is string => typeof entry === "string");

/** Forget the recent shards of one connection, along with the connection itself. */
const forgetRecentShards = (scope: string): void => {
    removeJson(STORAGE_PREFIX + scope, "session");
};

/**
 * Record `shardKey` as recently used in `scope` (moved to the front, de-duplicated, capped).
 * Empty/whitespace keys (the root shard) are ignored — there's nothing to recall.
 * Returns the updated list so a caller can update state without re-reading.
 */
const recordShard = (scope: string, shardKey: string): string[] => {
    const trimmed = shardKey.trim();

    if (trimmed === "") {
        return loadRecentShards(scope);
    }

    const next = [trimmed, ...loadRecentShards(scope).filter((entry) => entry !== trimmed)].slice(0, MAX_RECENTS);

    saveJson(STORAGE_PREFIX + scope, next, "session");

    return next;
};

export { forgetRecentShards, loadRecentShards, recordShard, ShardScopeContext, useShardScope };
