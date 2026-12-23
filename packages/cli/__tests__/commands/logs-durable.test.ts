import type { PipelineLogRow } from "@lunora/runtime";
import { afterEach, describe, expect, it, vi } from "vitest";

import { runDurableLogsCommand } from "../../src/commands/logs/durable";
import type { Logger } from "../../src/util/logger";

const logger: Logger = { error: () => undefined, info: () => undefined, success: () => undefined, warn: () => undefined };

const environment = { R2_SQL_ACCOUNT_ID: "acct", R2_SQL_BUCKET: "bucket", R2_SQL_TOKEN: "tok" };

const baseRow: PipelineLogRow = {
    fields: "{}",
    functionPath: "posts:create",
    level: "info",
    message: "user signed up",
    shardKey: "",
    spanId: "",
    traceId: "",
    ts: 1_700_000_000_000,
    userId: "",
};

/** The R2 SQL REST endpoint, answering one page that holds `row`. */
const fetchReturning = (row: Partial<PipelineLogRow>): typeof globalThis.fetch =>
    vi.fn<typeof globalThis.fetch>(() => Promise.resolve(Response.json({ errors: [], result: { rows: [{ ...baseRow, ...row }] }, success: true })));

/** Everything the command wrote to stdout for one archived row. */
const printed = async (row: Partial<PipelineLogRow>, ndjson = false): Promise<string> => {
    const writes: string[] = [];

    vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
        writes.push(String(chunk));

        return true;
    });

    const result = await runDurableLogsCommand({ environment, fetch: fetchReturning(row), logger, ndjson, table: "logs" });

    expect(result.code).toBe(0);

    return writes.join("");
};

describe("lunora logs --durable: terminal control characters in archived rows", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("prints a plain row as one table line", async () => {
        expect.assertions(2);

        await expect(printed({})).resolves.toBe("2023-11-14T22:13:20.000Z  INFO   posts:create  user signed up\n");
    });

    it("strips an ESC-led OSC 52 clipboard write and a CSI line erase from the message", async () => {
        expect.assertions(2);

        // OSC 52 writes "pwned" to the operator's clipboard; CSI 2K + CR then erase the line it sits on.
        await expect(printed({ message: "hello \u001B]52;c;cHduZWQ=\u0007\u001B[2K\r" })).resolves.toBe(
            "2023-11-14T22:13:20.000Z  INFO   posts:create  hello ]52;c;cHduZWQ=[2K\n",
        );
    });

    it("strips a C1 CSI (U+009B), which some terminals honour without an ESC", async () => {
        expect.assertions(2);

        await expect(printed({ message: "a\u009B2Jb" })).resolves.toBe("2023-11-14T22:13:20.000Z  INFO   posts:create  a2Jb\n");
    });

    it("does not let a newline in the message forge a second row", async () => {
        expect.assertions(2);

        const out = await printed({ message: "ok\n2023-11-14T22:13:20.000Z  ERROR  billing:charge  card declined" });

        expect(out.split("\n").filter((line) => line !== "")).toHaveLength(1);
    });

    it("strips control characters from functionPath and level too", async () => {
        expect.assertions(2);

        // The reader casts the stored `level` cell rather than checking it, so an archive can hold any string there.
        await expect(printed({ functionPath: "posts:\u001B]8;;https://x.test\u0007create", level: "in\u001Bfo" as PipelineLogRow["level"] })).resolves.toBe(
            "2023-11-14T22:13:20.000Z  INFO   posts:]8;;https://x.testcreate  user signed up\n",
        );
    });

    it("keeps a tab in the message readable", async () => {
        expect.assertions(2);

        await expect(printed({ message: "a\tb" })).resolves.toBe("2023-11-14T22:13:20.000Z  INFO   posts:create  a\tb\n");
    });

    it("escapes every control in --ndjson output, including the C1 and BIDI ones JSON.stringify leaves raw, losslessly", async () => {
        expect.assertions(3);

        const message = "hello \u001B]52;c;cHduZWQ=\u0007 \u009B2J \u202Eok";
        const out = await printed({ message }, true);

        expect(["\u0007", "\u001B", "\u009B", "\u202E"].filter((char) => out.includes(char))).toStrictEqual([]);
        expect((JSON.parse(out) as PipelineLogRow).message).toBe(message);
    });
});
