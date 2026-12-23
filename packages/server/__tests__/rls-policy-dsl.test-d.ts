import { createPolicyDsl } from "../src/index";

/**
 * Type-level proof that the schema-bound policy DSL rejects a `when` result that is not a decision
 * for a table WITHOUT relations. The generated `Relations[T]` is `{}` there, and an empty relation
 * map used to intersect the decision type with `{}`, which accepts a Promise, a Date, or a misspelt
 * column. The shape below is what codegen emits (see the `alerts` fixture's `posts`).
 */

interface DataModel {
    notes: { _creationTime: number; _id: string; ownerId: string; title: string };
}

interface Relations {
    notes: {};
}

const definePolicy = createPolicyDsl<DataModel, Relations>();

const check = (): void => {
    // control: correct decisions compile
    definePolicy({
        on: "read",
        table: "notes",
        when: ({ auth }) => {
            return { ownerId: auth.userId ?? "" };
        },
    });
    definePolicy({ on: "read", table: "notes", when: () => true });
    definePolicy({ on: "update", table: "notes", when: () => undefined });
    definePolicy({
        on: "read",
        table: "notes",
        when: () => {
            return { OR: [{ ownerId: "a" }, { title: { contains: "x" } }] };
        },
    });

    definePolicy({
        on: "read",
        table: "notes",
        // @ts-expect-error -- an async `when` returns a Promise, which reads as `{}` (allow-all) at runtime
        when: async () => {
            return { ownerId: "a" };
        },
    });

    // @ts-expect-error -- an async `when` returning a boolean is still a Promise
    definePolicy({ on: "update", table: "notes", when: async () => true });

    // @ts-expect-error -- a Date has no own keys and would read as `{}`
    definePolicy({ on: "read", table: "notes", when: () => new Date() });

    // @ts-expect-error -- a Map has no own keys and would read as `{}`
    definePolicy({ on: "read", table: "notes", when: () => new Map() });

    definePolicy({
        on: "read",
        table: "notes",
        // @ts-expect-error -- a misspelt column names nothing
        when: () => {
            return { ownr: "x" };
        },
    });
};

export default check;
