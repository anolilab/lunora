import { useMutation, useQuery } from "@lunora/react";
import type { ReactElement, SyntheticEvent } from "react";
import { useState } from "react";

import { api } from "../../lunora/_generated/api";
import type { Doc as Document_, Id } from "../../lunora/_generated/dataModel";

/**
 * The todos the local replica holds, never the network's: what a reload shows with no connection. Mounting it is what
 * opts the query into the replica.
 */
const LocalTodos = (): ReactElement => {
    const rows = useQuery(api.todos.list, {}, { source: "local" });

    return (
        <section aria-label="Local replica">
            <h2>On this device</h2>
            <ul data-testid="local-todos">
                {(rows ?? []).map((row) => (
                    <li key={row._id}>{row.text}</li>
                ))}
            </ul>
        </section>
    );
};

/**
 * Tiny CRUD demo: list + create + toggle + delete, with optimistic updates.
 *
 * The `optimisticUpdate` callback on each mutation paints the new list state
 * immediately; if the server rejects the call the runtime rolls the cache
 * back automatically. It names `api.todos.list` because that is the query the
 * write affects — `add`/`toggle`/`remove` are different functions, and no
 * client can infer which queries a write changes. The per-call `optimistic`
 * shortcut is a different tool: it patches only a subscription on the
 * mutation's own reference and args, which is not this shape.
 */
export const App = ({ localReplica = false }: { localReplica?: boolean }): ReactElement => {
    const [draft, setDraft] = useState("");

    const todos = useQuery(api.todos.list, {}) as Document_<"todos">[] | undefined;
    const { mutate: add, pending: addPending } = useMutation(api.todos.add);
    const { mutate: toggle } = useMutation(api.todos.toggle);
    const { mutate: remove } = useMutation(api.todos.remove);

    const submit = async (event: SyntheticEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();

        const text = draft.trim();

        if (text === "") {
            return;
        }

        setDraft("");

        await add(
            { text },
            {
                optimisticUpdate: (store) => {
                    const list = (store.getQuery(api.todos.list, {}) as Document_<"todos">[] | undefined) ?? [];
                    const provisional: Document_<"todos"> = {
                        _id: `optimistic_${String(Date.now())}` as Id<"todos">,
                        _creationTime: Date.now(),
                        text,
                        done: false,
                        createdAt: Date.now(),
                    };

                    store.setQuery(api.todos.list, {}, [provisional, ...list]);
                },
            },
        );
    };

    const onToggle = async (todo: Document_<"todos">): Promise<void> => {
        await toggle(
            { id: todo._id, done: !todo.done },
            {
                optimisticUpdate: (store) => {
                    const list = (store.getQuery(api.todos.list, {}) as Document_<"todos">[] | undefined) ?? [];

                    store.setQuery(
                        api.todos.list,
                        {},
                        list.map((entry) => {
                            if (entry._id !== todo._id) {
                                return entry;
                            }

                            return { ...entry, done: !entry.done };
                        }),
                    );
                },
            },
        );
    };

    const onDelete = async (todo: Document_<"todos">): Promise<void> => {
        await remove(
            { id: todo._id },
            {
                optimisticUpdate: (store) => {
                    const list = (store.getQuery(api.todos.list, {}) as Document_<"todos">[] | undefined) ?? [];

                    store.setQuery(
                        api.todos.list,
                        {},
                        list.filter((entry) => entry._id !== todo._id),
                    );
                },
            },
        );
    };

    return (
        <main style={{ maxWidth: 520, margin: "3rem auto", fontFamily: "system-ui" }}>
            <h1>Todos</h1>
            <form
                onSubmit={(event) => {
                    void submit(event);
                }}
                style={{ display: "flex", gap: 8, marginBottom: 16 }}
            >
                <input
                    onChange={(event) => {
                        setDraft(event.target.value);
                    }}
                    placeholder="What needs doing?"
                    style={{ flex: 1, padding: 8 }}
                    value={draft}
                />
                <button disabled={addPending} type="submit">
                    Add
                </button>
            </form>
            <ul style={{ listStyle: "none", padding: 0 }}>
                {(todos ?? []).map((todo) => (
                    <li key={todo._id} style={{ display: "flex", gap: 8, padding: 8, alignItems: "center" }}>
                        <input
                            checked={todo.done}
                            onChange={() => {
                                void onToggle(todo);
                            }}
                            type="checkbox"
                        />
                        <span style={{ flex: 1, textDecoration: todo.done ? "line-through" : "none" }}>{todo.text}</span>
                        <button
                            onClick={() => {
                                void onDelete(todo);
                            }}
                            type="button"
                        >
                            Delete
                        </button>
                    </li>
                ))}
            </ul>
            {localReplica ? <LocalTodos /> : undefined}
        </main>
    );
};
