import emit from "../../finding";
import type { AdvisorQueryRead } from "../../queries";
import type { AdvisorIndex } from "../../schema";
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
    /** Literal index names read through with an order-dependent terminal. */
    names: Map<string, Set<string>>;
    /** Tables with a read whose index the feeder could not name, so any of their indexes may be read in order. */
    opaque: Set<string>;
}

/**
 * Collect, once per run, which indexes some read may take in their own order.
 *
 * Every index sorts its rows by its columns and then by the implicit trailing
 * `_creationTime`, so `["status"]` hands back one status oldest-first while
 * `["status", "upvoteCount"]` hands back the same rows by votes. Only `.unique()`
 * reads no order at all; `first`, `take`, `paginate`, `collect` and a reader
 * passed on unmaterialized all see it.
 *
 * A `.withIndex()` whose name is not a literal, and a bare `query(table)` handed
 * on before any terminal (its `.withIndex()` happens where the feeder cannot see
 * it), leave a reader we cannot rule out, so they mark the whole table opaque.
 */
const orderedReadersOf = (queries: ReadonlyArray<AdvisorQueryRead>): OrderedReaders => {
    const names = new Map<string, Set<string>>();
    const opaque = new Set<string>();

    for (const read of queries) {
        if (read.index === undefined) {
            if (!read.hasIndex && read.terminal === undefined) {
                opaque.add(read.table);
            }

            continue;
        }

        if (read.index.name === undefined) {
            opaque.add(read.table);
        } else if (read.terminal !== "unique") {
            const tableNames = names.get(read.table) ?? new Set<string>();

            tableNames.add(read.index.name);
            names.set(read.table, tableNames);
        }
    }

    return { names, opaque };
};

/**
 * True when no read may depend on the row order of any of `indexNames` (an index
 * and its exact twins, which a read could be repointed between) on `table`.
 * `undefined` readers mean the caller ran no read discovery, which rules nothing out.
 */
const isOrderFree = (readers: OrderedReaders | undefined, table: string, indexNames: ReadonlyArray<string>): boolean => {
    if (readers === undefined || readers.opaque.has(table) || readers.opaque.has("")) {
        return false;
    }

    return indexNames.every((name) => readers.names.get(table)?.has(name) !== true && readers.names.get("")?.has(name) !== true);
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
 * is unread, or read only with `.unique()`) — see {@link orderedReadersOf}.
 *
 * Only `kind: "index"` participates — search/rank/vector indexes are distinct
 * structures, never redundant with a btree. A `unique` index is never reported
 * as redundant: it enforces a constraint the covering index does not, so
 * dropping it would change behavior.
 */
const duplicateIndex: Lint = {
    categories: ["PERFORMANCE"],
    description:
        "A secondary index is redundant: another index has the same columns in the same order, or extends its columns while no read through it depends on row order (it is unread, or read only with `.unique()`). The redundant index costs storage and is maintained on every write for no read benefit.",
    facing: "INTERNAL",
    level: "INFO",
    name: "duplicate_index",
    remediation: "Point any `.withIndex()` that names the redundant index at the covering index, then drop it.",
    run: (context) => {
        const findings = [];
        const readers = context.queries === undefined ? undefined : orderedReadersOf(context.queries);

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
                            : `Index "${candidate.name}" on table "${table.name}" (${candidate.fields.join(", ")}) is redundant — index "${cover.name}" (${cover.fields.join(", ")}) narrows the same rows, and no read through "${candidate.name}" depends on its row order.`,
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
