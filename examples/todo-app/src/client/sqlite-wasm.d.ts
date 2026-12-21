// The pinned build of the WebAssembly SQLite ships no type declarations. What it resolves to is what
// `createSqliteWasmEngine` takes, which names the slice of it the engine reads.
declare module "@sqlite.org/sqlite-wasm" {
    const sqlite3InitModule: (configuration?: object) => Promise<unknown>;

    export default sqlite3InitModule;
}
