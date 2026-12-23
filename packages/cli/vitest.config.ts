import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { getVitestConfig } from "../../tools/get-vitest-config";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "__tests__", "fixtures", "registry-runtime");

// The shipped `registry/` items are copy-in source for a USER's project, so they
// import three specifiers that do not resolve inside this package: the module
// codegen emits there (`#lunora/_generated/server.js`), the Workers runtime
// (`cloudflare:workers`), and packages this one does not depend on. Aliasing them
// to runtime stubs is what lets `registry-backup-item.test.ts` actually execute an
// item instead of asserting on its source text. Nothing under `src/` imports any
// of these, so the aliases are inert for every other suite.
const registryItemAliases = {
    "#lunora/_generated/server.js": join(fixtures, "generated-server.ts"),
    "#lunora/_generated/internal.js": join(fixtures, "generated-internal.ts"),
    // The scaffolded auth file reaches codegen's `internal` by relative path.
    "../_generated/internal": join(fixtures, "generated-internal.ts"),
    // Resolved from this package, because the items sit outside it and would look for it from `registry/`.
    // Ahead of `@lunora/server`, whose alias would otherwise take its subpaths too: `@lunora/testing` imports this one.
    "@lunora/server/in-process": fileURLToPath(import.meta.resolve("@lunora/server/in-process")),
    "@lunora/errors": fileURLToPath(import.meta.resolve("@lunora/errors")),
    "@lunora/payment": fileURLToPath(import.meta.resolve("@lunora/payment")),
    "@lunora/server": fileURLToPath(import.meta.resolve("@lunora/server")),
    "@lunora/ratelimit": join(fixtures, "lunora-ratelimit.ts"),
    // The items' `rls(...)` steps and policies; the builder stub drops `.use(...)`, so only the policy lists are built.
    "@lunora/server": fileURLToPath(import.meta.resolve("@lunora/server")),
    "@lunora/storage": join(fixtures, "lunora-storage.ts"),
    "better-auth/api": join(fixtures, "better-auth-api.ts"),
    "cloudflare:workers": join(fixtures, "cloudflare-workers.ts"),
};

// `doctor` and `deploy` read the account's Durable Object class count from the
// Cloudflare API whenever a token is in the environment (plan 462). A developer's
// or CI's real token must never reach the API from a test, so it is blanked here
// and the suites that exercise the check inject their own `fetch`.
//
// ratchet: below the default floor; raise as coverage improves.
export default getVitestConfig(
    { resolve: { alias: registryItemAliases }, test: { env: { CLOUDFLARE_API_TOKEN: "" }, environment: "node" } },
    { branches: 60, functions: 65, lines: 75, statements: 75 },
);
