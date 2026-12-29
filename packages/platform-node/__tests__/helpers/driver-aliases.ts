import { fileURLToPath } from "node:url";

const runtime = process.versions["bun"] === undefined ? "node" : "bun";

/**
 * The driver sources for the runtime the tests run on. `package.json` maps the same names to `dist/`, by import condition, which
 * would test the last build instead of the source.
 */
const driverAliases = {
    "#http": fileURLToPath(new URL(`../../src/drivers/http.${runtime}.ts`, import.meta.url)),
    "#sqlite": fileURLToPath(new URL(`../../src/drivers/sqlite.${runtime}.ts`, import.meta.url)),
};

export default driverAliases;
