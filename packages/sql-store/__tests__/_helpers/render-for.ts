import type { RenderedSql } from "@lunora/shard-engine";
import { renderSql } from "@lunora/shard-engine/sql";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { PgDialect } from "drizzle-orm/pg-core";

import asSql from "../../src/as-sql";
import type { SqlFragment } from "../../src/sql-fragment";

/** A `SqlDialect.render` for a fake dialect that borrows another engine's name, so statements quote and number the way that engine's do. */
const renderFor = (name: "mysql" | "postgres" | "sqlite"): ((query: SqlFragment) => RenderedSql) => {
    if (name === "sqlite") {
        return (query) => renderSql("sqlite", asSql(query));
    }

    const dialect = name === "postgres" ? new PgDialect() : new MySqlDialect();

    return (query) => {
        const { params, sql: text } = dialect.sqlToQuery(asSql(query));

        return { params, sql: text };
    };
};

export default renderFor;
