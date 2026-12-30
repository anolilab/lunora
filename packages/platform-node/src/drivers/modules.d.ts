/**
 * The driver import, as `package.json`'s `imports` maps it by condition. Declared here rather than mapped in `tsconfig.json`'s
 * `paths`: esbuild and Bun follow `paths` too, so a bundle or a Bun process in this repository would get the driver named there
 * whatever its runtime.
 */
declare module "#http" {
    const startHttpListener: import("./http-types").StartHttpListener;

    export default startHttpListener;
}

declare module "#sqlite" {
    const Database: import("./sqlite-types").SqliteDatabaseConstructor;

    export default Database;
}

/**
 * The parts of Bun's own modules the Bun drivers use.
 *
 * Declared here rather than taken from `@types/bun`, which replaces the global `fetch`, `Request` and `WebSocket` types for the
 * whole program and so changes what the shared host code, which also runs on Node, is checked against.
 */
declare module "bun" {
    /** An upgraded connection. `send` answers -1 for a frame it queued behind others and 0 for one it dropped. */
    export interface ServerWebSocket<Data> {
        close: (code?: number, reason?: string) => void;
        readonly data: Data;
        getBufferedAmount: () => number;
        send: (data: ArrayBufferLike | ArrayBufferView | Blob | string) => number;
        terminate: () => void;
    }

    export interface Server<Data> {
        readonly port: number;
        /** The client's address, or `null` once the response has reached the socket in full or the client is gone. */
        requestIP: (request: Request) => { address: string } | null;
        /** Stop listening. Resolves once every connection has ended, which `true` does at once. */
        stop: (closeActiveConnections?: boolean) => Promise<void>;
        /** Set how long the connection of `request` may be silent, in seconds up to 255. `0` lifts the limit, for later requests on it too. */
        timeout: (request: Request, seconds: number) => void;
        upgrade: (request: Request, options: { data: Data }) => boolean;
    }

    export const serve: <Data>(options: {
        development: boolean;
        fetch: (request: Request, server: Server<Data>) => Promise<Response | undefined> | Response | undefined;
        hostname: string;
        idleTimeout: number;
        maxRequestBodySize: number;
        port: number;
        reusePort: boolean;
        websocket: {
            backpressureLimit: number;
            close: (socket: ServerWebSocket<Data>, code: number, reason: string) => void;
            drain: (socket: ServerWebSocket<Data>) => void;
            idleTimeout: number;
            maxPayloadLength: number;
            message: (socket: ServerWebSocket<Data>, message: Buffer | string) => void;
            open: (socket: ServerWebSocket<Data>) => void;
        };
    }) => Server<Data>;
}

declare module "bun:sqlite" {
    export const constants: { readonly SQLITE_FCNTL_PERSIST_WAL: number };

    export interface Statement {
        all: (...parameters: unknown[]) => unknown[];
        readonly columnNames: string[];
        finalize: () => void;
        get: (...parameters: unknown[]) => unknown;
        iterate: (...parameters: unknown[]) => IterableIterator<unknown>;
        readonly reader: boolean;
        readonly readonly: boolean;
        run: (...parameters: unknown[]) => { changes: number; lastInsertRowid: bigint | number };
        values: (...parameters: unknown[]) => unknown[][];
    }

    export interface Database {
        close: (throwOnError?: boolean) => void;
        exec: (source: string) => unknown;
        fileControl: (operation: number, value: number) => number;
        function: (name: string, implementation: (...parameters: never[]) => unknown) => void;
        readonly inTransaction: boolean;
        prepare: (source: string) => Statement;
    }

    export const Database: new (path: string, options?: { create?: boolean; readwrite?: boolean; strict?: boolean }) => Database;
}
