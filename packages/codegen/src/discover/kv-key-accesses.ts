import type { Project } from "ts-morph";

import type { FunctionIR, KvKeyAccessIR } from "../ir";
import { discoverArgumentDerivedAccesses } from "./argument-derived-accesses";
import { withCallerVisibility } from "./attribution";

/**
 * The `ctx.kv` methods whose first argument is a per-entry namespace key (or, for
 * `getMany`, the list of them). `list` is deliberately excluded — it takes an options object (a `prefix`), not a
 * single key, so it is not an entry-level IDOR sink. Confirmed against the `Kv`
 * facade in `@lunora/bindings/kv`.
 */
const KV_KEY_METHODS = new Set(["delete", "get", "getMany", "getRaw", "getWithMetadata", "put"]);

/**
 * Discover `ctx.kv.<method>(key, …)` calls in `lunora/` whose key is derived from
 * the handler's `args` with no server-side scoping — the `kv_unscoped_user_key_idor`
 * lint input. Workers KV is a single flat namespace, so a key taken straight from
 * request input lets any caller read, overwrite, or delete another user's entry
 * (IDOR). A fixed literal key, or one prefixed with a server-trusted identity
 * (`` `${ctx.auth.userId}:…` ``, not a caller-independent `ctx.env` value), is not
 * recorded; only an arg-derived, unscoped key (directly, or through one local
 * `const` hop) reaches here. `list` is excluded (it takes a prefix, not a key).
 *
 * `functions` (optional; defaults to `[]`, matching `discoverStorageKeyAccesses`
 * and `discoverOwnerFieldWrites`) attaches each access's enclosing procedure's
 * `visibility` — `internal` procedures have no untrusted caller by construction,
 * so the lint drops them to INFO instead of the build-failing ERROR rather than
 * dropping them entirely: a PUBLIC procedure that forwards raw `args` into one
 * is still the real vector.
 */
const discoverKvKeyAccesses = (project: Project, lunoraDirectory: string, functions: ReadonlyArray<FunctionIR> = []): KvKeyAccessIR[] => {
    const accesses = discoverArgumentDerivedAccesses(project, lunoraDirectory, {
        argIndex: 0,
        scope: "identity",
        matchReceiver: (receiver) => receiver === "ctx.kv" || receiver.startsWith("ctx.kv."),
        listMethods: new Set(["getMany"]),
        methods: KV_KEY_METHODS,
    });

    return withCallerVisibility(accesses, functions);
};

export default discoverKvKeyAccesses;
