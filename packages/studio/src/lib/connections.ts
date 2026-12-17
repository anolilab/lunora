import { loadJsonArray, removeJson, saveJson } from "./browser-storage";
import { resolveOrigin } from "./internal";

/** One deployment a host offers the studio. Carries no token: the host authorizes the requests itself. */
interface StudioConnection {
    /**
     * Base URL of the deployment's worker, or a path on this page's origin (`/staging`) for a proxy
     * that routes by prefix. Defaults to this page's own origin.
     */
    readonly baseUrl?: string;
    /** Shown in the header while the connection is active. Unique within the list. */
    readonly name: string;
}

/**
 * A deployment the studio can talk to. `source` says who holds the credential: `host` came from the page,
 * `saved` is remembered on this device, `tab` lives in memory only.
 */
interface Connection {
    readonly id: string;
    readonly name: string;
    readonly source: "host" | "saved" | "tab";
    readonly token?: string;
    readonly url: string;
}

/**
 * `localStorage`, written only on an explicit "Remember on this device": an admin token on disk is the
 * operator's choice, never a side effect of connecting.
 */
const SAVED_KEY = "lunora-studio-connections";

/** The connection this tab was told to use. Names it without its token, so a reload cannot land on another deployment unnoticed. */
const CHOICE_KEY = "lunora-studio-active-connection";

/** Where a studio without connections kept this tab's admin token, as plain text, and its recent shards, for no deployment in particular. */
const ABANDONED_KEYS = ["lunora-studio-admin-token", "lunora-studio-recent-shards"];

interface ConnectionChoice {
    readonly id: string | undefined;
}

interface SavedConnection {
    readonly name: string;
    readonly token: string;
    readonly url: string;
}

const isSavedConnection = (value: unknown): value is SavedConnection => {
    const candidate = value as Partial<Record<keyof SavedConnection, unknown>> | null;

    return typeof candidate?.name === "string" && typeof candidate.token === "string" && typeof candidate.url === "string";
};

const WEB_SCHEME = /^https?:\/\//iu;

/** The hosts plain `http://` is allowed for: the token never leaves this machine. */
const LOOPBACK_HOST = /^(?:(?:.+\.)?localhost|127(?:\.\d+){3}|\[::1\])$/u;

const trimSlashes = (url: string): string => {
    let trimmed = url;

    while (trimmed.endsWith("/")) {
        trimmed = trimmed.slice(0, -1);
    }

    return trimmed;
};

/** A host's `baseUrl` as an absolute URL. The client needs one for its socket, and a path means this page's origin. */
const hostUrl = (baseUrl: string | undefined): string => trimSlashes(new URL(resolveOrigin(baseUrl), resolveOrigin()).href);

/**
 * The worker URL an operator typed, or `undefined` when it is not one. A missing scheme is refused rather
 * than resolved: `app.example.com` would otherwise read as a path on this page and send the token there.
 * `http://` to another machine is refused as well, since the token would cross the network in the clear.
 */
const parseWorkerUrl = (input: string): string | undefined => {
    if (!WEB_SCHEME.test(input) || !URL.canParse(input)) {
        return undefined;
    }

    const { hostname, origin, pathname, protocol } = new URL(input);

    if (protocol === "http:" && !LOOPBACK_HOST.test(hostname)) {
        return undefined;
    }

    return trimSlashes(`${origin}${pathname}`);
};

/** The part of a URL that tells deployments apart: its host, plus the path a proxy routes by. */
const urlLabel = (url: string): string => {
    const { host, pathname } = new URL(url);

    return trimSlashes(`${host}${pathname}`);
};

const makeConnection = (connection: Omit<Connection, "id">): Connection => {
    return {
        ...connection,
        // A host entry and an operator's entry may share a name, and must not be taken for each other.
        id: JSON.stringify([connection.source === "host" ? "host" : "user", connection.name, connection.url]),
    };
};

const readSaved = (): SavedConnection[] => loadJsonArray<unknown>(SAVED_KEY).filter((entry) => isSavedConnection(entry));

/** An entry whose URL the add form would refuse is left out: storage can be edited, and its token must not go there either. */
const loadSavedConnections = (): Connection[] =>
    readSaved()
        .filter((entry) => parseWorkerUrl(entry.url) === entry.url)
        .map((entry) => makeConnection({ name: entry.name, source: "saved", token: entry.token, url: entry.url }));

/**
 * Save a connection on this device. Returns whether the browser kept it, since a blocked or full store
 * fails silently. Reads the list again first, so another tab's save is kept and its forget is not undone.
 */
const rememberConnection = (entry: SavedConnection): boolean => {
    saveJson(SAVED_KEY, [...readSaved().filter((saved) => saved.name !== entry.name), entry]);

    return readSaved().some((saved) => saved.name === entry.name && saved.token === entry.token);
};

const forgetConnection = (name: string): void => {
    const rest = readSaved().filter((saved) => saved.name !== name);

    if (rest.length === 0) {
        removeJson(SAVED_KEY);
    } else {
        saveJson(SAVED_KEY, rest);
    }
};

/** Studios mounted at different paths share the tab's storage, and each has its own choice. */
const choiceKey = (basePath = "/"): string => `${CHOICE_KEY}:${basePath}`;

/** What the operator chose in this tab, or `undefined` before the first choice. No `id` means they forgot the connection in use. */
const loadChoice = (basePath?: string): ConnectionChoice | undefined => {
    const [stored] = loadJsonArray<Partial<ConnectionChoice> | null>(choiceKey(basePath), "session");

    if (typeof stored !== "object" || stored === null) {
        return undefined;
    }

    return { id: typeof stored.id === "string" ? stored.id : undefined };
};

const saveChoice = (choice: ConnectionChoice, basePath?: string): void => {
    saveJson(choiceKey(basePath), [choice], "session");
};

/** Nothing reads these any more, so a tab left open across the upgrade would hold the token until it closes. */
const clearAbandonedKeys = (): void => {
    for (const key of ABANDONED_KEYS) {
        removeJson(key, "session");
    }
};

export {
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
};
export type { Connection, ConnectionChoice, StudioConnection };
