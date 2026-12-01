import type { SQL } from "drizzle-orm";

import type { SqlFragment } from "./sql-fragment";

/** Every `SqlFragment` is a drizzle `SQL` (see its JSDoc); only the root-facing type forgets it. */
const asSql = (fragment: SqlFragment): SQL => fragment as SQL;

export default asSql;
