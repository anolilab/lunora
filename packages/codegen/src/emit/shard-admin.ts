/**
 * The emitted ShardDO's admin/maintenance write methods (data migrations, studio
 * row writes, export/import, rank/relation pages, CDC apply) and the bare writer
 * they all go through. Static — split out of `emitShard`.
 */

import { TRIGGER_SCHEDULER_SOURCE } from "./shard-bindings";

/**
 * The single generated builder for the bare admin/maintenance ctx-db writer —
 * no RLS, no read hooks, just broadcast + CDC over this instance's SQLite.
 *
 * Emitted ONCE per shard class and called by all seven admin entry points
 * (migrations, shard writes, imports, exports, ranks). Inlining it at each
 * call site put seven copies of this block — and seven copies of its comments
 * — into every user's `_generated/shard.ts`, which was ~15% of the file.
 */
const adminWriterMethod = (hasVectorIndexes: boolean, hasGlobalTables: boolean): string => `        /**
         * The bare writer every admin/maintenance entry point writes through.
         *
         * Admin and maintenance writes go through the SAME reactive-cache hooks as a
         * user mutation. Without this, a studio row edit, a TTL sweep, an admin
         * import, a CDC apply or a data-migration backfill writes without
         * invalidating, and the next query answers from the pre-write snapshot.
         *
         * \`headroom\` meters the transaction. An admin \`/rpc\` caller passes nothing
         * and falls back to \`this.transactionHeadroom()\`, which for an admin RPC is
         * \`undefined\` — \`handleAdminRpc\` answers before \`beginDispatch\`, so no
         * per-dispatch meter is in flight and a bulk loop is bounded by its per-call
         * row cap alone. The TTL sweep (an alarm work item, no dispatch) passes its
         * own by-value tracker explicitly instead.
         *
         * \`auth\` stamps \`serverDefault\` columns: a remote-dev write set replays as
         * the dev caller, so a \`createdBy\` default names that user. \`replay\` is set only by the
         * replica / \`--remote-data\` follower: the rows it copies already hold what the
         * source's triggers wrote, so its writer skips them.${
             hasVectorIndexes
                 ? `
         *
         * Vector-indexed rows keep their Vectorize entries in sync the way a
         * mutation's writes do, held until the write commits: without it a Studio row
         * edit or a replayed remote-dev write left the index behind its rows. A
         * changelog replay and a bulk import pass \`vectorSync: false\`: the replay's
         * owner already synced the index, and an import is indexed by \`backfillVectors\`.`
                 : ""
         }
         */
        protected override adminWriter(headroom?: TransactionHeadroomTracker, auth?: { readonly identity: Record<string, unknown> | null; readonly userId: null | string }, options?: { ${hasGlobalTables ? "globalTables?: boolean; " : ""}replay?: boolean; vectorSync?: false }): DatabaseWriterLike {
            const env = (this.env ?? {}) as Record<string, unknown>;
            const scheduler = ${TRIGGER_SCHEDULER_SOURCE};${
                hasVectorIndexes ? "\n            const vectorSync = options?.vectorSync === false ? undefined : this.vectorSync(env);" : ""
            }

            return createShardCtxDb({
                ...this.ctxDbTuning(),
                broadcast: (delta) => {
                    this.recordChangedTable(delta.table, delta.indexKeys);
                },
                ...(auth === undefined ? {} : { auth }),
                cdc: config.cdc ?? false,
                ...(headroom === undefined ? {} : { headroom }),${
                    hasGlobalTables ? "\n                ...(options?.globalTables === true ? { globalDb: this.migrationGlobalDatabases() } : {})," : ""
                }
                // Live predicate, same as the user-facing ctx — see \`databaseOptions\`.
                inTransaction: () => this.isInTransaction(),${hasVectorIndexes ? "\n                ...this.vectorSyncWriter(vectorSync)," : ""}
                scheduler,
                schema: schema as unknown as SchemaLike,
                skipTriggers: options?.replay === true,
                sql: this.sql as SqlExec,
            });
        }`;

/** Call the generated {@link adminWriterMethod}; only `runShardWrite` needs a meter. */
const adminWriterPrelude = (headroomExpression = ""): string => `            const writer = this.adminWriter(${headroomExpression});`;

/**
 * The writer for the two methods a follower replays through; `args.replay` is never read off the wire. Both
 * opt out of vector sync: see {@link adminWriteMethods}.
 */
const replayWriterPrelude = (hasVectorIndexes: boolean): string =>
    `            const writer = this.adminWriter(undefined, undefined, { replay: args.replay === true${hasVectorIndexes ? ", vectorSync: false" : ""} });`;

/**
 * Rows a data migration on a `.global()` table rewrites per call: a page read, then a re-read, the write's own
 * snapshot, the update and its companion writes per row, which has to stay under the 1000 subrequests a Worker
 * invocation is given, and well under the coordinator's per-shard timeout.
 */
const GLOBAL_MIGRATION_ROWS = 150;

/** The thunk expressions a `.global()` data migration builds its writers from. */
interface MigrationGlobalDatabases {
    /** The default database's thunk, `config.d1` or `config.hyperdriveGlobal`. */
    defaultThunk: string;
    /** Named D1 databases and their thunks. */
    named: ReadonlyArray<{ key: string; thunk: string }>;
}

/**
 * The `.global()` writers a data migration rewrites rows through. The admin writer has none otherwise: every other
 * admin path is about the rows of one shard. A migration on a `.global()` table reaches only the default shard (the
 * registry lists shards for `.shardBy()` tables), so it runs once.
 */
const migrationGlobalDatabasesMethod = ({ defaultThunk, named }: MigrationGlobalDatabases): string => `
        private migrationGlobalDatabases(): ReturnType<typeof createGlobalDatabaseRouter> {
            const env = (this.env ?? {}) as Record<string, unknown>;
            const writeSession = {};
            const onWrite = (table: string, settledLate?: boolean) => { if (settledLate === true) { this.recordLateGlobalWrite(table); } else { this.recordGlobalWrite(table, undefined, writeSession); } };
            // A rewrite must start from the row as stored, so every read goes to the primary.
            const globalRequest = {
                ...this.globalCdcOptions(config.cdc ?? false),
                bookmark: "first-primary",
                onWrite,
                shardKey: this.currentShardKey(),
            };${
                named.length === 0
                    ? ""
                    : `
            const namedGlobalRequest = { bookmark: "first-primary", cdc: false, onWrite, shardKey: this.currentShardKey() };`
            }

            return createGlobalDatabaseRouter(schema as unknown as SchemaLike, {
                default: this.handlerGlobalDb(${defaultThunk}?.(env, globalRequest) ?? globalDbStub),${named
                    .map(({ key, thunk }) => `\n                ${key}: this.handlerGlobalDb(${thunk}?.(env, namedGlobalRequest) ?? globalDbStub),`)
                    .join("")}
            });
        }
`;

/**
 * The admin write methods. With a vector index, `adminWriter` keeps Vectorize in sync, and two
 * callers opt out: `runShardApplyCdc` replays another shard's changelog (a region replica, a
 * `lunora dev --remote-data` mirror), whose owner already synced the index, and `runShardImport`
 * would embed every imported row inline, which `backfillVectors` does a bounded page at a time.
 */
const adminWriteMethods = (
    hasVectorIndexes: boolean,
    globalDatabases?: MigrationGlobalDatabases,
): string => `${adminWriterMethod(hasVectorIndexes, globalDatabases !== undefined)}
${globalDatabases === undefined ? "" : migrationGlobalDatabasesMethod(globalDatabases)}
        protected override async runShardDataMigration(args: RunShardMigrationArgs): Promise<MigrationRunResult> {
            this.ensureMigrated();

            // Falls back to the framework's reserved re-projection backfill
            // (\`__lunora_reproject__<table>\`), which rewrites rows whose
            // v.bigint()/v.bytes() columns are still stored in the pre-projection
            // tagged form. Built here rather than at module scope because it
            // needs this shard's \`sql\` handle to tell a legacy row from a
            // current one.
            const migration = (Object.hasOwn(LUNORA_MIGRATIONS, args.id) ? LUNORA_MIGRATIONS[args.id] : undefined) ?? buildReprojectionMigration(args.id, schema as unknown as SchemaLike, this.sql as SqlExec);

            if (!migration) {
                throw new LunoraError("MIGRATION_NOT_FOUND", \`data migration "\${args.id}" is not registered\`, { status: 404 });
            }

${
    globalDatabases === undefined
        ? adminWriterPrelude()
        : `            const isGlobal = (schema as unknown as SchemaLike).tables[migration.table]?.shardMode?.kind === "global";

            // Its rows are the same from every shard and its run-state is this shard's own, so only the fan-out, which
            // sends it to one shard, may start it: from a second shard it would rewrite every row again.
            if (isGlobal && args.table !== migration.table) {
                throw new LunoraError("BAD_REQUEST", \`data migration "\${args.id}" is on the .global() table "\${migration.table}", so it runs once and not per shard: use \\\`lunora migrate \${args.direction ?? "up"} \${args.id}\\\`\`);
            }

            const writer = this.adminWriter(undefined, undefined, { globalTables: isGlobal });`
}

            try {
                return await runDataMigration({
                    ...(args.batchSize === undefined ? {} : { batchSize: args.batchSize }),
                    ...(args.direction === undefined ? {} : { direction: args.direction }),
                    ...(args.dryRun === undefined ? {} : { dryRun: args.dryRun }),${globalDatabases === undefined ? "" : `\n                    // Every row is several D1 calls, and one invocation may make only so many. The caller asks again until it is done.\n                    ...(isGlobal ? { maxRows: ${String(GLOBAL_MIGRATION_ROWS)} } : {}),`}
                    ...(args.maxBatches === undefined ? {} : { maxBatches: args.maxBatches }),
                    migration: migration as unknown as DataMigrationLike,
                    // Flush after each batch so live migrationStatus subscribers see
                    // progress mid-run (the base method records the reserved state
                    // table the raw-SQL progress write is invisible to the tracker).
                    onBatch: () => this.flushMigrationProgress(),
                    sql: this.sql as SqlExec,
                    writer,
                });
            } finally {
                // The de-dup that unblocks a deferred UNIQUE index runs through here;
                // let the next call rebuild it now instead of after the retry interval.
                this.migrationRetryAt = 0;
            }
        }

        protected override async runShardWrite(args: RunShardWriteArgs, headroom?: TransactionHeadroomTracker): Promise<RunShardWriteResult> {
            const definition = Object.hasOwn(schema.tables, args.table) ? (schema as unknown as SchemaLike).tables[args.table] : undefined;

            if (!definition) {
                throw new LunoraError("UNKNOWN_TABLE", \`unknown table: \${args.table}\`, { status: 404 });
            }

            // \`.global()\` tables live in D1, not this DO's SQLite — editing them
            // here would corrupt nothing but would fail confusingly, so reject up
            // front with a clear code the studio can surface.
            if (definition.shardMode?.kind === "global") {
                throw new LunoraError("GLOBAL_TABLE_NOT_EDITABLE", \`table "\${args.table}" is global; edit it through D1, not the shard\`, { status: 400 });
            }

            this.ensureMigrated();

${adminWriterPrelude("headroom ?? this.transactionHeadroom()")}

            if (args.op === "insert") {
                const id = await writer.insert(args.table, args.doc ?? {});

                return { id, op: "insert" };
            }

            // Every by-id op PINS \`args.table\`. Unpinned, \`locateRowById\` probes
            // every non-global table for the id, so a request naming table A with an
            // id belonging to table B locates and mutates B's row — the by-id IDOR
            // the per-table \`ctx.db.<table>\` facade pins against. Pinning also stops
            // an absent row falling through to the \`.global()\` D1 twin, though that
            // branch is already unreachable here: \`adminWriter\` is built without a
            // \`globalDb\`, so a miss throws \`NOT_FOUND\` either way.
            // \`hard\` is set only by the BULK delete arm, which needs the row gone
            // from the physical table for its next batch's scan to make progress.
            // A single-row \`writeRow\` delete never carries it, so it keeps the
            // table's declared \`.softDelete()\` behaviour.
            if (args.op === "delete") {
                await writer.delete(args.table, args.id ?? "", { hard: args.hard === true });

                return { id: args.id ?? null, op: "delete" };
            }

            if (args.op === "replace") {
                await writer.replace(args.table, args.id ?? "", args.doc ?? {});

                return { id: args.id ?? null, op: "replace" };
            }

            await writer.patch(args.table, args.id ?? "", args.doc ?? {});

            return { id: args.id ?? null, op: "patch" };
        }

        // The base \`ShardDO\` cannot build a schema-aware writer, so its
        // \`runShardExport\`/\`runShardImport\` return \`[]\` and \`{inserted:{}}\`.
        // Those are success-shaped: an empty export is what a correct export of
        // an empty shard looks like, so a backup of a populated sharded schema
        // reported success and wrote nothing, and an import reported success and
        // dropped every row. Overriding both here is what makes the two admin
        // RPCs real for a \`.shardBy()\` table.
        //
        // NOTE: the admin export RPC is not paginated — \`parseExportShardArgs\`
        // takes \`tables\`/\`batchSize\` but no cursor, and the coordinator issues
        // one call per shard — so the rows are collected into a single response.
        // \`batchSize\` bounds the SQLite scan page, not the reply. A shard holding
        // more rows than fit in the DO's memory budget will therefore fail the
        // export rather than stream it. That is a loud failure where the bug this
        // replaces was a silent empty one, but a cursor on the RPC is what makes
        // this a complete backup path for large shards.
        protected override async runShardExport(args: RunShardExportArgs): Promise<ExportRow[]> {
            this.ensureMigrated();

${adminWriterPrelude()}

            const rows: ExportRow[] = [];

            // \`exportShardRows\` walks in keyset batches so a large table does not
            // materialize at once inside the generator; the admin RPC's response
            // is a single array, so it is collected here rather than streamed.
            for await (const row of exportShardRows(writer, schema as unknown as SchemaLike, args)) {
                rows.push(row);
            }

            return rows;
        }

        protected override async runShardImport(args: RunShardImportArgs): Promise<ImportShardResult> {
            // A dry run checks row shapes and never writes. Migrating first would write the schema ledger and create tables on a cold shard.
            if (args.dryRun !== true) {
                this.ensureMigrated();
            }

${replayWriterPrelude(hasVectorIndexes)}

            // \`importShardRows\` inserts with \`allowExplicitId\`, so a source
            // database's \`_id\`s carry across verbatim and every foreign key
            // referencing them stays valid without a second remapping pass. A
            // staged replace's commit (\`replaceTables\` / \`keepIds\`) arrives inside
            // the base class's transaction.
            return importShardRows(writer, schema as unknown as SchemaLike, args);
        }

        protected override async runShardRankBefore(args: RunShardRankBeforeArgs): Promise<{ before: number; total: number }> {
            this.ensureMigrated();

${adminWriterPrelude()}

            // \`rankBefore\` is optional on \`DatabaseWriterLike\` (the D1 twin omits it),
            // but the shard writer from \`createShardCtxDb\` always defines it.
            if (!writer.rankBefore) {
                throw new LunoraError("NOT_IMPLEMENTED", "rankBefore is unavailable on the shard writer", { status: 500 });
            }

            return writer.rankBefore(args.table, args.index, {
                partitionKey: args.partitionKey,
                rowId: args.rowId,
                sortValues: args.sortValues,
            });
        }

        protected override async runShardFindRelated(args: RunShardFindRelatedArgs): Promise<RelatedPage> {
            this.ensureMigrated();

${adminWriterPrelude()}

            // \`related\` is optional on \`DatabaseWriterLike\` (the D1 twin omits it),
            // but the shard writer from \`createShardCtxDb\` always defines it — it
            // derives the edge set from this app's schema.
            if (!writer.related) {
                throw new LunoraError("NOT_IMPLEMENTED", "findRelated is unavailable on the shard writer", { status: 500 });
            }

            return writer.related(
                { id: args.id, table: args.table },
                args,
            );
        }

        protected override async runShardRankPage(args: RunShardRankPageArgs): Promise<ShardRankPageResult> {
            this.ensureMigrated();

${adminWriterPrelude()}

            // \`rankPageRows\` is optional on \`DatabaseWriterLike\` (the D1 twin omits it),
            // but the shard writer from \`createShardCtxDb\` always defines it. The sort
            // directions live in the schema's rankIndex, so the shard reads them itself;
            // \`args.directions\` is only the coordinator's comparator hint and isn't forwarded.
            if (!writer.rankPageRows) {
                throw new LunoraError("NOT_IMPLEMENTED", "rankPage is unavailable on the shard writer", { status: 500 });
            }

            return writer.rankPageRows(args.table, args.index, {
                ...(args.after === undefined ? {} : { after: args.after }),
                ...(args.cursor === undefined ? {} : { cursor: args.cursor }),
                ...(args.partitionKey === undefined ? {} : { partitionKey: args.partitionKey }),
                ...(args.take === undefined ? {} : { take: args.take }),
            });
        }

        protected override async runShardApplyCdc(args: RunShardApplyCdcArgs): Promise<{ applied: number }> {
            this.ensureMigrated();

${replayWriterPrelude(hasVectorIndexes)}

            await applyCdcChanges(writer, args.changes, schema as unknown as SchemaLike);

            return { applied: args.changes.length };
        }`;

export default adminWriteMethods;
