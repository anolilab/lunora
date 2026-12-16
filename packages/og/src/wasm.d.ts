// workerd and the Cloudflare bundlers (wrangler, @cloudflare/vite-plugin) load a `.wasm` import as a
// precompiled `WebAssembly.Module`, the only form workerd instantiates: it refuses to compile bytes at runtime.
declare module "*.wasm" {
    const module: WebAssembly.Module;

    export default module;
}
