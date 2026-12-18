/**
 * The test entry-point Worker for the package's workerd suite. The package has no bindings: the suite needs a
 * Worker only to boot the runtime and load the `.wasm` imports as precompiled modules.
 */
export default {
    fetch: async (): Promise<Response> => new Response("og workerd test worker", { status: 404 }),
};
