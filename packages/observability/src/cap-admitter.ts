import type { SqlExec } from "@lunora/shard-engine";

import { runSql } from "./run-sql";

/**
 * Admission against a cap on the distinct keys of `table`: `true` when `key` is
 * already tracked or still fits under `max`. At the cap a new key is refused
 * rather than evicting one, so a flood of one-off keys cannot displace the
 * app's own.
 *
 * A key confirmed once costs no SQL afterwards; a first sight pays an indexed
 * lookup, and only a new key pays the `COUNT(*)`. The known set stays within
 * `max` because a refused key is never added. It is keyed weakly by storage
 * handle, so a fresh isolate after hibernation re-verifies.
 */
const createCapAdmitter = ({ keyColumn, max, table }: { keyColumn: string; max: number; table: string }): ((sql: SqlExec, key: string) => boolean) => {
    const knownKeys = new WeakMap<SqlExec, Set<string>>();

    return (sql, key) => {
        let known = knownKeys.get(sql);

        if (known === undefined) {
            known = new Set<string>();
            knownKeys.set(sql, known);
        }

        if (known.has(key)) {
            return true;
        }

        const alreadyTracked = runSql(sql, `SELECT 1 AS c FROM "${table}" WHERE ${keyColumn} = ? LIMIT 1`, key).toArray().length > 0;

        if (!alreadyTracked && runSql<{ n: number }>(sql, `SELECT COUNT(*) AS n FROM "${table}"`).one().n >= max) {
            return false;
        }

        known.add(key);

        return true;
    };
};

// eslint-disable-next-line import/prefer-default-export -- named export by repo convention (no default exports)
export { createCapAdmitter };
