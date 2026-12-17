import { LunoraError } from "@lunora/errors";
import { useEffect, useState } from "react";

import type { Connection, StudioConnection } from "../lib/connections";
import {
    clearAbandonedKeys,
    forgetConnection,
    hostUrl,
    loadChoice,
    loadSavedConnections,
    makeConnection,
    parseWorkerUrl,
    rememberConnection,
    saveChoice,
    urlLabel,
} from "../lib/connections";
import { forgetRecentShards } from "../lib/shard-history";
import { clearPendingTraceFilter } from "../lib/trace-handoff";

/** What an operator typed into the add form. */
interface ConnectionDraft {
    readonly name: string;
    readonly remember: boolean;
    readonly token: string;
    readonly url: string;
}

type ConnectionProblem = "invalid-url" | "name-taken";

/** The connections and what the studio's chrome may do with them. */
interface ConnectionControls {
    readonly active: Connection | undefined;
    /** Add a connection and switch to it, or say why not. */
    readonly add: (draft: ConnectionDraft) => ConnectionProblem | undefined;

    /**
     * The worker URL an empty URL field means: the host's `baseUrl`, else this page's own server. `undefined` when that
     * is plain `http://` on another machine, so the operator has to type one.
     */
    readonly defaultUrl: string | undefined;
    /** The host supplied the whole list, so there is nothing to add or forget here. */
    readonly fixed: boolean;
    readonly forget: (connection: Connection) => void;
    readonly list: ReadonlyArray<Connection>;
    readonly select: (connection: Connection) => void;
}

interface UseConnectionsOptions {
    readonly adminToken?: string;
    readonly basePath?: string;
    readonly baseUrl?: string;
    readonly connections?: ReadonlyArray<StudioConnection>;
}

/** The connections the page itself brings. Never written to storage, whatever the operator does with the others. */
const hostConnections = ({ adminToken, baseUrl, connections }: UseConnectionsOptions): Connection[] => {
    if (connections !== undefined) {
        const names = connections.map(({ name }) => name);
        const repeated = names.find((name, index) => names.indexOf(name) !== index);

        // The header tells deployments apart by name alone, so two that share one could be taken for each other.
        if (repeated !== undefined) {
            throw new LunoraError("BAD_REQUEST", `studio: two connections are named "${repeated}"`);
        }

        return connections.map((connection) => makeConnection({ name: connection.name, source: "host", url: hostUrl(connection.baseUrl) }));
    }

    if (adminToken === undefined || adminToken === "") {
        return [];
    }

    const url = hostUrl(baseUrl);

    return [makeConnection({ name: urlLabel(url), source: "host", token: adminToken, url })];
};

/**
 * Drop what this tab kept about the deployment being left. A trace hand-off is read while the next studio
 * first renders, so it goes before the switch; the query string names a table, shard or filter of
 * the old deployment, and the page itself is kept.
 */
const leaveDeployment = (left: Connection | undefined): void => {
    clearPendingTraceFilter();

    if (left !== undefined && globalThis.location.search !== "") {
        globalThis.history.replaceState(globalThis.history.state, "", globalThis.location.pathname);
    }
};

const useConnections = (options: UseConnectionsOptions): ConnectionControls => {
    const { basePath } = options;
    const fixed = options.connections !== undefined;
    const defaultUrl = parseWorkerUrl(hostUrl(options.baseUrl));
    const [own, setOwn] = useState<Connection[]>(() => (fixed ? [] : loadSavedConnections()));
    // `undefined` until the operator picks: then the page's default applies. An empty `id` is the state after
    // forgetting the active connection, which must ask rather than fall back to another deployment.
    const [chosen, setChosen] = useState(() => {
        return { basePath, choice: loadChoice(basePath) };
    });
    // A studio moved to another path takes that path's choice, not the one made at the old path.
    const { choice } = chosen.basePath === basePath ? chosen : { choice: loadChoice(basePath) };

    useEffect(clearAbandonedKeys, []);

    const hosts = hostConnections(options);
    const list = [...hosts, ...own];
    // With nothing chosen: the page's own connection, else a saved one when there is only one to mean.
    const fallback = hosts[0] ?? (own.length === 1 ? own[0] : undefined);
    const active = choice === undefined ? fallback : list.find((connection) => connection.id === choice.id);

    const choose = (id: string | undefined): void => {
        leaveDeployment(active);
        saveChoice({ id }, basePath);
        setChosen({ basePath, choice: { id } });
    };

    const add = (draft: ConnectionDraft): ConnectionProblem | undefined => {
        const typed = draft.url.trim();
        const url = typed === "" ? defaultUrl : parseWorkerUrl(typed);

        if (url === undefined) {
            return "invalid-url";
        }

        const name = draft.name.trim() || urlLabel(url);

        if (list.some((connection) => connection.name === name)) {
            return "name-taken";
        }

        const token = draft.token.trim();
        const saved = draft.remember && rememberConnection({ name, token, url });
        const added = makeConnection({ name, source: saved ? "saved" : "tab", token, url });

        setOwn([...own, added]);
        choose(added.id);

        return undefined;
    };

    const select = (connection: Connection): void => {
        if (connection.id !== active?.id) {
            choose(connection.id);
        }
    };

    const forget = (connection: Connection): void => {
        if (connection.source === "saved") {
            forgetConnection(connection.name);
        }

        forgetRecentShards(connection.id);
        setOwn(own.filter((entry) => entry.id !== connection.id));

        if (connection.id === active?.id) {
            choose(undefined);
        }
    };

    return { active, add, defaultUrl, fixed, forget, list, select };
};

export { useConnections };
export type { ConnectionControls, ConnectionProblem };
