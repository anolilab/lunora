import { join } from "node:path";

import type { BuildConfig } from "@visulima/packem/config";
import { defineConfig } from "@visulima/packem/config";
import transformer from "@visulima/packem/transformer/esbuild";

// eslint-disable-next-line import/no-unused-modules -- consumed by packem CLI
export default defineConfig({
    externals: ["bun", "bun:sqlite"],
    hooks: {
        // Added to the entries packem detects from `exports`: the drivers are named only by `imports` in package.json, one per import
        // condition. Each ships as a file of its own, and the shared chunks keep the `#http` and `#sqlite` imports for the runtime (or the
        // app's bundler) to resolve.
        "build:before": (context): void => {
            for (const name of ["http.bun", "http.node", "sqlite.bun", "sqlite.node"]) {
                context.options.entries.push({
                    declaration: "compatible",
                    declarationExtensions: new Set(["d.mts"] as const),
                    esm: true,
                    fileAlias: `drivers/${name}`,
                    input: join(context.options.rootDir, "src/drivers", `${name}.ts`),
                    name: `drivers/${name}`,
                    runtime: "node",
                });
            }
        },
    },
    runtime: "node",
    rollup: {
        dts: {
            oxc: true,
        },
        license: {
            path: "./LICENSE.md",
        },
    },
    transformer,
    validation: {
        // `bun` is the runtime's own module, imported by the Bun drivers alone; it is not a dependency to declare.
        dependencies: { hoisted: { exclude: ["bun"] } },
    },
}) as BuildConfig;
