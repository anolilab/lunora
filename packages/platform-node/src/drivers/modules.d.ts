/**
 * The driver import, as `package.json`'s `imports` maps it by condition. Declared here rather than mapped in `tsconfig.json`'s
 * `paths`: esbuild and Bun follow `paths` too, so a bundle or a Bun process in this repository would get the driver named there
 * whatever its runtime.
 */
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
