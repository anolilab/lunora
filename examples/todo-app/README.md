# @lunora-example/todo-app

A minimal CRUD demo for Lunora. List, create, toggle, and delete todos with
optimistic updates and live subscriptions over WebSocket.

## What it demonstrates

- `defineSchema` with a single root-scoped table and an index
- `query` + `mutation` handlers in `lunora/todos.ts`
- The full client pipeline: `useQuery` for live data, `useMutation` with the
  `optimistic` callback for zero-latency UI
- A minimal Worker entry: `createWorker({ openApiSpec, shardDO: ... })`, where
  `openApiSpec` loads `lunora/_generated/openapi` with `import()` so the studio's
  API-reference tab stays in sync on every `lunora/` change, and only that tab's
  route evaluates the spec

## Run it

```bash
pnpm install
pnpm --filter @lunora-example/todo-app dev
```

That spins up Vite + Wrangler in Miniflare; open the URL the dev server prints (<http://localhost:5173> in the main checkout).

## Key snippets

### Schema (`lunora/schema.ts`)

```ts
export default defineSchema({
    todos: defineTable({
        text: v.string(),
        done: v.boolean(),
        createdAt: v.number(),
    }).index("by_creation", ["createdAt"]),
});
```

### Mutation (`lunora/todos.ts`)

```ts
export const add = mutation
    .input({ text: v.string() })
    .mutation(async ({ args: { text }, ctx }) => ctx.db.insert("todos", { text, done: false, createdAt: Date.now() }));
```

### Optimistic client update (`src/client/App.tsx`)

```tsx
const { mutate: add } = useMutation(api.todos.add);

await add(
    { text },
    {
        optimisticUpdate: (store) => {
            const list = store.getQuery(api.todos.list, {}) ?? [];
            store.setQuery(api.todos.list, {}, [{ ...provisional }, ...list]);
        },
    },
);
```

`optimisticUpdate` names the query the write affects — `todos.add` and
`todos.list` are different functions, so nothing can infer the link. (The
per-call `optimistic: (current) => next` shortcut patches only a subscription
registered under the mutation's own reference and args.)

If the server rejects the mutation the runtime rolls the cache back; if it
succeeds the server-side delta replaces the optimistic entry.

## Local replica

Open the app with `?replica` (`/?replica=1`) to keep the list in a SQLite replica on the device: the WebAssembly build
of SQLite, written back whole to the browser's origin-private file system. A second list, "On this device", shows what
the replica holds (`useQuery(api.todos.list, {}, { source: "local" })`), which after a reload is there before the
network has said anything. The replica holds what `todos.list` returns, the newest 200 todos, so an older todo leaves
the device once it falls out of that window. Signing out erases it. See `src/client/replica.ts`, and the browser tests
in `tests/e2e/examples/todo-app.spec.ts`. Without the parameter the app is the plain one above.
