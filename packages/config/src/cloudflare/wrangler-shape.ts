/** The slice of `wrangler.jsonc` the binding reconciler reads and rewrites, and the step each reconcile returns. */

import type { Manifest } from "./lunora-manifest";
import type { WranglerObservability } from "./wrangler-config";

interface DurableObjectBinding {
    class_name?: string;
    name?: string;
}

/**
 * One `migrations[]` record as READ BACK from a hand-edited `wrangler.jsonc` —
 * so every list may hold a `null` (a trailing comma in a JSONC array parses to
 * one). The nullability is in the type on purpose: it was absent, the replay
 * below trusted it, and a stray `null` threw a raw `TypeError` out of a step
 * that runs on every dev-server start.
 */
interface MigrationEntry {
    deleted_classes?: ReadonlyArray<string | null | undefined>;
    new_classes?: ReadonlyArray<string | null | undefined>;
    new_sqlite_classes?: ReadonlyArray<string | null | undefined>;
    renamed_classes?: ReadonlyArray<{ from?: string; to?: string } | null | undefined>;
    tag?: string;
}

interface ContainerEntry {
    class_name?: string;
    constraints?: unknown;
    images?: Record<string, unknown>;
    scheduling_policy?: string;
}

interface WorkflowEntry {
    binding?: string;
    class_name?: string;
    default_retention?: unknown;
    limits?: unknown;
    name?: string;
    schedules?: unknown;
    script_name?: string;
}

interface QueueProducerEntry {
    binding?: string;
    queue?: string;
}

interface QueueConsumerEntry {
    dead_letter_queue?: string;
    max_batch_size?: number;
    max_batch_timeout?: number;
    max_concurrency?: number;
    max_retries?: number;
    queue?: string;
    retry_delay?: number;
    type?: string;
}

/** A hand-edited JSONC array may hold a `null` (a trailing comma parses to one). */
interface QueuesShape {
    consumers?: ReadonlyArray<QueueConsumerEntry>;
    producers?: ReadonlyArray<QueueProducerEntry | null>;
}

/** A wrangler `exports.<Class>` entry — only `type: "workflow"` ones are Lunora's to write. */
interface ExportEntry {
    default_retention?: unknown;
    limits?: unknown;
    name?: string;
    schedules?: unknown;
    type?: string;
}

interface WranglerShape {
    ai?: { binding?: string };
    // Self-describing: { binding, namespace } — the `default` namespace exists on every account
    // and wrangler creates a missing one on deploy, so there is nothing to mint (see reconcileSelfDescribingArray).
    ai_search_namespaces?: ReadonlyArray<{ binding?: string; namespace?: string }>;
    // Self-describing: the Analytics SQL binding is a parameterless { binding } — auto-writeable like `ai`.
    analytics?: { binding?: string };
    // Self-describing: { binding, dataset } with no remote id — auto-writeable (see reconcileSelfDescribingArray).
    analytics_engine_datasets?: ReadonlyArray<{ binding?: string; dataset?: string }>;
    // Hint-only: the namespace's jurisdiction is fixed at creation — warned, never written.
    artifacts?: ReadonlyArray<{ binding?: string; namespace?: string }>;
    // Only `run_worker_first` is written: when absent, or rewritten while Lunora owns it (see reconcileAssetRouting).
    assets?: unknown;
    // Self-describing: a parameterless { binding } — auto-writeable like `ai` (see reconcileBrowser).
    browser?: { binding?: string };
    containers?: ReadonlyArray<ContainerEntry>;
    d1_databases?: ReadonlyArray<{ binding?: string }>;
    durable_objects?: { bindings?: ReadonlyArray<DurableObjectBinding> };
    // Presence-only: read here just to tell whether a requested `--env <name>`
    // is declared at all, for the advisory warning below. Never written into.
    env?: Record<string, unknown>;
    exports?: Record<string, ExportEntry | null | undefined>;
    // Hint-only: the `app_id` is a remote Flagship app Lunora can't mint — warned, never written.
    flagship?: ReadonlyArray<{ app_id?: string; binding?: string }>;
    // Hint-only: the `id` is a remote Hyperdrive resource Lunora can't mint — warned, never written.
    hyperdrive?: ReadonlyArray<{ binding?: string; id?: string }>;
    // Self-describing: a parameterless { binding } — auto-writeable like `ai` (see reconcileImages).
    images?: { binding?: string };
    // Hint-only: the namespace `id` is a remote KV resource Lunora can't mint — warned, never written.
    kv_namespaces?: ReadonlyArray<{ binding?: string; id?: string }>;
    migrations?: ReadonlyArray<MigrationEntry | null | undefined>;
    name?: string;
    observability?: WranglerObservability;
    // Hint-only: the `pipeline` name is a remote resource Lunora can't mint — warned, never written.
    pipelines?: ReadonlyArray<{ binding?: string; pipeline?: string; stream?: string }>;
    // Cloudflare Queues — producers + consumers, both reconciled from `lunora/queues.ts`.
    queues?: QueuesShape;
    r2_buckets?: ReadonlyArray<{ binding?: string }>;
    // Read-only: checked against the secrets detected packages need (see collectWarnings).
    secrets?: { required?: unknown } | null;
    upload_source_maps?: boolean;
    // Self-describing: `[{ binding }]` with nothing remote to mint (see reconcileWorkerLoaders).
    worker_loaders?: ReadonlyArray<{ binding?: string }>;
    workflows?: ReadonlyArray<WorkflowEntry>;
}

/** Ownership a reconcile step records in `package.json`'s `lunora` object, written only once the config it describes is on disk. */
interface OwnershipRecord {
    /** What goes wrong until the record is written, for the warning when writing it fails. */
    consequence: string;
    /** The key under `lunora`. */
    key: string;
    label: string;
    /** `devConfigWritten` is false when the dev sidecar's config failed to write, so nothing may claim what it would have held. */
    write: (manifest: Manifest, options: { devConfigWritten: boolean }) => void;
}

interface ReconcileStep {
    added: string[];
    /** What the step now owns, recorded after the config is written. */
    record?: OwnershipRecord;
    text: string;
    /** Existing entries rewritten in place; see `ReconcileBindingsResult.updated` (`reconcile-bindings.ts`). */
    updated?: string[];
    /** Non-fatal notes about this step, folded into `ReconcileBindingsResult.warnings`. */
    warnings?: string[];
}

export type { MigrationEntry, OwnershipRecord, QueueConsumerEntry, QueuesShape, ReconcileStep, WranglerShape };
