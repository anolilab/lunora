/**
 * \@lunora/replica — Event sourcing runtime + local SQLite mirror for Lunora
 *
 * ## Modules
 *
 * - **EventEmitter** — type-safe event emitter with typed + wildcard listeners.
 * - **EventSource** — event-sourcing runtime that derives state from an
 * append-only log via a reducer.
 * - **SubscriptionManager** — manages state and event-type subscriptions.
 * - **SnapshotStore** — interface + in-memory store for persisting
 * event-sourced state snapshots.
 * - **LocalMirror** — local SQLite mirror that applies typed table diffs.
 * - **EventLog** — append-only log for events and catch-up replication.
 */

export { createBetterSqlite3Adapter, createBetterSqlite3Engine } from "./adapters/better-sqlite3";
export { createSqliteWasmAdapter, createSqliteWasmEngine } from "./adapters/sqlite-wasm";
export { createSqlJsAdapter, createSqlJsEngine } from "./adapters/sqljs";
export type { SqliteAdapter } from "./adapters/types";
export { applyDiff, applyDiffs, applyDiffToSnapshot } from "./apply-diff";
export type { EventFactory, EventNamespace, EventsDefinition } from "./define-events";
export { defineEvents } from "./define-events";
export type { Materializer, MaterializerDef, MaterializerReducer, MaterializerRuntimeOptions } from "./define-materializer";
export { defineMaterializer, MaterializerRuntime } from "./define-materializer";
export { applyDiffsToDb, applyDiffToDb } from "./diff-applier";
export { EventEmitter } from "./event-emitter";
export type { AppendOptions, EventLogEntry, EventLogOptions, EventLogSnapshot } from "./event-log";
export { EventLog } from "./event-log";
export { EventLogDO } from "./event-log-do";
export type { AppendEventInput, EventLogDOClientOptions } from "./event-log-do-client";
export { EventLogDOClient } from "./event-log-do-client";
export type { EventSourceEvents } from "./event-source";
export type { EventReducer } from "./event-source";
export type { EventSourceOptions, UnknownEventHandling } from "./event-source";
export { EventSource, UNHANDLED } from "./event-source";
export type { EventsContextOutput, EventsFacade } from "./events-context";
export { eventsContext } from "./events-context";
export type { LocalMirrorOptions, MirrorTableDef } from "./local-mirror";
export { LocalMirror } from "./local-mirror";
export type { ClientSeq, GlobalSeq, InputEvent, Seq } from "./seq";
export { isClientSeq, isGlobalSeq, isInputEvent } from "./seq";
export type { SnapshotStore } from "./snapshot-store";
export { InMemorySnapshotStore } from "./snapshot-store";
export type { MirrorFrameSink, SubscriptionClient } from "./subscribe-mirror";
export { createMirrorFrameSink, subscribeToMirror } from "./subscribe-mirror";
export type { EventCallback, StateChangeCallback } from "./subscription";
export { SubscriptionManager } from "./subscription";
export type { EventsSyncOptions } from "./sync-events";
export { EventsSync } from "./sync-events";
export type { RowChange, TableDiff } from "./table-diff";
export { classifyChanges, createTableDiff, diffSize, isDiffEmpty, mergeDiffs } from "./table-diff";
