import type { AdvisorFindRead } from "../../find-reads";
import emit from "../../finding";
import type { AdvisorQueryRead } from "../../queries";
import type { AdvisorIndex, AdvisorSchema } from "../../schema";
import type { Lint } from "../../types";
import { declarationSiteFields } from "../helpers";

/** True when `a`'s columns are a leading prefix of `b`'s (so `b` already serves every lookup `a` does). */
const isLeadingPrefix = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean => {
    if (a.length > b.length) {
        return false;
    }

    return a.every((field, position) => field === b[position]);
};

/** Reads that could rely on an index's row order, keyed by table; `""` stands for a dynamic table, which could be any. */
interface OrderedReaders {
    /** Creation-ordered reads that name no index, with the fields each pins by equality. */
    creationReads: Map<string, AdvisorFindRead[]>;
    /** Literal index names read through with an order-dependent terminal. */
    names: Map<string, Set<string>>;
    /** Tables with a read whose index the feeder could not name, so any of their indexes may be read in order. */
    opaque: Set<string>;
    /** The foreign-key columns keyed `many` relations load their target table by. */
    relationKeys: Map<string, Set<string>>;
}

/**
 * Record the `.withIndex()` chains. Every index sorts its rows by its columns and
 * then by the implicit trailing `_creationTime`, so `["status"]` hands back one
 * status oldest-first while `["status", "upvoteCount"]` hands back the same rows
 * by votes. Only `.unique()` reads no order at all; `first`, `take`, `paginate`,
 * `collect` and a reader passed on unmaterialized all see it.
 *
 * A `.withIndex()` whose name is not a literal, and a bare `query(table)` handed
 * on before any terminal (its `.withIndex()` happens where the feeder cannot see
 * it), leave a reader we cannot rule out, so they mark the whole table opaque.
 */
const addChainReads = (readers: OrderedReaders, queries: ReadonlyArray<AdvisorQueryRead>): void => {
    for (const read of queries) {
        if (read.index === undefined) {
            if (!read.hasIndex && read.terminal === undefined) {
                readers.opaque.add(read.table);
            }

            continue;
        }

        if (read.index.name === undefined) {
            readers.opaque.add(read.table);
        } else if (read.terminal !== "unique") {
            const tableNames = readers.names.get(read.table) ?? new Set<string>();

            tableNames.add(read.index.name);
            readers.names.set(read.table, tableNames);
        }
    }
};

/**
 * The reads that name no index and sort by creation time, by table. SQLite picks
 * their index, and one that pins every column of a prefix index walks it in
 * order (`(fields…, _creationTime, id)` is its physical key), where the longer
 * index has to sort every match into a temp B-tree. An order that cannot be read
 * counts as creation order.
 */
const creationReadsOf = (findReads: ReadonlyArray<AdvisorFindRead>): Map<string, AdvisorFindRead[]> =>
    Map.groupBy(
        findReads.filter((read) => read.pinned !== undefined && read.creationOrdered !== false),
        (read) => read.table,
    );

/**
 * Record the foreign keys keyed `many` relations load by. A capped load fans out
 * one creation-ordered `{ [field]: parentKey }` read per parent, ANDed with the
 * relation's own `where`, which the schema cannot show, so any index leading with
 * the key may be the one it walks. A many-to-many load reads its join table with
 * one batched `in`, which sorts on either index, so it does not count.
 */
const addRelationReads = (readers: OrderedReaders, schema: AdvisorSchema): void => {
    for (const relation of schema.tables.flatMap((table) => table.relations)) {
        if (relation.kind === "many" && relation.through === undefined) {
            const keys = readers.relationKeys.get(relation.table) ?? new Set<string>();

            keys.add(relation.field);
            readers.relationKeys.set(relation.table, keys);
        }
    }
};

/** Collect, once per run, which indexes some read may take in their own order. */
const orderedReadersOf = (queries: ReadonlyArray<AdvisorQueryRead>, findReads: ReadonlyArray<AdvisorFindRead>, schema: AdvisorSchema): OrderedReaders => {
    const readers: OrderedReaders = {
        creationReads: creationReadsOf(findReads),
        names: new Map(),
        // A find read whose `where` cannot be read could pin any index on its table.
        opaque: new Set(findReads.filter((read) => read.pinned === undefined).map((read) => read.table)),
        relationKeys: new Map(),
    };

    addChainReads(readers, queries);
    addRelationReads(readers, schema);

    return readers;
};

/**
 * True when no read may depend on the row order of `candidate` or its exact twins
 * (`indexNames`, which a read could be repointed between) on `table`.
 * `undefined` readers mean the caller ran no read discovery, which rules nothing out.
 */
const isOrderFree = (readers: OrderedReaders | undefined, table: string, candidate: AdvisorIndex, indexNames: ReadonlyArray<string>): boolean => {
    if (readers === undefined || readers.opaque.has(table) || readers.opaque.has("")) {
        return false;
    }

    const creationReads = [...(readers.creationReads.get(table) ?? []), ...(readers.creationReads.get("") ?? [])];
    const [leading] = candidate.fields;

    return (
        indexNames.every((name) => readers.names.get(table)?.has(name) !== true && readers.names.get("")?.has(name) !== true) &&
        !creationReads.some((read) => candidate.fields.every((field) => read.pinned?.includes(field) === true)) &&
        (leading === undefined || readers.relationKeys.get(table)?.has(leading) !== true)
    );
};

/**
 * The index that makes `candidate` redundant, if any, and whether it is an exact twin.
 *
 * An exact duplicate is checked first so a longer cover cannot hide it behind
 * the prefix rule's read check. The tie is broken by name so exactly one of the
 * pair is reported, and a unique index always wins it, since it is the one that
 * must survive.
 */
const coverOf = (
    candidate: AdvisorIndex,
    secondary: ReadonlyArray<AdvisorIndex>,
    readers: OrderedReaders | undefined,
    table: string,
): { cover: AdvisorIndex | undefined; exact: boolean } => {
    const twins = secondary.filter((other) => other.fields.length === candidate.fields.length && isLeadingPrefix(candidate.fields, other.fields));
    const exact = twins.find((other) => other !== candidate && (other.unique === true || candidate.name > other.name));

    if (exact !== undefined) {
        return { cover: exact, exact: true };
    }

    const longer = secondary.find((other) => other.fields.length > candidate.fields.length && isLeadingPrefix(candidate.fields, other.fields));
    const orderFree =
        longer !== undefined &&
        isOrderFree(
            readers,
            table,
            candidate,
            twins.map((twin) => twin.name),
        );

    return { cover: orderFree ? longer : undefined, exact: false };
};

/**
 * Lunora port of splinter's `0009_duplicate_index`.
 *
 * A btree secondary index is redundant when another index already serves every
 * read it does. Two indexes over the same columns in the same order are
 * interchangeable, so one of an exact pair is always reported. A strict leading
 * prefix (`["a"]` under `["a", "b"]`) narrows the same rows but orders them
 * differently, so it is reported only when no read depends on that order (it
 * is unread, or read only with `.unique()`), no read that names no index walks
 * it for creation order, and no keyed `many` relation loads by its leading
 * column — see {@link orderedReadersOf}.
 *
 * Only `kind: "index"` participates — search/rank/vector indexes are distinct
 * structures, never redundant with a btree. A `unique` index is never reported
 * as redundant: it enforces a constraint the covering index does not, so
 * dropping it would change behavior.
 */
const duplicateIndex: Lint = {
    categories: ["PERFORMANCE"],
    description:
        "A secondary index is redundant: another index has the same columns in the same order, or extends its columns while no read depends on its row order: nothing reads it, or only `.unique()` does, no read that names no index (`findMany`, `findFirst`, `exists`, `upsert`) pins all of its columns while sorting by creation time, and no keyed `many` relation loads by its leading column. The redundant index costs storage and is maintained on every write for no read benefit.",
    facing: "INTERNAL",
    level: "INFO",
    name: "duplicate_index",
    remediation: "Point any `.withIndex()` that names the redundant index at the covering index, then drop it.",
    run: (context) => {
        const findings = [];
        const readers =
            context.queries === undefined || context.findReads === undefined ? undefined : orderedReadersOf(context.queries, context.findReads, context.schema);

        for (const table of context.schema.tables) {
            const secondary = table.indexes.filter((index): index is AdvisorIndex => index.kind === "index");

            for (const candidate of secondary) {
                // A unique index carries a constraint a covering index doesn't — never redundant.
                if (candidate.unique === true) {
                    continue;
                }

                const { cover, exact } = coverOf(candidate, secondary, readers, table.name);

                if (!cover) {
                    continue;
                }

                findings.push(
                    emit(duplicateIndex, {
                        cacheKey: `duplicate_index:${table.name}:${candidate.name}`,
                        detail: exact
                            ? `Index "${candidate.name}" on table "${table.name}" (${candidate.fields.join(", ")}) is redundant — index "${cover.name}" has the same columns in the same order.`
                            : `Index "${candidate.name}" on table "${table.name}" (${candidate.fields.join(", ")}) is redundant — index "${cover.name}" (${cover.fields.join(", ")}) narrows the same rows, and no read depends on the order "${candidate.name}" returns them in.`,
                        metadata: {
                            ...declarationSiteFields(candidate),
                            coveredBy: { fields: cover.fields, name: cover.name },
                            fields: candidate.fields,
                            index: candidate.name,
                            table: table.name,
                        },
                    }),
                );
            }
        }

        return findings;
    },
    source: "static",
    title: "Duplicate / redundant index",
};

export default duplicateIndex;
