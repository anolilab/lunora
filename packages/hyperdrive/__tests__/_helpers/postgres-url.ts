import postgres from "postgres";

import { fromPostgresJs } from "../../src/create-hyperdrive";
import { postgresDialect } from "../../src/global-dialect";
import { buildPgExec } from "../../src/global-exec";
import type { Provisioned } from "./rename-race";

/**
 * A Postgres server named by `LUNORA_POSTGRES_URL`: a `postgres://` URL that carries the server's credentials. The suites
 * that need a real server, not the embedded pglite, skip without it; the `test-postgres` CI job sets it.
 */
const POSTGRES_URL = process.env["LUNORA_POSTGRES_URL"] ?? "";

/** A database of its own on the server, so the case's tables never meet another suite's. */
const provisionPostgres = async (max = 4): Promise<Provisioned> => {
    if (POSTGRES_URL === "") {
        return "LUNORA_POSTGRES_URL is not set";
    }

    const url = new URL(POSTGRES_URL);
    const database = `lunora_rename_${String(process.pid)}_${crypto.randomUUID().slice(0, 8)}`;
    const quiet = { fetch_types: false, onnotice: () => {} };
    const admin = postgres(url.href, { ...quiet, max: 1 });

    await admin.unsafe(`CREATE DATABASE "${database}"`);

    url.pathname = `/${database}`;

    const client = postgres(url.href, { ...quiet, max });

    return {
        close: async () => {
            await client.end();
            await admin.unsafe(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
            await admin.end();
        },
        contend: async () => {
            try {
                await client.begin(async (other) => other.unsafe(`LOCK TABLE "memos" IN ROW EXCLUSIVE MODE NOWAIT`));
            } catch (error) {
                return (error as { code?: string }).code;
            }

            return undefined;
        },
        dialect: postgresDialect,
        exec: buildPgExec(fromPostgresJs(() => client as never)),
        query: async (statement) => [...(await client.unsafe(statement))] as Record<string, unknown>[],
        quote: (identifier) => `"${identifier}"`,
    };
};

export { POSTGRES_URL, provisionPostgres };
