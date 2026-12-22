import { mysqlDialect, postgresDialect } from "../../src/global-dialect";
import { tryCreateMysqlHarness } from "./mysql-mem";
import createPgliteHarness from "./pglite-exec";
import type { Provisioned } from "./rename-race";

/** A real MySQL: `mysql-memory-server`, or the server `LUNORA_MYSQL_URL` names. */
const provisionMysql = async (): Promise<Provisioned> => {
    const { harness, unavailable } = await tryCreateMysqlHarness();

    return harness === undefined
        ? (unavailable ?? "mysqld is not available")
        : {
              close: async () => harness.close(),
              dialect: mysqlDialect,
              exec: harness.exec,
              query: async (statement) => harness.query(statement),
              quote: (identifier) => `\`${identifier}\``,
          };
};

/** An embedded Postgres, so the Postgres path runs where no server is configured. One connection: no lock contention to observe. */
const provisionPglite = async (): Promise<Provisioned> => {
    const harness = await createPgliteHarness();

    return {
        close: async () => harness.close(),
        dialect: postgresDialect,
        exec: harness.exec,
        query: async (statement) => harness.query(statement),
        quote: (identifier) => `"${identifier}"`,
    };
};

export { provisionMysql, provisionPglite };
