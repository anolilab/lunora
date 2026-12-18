import { definePolicies, definePolicy } from "@lunora/server";

/**
 * Row-level access for `access_users`: a visitor reads and writes only their own row. `ensureUser`
 * attaches these with `.use(rls(accessPolicies))`, which a `.rls("required")` schema needs before the
 * mutation can reach the table.
 */
export const accessPolicies = definePolicies([
    definePolicy({ on: "read", table: "access_users", when: ({ auth }) => ({ userId: auth.userId }) }),
    definePolicy({ on: "insert", table: "access_users", when: ({ auth, row }) => row?.["userId"] === auth.userId }),
    definePolicy({ on: "update", table: "access_users", when: ({ auth, row }) => row?.["userId"] === auth.userId }),
]);
