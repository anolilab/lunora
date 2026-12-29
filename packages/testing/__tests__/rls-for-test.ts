import type { Middleware, Policy } from "@lunora/server";
import { rls } from "@lunora/server";

/**
 * `rls()` under a permissive cast: the raw builder types `ctx.db` nominally, so `.use(rls(...))`
 * outside codegen's generated facade types is a type error.
 */
const rlsForTest = <Context>(policies: ReadonlyArray<Policy<Context>>, options?: { roles?: unknown }): Middleware<any, any> =>
    (rls as unknown as (p: ReadonlyArray<Policy<Context>>, o?: unknown) => Middleware<any, any>)(policies, options);

export default rlsForTest;
