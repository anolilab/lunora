/**
 * The structural schema-snapshot format and its diff, shared by `@lunora/codegen`
 * (which builds snapshots from the parsed schema IR and gates deploys on the
 * diff) and `@lunora/studio` (which renders the same diff as a visual migration
 * history).
 *
 * Having ONE diff is the point: the Studio's schema-history view and the
 * pre-deploy drift gate must classify a change identically, or the UI will say a
 * change is safe while `lunora deploy` refuses it. `@lunora/codegen` is a
 * build-time package the browser bundle cannot import, and neither package sits
 * below the other, so — like `shared/quote-identifier.ts` — this lives outside
 * both and is bundler-inlined into each. Keep it genuinely zero-dependency
 * (relative/built-in imports only) or inlining breaks. Consumers must drop
 * `outDir`/`rootDir` from their `tsconfig.json` (a set `rootDir` raises TS6059
 * for this out-of-package file under `tsc --noEmit`).
 *
 * What stays in `@lunora/codegen`: building a snapshot from `SchemaIR`, the
 * `SchemaSnapshotParseError` class (it extends `LunoraError`), and the deploy
 * gate's policy (`evaluateSchemaDrift`). What lives here: the format, the diff,
 * the severity classification, and the content hash.
 */

import { contentDigest } from "./content-digest";
import { applyDeclaredRenames, SHARD_BY_PREFIX } from "./schema-snapshot-renames";

/** Current snapshot format version. Bumped if the structural shape below changes. */
const SCHEMA_SNAPSHOT_VERSION = 1 as const;

/**
 * A single field's structural shape.
 *
 * `kind` + `optional` were once the whole record, which made every change INSIDE
 * a validator invisible to the diff, to the serialized baseline, and to the
 * content hash — `v.id("users")` → `v.id("orgs")`, `v.array(v.string())` →
 * `v.array(v.bigint())` (which changes the storage projection), a swapped union
 * member, an added `.unique()`. Zero drift, byte-identical snapshot, same hash,
 * so `recordSchemaVersion` did not even append a ledger row.
 *
 * Everything past `optional` is therefore recorded too. All of it is declared
 * OPTIONAL so a baseline written before the deepening still parses (no
 * {@link SCHEMA_SNAPSHOT_VERSION} bump, which `parseSnapshotJson` would turn into
 * a hard reject with no upgrade path) — see {@link recordsFieldDetail} for how the
 * differ tells "this baseline predates the detail" from "this field has none".
 */
interface FieldSnapshot {
    /** `v.object({…})` member shapes, key-sorted. */
    fields?: Record<string, FieldSnapshot>;
    /** `v.record(key, …)` key shape. */
    key?: FieldSnapshot;
    /** The validator kind (`string`, `number`, `id`, `object`, …) after unwrapping `v.optional`. */
    kind: string;
    /** `v.literal(value)` — the literal as source text. */
    literal?: string;
    /** `v.union(…)` members, in canonical (not declaration) order — a union is a set. */
    members?: ReadonlyArray<FieldSnapshot>;
    /** `.nullable()` — the column accepts SQL NULL. Always written by a current snapshot. */
    nullable?: boolean;
    /** `v.array(inner)` element / `v.record(…, value)` value shape. */
    of?: FieldSnapshot;
    /**
     * `v.from(schema)` — the wrapped schema's inferred OUTPUT type as TS source, the
     * type the column is stored and read as. Absent when it could not be resolved,
     * and on baselines written before it was recorded; see {@link comparableFromOutput}.
     */
    output?: string;
    /** True when declared `v.optional(...)` — accepts `undefined` / absent on insert. */
    optional: boolean;
    /** `v.id("table")` — the referenced table. */
    ref?: string;
    /**
     * `.renamedFrom("old")` — the column was stored under this name before. A declaration the differ reads to
     * report a rename instead of a removal plus an addition; never part of the field's shape.
     */
    renamedFrom?: string;
    /**
     * A `.check()`/`.max()`/`.email()`/… predicate is declared on the column. Only
     * its PRESENCE is knowable — the IR cannot represent the closure — so
     * `.max(200)` → `.max(500)` stays invisible; adding the first refinement to a
     * populated column does not.
     */
    refined?: boolean;
    /** `.unique()`. Always written by a current snapshot — see {@link recordsFieldDetail}. */
    unique?: boolean;
}

/** A single secondary index's structural shape. */
interface IndexSnapshot {
    fields: ReadonlyArray<string>;
    unique: boolean;
}

/** A single relation's structural shape: a foreign-key relation, or a many-to-many one through a join table. */
type RelationSnapshot =
    | { field: string; kind: "many" | "one"; table: string; through?: never }
    | { field?: never; kind: "many"; table: string; through: { from: string; table: string; to: string } };

/** A table's declarative `.ttl(field, { after })` auto-expiry policy. */
interface TtlSnapshot {
    /** Millisecond offset added to `field` to derive the expiry; absent ⇒ `field` IS the absolute expiry (an offset of zero). */
    after?: number;
    /** The epoch-millisecond expiry column the DO alarm sweep reads. */
    field: string;
}

/** Structural snapshot of one table. */
interface TableSnapshot {
    /**
     * `.commitOrdered()` — every row carries a `_commitSeq`. Always written by a
     * current snapshot, so its absence dates the baseline rather than describing
     * the table; see {@link recordsTableModifiers}.
     */
    commitOrdered?: boolean;

    /**
     * Field name → {@link FieldSnapshot}, keys sorted by UTF-16 code unit (see
     * `sortKeys` below). Declaration order was tried and abandoned: the snapshot
     * is HASHED, so moving a field up a line reported drift and consumed a
     * version slot for an edit that changed nothing.
     */
    fields: Record<string, FieldSnapshot>;
    /** Index name → {@link IndexSnapshot}. */
    indexes: Record<string, IndexSnapshot>;

    /**
     * `.memory()` — the table is emptied on every Durable Object cold start.
     * Always written by a current snapshot; see {@link recordsTableModifiers}.
     */
    memory?: boolean;
    /**
     * `true` on a table a package extension contributes, from a format that
     * records its columns' refinements. Codegen once read such a table from the
     * package at runtime and dropped every `.min()`/`.max()`, so a baseline without
     * this marker never recorded them — see {@link recordsPackageRefinements}.
     */
    refinementsRecorded?: true;
    /** Relation accessor name → {@link RelationSnapshot}. */
    relations: Record<string, RelationSnapshot>;

    /**
     * `.renamedFrom("old")` — the table was stored under this name before. A declaration the differ reads to
     * report a rename instead of a removal plus an addition; never part of the table's shape.
     */
    renamedFrom?: string;

    /**
     * `"root"` (default single-DO), `"global:<backend>"` (`d1` or `hyperdrive`),
     * or `"shardBy:<field>"` (partitioned). Encoded as a string so the snapshot
     * stays a plain JSON-stable value.
     *
     * The backend is part of the MODE, not a detail beside it: a `.global()`
     * table lives in D1 and a `.global({ backend: "hyperdrive" })` one in a
     * Postgres/MySQL database reached through Hyperdrive — two different physical
     * stores, and switching between them moves no rows. A snapshot written before
     * that was encoded says bare `"global"`; see {@link shardModeChange}.
     */
    shardMode: string;

    /** `.ttl(...)`, or absent when the table declares none. Only meaningful once {@link recordsTableModifiers} holds. */
    ttl?: TtlSnapshot;
}

/** A deterministic structural view of the whole schema at one point in time. */
interface SchemaSnapshot {
    /**
     * Cloudflare DO data-residency jurisdiction declared via `.jurisdiction("…")`,
     * or absent. Tracked because changing it strands all existing Durable Object
     * data (a DO name maps to a different ID per jurisdiction). Optional, so old
     * baselines written before this field parse cleanly (absent ⇒ undefined).
     *
     * Typed as a plain `string` (not the authoring union) on purpose: this is
     * STORED data that a newer Lunora may have written with a jurisdiction this
     * version doesn't yet know. Preserving the raw value keeps the breaking
     * `changedJurisdiction` diff correct under a downgrade — coercing an unknown
     * value to `undefined` would fail OPEN and hide the most destructive change.
     */
    jurisdiction?: string;
    /** Sorted list of every declared `defineMigration` id at capture time. */
    migrationIds: ReadonlyArray<string>;
    /** Table name → {@link TableSnapshot}, keys sorted for stable serialization. */
    tables: Record<string, TableSnapshot>;
    version: typeof SCHEMA_SNAPSHOT_VERSION;
}

/**
 * Whether a change is anchored to one table's own shape, or to the schema as a
 * whole.
 *
 * This is the signal a UI needs to decide which tables to mark as changed, and
 * it lives HERE — next to the change union it classifies — rather than as a
 * hand-maintained set of type names in the consumer. A set in the consumer gives
 * zero compile-time pressure: adding a variant to `DriftChange["type"]` would
 * silently render an affected table as untouched, which is exactly the
 * UI-disagrees-with-the-deploy-gate divergence this module exists to prevent.
 */
type DriftScope = "schema" | "table";

/**
 * What actually fixes a change, so a consumer can name the right tool.
 *
 * - `"backfill"` — a `defineMigration` transform rewrites the affected rows.
 *   The ONLY value for which a data migration is the answer.
 * - `"rehome"` — the rows' physical storage moves (a different Durable Object,
 *   or a different region), or a table is emptied on cold start. The per-shard
 *   runner only ever replaces a row inside the shard it was handed, so the move
 *   itself is an export/import round trip; the change clears once a new migration
 *   on the table accompanies it (to give each row what its new home needs).
 * - `"code"` — nothing happens to stored data; a query or a call site has to
 *   change (a dropped index a query still names).
 * - `"none"` — additive, nothing to do.
 *
 * This lives HERE, next to the change union, for the same reason {@link DriftScope}
 * does: a hand-maintained set of type names in the consumer gives zero
 * compile-time pressure, so a new variant would silently default to whatever the
 * set omits. The deploy gate uses this to decide both what a data migration may
 * excuse and which tables it offers to scaffold one for — a wrong default there
 * sends the operator to a tool that cannot work.
 */
type DriftRemediation = "backfill" | "code" | "none" | "rehome";

/**
 * What a migration's `covers` must say for it to clear a change that moves or empties data: the table (when one is involved) and the
 * target of the change. A `shardMode` is the snapshot's spelling (`root`, `global:d1`, `global:hyperdrive`, `shardBy:<field>`) and
 * `global` stands for any global backend; a `jurisdiction` is the one the schema moves to, `none` when it is removed.
 */
interface DriftCoverage {
    jurisdiction?: string;
    memory?: true;
    shardMode?: string;
    table?: string;
    /** The TTL policy a table moves to: the column and the offset (`after`, milliseconds; absent is 0). */
    ttl?: { after?: number; field: string };
}

/** One classified structural change between two snapshots. */
interface DriftChange {
    /** What fixes this change — see {@link DriftRemediation}. `"none"` for every `safe` change. */
    remediation: DriftRemediation;

    /**
     * `"table"` means this table's own DDL moved (fields, indexes, shard mode) —
     * a relation whose foreign key lives on the OTHER table stays `"schema"`, so
     * the "changed" signal keeps meaning "this table's shape moved".
     */
    scope: DriftScope;
    /** `"breaking"` changes need attention before deploy; `"safe"` changes are additive. */
    severity: "breaking" | "safe";
    /** Human-readable, actionable description (used in the gate message). */
    summary: string;
    /**
     * The field this change belongs to, for a change to one field (its kind, shape,
     * optionality, a constraint, or the field being added or removed).
     */
    field?: string;
    /** The table this change belongs to. Always set when `scope` is `"table"`. */
    table?: string;
    /**
     * Set on a change that is safe for the stored data but that the operator must hear about: what happens to data the schema
     * no longer describes, or which rows a new TTL will sweep. The gate logs it as a warning when the run proceeds.
     */
    warning?: true;
    /** Set on a change whose backfill a migration returning each row unchanged performs, because rewriting the row is what does it. */
    identityRewrites?: true;
    /** The TTL a change installs, and the one it replaces, so a caller that can read rows can count what the next sweep deletes. */
    expiry?: { after?: number; field: string; previous?: { after?: number; field: string } };
    /**
     * Set on a change that moves or empties data (a shard-mode flip, a table turned `.memory()`, a jurisdiction change): the `covers`
     * a new migration must declare to clear it. Absent when no migration can name the change.
     */
    coverage?: DriftCoverage;
    /** The index a change is about, set on a removed index so a caller can check whether a query still names it. */
    index?: string;
    /**
     * Set when the change adds a uniqueness constraint: the fields whose combined value must not repeat among a table's stored rows.
     * Rows can settle it, so a caller that can read them checks for duplicates instead of asking for a migration.
     */
    uniqueOn?: ReadonlyArray<string>;
    /** A machine-readable change discriminator. */
    type:
        | "addedFieldConstraint"
        | "addedIndex"
        | "addedOptionalField"
        | "addedRelation"
        | "addedRequiredField"
        | "addedTable"
        | "changedCommitOrdering"
        | "changedFieldKind"
        | "changedFieldShape"
        | "changedIndex"
        | "changedJurisdiction"
        | "changedMemoryMode"
        | "changedShardMode"
        | "changedTtlPolicy"
        | "fieldOptionalToRequired"
        | "fieldRequiredToOptional"
        | "relaxedFieldConstraint"
        | "removedField"
        | "removedIndex"
        | "removedRelation"
        | "removedTable"
        | "renamedField"
        | "renamedTable"
        | "widenedFieldShape";
}

/** The result of diffing two snapshots: every classified change. */
interface SchemaDrift {
    /** Every classified change, in a stable order (added/changed per table, then removals). */
    changes: ReadonlyArray<DriftChange>;
}

/**
 * Return a new object with its keys sorted, so JSON serialization is deterministic.
 *
 * Sorted by UTF-16 code unit, NOT `localeCompare`. `localeCompare` resolves
 * against the runtime's default locale and ICU version, so it is not stable
 * across machines — which defeats the entire purpose here: `.lunora-schema.json`
 * is a COMMITTED file, so a locale-sensitive ordering means two developers (or a
 * developer and CI, or one machine before and after a Node upgrade) can
 * regenerate the same schema and produce different bytes, showing up as a
 * spurious diff and a false drift signal.
 *
 * A `function` declaration, not a generic arrow: this file is bundler-inlined
 * into `@lunora/studio`, whose packem build runs Babel with the React preset,
 * which parses `<T>(…)` as a JSX element and fails. `tsc`, ESLint, and every
 * test pass either way — only the bundle build catches it.
 */
// eslint-disable-next-line func-style -- see above: a generic arrow is misparsed as JSX by the studio's Babel config
function sortKeys<T>(record: Record<string, T>): Record<string, T> {
    const sorted: Record<string, T> = {};
    const keys = Object.keys(record);

    keys.sort();

    for (const key of keys) {
        sorted[key] = record[key] as T;
    }

    return sorted;
}

/** Serialize a snapshot to the exact bytes written to `lunora/.lunora-schema.json` (trailing newline). */
const serializeSchemaSnapshot = (snapshot: SchemaSnapshot): string => `${JSON.stringify(snapshot, undefined, 2)}\n`;

/**
 * Stable 16-character content hash of a snapshot — the schema version's identity
 * in the DO's `__lunora_schema_history` ledger.
 *
 * FNV-1a over the canonical serialization, run twice with different offsets and
 * concatenated to widen the digest. Deliberately NOT `node:crypto` or
 * `crypto.subtle`: this must run synchronously inside `runShardMigrations` on a
 * DO cold start, where `subtle.digest` is async and `node:crypto` is absent.
 * Content addressing here is for identity and dedup, not for security, so a
 * non-cryptographic digest is the right tool. A collision is not merely
 * cosmetic, though: `recordSchemaVersion` treats a known hash as "already
 * recorded" and keeps the OLDER snapshot, so the Studio would render a stale
 * shape as the current version and diff it wrongly against its predecessor. With
 * a ~64-bit digest and a 50-version cap that is negligible — but it is a wrong
 * answer, not a merged row, and anyone widening the retention cap should know it.
 */
const hashSchemaSnapshot = (snapshot: SchemaSnapshot): string => contentDigest(serializeSchemaSnapshot(snapshot));

/** True when `value` is a non-null object (the shape every snapshot sub-record must have). */
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** Structurally validate one parsed table entry, so a `version:1` file with garbage tables is rejected (not diffed). */
const isValidTableSnapshot = (value: unknown): value is TableSnapshot =>
    isRecord(value) && isRecord(value.fields) && isRecord(value.indexes) && isRecord(value.relations) && typeof value.shardMode === "string";

/**
 * Outcome of parsing snapshot JSON — three states, stated as three rather than
 * encoded in two optional fields, so each caller's policy reads as an exhaustive
 * switch instead of a chain of `!== undefined` guards.
 *
 * `absent` is a legitimate "no baseline yet" (a first capture); `invalid` is
 * content that is present but unusable, which the CLI treats as fatal and the
 * Studio renders as an unreadable ledger row. Same parse, two policies.
 */
type SnapshotParseOutcome =
    | { readonly status: "absent" }
    | { readonly error: string; readonly status: "invalid" }
    | { readonly snapshot: SchemaSnapshot; readonly status: "ok" };

/**
 * Parse snapshot JSON without deciding what a failure means.
 *
 * Returns an empty outcome for absent/empty content (a legitimate "no baseline
 * yet"), `{ error }` for content that is present but malformed, and
 * `{ snapshot }` otherwise. The CLI gate turns `error` into a thrown
 * `SchemaSnapshotParseError` because a corrupt committed baseline must not be
 * silently treated as a first capture; the Studio renders it as an unreadable
 * ledger row and moves on. Same parse, two policies.
 */
const parseSnapshotJson = (content: string | undefined): SnapshotParseOutcome => {
    if (content === undefined || content.trim() === "") {
        return { status: "absent" };
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(content);
    } catch (error: unknown) {
        return { error: `baseline is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, status: "invalid" };
    }

    if (!isRecord(parsed) || parsed.version !== SCHEMA_SNAPSHOT_VERSION || !isRecord(parsed.tables)) {
        return {
            error: `baseline is malformed or written by an incompatible version (expected version ${String(SCHEMA_SNAPSHOT_VERSION)})`,
            status: "invalid",
        };
    }

    for (const [name, table] of Object.entries(parsed.tables)) {
        if (!isValidTableSnapshot(table)) {
            return { error: `baseline table "${name}" has an invalid structure`, status: "invalid" };
        }
    }

    // `jurisdiction` is optional and was added after v1, so a baseline written
    // before it simply omits the key (parsed as `undefined`) — no version bump,
    // no forced re-bless. Preserve ANY string verbatim (not just the literals this
    // version knows): a newer baseline may carry a jurisdiction this code doesn't
    // recognise yet, and coercing it to `undefined` would fail open and suppress
    // the breaking `changedJurisdiction` diff on a downgrade.
    const jurisdiction = typeof parsed.jurisdiction === "string" ? parsed.jurisdiction : undefined;

    return {
        snapshot: {
            jurisdiction,
            migrationIds: Array.isArray(parsed.migrationIds) ? (parsed.migrationIds as ReadonlyArray<string>) : [],
            tables: parsed.tables as Record<string, TableSnapshot>,
            version: SCHEMA_SNAPSHOT_VERSION,
        },
        status: "ok",
    };
};

/** Whether two index snapshots are structurally identical (ordered fields + unique flag). */
const indexesEqual = (a: IndexSnapshot, b: IndexSnapshot): boolean =>
    a.unique === b.unique && a.fields.length === b.fields.length && a.fields.every((field, index) => field === b.fields[index]);

/**
 * Does this field snapshot come from a format that records constraints and
 * nested shape?
 *
 * `unique` is written unconditionally by the snapshot builder, so its ABSENCE
 * means the baseline was written before {@link FieldSnapshot} was deepened — not
 * that the column has no `.unique()`. A dimension the baseline never recorded
 * must not be diffed: every existing app would otherwise see one spurious
 * breaking change per constrained/structured field on its first run after the
 * upgrade, and a gate that blocks a deploy nothing actually changed is a gate
 * whose override gets typed reflexively. One re-blessed baseline later the
 * detail is present and every dimension below is live.
 */
const recordsFieldDetail = (field: FieldSnapshot): boolean => field.unique !== undefined;

/**
 * The VALUE-SHAPE half of a field snapshot, as a canonical string.
 *
 * Excludes the column-level flags (`optional`/`unique`/`nullable`/`refined`),
 * which are diffed on their own — folding them in here would report one edit as
 * two changes. Property order is fixed by this literal, and every nested record
 * is already key-sorted by the builder, so two structurally-identical shapes
 * always produce identical bytes.
 */
const shapeForm = ({ nullable, optional, refined, renamedFrom, unique, ...shape }: FieldSnapshot): string => {
    // Destructured, not enumerated. Listing the INTERIOR keys means a dimension
    // added to `FieldSnapshot` and to the snapshot builder but forgotten here is
    // recorded and never compared — a byte-identical diff over a changed shape,
    // which is the exact bug this whole comparison exists to catch, reintroduced
    // one key at a time and invisible to every test. Naming the FLAGS instead
    // fails safe: a new interior key is compared automatically, and a new flag
    // key over-reports until it is added above, which is the harmless direction.
    return JSON.stringify(sortKeys(shape as Record<string, unknown>));
};

/** The wrapper state a node contributes to what it accepts: `undefined` (optional), `null` (nullable), and a predicate that narrows it (refined). */
interface AcceptedFlags {
    nullable: boolean;
    optional: boolean;
    refined: boolean;
}

/** One alternative of a field's accepted values: a node that is not a union, carrying the wrapper state of every union above it. */
type Alternative = FieldSnapshot & AcceptedFlags;

const NO_FLAGS: AcceptedFlags = { nullable: false, optional: false, refined: false };

/**
 * A field's accepted values as a flat list: a union contributes its members (recursively), anything else contributes itself.
 *
 * The flags a union carries apply to every member, so `v.optional(v.union(a, b))` is the two alternatives `a?` and `b?`.
 * A COLUMN's own `optional` and `nullable` are left out: they are diffed on their own, and the union member it is matched
 * against carries no column metadata at all, so `v.optional(v.string())` → `v.optional(v.union(v.string(), v.number()))`
 * would otherwise lose a real widening. `refined` is kept on a column that is not a union (`.max(10)` is the same predicate
 * on the column and on the member it became), and left to the column-level diff on one that is.
 * Nested below a column nobody else compares the flags, so they are read in full there.
 */
const alternativesOf = (field: FieldSnapshot, inherited: AcceptedFlags, isColumn: boolean): Alternative[] => {
    const isUnion = field.kind === "union" && field.members !== undefined;
    const own = isColumn
        ? { ...NO_FLAGS, refined: !isUnion && field.refined === true }
        : { nullable: field.nullable === true, optional: field.optional === true, refined: field.refined === true };
    const flags = { nullable: inherited.nullable || own.nullable, optional: inherited.optional || own.optional, refined: inherited.refined || own.refined };

    return isUnion ? (field.members ?? []).flatMap((member) => alternativesOf(member, flags, false)) : [{ ...field, ...flags }];
};

/** A `v.literal(...)` source text that is unambiguously a string, number or boolean: the one base type that contains it. */
const literalBaseKind = (literal: string | undefined): "boolean" | "number" | "string" | undefined => {
    if (literal === undefined) {
        return undefined;
    }

    if (/^(?:"[^"]*"|'[^']*')$/u.test(literal)) {
        return "string";
    }

    if (/^-?\d+(?:\.\d+)?$/u.test(literal)) {
        return "number";
    }

    return literal === "true" || literal === "false" ? "boolean" : undefined;
};

/**
 * Whether `field` accepts every key and value of an object `old` accepted. Every old key has to survive and still accept what it
 * did; a key that is new has to be optional, because a stored object does not have it. An object whose shape either side could
 * not read is judged by identity: nothing is known about what it accepts.
 */
const objectCovers = (old: FieldSnapshot, field: FieldSnapshot): boolean => {
    if (field.fields === undefined) {
        return shapeForm(old) === shapeForm(field);
    }

    const oldFields = old.fields ?? {};
    const newFields = field.fields;

    // Own keys only: a field named `constructor` or `toString` is found on every plain object, so a bare lookup or `in` would read
    // a required key that is new as one the old shape already had.
    return (
        Object.entries(oldFields).every(([key, oldMember]) => {
            const member = Object.hasOwn(newFields, key) ? newFields[key] : undefined;

            return member !== undefined && covers(oldMember, member, false);
        }) && Object.entries(newFields).every(([key, member]) => Object.hasOwn(oldFields, key) || member.optional)
    );
};

/**
 * Whether two alternatives of the same kind (neither a union) accept the same values, `field` possibly more.
 *
 * A `v.from()` output is compared as recorded: {@link comparableFromOutput} already dropped the one a side never recorded
 * wherever it could pair the two nodes, and where it could not, treating a missing output as a match would let `string`
 * hide behind an unresolved member.
 */
const shapeCovers = (old: Alternative, field: Alternative): boolean => {
    switch (old.kind) {
        case "array": {
            return old.of !== undefined && field.of !== undefined ? covers(old.of, field.of, false) : shapeForm(old) === shapeForm(field);
        }
        case "object": {
            return objectCovers(old, field);
        }
        case "record": {
            // The keys widen like any other value: one that is no longer accepted (a pattern added to the key validator) strands the
            // entries stored under it.
            return old.key !== undefined && field.key !== undefined && old.of !== undefined && field.of !== undefined
                ? covers(old.key, field.key, false) && covers(old.of, field.of, false)
                : shapeForm(old) === shapeForm(field);
        }
        default: {
            return shapeForm(old) === shapeForm(field);
        }
    }
};

/**
 * Whether one alternative of the new field accepts everything one alternative of the old one did.
 *
 * `undefined` and `null` are values like any other, so an alternative that accepted one has to keep accepting it; a predicate
 * the IR cannot read counts as the same one on both sides, so only GAINING one narrows. A literal is contained by its base
 * type. Every other kind change — `v.id` to `v.string()`, `v.any()` to anything — stays a change: `v.any()` is also what a
 * validator codegen could not read is recorded as, so it never counts as a type that accepts everything.
 */
const alternativeCovers = (old: Alternative, field: Alternative): boolean => {
    if ((old.optional && !field.optional) || (old.nullable && !field.nullable) || (field.refined && !old.refined)) {
        return false;
    }

    if (old.kind !== field.kind) {
        return old.kind === "literal" && literalBaseKind(old.literal) === field.kind;
    }

    return shapeCovers(old, field);
};

/**
 * Whether `field` accepts every value `old` accepted, so that no stored value becomes invalid.
 *
 * Judged on structure: an object widens when every old key is kept or widened and every new key is optional; an array or
 * record when its element widens; a union when each old member is covered by some new member, however deep it sits. Anything
 * else that is not identical is a change. When unsure the answer is no: a wrong "widened" lets a row the new schema rejects
 * through, a wrong "changed" only asks for a migration.
 */
const covers = (old: FieldSnapshot, field: FieldSnapshot, isColumn: boolean): boolean => {
    const accepted = alternativesOf(field, NO_FLAGS, isColumn);

    return alternativesOf(old, NO_FLAGS, isColumn).every((value) => accepted.some((candidate) => alternativeCovers(value, candidate)));
};

/**
 * Short rendering of a field's value shape (`id(users)`, `array(bigint)`, `a | b`).
 *
 * Shared with the studio's schema-diff view, not just the drift summaries: a
 * column cell rendered from `kind` alone shows `id` on both sides of a repointed
 * foreign key, so the row reads "changed" while the two cells it is contrasting
 * look identical. Same text on both surfaces, from one function.
 */
const describeShape = (field: FieldSnapshot): string => {
    switch (field.kind) {
        case "array": {
            return `array(${field.of ? describeShape(field.of) : "?"})`;
        }
        case "from": {
            return field.output === undefined ? "from" : `from(${field.output})`;
        }
        case "id": {
            return `id(${field.ref ?? "?"})`;
        }
        case "literal": {
            return `literal(${field.literal ?? "?"})`;
        }
        case "object": {
            return `object({ ${Object.keys(field.fields ?? {}).join(", ")} })`;
        }
        case "record": {
            return `record(${field.key ? describeShape(field.key) : "?"}, ${field.of ? describeShape(field.of) : "?"})`;
        }
        case "union": {
            return (field.members ?? []).map((member) => describeShape(member)).join(" | ");
        }
        default: {
            return field.kind;
        }
    }
};

/** A breaking change to one field that a `defineMigration` transform can repair. */
const breakingFieldChange = (tableName: string, type: DriftChange["type"], summary: string): DriftChange => {
    return { remediation: "backfill", scope: "table", severity: "breaking", summary, table: tableName, type };
};

/** An additive/relaxing change to one field — nothing stored becomes invalid. */
const safeFieldChange = (tableName: string, type: DriftChange["type"], summary: string): DriftChange => {
    return { remediation: "none", scope: "table", severity: "safe", summary, table: tableName, type };
};

/** Union members in canonical order: the builder sorted them by their serialized form, which includes a `v.from()` output. */
const byForm = (a: FieldSnapshot, b: FieldSnapshot): number => {
    const left = JSON.stringify(a);
    const right = JSON.stringify(b);

    if (left === right) {
        return 0;
    }

    return left < right ? -1 : 1;
};

/** The field with every `v.from()` output type in its subtree dropped, union members re-sorted. */
const withoutFromOutput = (field: FieldSnapshot): FieldSnapshot => {
    return {
        ...field,
        ...(field.kind === "from" ? { output: undefined } : {}),
        ...(field.fields ? { fields: Object.fromEntries(Object.entries(field.fields).map(([name, member]) => [name, withoutFromOutput(member)])) } : {}),
        ...(field.key ? { key: withoutFromOutput(field.key) } : {}),
        ...(field.of ? { of: withoutFromOutput(field.of) } : {}),
        ...(field.members ? { members: field.members.map((member) => withoutFromOutput(member)).toSorted(byForm) } : {}),
    };
};

/** What a union contributes to a comparison: its members; anything else contributes itself. */
const unionMembers = (field: FieldSnapshot): ReadonlyArray<FieldSnapshot> => (field.kind === "union" ? (field.members ?? []) : [field]);

/**
 * Pair the members of two unions that differ at most in a recorded `v.from()` output, and normalise each pair.
 *
 * Union members have no stable pairing — they are sorted by their own content, output included — so they are matched
 * here: identical members first, then members of the same shape ignoring outputs. A pair where either side records no
 * output compares without it; a pair that both record keeps it, so `string` → `number` stays visible next to a member
 * whose output is unresolved. Members with no counterpart are left untouched.
 */
const comparableMembers = (oldMembers: ReadonlyArray<FieldSnapshot>, newMembers: ReadonlyArray<FieldSnapshot>): [FieldSnapshot[], FieldSnapshot[]] => {
    const oldOut = [...oldMembers];
    const newOut = [...newMembers];
    const taken = new Set<number>();
    const paired = new Set<number>();
    const pairUp = (matches: (old: FieldSnapshot, member: FieldSnapshot) => boolean, normalise: boolean): void => {
        for (const [index, old] of oldOut.entries()) {
            if (paired.has(index)) {
                continue;
            }

            const match = newOut.findIndex((member, position) => !taken.has(position) && matches(old, member));

            if (match !== -1) {
                taken.add(match);
                paired.add(index);

                if (normalise) {
                    [oldOut[index], newOut[match]] = comparableFromOutput(old, newOut[match] as FieldSnapshot);
                }
            }
        }
    };

    pairUp((old, member) => JSON.stringify(old) === JSON.stringify(member), false);
    pairUp((old, member) => shapeForm(withoutFromOutput(old)) === shapeForm(withoutFromOutput(member)), true);

    return [oldOut, newOut];
};

/**
 * Both sides of a shape comparison, with a `v.from()` output type dropped
 * wherever either side does not record one.
 *
 * A baseline written before the output type was snapshotted, or built where the
 * type checker could not resolve it, simply does not know the type. Diffing it
 * against a snapshot that does would report every `v.from()` column as changed on
 * the first run after an upgrade — a drift nothing in the schema caused. That
 * holds for a `v.from()` nested in an array/object/record just as for a column
 * that is one, so corresponding children are normalised recursively. Union
 * members are paired by {@link comparableMembers}; a union against a non-union
 * (a widening) is paired the same way, the non-union standing for one member.
 */
const comparableFromOutput = (old: FieldSnapshot, field: FieldSnapshot): [FieldSnapshot, FieldSnapshot] => {
    if (old.kind === "union" || field.kind === "union") {
        const [oldMembers, newMembers] = comparableMembers(unionMembers(old), unionMembers(field));
        const rebuild = (original: FieldSnapshot, members: FieldSnapshot[]): FieldSnapshot =>
            original.kind === "union" ? { ...original, members: members.toSorted(byForm) } : (members[0] as FieldSnapshot);

        return [rebuild(old, oldMembers), rebuild(field, newMembers)];
    }

    if (old.kind !== field.kind) {
        return [old, field];
    }

    if (old.kind === "from") {
        return old.output === undefined || field.output === undefined
            ? [
                  { ...old, output: undefined },
                  { ...field, output: undefined },
              ]
            : [old, field];
    }

    const oldChildren: Partial<FieldSnapshot> = { ...(old.fields ? { fields: { ...old.fields } } : {}) };
    const newChildren: Partial<FieldSnapshot> = { ...(field.fields ? { fields: { ...field.fields } } : {}) };

    for (const slot of ["key", "of"] as const) {
        if (old[slot] && field[slot]) {
            [oldChildren[slot], newChildren[slot]] = comparableFromOutput(old[slot], field[slot]);
        }
    }

    for (const name of Object.keys(old.fields ?? {})) {
        const oldMember = old.fields?.[name];
        const newMember = field.fields?.[name];

        if (oldMember && newMember && oldChildren.fields && newChildren.fields) {
            [oldChildren.fields[name], newChildren.fields[name]] = comparableFromOutput(oldMember, newMember);
        }
    }

    return [
        { ...old, ...oldChildren },
        { ...field, ...newChildren },
    ];
};

/**
 * Classify a change to the field's value SHAPE: its kind, its `v.id` target, its
 * element/member/property shapes, its literal value.
 *
 * A widening is safe; a kind change keeps its own (long-standing) discriminator;
 * everything else is a same-kind structural change — a repointed foreign key, a
 * changed array element type (which moves the storage projection), a swapped
 * union member, a different literal.
 */
const diffFieldShape = (tableName: string, name: string, oldField: FieldSnapshot, newField: FieldSnapshot, deep: boolean): DriftChange | undefined => {
    const [old, field] = comparableFromOutput(oldField, newField);

    if (old.kind === field.kind && (!deep || shapeForm(old) === shapeForm(field))) {
        return undefined;
    }

    if (deep && covers(old, field, true)) {
        return safeFieldChange(
            tableName,
            "widenedFieldShape",
            `field ${tableName}.${name} widened: ${describeShape(old)} → ${describeShape(field)} — every stored value stays valid`,
        );
    }

    if (old.kind !== field.kind) {
        return breakingFieldChange(
            tableName,
            "changedFieldKind",
            `field ${tableName}.${name} changed type: ${old.kind} → ${field.kind} — add a data migration to convert existing values`,
        );
    }

    return breakingFieldChange(
        tableName,
        "changedFieldShape",
        `field ${tableName}.${name} changed shape: ${describeShape(old)} → ${describeShape(field)} — stored values were written against the old shape; add a data migration to convert them`,
    );
};

/**
 * Classify the column-level constraints: `.unique()`, `.nullable()`, and whether
 * a `.check()`-family refinement is declared.
 *
 * Tightening any of the three can invalidate rows already on disk (duplicates,
 * NULLs, values the new predicate rejects) and none of them is verifiable from
 * the schema, so each is breaking with a backfill as the fix. Relaxing one
 * cannot invalidate anything, so it is safe.
 */
const diffFieldConstraints = (tableName: string, name: string, old: FieldSnapshot, field: FieldSnapshot, compareRefinement: boolean): DriftChange[] => {
    const changes: DriftChange[] = [];

    if (old.unique !== field.unique) {
        changes.push(
            field.unique === true
                ? {
                      ...breakingFieldChange(
                          tableName,
                          "addedFieldConstraint",
                          `field ${tableName}.${name} became unique — existing duplicates would violate it; add a data migration to de-duplicate first`,
                      ),
                      field: name,
                      uniqueOn: [name],
                  }
                : safeFieldChange(tableName, "relaxedFieldConstraint", `field ${tableName}.${name} is no longer unique`),
        );
    }

    if (old.nullable !== field.nullable) {
        changes.push(
            field.nullable === true
                ? safeFieldChange(tableName, "relaxedFieldConstraint", `field ${tableName}.${name} became nullable`)
                : breakingFieldChange(
                      tableName,
                      "addedFieldConstraint",
                      `field ${tableName}.${name} is no longer nullable — rows holding NULL would be invalid; add a data migration to backfill them`,
                  ),
        );
    }

    if (compareRefinement && old.refined !== field.refined) {
        changes.push(
            field.refined === true
                ? breakingFieldChange(
                      tableName,
                      "addedFieldConstraint",
                      `field ${tableName}.${name} gained a validation refinement — stored values were never checked against it; add a data migration if any could fail`,
                  )
                : safeFieldChange(tableName, "relaxedFieldConstraint", `field ${tableName}.${name} dropped its validation refinement`),
        );
    }

    return changes;
};

/**
 * Classify the change to a single field that exists in BOTH snapshots (shape,
 * constraints, optionality flip).
 *
 * Exported for the studio's schema-diff view, which needs a per-field verdict
 * and must reach it through THIS function rather than a comparison of its own —
 * a second opinion is how the canvas comes to render as unchanged exactly what
 * the deploy gate blocks. `tableName`/`name` only reach the operator-facing
 * summary text, so a caller that wants the verdict alone can pass anything.
 */
const diffExistingField = (tableName: string, name: string, old: FieldSnapshot, field: FieldSnapshot, compareRefinement = true): DriftChange[] => {
    const changes: DriftChange[] = [];
    // Both sides must record the detail for a comparison over it to mean
    // anything — see `recordsFieldDetail`.
    const deep = recordsFieldDetail(old) && recordsFieldDetail(field);
    const shapeChange = diffFieldShape(tableName, name, old, field, deep);

    if (shapeChange) {
        changes.push(shapeChange);
    }

    if (deep) {
        changes.push(...diffFieldConstraints(tableName, name, old, field, compareRefinement));
    }

    if (old.optional && !field.optional) {
        changes.push({
            remediation: "backfill",
            severity: "breaking",
            summary: `field ${tableName}.${name} became required — rows missing it would be invalid; add a data migration to backfill it`,
            table: tableName,
            scope: "table",
            type: "fieldOptionalToRequired",
        });
    } else if (!old.optional && field.optional) {
        changes.push({
            remediation: "none",
            scope: "table",
            severity: "safe",
            summary: `field ${tableName}.${name} became optional`,
            table: tableName,
            type: "fieldRequiredToOptional",
        });
    }

    return changes;
};

/** Classify a field present only in the CURRENT snapshot: optional ⇒ safe, required ⇒ needs a backfill. */
const addedFieldChange = (tableName: string, name: string, field: FieldSnapshot): DriftChange =>
    field.optional
        ? {
              remediation: "none",
              scope: "table",
              severity: "safe",
              summary: `added optional field ${tableName}.${name}`,
              table: tableName,
              type: "addedOptionalField",
          }
        : {
              remediation: "backfill",
              severity: "breaking",
              summary: `added required field ${tableName}.${name} — existing rows have no value; add a data migration to backfill it`,
              table: tableName,
              scope: "table",
              type: "addedRequiredField",
          };

/**
 * Whether both snapshots can be compared on refinements. A package table's
 * baseline written before {@link TableSnapshot.refinementsRecorded} never held
 * its columns' bounds, so the first snapshot that does would report every bound
 * the column always had as newly gained — a breaking change nothing made. One
 * re-blessed baseline later both sides carry the marker and the check is live.
 */
const recordsPackageRefinements = (baseline: TableSnapshot, current: TableSnapshot): boolean =>
    current.refinementsRecorded !== true || baseline.refinementsRecorded === true;

/** Diff the fields of one table that exists in both snapshots. */
const diffFields = (tableName: string, baseline: TableSnapshot, current: TableSnapshot, changes: DriftChange[]): void => {
    for (const [name, field] of Object.entries(current.fields)) {
        const old = baseline.fields[name];

        if (old === undefined) {
            changes.push({ ...addedFieldChange(tableName, name, field), field: name });
        } else {
            changes.push(
                ...diffExistingField(tableName, name, old, field, recordsPackageRefinements(baseline, current)).map((change) => ({ ...change, field: name })),
            );
        }
    }

    for (const name of Object.keys(baseline.fields)) {
        if (current.fields[name] === undefined) {
            changes.push({
                field: name,
                remediation: "backfill",
                severity: "breaking",
                summary: `removed field ${tableName}.${name} — add a data migration if stored data must be cleaned up`,
                table: tableName,
                scope: "table",
                type: "removedField",
            });
        }
    }
};

/** Diff the indexes of one table that exists in both snapshots. */
const diffIndexes = (tableName: string, baseline: TableSnapshot, current: TableSnapshot, changes: DriftChange[]): void => {
    for (const [name, index] of Object.entries(current.indexes)) {
        const old = baseline.indexes[name];

        if (old === undefined) {
            // A UNIQUE index is a CONSTRAINT, not just DDL: the rows already on
            // disk may violate it, and nothing in the schema can say whether they
            // do. `CREATE UNIQUE INDEX` then throws inside the shard's cold-start
            // migration, `ensureMigrated()` leaves the shard unmigrated, and every
            // later dispatch re-runs and re-throws — the shard never opens, and
            // the de-dup data migration that would fix it cannot run either.
            // Same classification an added `.unique()` COLUMN already carries.
            changes.push(
                index.unique
                    ? {
                          remediation: "backfill",
                          scope: "table",
                          severity: "breaking",
                          summary: `added unique index ${name} on ${tableName} — existing duplicates would violate it; add a data migration to de-duplicate first`,
                          table: tableName,
                          type: "addedIndex",
                          uniqueOn: index.fields,
                      }
                    : {
                          remediation: "none",
                          scope: "table",
                          severity: "safe",
                          summary: `added index ${name} on ${tableName}`,
                          table: tableName,
                          type: "addedIndex",
                      },
            );

            continue;
        }

        if (!indexesEqual(old, index)) {
            // Only a UNIQUE index can invalidate stored rows (a duplicate under its new fields). Any other reshaping leaves every
            // row valid and breaks at most a `.withIndex()` call site, which the generated types turn into a compile error.
            changes.push(
                index.unique
                    ? {
                          remediation: "backfill",
                          scope: "table",
                          severity: "breaking",
                          summary: `index ${name} on ${tableName} changed shape and is unique — existing duplicates would violate it; add a data migration to de-duplicate first`,
                          table: tableName,
                          type: "changedIndex",
                          uniqueOn: index.fields,
                      }
                    : {
                          remediation: "none",
                          scope: "table",
                          severity: "safe",
                          summary: `index ${name} on ${tableName} changed shape — a query that relied on the old index may need updating`,
                          table: tableName,
                          type: "changedIndex",
                      },
            );
        }
    }

    for (const name of Object.keys(baseline.indexes)) {
        if (current.indexes[name] === undefined) {
            // Dropping an index (unique or not) cannot invalidate a stored row; at most a query that named it stops compiling.
            changes.push({
                remediation: "none",
                severity: "safe",
                index: name,
                summary: `removed index ${name} on ${tableName} — a query that used \`.withIndex("${name}")\` no longer compiles`,
                table: tableName,
                scope: "table",
                type: "removedIndex",
            });
        }
    }
};

/** Diff the relations of one table that exists in both snapshots. */
const diffRelations = (tableName: string, baseline: TableSnapshot, current: TableSnapshot, changes: DriftChange[]): void => {
    for (const name of Object.keys(current.relations)) {
        if (baseline.relations[name] === undefined) {
            changes.push({
                remediation: "none",
                scope: "schema",
                severity: "safe",
                summary: `added relation ${tableName}.${name}`,
                table: tableName,
                type: "addedRelation",
            });
        }
    }

    for (const name of Object.keys(baseline.relations)) {
        if (current.relations[name] === undefined) {
            // Nothing stored is touched: the foreign-key column keeps its values. What goes is the relation's behaviour, so say so.
            changes.push({
                remediation: "none",
                scope: "schema",
                severity: "safe",
                summary: `removed relation ${tableName}.${name} — the stored foreign-key values stay in place, but its \`onDelete\` action no longer runs and a \`with: { ${name} }\` read no longer compiles`,
                table: tableName,
                type: "removedRelation",
                warning: true,
            });
        }
    }
};

/**
 * The shard mode discovery records for a `.shardBy(...)` whose argument is not a
 * string literal.
 *
 * Codegen reads the chain syntactically, so `.shardBy(SHARD_KEY)` yields the
 * sentinel field name `_unknown_` — ONE string standing in for every key there
 * is. See {@link shardModeChange} for why that cannot be compared as an ordinary
 * value.
 */
const UNRESOLVED_SHARD_MODE = `${SHARD_BY_PREFIX}_unknown_`;

/** Everything a `.global()` table recorded before {@link TableSnapshot.shardMode} encoded its backend. */
const LEGACY_GLOBAL_SHARD_MODE = "global";

/** `"global:<backend>"` as a table in the default database encodes it; a named database adds a third part, `"global:<backend>:<database>"`. */
const isBackendOnlyGlobal = (mode: string): boolean => mode.startsWith(`${LEGACY_GLOBAL_SHARD_MODE}:`) && mode.split(":").length === 2;

/**
 * True when one side is the pre-backend `"global"` and the other is a `"global:<backend>"` that it may or may not have been.
 * A table in a named database is never in that pair: the baseline put it in the default one, so moving it is a change.
 */
const isLegacyGlobalPair = (a: string, b: string): boolean =>
    (a === LEGACY_GLOBAL_SHARD_MODE && isBackendOnlyGlobal(b)) || (b === LEGACY_GLOBAL_SHARD_MODE && isBackendOnlyGlobal(a));

/**
 * Classify a table's shard mode against the baseline's.
 *
 * Three outcomes rather than a string comparison:
 *
 * - Two `UNRESOLVED_SHARD_MODE`s are NOT a match. The sentinel is one string for
 *   every non-literal key, so `.shardBy(A)` → `.shardBy(B)` produced a
 *   byte-identical snapshot and a genuine re-home passed the gate reporting
 *   nothing at all. Fail closed instead, the same call `evaluateSchemaDrift`
 *   makes for a migration whose `table` could not be lifted: an unreadable
 *   declaration must not become a blanket "unchanged". The fix in the app is to
 *   inline the key, which the summary says.
 * - A bare `"global"` against a `"global:<backend>"` is not a change. Every
 *   baseline committed before the backend was encoded says `"global"` for BOTH
 *   flavours, so the comparison carries no information — and reporting a
 *   breaking re-home per global table on the first run after the upgrade is how
 *   `--allow-schema-drift` becomes reflexive (the same reasoning as
 *   {@link recordsFieldDetail}). One re-blessed baseline later it is live.
 * - Anything else that differs is the real thing.
 */
const shardModeChange = (tableName: string, baseline: string, current: string): DriftChange | undefined => {
    if (baseline === current) {
        if (current !== UNRESOLVED_SHARD_MODE) {
            return undefined;
        }

        return {
            remediation: "rehome",
            scope: "table",
            severity: "breaking",
            summary: `table ${tableName} declares a non-literal .shardBy(...) key, so codegen cannot read which column partitions it — every such key records as "${UNRESOLVED_SHARD_MODE}" and two DIFFERENT keys would compare equal. Pass the shard key as a string literal; until then this is reported on every run, because the alternative is a silent pass on a re-home that strands every row (export/import is the only way back).`,
            table: tableName,
            type: "changedShardMode",
        };
    }

    if (isLegacyGlobalPair(baseline, current)) {
        return undefined;
    }

    return {
        // `breaking` is load-bearing beyond this gate: because it blocks the
        // deploy, rows cannot be stranded in `__root__` without someone
        // passing `--allow-schema-drift` deliberately. The studio leans on
        // that to justify NOT shipping a stranded-rows detector — see
        // TODO(stranded-rows) in
        // `packages/studio/src/features/advisors/derive-insights.ts`. Soften
        // this severity and that detector becomes owed.
        // Deliberately NOT `"backfill"`: `defineMigration` runs inside one
        // shard and can only `replace` the row it was handed, so it cannot
        // move a row between shards — nor between D1 and Hyperdrive, which
        // `global:d1` → `global:hyperdrive` moves it between. Naming it here
        // sends the operator to the one tool guaranteed not to work, at the
        // exact moment the gate has their attention.
        remediation: "rehome",
        severity: "breaking",
        summary: `table ${tableName} changed shard mode: ${baseline} → ${current} — its physical storage moves, and existing rows do NOT follow the schema; re-home them with an export/import round trip (https://lunora.sh/docs/concepts/sharding#migrating-a-populated-table)`,
        table: tableName,
        scope: "table",
        type: "changedShardMode",
        ...(current === UNRESOLVED_SHARD_MODE ? {} : { coverage: { shardMode: current, table: tableName } }),
    };
};

/**
 * Does this table snapshot come from a format that records the table-level
 * modifiers (`.memory()`, `.ttl()`, `.commitOrdered()`)?
 *
 * `memory` is written unconditionally by the snapshot builder, so its ABSENCE
 * means the baseline predates them — not that the table declares none. Diffing a
 * dimension the baseline never recorded would report one breaking change per
 * memory / commit-ordered table on every app's first run after the upgrade, for
 * an edit nobody made. Exactly the reasoning behind {@link recordsFieldDetail},
 * and the same one-re-bless-later fix.
 */
const recordsTableModifiers = (table: TableSnapshot): boolean => table.memory !== undefined;

/** A TTL policy's offset. Absent ⇒ the column IS the absolute expiry, which `selectExpiredIds` treats as an offset of zero. */
const ttlOffset = (ttl: TtlSnapshot): number => ttl.after ?? 0;

/** A TTL policy as the `ttl` of a migration's `covers`. */
const describeCoveredTtl = (ttl: TtlSnapshot): string =>
    ttl.after === undefined ? `{ field: "${ttl.field}" }` : `{ after: ${String(ttl.after)}, field: "${ttl.field}" }`;

/** Render a TTL policy the way it was declared. */
const describeTtl = (ttl: TtlSnapshot): string => (ttl.after === undefined ? `.ttl("${ttl.field}")` : `.ttl("${ttl.field}", { after: ${String(ttl.after)} })`);

/**
 * Classify a change to the table's declarative TTL policy.
 *
 * The severity follows the one direction that matters: does the change cause
 * rows to be DELETED that the old policy would have kept? `selectExpiredIds`
 * selects `field < now - after`, so a LARGER `after` moves the cutoff backwards
 * and strictly narrows the match — no row that survived yesterday's sweep starts
 * failing today, which makes lengthening (and dropping the policy outright) safe.
 * Shrinking it, repointing `field`, or declaring a policy where there was none
 * all widen the match over rows already on disk, and the alarm removes them on
 * its next tick with nothing to announce it.
 *
 * The widening direction blocks until a migration declares it in `covers` (it
 * deletes rows that exist today), and carries the policy (`expiry`) so a caller that
 * can read the table counts the rows the next sweep deletes. The narrowing direction
 * keeps every row and only warns.
 */
const diffTtl = (tableName: string, baseline: TtlSnapshot | undefined, current: TtlSnapshot | undefined): DriftChange | undefined => {
    if (baseline === undefined && current === undefined) {
        return undefined;
    }

    // A wider policy (added, moved to another column, shortened) deletes rows already on disk on the next alarm sweep, so it blocks until
    // a migration declares it in `covers`; the change carries the policy so a caller that can read the rows can count what goes.
    const widening = (summary: string, next: TtlSnapshot): DriftChange => {
        return {
            coverage: { table: tableName, ttl: { ...(next.after === undefined ? {} : { after: next.after }), field: next.field } },
            expiry: {
                ...(next.after === undefined ? {} : { after: next.after }),
                field: next.field,
                ...(baseline === undefined ? {} : { previous: { ...(baseline.after === undefined ? {} : { after: baseline.after }), field: baseline.field } }),
            },
            remediation: "backfill",
            scope: "table",
            severity: "breaking",
            summary,
            table: tableName,
            type: "changedTtlPolicy",
        };
    };
    // Narrower or gone: every row stays, so it only warns.
    const safe = (summary: string): DriftChange => {
        return { remediation: "none", scope: "table", severity: "safe", summary, table: tableName, type: "changedTtlPolicy", warning: true };
    };

    if (current === undefined) {
        return safe(`table ${tableName} dropped its TTL policy — its rows are no longer swept, so they stay until something else deletes them`);
    }

    if (baseline === undefined) {
        return widening(
            `table ${tableName} gained a TTL policy ${describeTtl(current)} — every row already past the cutoff is deleted on the next alarm sweep; refresh or clear "${current.field}" on the rows that must survive, then declare a migration with covers: { table: "${tableName}", ttl: ${describeCoveredTtl(current)} }`,
            current,
        );
    }

    if (baseline.field !== current.field) {
        return widening(
            `table ${tableName} moved its TTL to a different column: ${describeTtl(baseline)} → ${describeTtl(current)} — rows are now expired by a column they were never written against; populate "${current.field}" on the rows that must survive, then declare a migration with covers: { table: "${tableName}", ttl: ${describeCoveredTtl(current)} }`,
            current,
        );
    }

    const before = ttlOffset(baseline);
    const after = ttlOffset(current);

    if (after < before) {
        return widening(
            `table ${tableName} shortened its TTL: ${describeTtl(baseline)} → ${describeTtl(current)} — rows that were not expired under the old offset are deleted on the next alarm sweep; refresh "${current.field}" on the rows that must survive, then declare a migration with covers: { table: "${tableName}", ttl: ${describeCoveredTtl(current)} }`,
            current,
        );
    }

    return after > before
        ? safe(
              `table ${tableName} lengthened its TTL: ${describeTtl(baseline)} → ${describeTtl(current)} — every row stays, and expires later than it would have`,
          )
        : undefined;
};

/**
 * Classify the two table-level modifiers that are plain opt-in flags.
 *
 * Both are invisible in the columns and destructive in one direction:
 *
 * - `.memory()` makes `clearMemoryTables` run `DELETE FROM <table>` in EVERY
 *   shard on the next cold start, so turning it on empties a populated table and
 *   no per-row transform outlives the wipe — hence `"rehome"`, which also keeps a
 *   same-table migration from excusing it. Turning it off only makes rows
 *   persist, which invalidates nothing.
 * - `.commitOrdered()` stamps `_commitSeq` at write time, so rows written before
 *   the opt-in carry none and a `_commitSeq > cursor` changefeed skips them
 *   forever. That one IS a backfill: `replace` spreads `commitSeqFields(...)`, so
 *   a migration returning the row unchanged stamps it. Opting back OUT leaves the
 *   stored rows exactly as they are and breaks the CONSUMER instead — new rows
 *   carry no sequence, so the feed silently stops advancing.
 */
const diffTableFlags = (tableName: string, baseline: TableSnapshot, current: TableSnapshot): DriftChange[] => {
    const changes: DriftChange[] = [];

    if (baseline.memory !== current.memory) {
        changes.push(
            current.memory === true
                ? {
                      remediation: "rehome",
                      scope: "table",
                      severity: "breaking",
                      summary: `table ${tableName} became a .memory() table — every row is deleted in every shard on the next Durable Object cold start, and no data migration survives that; export the rows first if they must be kept, or revert`,
                      table: tableName,
                      type: "changedMemoryMode",
                      coverage: { memory: true, table: tableName },
                  }
                : {
                      remediation: "none",
                      scope: "table",
                      severity: "safe",
                      summary: `table ${tableName} is no longer a .memory() table — its rows now survive a cold start`,
                      table: tableName,
                      type: "changedMemoryMode",
                  },
        );
    }

    if (baseline.commitOrdered !== current.commitOrdered) {
        changes.push(
            current.commitOrdered === true
                ? {
                      remediation: "backfill",
                      scope: "table",
                      severity: "breaking",
                      summary: `table ${tableName} became .commitOrdered() — rows written before it carry no _commitSeq, so a \`_commitSeq > cursor\` changefeed never offers them; add a data migration over the table to stamp them (the rewrite allocates a sequence)`,
                      table: tableName,
                      type: "changedCommitOrdering",
                      identityRewrites: true,
                  }
                : {
                      remediation: "none",
                      scope: "table",
                      severity: "safe",
                      summary: `table ${tableName} is no longer .commitOrdered() — stored rows are untouched, but new rows carry no _commitSeq, so a \`_commitSeq > cursor\` changefeed stops advancing without erroring; update the consumers`,
                      table: tableName,
                      type: "changedCommitOrdering",
                      warning: true,
                  },
        );
    }

    return changes;
};

/** Diff one table that exists in both snapshots (shard mode, modifiers, fields, indexes, relations). */
const diffExistingTable = (tableName: string, baseline: TableSnapshot, current: TableSnapshot, changes: DriftChange[]): void => {
    const shardMode = shardModeChange(tableName, baseline.shardMode, current.shardMode);

    if (shardMode) {
        changes.push(shardMode);
    }

    // Both sides must record the modifiers for a comparison over them to mean
    // anything — see `recordsTableModifiers`.
    if (recordsTableModifiers(baseline) && recordsTableModifiers(current)) {
        changes.push(...diffTableFlags(tableName, baseline, current));

        const ttl = diffTtl(tableName, baseline.ttl, current.ttl);

        if (ttl) {
            changes.push(ttl);
        }
    }

    diffFields(tableName, baseline, current, changes);
    diffIndexes(tableName, baseline, current, changes);
    diffRelations(tableName, baseline, current, changes);
};

/**
 * Diff the current snapshot against a baseline and classify every structural
 * change. Pure — no I/O. When `baseline` is `undefined` (no snapshot yet) there
 * is no drift to report: every table is treated as a fresh additive
 * `addedTable`, so a first deploy is never blocked.
 */
const diffSchemaSnapshots = (baseline: SchemaSnapshot | undefined, current: SchemaSnapshot): SchemaDrift => {
    const renamed = baseline === undefined ? undefined : applyDeclaredRenames(baseline, current);
    const changes: DriftChange[] = [...(renamed?.changes ?? [])];
    const baselineTables = renamed?.baseline.tables ?? {};

    for (const [tableName, table] of Object.entries(current.tables)) {
        const old = baselineTables[tableName];

        if (old === undefined) {
            changes.push({ remediation: "none", scope: "table", severity: "safe", summary: `added table ${tableName}`, table: tableName, type: "addedTable" });

            continue;
        }

        diffExistingTable(tableName, old, table, changes);
    }

    for (const tableName of Object.keys(baselineTables)) {
        if (current.tables[tableName] === undefined) {
            changes.push({
                // NOT `"backfill"`, though this summary used to name one: a
                // transform returns a document that replaces the SAME row in the
                // SAME table, and its reader is read-only, so it can neither
                // delete the rows nor copy them anywhere. The table is also gone
                // from the schema by now, so the migration's target would not
                // resolve. Export the shard if the data is wanted.
                remediation: "none",
                scope: "table",
                severity: "safe",
                summary: `removed table ${tableName} — its rows are left in place in each shard's SQLite (nothing deletes them) but are unreachable through the schema; export the shard first if the data must be kept, or declare the table again to reach it`,
                table: tableName,
                type: "removedTable",
                warning: true,
            });
        }
    }

    // A jurisdiction change re-homes every Durable Object: a DO name maps to a
    // different ID per jurisdiction, so the prior data is left in the old region
    // and becomes unreachable. There is no in-place migration, so this is the
    // most destructive change the gate can see — flag it breaking. Only compared
    // against an existing baseline (a first-ever capture is never drift).
    if (baseline !== undefined && baseline.jurisdiction !== current.jurisdiction) {
        const from = baseline.jurisdiction ?? "(none)";
        const to = current.jurisdiction ?? "(none)";

        changes.push({
            remediation: "rehome",
            scope: "schema",
            severity: "breaking",
            summary: `Durable Object jurisdiction changed from ${from} to ${to} — this re-homes every DO and strands all existing shard, scheduler, and session-DO data in the old region (export then import to move it). Revert the change, or declare a migration with covers: { jurisdiction: "${current.jurisdiction ?? "none"}" } once the data is moved.`,
            type: "changedJurisdiction",
            coverage: { jurisdiction: current.jurisdiction ?? "none" },
        });
    }

    return { changes };
};

export {
    describeShape,
    diffExistingField,
    diffSchemaSnapshots,
    hashSchemaSnapshot,
    isValidTableSnapshot,
    parseSnapshotJson,
    SCHEMA_SNAPSHOT_VERSION,
    serializeSchemaSnapshot,
    sortKeys,
};
export type {
    DriftChange,
    DriftCoverage,
    DriftRemediation,
    DriftScope,
    FieldSnapshot,
    IndexSnapshot,
    RelationSnapshot,
    SchemaDrift,
    SchemaSnapshot,
    SnapshotParseOutcome,
    TableSnapshot,
    TtlSnapshot,
};
