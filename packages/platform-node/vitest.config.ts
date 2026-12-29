import { fileURLToPath } from "node:url";

import { getVitestConfig } from "../../tools/get-vitest-config";

const runtime = process.versions["bun"] === undefined ? "node" : "bun";

/**
 * The driver sources for the runtime the tests run on. `package.json` maps the same names to `dist/`, by import condition, which
 * would test the last build instead of the source.
 */
export const driverAliases = {
    "#http": fileURLToPath(new URL(`src/drivers/http.${runtime}.ts`, import.meta.url)),
    "#sqlite": fileURLToPath(new URL(`src/drivers/sqlite.${runtime}.ts`, import.meta.url)),
};

/**
 * Lower floors than the repo default, deliberately — same rationale as
 * `platform-cloudflare`'s.
 *
 * This package is a spike (plan 234): a Node host over `better-sqlite3` plus
 * an in-process socket/directory/scheduler registry, built to run the
 * existing `@lunora/platform/conformance` TCK and discover contract gaps by
 * construction. Most branches are error paths and host-parity edge cases the
 * TCK exercises indirectly; raise these floors as the host hardens past spike
 * stage.
 */
export default getVitestConfig(
    { resolve: { alias: driverAliases }, test: { environment: "node" } },
    { branches: 60, functions: 80, lines: 84, statements: 84 },
);
