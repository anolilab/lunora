import { LunoraProvider } from "@lunora/react";
import { LunoraClient } from "lunorash/client";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { createLocalReplica } from "./replica";

// `@cloudflare/vite-plugin` serves the Worker on the same origin as Vite,
// so default to `location.origin` rather than a separate workerd port.
const url = (import.meta.env.VITE_LUNORA_URL as string | undefined) ?? globalThis.location.origin;
// Opt-in: `?replica` keeps the todo list in a local SQLite replica, readable after a reload with no network.
const useReplica = new URLSearchParams(globalThis.location.search).has("replica");
const client = new LunoraClient({
    url,
    ...(useReplica ? { localReplica: { storage: createLocalReplica(), tables: { fn_todos_list: { primaryKey: "_id" } } } } : {}),
});

if (useReplica) {
    // What the replica held before anything was fetched: nothing has subscribed yet, so no frame can have written it.
    // Exposed for the browser tests, which read it to tell a row restored from storage from one the network sent.
    const readPersisted = async (): Promise<string[]> => {
        try {
            await client.whenLocalReady();

            return client.localQuery<{ text: string }>("SELECT text FROM fn_todos_list").map((row) => row.text);
        } catch {
            // The table does not exist before the first frame, and a browser without OPFS cannot open the replica at all.
            return [];
        }
    };

    Object.assign(globalThis, { __todoReplica: { client, persisted: await readPersisted() } });
}

const root = document.querySelector("#root");

if (!root) {
    throw new Error("missing #root mount node");
}

createRoot(root).render(
    <StrictMode>
        <LunoraProvider client={client}>
            <App localReplica={useReplica} />
        </LunoraProvider>
    </StrictMode>,
);
