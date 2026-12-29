import BetterSqlite3 from "better-sqlite3";

import type { SqliteDatabaseConstructor } from "./sqlite-types";

/** The Node driver: `better-sqlite3`, whose API the contract is a subset of. */
const Database: SqliteDatabaseConstructor = BetterSqlite3 as unknown as SqliteDatabaseConstructor;

export default Database;
