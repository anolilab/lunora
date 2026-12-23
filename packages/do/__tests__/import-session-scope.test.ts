/**
 * The staged-import session RPCs a named admin token can reach over `/_lunora/rpc`: the `$auth` section (every
 * auth-table row, password hashes and second factors included) is root-only, and a session belongs to the
 * caller that opened it.
 */
import { ADMIN_FUNCTIONS } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ADMIN_SIGNAL_HEADER, mintAdminSignal } from "../../../shared/admin-token";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

const ROOT = "root-admin-token";

class TestShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- override stub; these tests only call admin RPCs
    public override async handleRpc(): Promise<unknown> {
        throw new Error("handleRpc not used in this test");
    }
}
const SESSION = "nightly-restore";

const rpc = (functionPath: string, args: Record<string, unknown>, headers: Record<string, string>): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args, functionPath }),
        headers: { "content-type": "application/json", ...headers },
        method: "POST",
    });

const asRoot = (functionPath: string, args: Record<string, unknown> = {}): Request => rpc(functionPath, args, { authorization: `Bearer ${ROOT}` });

const asNamed = async (functionPath: string, args: Record<string, unknown> = {}): Promise<Request> =>
    rpc(functionPath, args, { [ADMIN_SIGNAL_HEADER]: await mintAdminSignal(ROOT, "ci") });

const body = async (response: Response): Promise<{ error?: { code?: string }; result?: any }> => response.json();

const ROOT_AUTH_ROW = { doc: { row: { id: "acc-1", password: "$argon2id$root-hash", userId: "u-1" }, table: "account" }, line: 2, table: "$auth" };

const statusOf = async (pending: Promise<Response>): Promise<number> => {
    const response = await pending;

    return response.status;
};

const codeOf = async (response: Response): Promise<string | undefined> => {
    const parsed = await body(response);

    return parsed.error?.code;
};

const namedAs = async (name: string, functionPath: string, args: Record<string, unknown> = {}): Promise<Request> =>
    rpc(functionPath, args, { [ADMIN_SIGNAL_HEADER]: await mintAdminSignal(ROOT, name) });

describe("import session RPCs: root-only auth section and per-caller sessions", () => {
    let harness: ReturnType<typeof createSqliteExec>;
    let shard: ShardDO;
    let generation: string;

    beforeEach(async () => {
        harness = createSqliteExec();
        shard = new TestShard({ getWebSockets: () => [], id: { name: "__root__" }, storage: { sql: harness.sql } } as unknown as ShardDOState, {
            LUNORA_ADMIN_TOKEN: ROOT,
        });

        // What the worker's stageImport does for a root operator whose file carries `$auth`.
        const opened = await body(
            await shard.fetch(
                asRoot(ADMIN_FUNCTIONS.importManifest, {
                    begin: true,
                    op: "touch",
                    received: 1,
                    sections: ["auth"],
                    session: SESSION,
                    shards: ["__root__"],
                    tables: [],
                }),
            ),
        );

        generation = opened.result.manifest.generation as string;

        await shard.fetch(asRoot(ADMIN_FUNCTIONS.importStage, { generation, rows: [ROOT_AUTH_ROW], session: SESSION, tables: [] }));
    });

    afterEach(() => {
        harness.close();
    });

    const rootAuthPage = async (): Promise<unknown[]> => {
        const page = await body(await shard.fetch(asRoot(ADMIN_FUNCTIONS.importStagedRows, { generation, sections: ["$auth"], session: SESSION })));

        return page.result.rows;
    };

    it("control: the root token pages its staged $auth rows, and a named token is refused a root-only op", async () => {
        expect.hasAssertions();

        await expect(rootAuthPage()).resolves.toHaveLength(1);
        await expect(statusOf(shard.fetch(await asNamed(ADMIN_FUNCTIONS.createAdminToken, { digest: "d".repeat(64), name: "ci2" })))).resolves.toBe(403);
    });

    it("refuses a named token the staged $auth rows of the root's session", async () => {
        expect.hasAssertions();

        const response = await shard.fetch(await asNamed(ADMIN_FUNCTIONS.importStagedRows, { generation, sections: ["$auth"], session: SESSION }));

        expect(response.status).toBe(403);
        await expect(codeOf(response)).resolves.toBe("ADMIN_ROOT_REQUIRED");
    });

    it("refuses a named token the manifest of the root's session", async () => {
        expect.hasAssertions();

        const response = await shard.fetch(await asNamed(ADMIN_FUNCTIONS.importManifest, { op: "get", session: SESSION }));

        expect(response.status).toBe(403);
    });

    it("refuses a named token planting an $auth row, in the root's session or a session of its own", async () => {
        expect.hasAssertions();

        const planted = { doc: { row: { id: "acc-2", password: "$argon2id$attacker-hash" }, table: "account" }, line: 3, table: "$auth" };
        const intoRoot = await shard.fetch(await asNamed(ADMIN_FUNCTIONS.importStage, { generation, rows: [planted], session: SESSION, tables: [] }));
        const opened = await body(
            await shard.fetch(await namedAs("ci", ADMIN_FUNCTIONS.importManifest, { begin: true, op: "touch", session: "mine", tables: [] })),
        );
        const intoOwn = await shard.fetch(
            await namedAs("ci", ADMIN_FUNCTIONS.importStage, { generation: opened.result.manifest.generation, rows: [planted], session: "mine", tables: [] }),
        );

        expect([intoRoot.status, intoOwn.status]).toStrictEqual([403, 403]);
        await expect(rootAuthPage()).resolves.toHaveLength(1);
    });

    it("refuses a named token an auth section in a manifest touch", async () => {
        expect.hasAssertions();

        const response = await shard.fetch(
            await namedAs("ci", ADMIN_FUNCTIONS.importManifest, { begin: true, op: "touch", sections: ["auth"], session: "mine", tables: [] }),
        );

        expect(response.status).toBe(403);
    });

    it("refuses a named token every step of the root's session", async () => {
        expect.hasAssertions();

        const steps: [string, Record<string, unknown>][] = [
            [ADMIN_FUNCTIONS.importStage, { generation, rows: [], session: SESSION, tables: [] }],
            [ADMIN_FUNCTIONS.importStagedRows, { generation, session: SESSION }],
            [ADMIN_FUNCTIONS.importManifest, { op: "advance", session: SESSION, state: "aborting" }],
            [ADMIN_FUNCTIONS.importManifest, { begin: true, op: "touch", session: SESSION, tables: [] }],
            [ADMIN_FUNCTIONS.importAbort, { generation, session: SESSION }],
            [ADMIN_FUNCTIONS.importCommit, { generation, session: SESSION, tables: [] }],
        ];

        for (const [functionPath, args] of steps) {
            // eslint-disable-next-line no-await-in-loop -- one call at a time keeps the session's state in order
            await expect(statusOf(shard.fetch(await namedAs("ci", functionPath, args))), functionPath).resolves.toBe(403);
        }

        await expect(rootAuthPage()).resolves.toHaveLength(1);
    });

    it("lets a named token run an ordinary session of its own end to end, and refuses a second named token", async () => {
        expect.hasAssertions();

        const opened = await body(
            await shard.fetch(await namedAs("ci", ADMIN_FUNCTIONS.importManifest, { begin: true, op: "touch", session: "mine", tables: ["notes"] })),
        );
        const own = opened.result.manifest.generation as string;
        const row = { doc: { _id: "n1", body: "x" }, line: 1, table: "notes" };
        const staged = await body(
            await shard.fetch(await namedAs("ci", ADMIN_FUNCTIONS.importStage, { generation: own, rows: [row], session: "mine", tables: ["notes"] })),
        );

        expect(staged.result.staged).toStrictEqual({ notes: 1 });

        await shard.fetch(await namedAs("ci", ADMIN_FUNCTIONS.importManifest, { begin: false, op: "touch", session: "mine", tables: ["notes"] }));

        const other = await shard.fetch(await namedAs("ci-2", ADMIN_FUNCTIONS.importStagedRows, { generation: own, sections: ["notes"], session: "mine" }));

        expect(other.status).toBe(403);
        await expect(codeOf(other)).resolves.toBe("FORBIDDEN");

        const advanced = await body(
            await shard.fetch(await namedAs("ci", ADMIN_FUNCTIONS.importManifest, { batches: 1, op: "advance", session: "mine", state: "committing" })),
        );

        expect(advanced.result.manifest.state).toBe("committing");

        const page = await body(
            await shard.fetch(await namedAs("ci", ADMIN_FUNCTIONS.importStagedRows, { generation: own, sections: ["notes"], session: "mine" })),
        );

        expect(page.result.rows).toHaveLength(1);
        // The root token may clear a session a named token left behind.
        await expect(statusOf(shard.fetch(asRoot(ADMIN_FUNCTIONS.importAbort, { generation: own, session: "mine" })))).resolves.toBe(200);
    });

    it("refuses a stage that did not begin on the manifest, since the commit's batch check would not see it", async () => {
        expect.hasAssertions();

        const opened = await body(await shard.fetch(asRoot(ADMIN_FUNCTIONS.importManifest, { begin: true, op: "touch", session: "plain", tables: ["notes"] })));

        await shard.fetch(asRoot(ADMIN_FUNCTIONS.importManifest, { begin: false, op: "touch", session: "plain", tables: ["notes"] }));

        const late = await shard.fetch(
            asRoot(ADMIN_FUNCTIONS.importStage, {
                generation: opened.result.manifest.generation,
                rows: [{ doc: { _id: "n2" }, line: 1, table: "notes" }],
                session: "plain",
                tables: ["notes"],
            }),
        );

        expect(late.status).toBe(409);
    });
});

/** A shard whose append import writes a row and then throws, as a batch with an unusable later row does. */
class ThrowingImportShard extends TestShard {
    // eslint-disable-next-line class-methods-use-this -- override stub that only throws
    protected override async runShardImport(): Promise<never> {
        throw new TypeError("row 2 blew up after row 1 landed");
    }
}

describe("importShard that throws partway", () => {
    it("records the audit entry before answering the error, so rows written before it are not unaudited", async () => {
        expect.hasAssertions();

        const harness = createSqliteExec();
        const failing = new ThrowingImportShard(
            { getWebSockets: () => [], id: { name: "__root__" }, storage: { sql: harness.sql } } as unknown as ShardDOState,
            {
                LUNORA_ADMIN_TOKEN: ROOT,
            },
        );

        const response = await failing.fetch(asRoot(ADMIN_FUNCTIONS.importShard, { rows: [{ doc: { body: "x" }, table: "notes" }] }));
        const audit = await body(await failing.fetch(asRoot(ADMIN_FUNCTIONS.getAuditLog)));

        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(audit.result.entries.map((entry: { op: string }) => entry.op)).toContain("importShard");

        harness.close();
    });

    it("control: a dry run that throws records nothing, since it wrote nothing", async () => {
        expect.hasAssertions();

        const harness = createSqliteExec();
        const failing = new ThrowingImportShard(
            { getWebSockets: () => [], id: { name: "__root__" }, storage: { sql: harness.sql } } as unknown as ShardDOState,
            {
                LUNORA_ADMIN_TOKEN: ROOT,
            },
        );

        await failing.fetch(asRoot(ADMIN_FUNCTIONS.importShard, { dryRun: true, rows: [{ doc: { body: "x" }, table: "notes" }] }));

        const audit = await body(await failing.fetch(asRoot(ADMIN_FUNCTIONS.getAuditLog)));

        expect(audit.result.entries.map((entry: { op: string }) => entry.op)).not.toContain("importShard");

        harness.close();
    });
});
