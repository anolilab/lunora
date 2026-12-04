import { build } from "esbuild";
await build({
    entryPoints: ["app/main.jsx", "app/variant.jsx"],
    bundle: true,
    format: "esm",
    jsx: "automatic",
    outdir: "app",
    define: { "process.env.NODE_ENV": '"production"' },
    loader: { ".css": "css" },
    logLevel: "warning",
});
