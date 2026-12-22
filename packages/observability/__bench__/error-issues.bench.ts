import { describe, test } from "vitest";

import createSqliteExec from "../__tests__/_helpers/node-sqlite";
import type { AlertRule } from "../src/alerts";
import { evaluateAlerts } from "../src/alerts";
import { appendRequestLogRows, buildRequestLogRow, readErrorIssues } from "../src/request-log";

/**
 * Grouping the request log's error rows into Issues, over 1000 error rows in 20 groups. Every row carries the
 * fingerprint captured when it was written.
 *
 * - **`readErrorIssues`** — backs the Studio Issues list and every `issue` alert rule. A row's stored fingerprint
 * is its group, so the error is fingerprinted again only where the title is read: a group's first row and a newer
 * sample. Fingerprinting every row makes this about four times slower.
 * - **alert tick, 5 `issue` rules** — `evaluateAlerts` reads the Issue set once per tick and shares it across the
 * rules; their writes touch only the alert tables. Reading it once per rule makes the tick several times slower,
 * and more so the more `issue` rules a shard declares.
 */

const ROWS = 1000;

const templates = [
    (n: number) => `Document users:${String(n)} not found while loading profile ${String(n * 7)}`,
    (n: number) => `Timeout after ${String(n)}ms calling https://api.example.com/v1/items/${String(n)}`,
    (n: number) => `Unique constraint failed on posts.slug = "post-${String(n)}"`,
    (n: number) => `Cannot read properties of undefined (reading 'id') at row ${String(n)}`,
    (n: number) => `Stripe error card_declined for cus_${String(n)}abc`,
    (n: number) => `Validation failed: args.email must be an email, got "user${String(n)}"`,
    (n: number) => `ECONNRESET on socket 10.0.${String(n % 255)}.${String(n % 200)}`,
    (n: number) => `Rate limit exceeded for key ${String(n)} (limit 100)`,
    (n: number) => `JSON parse error at position ${String(n)}`,
    (n: number) => `Quota exceeded for tenant org_${String(n)}`,
];

/** 10 message shapes across 2 function paths each: 20 Issues. */
const seeded = () => {
    const { sql } = createSqliteExec();

    appendRequestLogRows(
        sql,
        Array.from({ length: ROWS }, (_, index) =>
            buildRequestLogRow({
                durationMs: 3,
                errorMessage: (templates[index % templates.length] as (n: number) => string)(index % templates.length),
                functionPath: `mod${String(Math.floor(index / (ROWS / 2)))}:fn${String(index % templates.length)}`,
                outcome: "error",
                ts: 1_000_000 + index,
            }),
        ),
    );

    return sql;
};

describe("error Issues over 1000 error rows (20 groups)", () => {
    const readSql = seeded();

    if (readErrorIssues(readSql).length !== 20) {
        throw new Error("expected 20 Issues");
    }

    test("readErrorIssues", async ({ bench }) => {
        await bench("readErrorIssues", () => {
            readErrorIssues(readSql);
        }).run();
    });

    const alertSql = seeded();
    const rules: AlertRule[] = Array.from({ length: 5 }, (_, index) => {
        return { kind: "issue", name: `issues-${String(index)}`, severity: "high" };
    });
    let now = 2_000_000;

    // The first tick baselines the rules and creates the alert tables; measure the steady tick after it.
    evaluateAlerts(alertSql, rules, now);

    test("alert tick, 5 issue rules", async ({ bench }) => {
        await bench("alert tick, 5 issue rules", () => {
            now += 60_000;
            evaluateAlerts(alertSql, rules, now);
        }).run();
    });
});
