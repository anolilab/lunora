/* eslint-disable no-secrets/no-secrets -- fixtures intentionally contain placeholder secret-like strings */
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import type { Server } from "node:net";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MINTABLE_SECRET_KEYS, mintableSecretKeysFor, renameSource } from "../src/package-secrets-registry";
import type { ScaffoldPlan } from "../src/scaffold-dev-variables";
import {
    ensureDevVariables,
    fillDevSecrets,
    isPlaceholderValue,
    planDevSecretsFill,
    planDevVariablesAugment,
    planDevVariablesScaffold,
} from "../src/scaffold-dev-variables";

/**
 * A hook fired from inside a mocked `statSync`, right before it returns —
 * lets a test simulate a concurrent peer's write landing exactly between the
 * source's pre-write read and its pre-rename re-check. `undefined` (the
 * default) makes the mock behave exactly like the real `statSync`.
 */
let onStatSync: (() => void) | undefined;

/**
 * Fired right before the final publish step (`renameSync` or `linkSync`) runs,
 * after the pre-write existence re-check — lets a test land a peer's file in
 * that exact window.
 */
let onBeforePublish: (() => void) | undefined;

/**
 * When set, `linkSync` throws this instead of linking — simulates a filesystem
 * without hard links (`EPERM` / `ENOTSUP`) or any other link failure.
 */
let linkError: NodeJS.ErrnoException | undefined;

/** Fired with the path right before `openSync` opens it — lets a test remove a file between its selection and its read. */
let onOpenSync: ((path: string) => void) | undefined;

// eslint-disable-next-line vitest/prefer-import-in-mock -- `vi.mock(import("node:fs"), ...)` type-checks the mock's shape too strictly against `statSync`'s (Stats | BigIntStats | undefined) overloads
vi.mock("node:fs", async (importOriginal) => {
    const actual = await importOriginal<typeof import("node:fs")>();

    return {
        ...actual,
        linkSync: (...args: Parameters<typeof actual.linkSync>): void => {
            onBeforePublish?.();

            if (linkError) {
                throw linkError;
            }

            actual.linkSync(...args);
        },
        openSync: (...args: Parameters<typeof actual.openSync>): number => {
            onOpenSync?.(String(args[0]));

            return actual.openSync(...args);
        },
        renameSync: (...args: Parameters<typeof actual.renameSync>): void => {
            onBeforePublish?.();
            actual.renameSync(...args);
        },
        statSync: (...args: Parameters<typeof actual.statSync>) => {
            onStatSync?.();

            return actual.statSync(...args);
        },
    };
});

/** Deterministic stand-in for `crypto.randomBytes(n).toString("hex")`. */
const fixedHex = (bytes: number): string => "a".repeat(bytes * 2);

/** The `confirm` dependency signature, for typing `vi.fn()` mocks. */
type Confirm = (message: string) => Promise<boolean>;

/**
 * Narrow a {@link ScaffoldPlan} to its `generate` variant, failing the test
 * unconditionally if it isn't. Keeps the status check out of the test body so
 * the discriminant assertion stays unconditional.
 */
const generatePlan = (plan: ScaffoldPlan): Extract<ScaffoldPlan, { status: "generate" }> => {
    expect(plan.status).toBe("generate");

    return plan as Extract<ScaffoldPlan, { status: "generate" }>;
};

const EXAMPLE = `# Local dev secrets (gitignored).
# Generate a strong secret with: openssl rand -hex 32

AUTH_SECRET="replace-with-openssl-rand-hex-32"

# Base URL — not a secret, copied verbatim.
AUTH_URL="http://localhost:5173"

STORAGE_SIGNING_SECRET="replace-with-openssl-rand-hex-32"
LUNORA_ADMIN_TOKEN="replace-with-openssl-rand-hex-32"
`;

describe("isPlaceholderValue", () => {
    it("detects genuine placeholders (empty, angle-bracketed, and standalone markers)", () => {
        expect.assertions(8);

        expect(isPlaceholderValue("")).toBe(true);
        expect(isPlaceholderValue("   ")).toBe(true);
        expect(isPlaceholderValue("<your-key>")).toBe(true);
        expect(isPlaceholderValue("TODO")).toBe(true);
        expect(isPlaceholderValue("change-me")).toBe(true);
        expect(isPlaceholderValue("xxx")).toBe(true);
        // Marker as a token bounded by separators within a larger value.
        expect(isPlaceholderValue("replace-with-openssl-rand-hex-32")).toBe(true);
        expect(isPlaceholderValue("CHANGE_THIS")).toBe(true);
    });

    it("preserves prefix markers (`your-` / `your_`)", () => {
        expect.assertions(2);

        expect(isPlaceholderValue("your-api-key")).toBe(true);
        expect(isPlaceholderValue("your_secret_token")).toBe(true);
    });

    it("does not match a real value that merely contains a marker as a substring", () => {
        expect.assertions(5);

        // `todo` ⊂ `todoist`, but it is not a standalone token here.
        expect(isPlaceholderValue("https://todoist.com/hooks/abc")).toBe(false);
        // `example` ⊂ `examples`, glued to the rest of the word.
        expect(isPlaceholderValue("examplesoflife")).toBe(false);
        // `xxx` ⊂ a real-looking token with no boundary around it.
        expect(isPlaceholderValue("axxxk3yliteral")).toBe(false);
        // A 64-hex-char generated secret must never read as a placeholder.
        expect(isPlaceholderValue("a".repeat(64))).toBe(false);
        // `your` without the trailing separator is not the `your-`/`your_` prefix.
        expect(isPlaceholderValue("yourealthing")).toBe(false);
    });
});

describe("planDevVariablesScaffold", () => {
    it("reports `exists` when .dev.vars is already present", () => {
        expect.assertions(1);

        const plan = planDevVariablesScaffold({ devVarsExists: true, exampleContent: EXAMPLE });

        expect(plan.status).toBe("exists");
    });

    it("reports `no-example` when there is nothing to scaffold from", () => {
        expect.assertions(1);

        const plan = planDevVariablesScaffold({ devVarsExists: false, exampleContent: undefined });

        expect(plan.status).toBe("no-example");
    });

    it("fills secret-like placeholders with random hex and lists the generated keys", () => {
        expect.assertions(5);

        const plan = generatePlan(planDevVariablesScaffold({ devVarsExists: false, exampleContent: EXAMPLE, randomHex: fixedHex }));

        expect(plan.generatedKeys).toStrictEqual(["AUTH_SECRET", "STORAGE_SIGNING_SECRET", "LUNORA_ADMIN_TOKEN"]);
        // Secret keys get a fresh 64-char hex value.
        expect(plan.content).toContain(`AUTH_SECRET="${"a".repeat(64)}"`);
        // Non-secret values and comments are preserved verbatim.
        expect(plan.content).toContain('AUTH_URL="http://localhost:5173"');
        expect(plan.content).toContain("# Generate a strong secret with: openssl rand -hex 32");
    });

    it("mints LUNORA_RELAY_SECRET from its placeholder, so a shard-registry app boots from a fresh scaffold", () => {
        expect.assertions(2);

        const example = 'LUNORA_RELAY_SECRET="replace-with-openssl-rand-hex-32"\n';
        const plan = generatePlan(planDevVariablesScaffold({ devVarsExists: false, exampleContent: example, randomHex: fixedHex }));

        expect(plan.content).toContain(`LUNORA_RELAY_SECRET="${"a".repeat(64)}"`);
    });

    it("catches common placeholder conventions beyond the example's own (todo / placeholder / change_this)", () => {
        expect.assertions(2);

        const plan = generatePlan(
            planDevVariablesScaffold({
                devVarsExists: false,
                exampleContent: 'AUTH_SECRET="TODO"\nSTORAGE_SIGNING_SECRET="PLACEHOLDER"\nLUNORA_ADMIN_TOKEN="CHANGE_THIS"\n',
                randomHex: fixedHex,
            }),
        );

        // All three are placeholders for registry secrets → all regenerated.
        expect(plan.generatedKeys).toStrictEqual(["AUTH_SECRET", "STORAGE_SIGNING_SECRET", "LUNORA_ADMIN_TOKEN"]);
    });

    it("leaves a secret-NAMED key the registry does not know unfilled, however placeholder-looking", () => {
        expect.assertions(4);

        const plan = generatePlan(
            planDevVariablesScaffold({
                devVarsExists: false,
                // Neither key is in the registry, so neither is one Lunora can mint:
                // a random value would be rejected by the provider at runtime AND
                // would hide the gap from `lunora doctor`.
                exampleContent: 'OPENAI_API_KEY="<your-openai-api-key>"\nGITHUB_CLIENT_SECRET=""\nAUTH_SECRET="TODO"\n',
                randomHex: fixedHex,
            }),
        );

        expect(plan.generatedKeys).toStrictEqual(["AUTH_SECRET"]);
        expect(plan.content).toContain('OPENAI_API_KEY="<your-openai-api-key>"');
        expect(plan.content).toContain('GITHUB_CLIENT_SECRET=""');
    });

    it("leaves a secret-like key alone when the example already pins a real value", () => {
        expect.assertions(3);

        const plan = generatePlan(
            planDevVariablesScaffold({
                devVarsExists: false,
                exampleContent: 'SHARED_TOKEN="abc123def456"\n', // secret-scanner:allow -- test fixture, not a real credential
                randomHex: fixedHex,
            }),
        );

        expect(plan.generatedKeys).toStrictEqual([]);
        expect(plan.content).toContain('SHARED_TOKEN="abc123def456"'); // secret-scanner:allow -- test fixture, not a real credential
    });

    it("never mints provider-issued keys — their placeholders survive so they stay detectable as unfilled", () => {
        expect.assertions(5);

        const plan = generatePlan(
            planDevVariablesScaffold({
                devVarsExists: false,
                // RESEND_API_KEY / STRIPE_SECRET_KEY are provider-issued (in the registry with `<…>`
                // placeholders): Lunora cannot mint a valid value, so they must be left verbatim.
                exampleContent:
                    'RESEND_API_KEY="<your-resend-api-key>"\nSTRIPE_SECRET_KEY="<your-stripe-secret-key>"\nAUTH_SECRET="replace-with-openssl-rand-hex-32"\n',
                randomHex: fixedHex,
            }),
        );

        // Only the locally-mintable AUTH_SECRET is generated; the provider keys are untouched.
        expect(plan.generatedKeys).toStrictEqual(["AUTH_SECRET"]);
        expect(plan.content).toContain('RESEND_API_KEY="<your-resend-api-key>"');
        expect(plan.content).toContain('STRIPE_SECRET_KEY="<your-stripe-secret-key>"');
        // The provider placeholders remain detectable as unfilled by `lunora doctor`.
        expect(isPlaceholderValue("<your-resend-api-key>")).toBe(true);
    });

    it("does not regenerate a real secret whose value merely contains a marker substring", () => {
        expect.assertions(4);

        const plan = generatePlan(
            planDevVariablesScaffold({
                devVarsExists: false,
                // `todo` ⊂ `todoist`, `example` ⊂ the URL — but neither is a standalone token.
                exampleContent: 'WEBHOOK_SECRET="https://todoist.com/hooks/abc"\nDEPLOY_TOKEN="prodexamplesecret"\n',
                randomHex: fixedHex,
            }),
        );

        // Substring-collision values are real → kept verbatim, never overwritten.
        expect(plan.generatedKeys).toStrictEqual([]);
        expect(plan.content).toContain('WEBHOOK_SECRET="https://todoist.com/hooks/abc"');
        expect(plan.content).toContain('DEPLOY_TOKEN="prodexamplesecret"');
    });
});

describe("planDevVariablesAugment and the scope's required names", () => {
    const example = ["# lunora:optional", "LUNORA_ADMIN_TOKEN=", "", "# lunora:optional", "OLD_PREVIOUS=", ""].join("\n");

    it("prompts for a key the wrangler scope requires even when the example marks it optional", () => {
        expect.assertions(2);

        const plan = planDevVariablesAugment({
            exampleContent: example,
            existingContent: "",
            randomHex: fixedHex,
            required: new Set(["LUNORA_ADMIN_TOKEN"]),
        });

        expect(plan.missingKeys).toStrictEqual(["LUNORA_ADMIN_TOKEN"]);
        expect(plan.generatedKeys).toStrictEqual(["LUNORA_ADMIN_TOKEN"]);
    });

    it("still leaves out an optional key the scope does not require", () => {
        expect.assertions(1);

        const plan = planDevVariablesAugment({ exampleContent: example, existingContent: "", randomHex: fixedHex, required: new Set() });

        expect(plan.missingKeys).toStrictEqual([]);
    });
});

describe("planDevVariablesAugment", () => {
    it("reports no missing keys when the file already has them all", () => {
        expect.assertions(2);

        const plan = planDevVariablesAugment({
            exampleContent: 'AUTH_SECRET="replace"\nAUTH_URL="x"\n',
            existingContent: 'AUTH_SECRET="real"\nAUTH_URL="y"\n',
            randomHex: fixedHex,
        });

        expect(plan.missingKeys).toStrictEqual([]);
        expect(plan.additions).toStrictEqual([]);
    });

    it("re-escapes a newline the example spelled as an escape, keeping the entry one line", () => {
        expect.assertions(1);

        // dotenv EXPANDS `\n` inside a double-quoted value, so copying the parsed
        // value through would have written a physical line break into `.dev.vars`
        // — and every rewrite here is line-oriented, so the tail would be orphaned.
        const plan = planDevVariablesAugment({
            exampleContent: `${String.raw`BANNER="one\ntwo"`}\n`,
            existingContent: "",
            randomHex: fixedHex,
        });

        expect(plan.additions).toStrictEqual([String.raw`BANNER="one\ntwo"`]);
    });

    it("empties a value carrying a quote, which a double-quoted entry cannot spell", () => {
        expect.assertions(2);

        // dotenv does not unescape `\"`, so there is no form that round-trips a
        // literal quote; emitting it would close the entry early and silently
        // truncate. An empty placeholder is the honest answer.
        const plan = planDevVariablesAugment({
            exampleContent: 'GREETING="say \\"hi\\""\n',
            existingContent: "",
            randomHex: fixedHex,
        });

        expect(plan.missingKeys).toStrictEqual(["GREETING"]);
        expect(plan.additions).toStrictEqual(['GREETING=""']);
    });

    it("renders additions for missing keys: secrets generated, plain values copied", () => {
        expect.assertions(3);

        const plan = planDevVariablesAugment({
            exampleContent: 'AUTH_SECRET="real"\nAUTH_URL="http://localhost:5173"\nSTORAGE_SIGNING_SECRET="replace-me"\n',
            existingContent: 'AUTH_SECRET="real"\n',
            randomHex: fixedHex,
        });

        expect(plan.missingKeys).toStrictEqual(["AUTH_URL", "STORAGE_SIGNING_SECRET"]);
        expect(plan.generatedKeys).toStrictEqual(["STORAGE_SIGNING_SECRET"]);
        // Non-secret copied verbatim; secret placeholder regenerated.
        expect(plan.additions).toStrictEqual(['AUTH_URL="http://localhost:5173"', `STORAGE_SIGNING_SECRET="${"a".repeat(64)}"`]);
    });
});

describe("ensureDevVariables", () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), "lunora-devvars-"));
    });

    afterEach(() => {
        rmSync(dir, { force: true, recursive: true });
    });

    it.each([
        [".dev.vars", [".dev.vars.example"]],
        [".dev.vars", []],
        [".dev.vars.example", []],
    ])("warns once and writes nothing when %s is a directory (beside: %j)", async (directory, files) => {
        expect.assertions(4);

        // A directory, not a `chmod 000` file: EACCES does not reproduce under root in CI.
        for (const file of files) {
            writeFileSync(join(dir, file), EXAMPLE, "utf8");
        }

        mkdirSync(join(dir, directory));

        const info = vi.fn<(message: string) => void>();
        const warn = vi.fn<(message: string) => void>();
        const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info, randomHex: fixedHex, warn });

        expect(result.status).toBe("unreadable");
        expect(warn).toHaveBeenCalledExactlyOnceWith(`skipped the .dev.vars scaffold: ${directory} is not a readable file (EISDIR)`);
        expect(info).not.toHaveBeenCalled();
        expect(readdirSync(dir).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([directory, ...files].toSorted((a, b) => a.localeCompare(b)));
    });

    it("names the files relative to projectRoot when they sit beside a wrangler config in a subdirectory", async () => {
        expect.assertions(3);

        const worker = join(dir, "worker");

        mkdirSync(worker);
        writeFileSync(join(worker, ".dev.vars.example"), EXAMPLE, "utf8");

        const confirm = vi.fn<Confirm>(async () => true);
        const info = vi.fn<(message: string) => void>();

        await ensureDevVariables({ confirm, cwd: worker, info, projectRoot: dir, randomHex: fixedHex });

        expect(confirm).toHaveBeenCalledExactlyOnceWith(
            `No ${join("worker", ".dev.vars")} found. Generate it from ${join("worker", ".dev.vars.example")} (secrets auto-filled)?`,
        );
        expect(info.mock.calls[0]?.[0]).toMatch(/^Created worker[/\\]\.dev\.vars/u);
        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
    });

    it("does nothing when .dev.vars already has every example key", async () => {
        expect.assertions(2);

        // A complete file — all four example keys present.
        writeFileSync(
            join(dir, ".dev.vars"),
            'AUTH_SECRET="kept"\nAUTH_URL="http://localhost:5173"\nSTORAGE_SIGNING_SECRET="kept"\nLUNORA_ADMIN_TOKEN="kept"\n',
            "utf8",
        );
        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const confirm = vi.fn<Confirm>(async () => true);
        const result = await ensureDevVariables({ confirm, cwd: dir, info: () => undefined, randomHex: fixedHex });

        expect(result.status).toBe("exists");
        expect(confirm).not.toHaveBeenCalled();
    });

    it("appends keys the example lists but .dev.vars is missing", async () => {
        expect.assertions(4);

        // Only AUTH_SECRET present locally; the example also wants AUTH_URL, STORAGE_SIGNING_SECRET, LUNORA_ADMIN_TOKEN.
        writeFileSync(join(dir, ".dev.vars"), 'AUTH_SECRET="my-real-secret"\n', "utf8");
        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex });
        const written = readFileSync(join(dir, ".dev.vars"), "utf8");

        expect(result.status).toBe("augmented");
        expect(result.addedKeys).toStrictEqual(["AUTH_URL", "STORAGE_SIGNING_SECRET", "LUNORA_ADMIN_TOKEN"]);
        // Existing value is preserved; missing secret keys are appended with fresh hex.
        expect(written).toContain('AUTH_SECRET="my-real-secret"');
        expect(written).toContain(`STORAGE_SIGNING_SECRET="${"a".repeat(64)}"`);
    });

    it("merges a concurrent peer's append instead of clobbering it (compare-and-swap retry)", async () => {
        expect.assertions(4);

        // Only AUTH_SECRET present locally; the example also wants AUTH_URL, STORAGE_SIGNING_SECRET, LUNORA_ADMIN_TOKEN.
        writeFileSync(join(dir, ".dev.vars"), 'AUTH_SECRET="my-real-secret"\n', "utf8");
        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        // Simulate a peer process winning the race: right after our first
        // pre-write fingerprint (the 1st statSync call), it lands its own
        // append (adding AUTH_URL) before our pre-rename re-check (the 2nd
        // statSync call) runs. The re-check must see a changed file — sending
        // us back to re-read + re-plan (picking up the peer's AUTH_URL as
        // already-present) — rather than overwriting the peer's file with our
        // stale, pre-peer content.
        let statCalls = 0;

        onStatSync = () => {
            statCalls += 1;

            if (statCalls === 2) {
                writeFileSync(join(dir, ".dev.vars"), 'AUTH_SECRET="my-real-secret"\nAUTH_URL="http://localhost:5173"\n', "utf8");
            }
        };

        try {
            const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex });
            const written = readFileSync(join(dir, ".dev.vars"), "utf8");

            expect(result.status).toBe("augmented");
            // Our attempt still added the remaining keys (STORAGE_SIGNING_SECRET, LUNORA_ADMIN_TOKEN) —
            // AUTH_URL is no longer "missing" once re-planned against the peer's content.
            expect(result.addedKeys).toStrictEqual(["STORAGE_SIGNING_SECRET", "LUNORA_ADMIN_TOKEN"]);
            // Both the peer's key and our keys survive in the final file.
            expect(written).toContain('AUTH_URL="http://localhost:5173"');
            expect(written).toContain(`STORAGE_SIGNING_SECRET="${"a".repeat(64)}"`);
        } finally {
            onStatSync = undefined;
        }
    });

    it("reports `exists` (no info line) when a peer lands every missing key before our write", async () => {
        expect.assertions(3);

        // Only AUTH_SECRET present locally; the example also wants AUTH_URL, STORAGE_SIGNING_SECRET, LUNORA_ADMIN_TOKEN.
        writeFileSync(join(dir, ".dev.vars"), 'AUTH_SECRET="my-real-secret"\n', "utf8");
        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        // Peer wins the whole race: between our fingerprint and our re-check it
        // lands *all* the missing keys. Our re-plan then finds nothing to add, so
        // the append writes zero lines — that must surface as an unchanged file
        // (`exists`), not a dangling `Updated .dev.vars — added .` log.
        let statCalls = 0;

        onStatSync = () => {
            statCalls += 1;

            if (statCalls === 2) {
                writeFileSync(
                    join(dir, ".dev.vars"),
                    'AUTH_SECRET="my-real-secret"\nAUTH_URL="http://localhost:5173"\nSTORAGE_SIGNING_SECRET="peer"\nLUNORA_ADMIN_TOKEN="peer"\n',
                    "utf8",
                );
            }
        };

        const info = vi.fn<(message: string) => void>();

        try {
            const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info, randomHex: fixedHex });

            expect(result.status).toBe("exists");
            expect(result.addedKeys).toStrictEqual([]);
            expect(info).not.toHaveBeenCalled();
        } finally {
            onStatSync = undefined;
        }
    });

    it("does not append when the user declines the missing-key prompt", async () => {
        expect.assertions(2);

        writeFileSync(join(dir, ".dev.vars"), 'AUTH_SECRET="my-real-secret"\n', "utf8");
        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const result = await ensureDevVariables({ confirm: async () => false, cwd: dir, info: () => undefined, randomHex: fixedHex });

        expect(result.status).toBe("declined");
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toBe('AUTH_SECRET="my-real-secret"\n');
    });

    it("stays silent when there is no example", async () => {
        expect.assertions(2);

        const confirm = vi.fn<Confirm>(async () => true);
        const result = await ensureDevVariables({ confirm, cwd: dir, info: () => undefined });

        expect(result.status).toBe("no-example");
        expect(confirm).not.toHaveBeenCalled();
    });

    it("generates .dev.vars after confirmation", async () => {
        expect.assertions(3);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex });

        expect(result.status).toBe("generated");
        expect(result.generatedKeys).toStrictEqual(["AUTH_SECRET", "STORAGE_SIGNING_SECRET", "LUNORA_ADMIN_TOKEN"]);
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toContain(`AUTH_SECRET="${"a".repeat(64)}"`);
    });

    it("generates without prompting when `yes` is set", async () => {
        expect.assertions(2);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const confirm = vi.fn<Confirm>(async () => false);
        const result = await ensureDevVariables({ confirm, cwd: dir, info: () => undefined, randomHex: fixedHex, yes: true });

        expect(result.status).toBe("generated");
        expect(confirm).not.toHaveBeenCalled();
    });

    it("writes nothing when the user declines", async () => {
        expect.assertions(2);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const result = await ensureDevVariables({ confirm: async () => false, cwd: dir, info: () => undefined, randomHex: fixedHex });

        expect(result.status).toBe("declined");
        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
    });

    it("leaves no temp file behind after generating atomically", async () => {
        expect.assertions(3);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex });

        expect(result.status).toBe("generated");
        // The file exists with the generated content...
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toContain(`AUTH_SECRET="${"a".repeat(64)}"`);
        // ...and the sibling temp path used for the atomic rename is gone.
        expect(existsSync(join(dir, `.dev.vars.tmp-${String(process.pid)}`))).toBe(false);
    });

    it("cleans up the temp file and rethrows when the atomic write fails", async () => {
        expect.assertions(3);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");
        // Pre-create the exclusive-create temp path so `writeFileSync(..., { flag: "wx" })` fails.
        const temporaryPath = join(dir, `.dev.vars.tmp-${String(process.pid)}`);

        writeFileSync(temporaryPath, "stale", "utf8");

        // The exclusive-create (`wx`) write fails because the temp path already exists.
        await expect(ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex })).rejects.toThrow(/EEXIST/u);

        // The stale temp is removed by the cleanup path, and no .dev.vars was produced.
        expect(existsSync(temporaryPath)).toBe(false);
        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
    });

    it("skips the write when another process creates .dev.vars after the existence check", async () => {
        expect.assertions(2);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        // Simulate the create-race: a peer drops the file in during the `confirm`
        // prompt, between the initial existsSync and the atomic rename.
        const confirm = vi.fn<Confirm>(async () => {
            writeFileSync(join(dir, ".dev.vars"), 'AUTH_SECRET="peer-secret"\n', "utf8");

            return true;
        });
        const result = await ensureDevVariables({ confirm, cwd: dir, info: () => undefined, randomHex: fixedHex });

        expect(result.status).toBe("skipped-exists");
        // The peer's file is left untouched.
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toBe('AUTH_SECRET="peer-secret"\n');
    });

    it("never overwrites a peer's .dev.vars that lands after the re-check, before the final write", async () => {
        expect.assertions(3);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        // The peer lands in the window between the existence re-check and the
        // final publish step — the one the temp-file `wx` flag does not cover.
        onBeforePublish = () => {
            writeFileSync(join(dir, ".dev.vars"), 'AUTH_SECRET="peer-secret"\n', "utf8");
        };

        try {
            const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex });

            expect(result.status).toBe("skipped-exists");
            expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toBe('AUTH_SECRET="peer-secret"\n');
            expect(readdirSync(dir).filter((name) => name.includes(".tmp-"))).toStrictEqual([]);
        } finally {
            onBeforePublish = undefined;
        }
    });

    it("rethrows a non-EEXIST publish failure, leaving no temp file and no .dev.vars", async () => {
        expect.assertions(3);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        onBeforePublish = () => {
            throw Object.assign(new Error("EIO: i/o error"), { code: "EIO" });
        };

        try {
            await expect(ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex })).rejects.toThrow(/EIO/u);
            expect(readdirSync(dir).filter((name) => name.includes(".tmp-"))).toStrictEqual([]);
            expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
        } finally {
            onBeforePublish = undefined;
        }
    });

    it.skipIf(process.platform === "win32")("falls back to an exclusive owner-only write when hard links are unsupported (EPERM)", async () => {
        expect.assertions(4);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        linkError = Object.assign(new Error("EPERM: operation not permitted, link"), { code: "EPERM" });

        let result: Awaited<ReturnType<typeof ensureDevVariables>>;

        try {
            result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex });
        } finally {
            linkError = undefined;
        }

        const written = readFileSync(join(dir, ".dev.vars"), "utf8");

        expect(result.status).toBe("generated");
        expect(written).toContain(`STORAGE_SIGNING_SECRET="${"a".repeat(64)}"`);
        expect(statSync(join(dir, ".dev.vars")).mode.toString(8).slice(-3)).toBe("600");
        expect(readdirSync(dir).filter((name) => name.includes(".tmp-"))).toStrictEqual([]);
    });

    it("returns skipped-exists without overwriting when a peer's file exists and hard links are unsupported", async () => {
        expect.assertions(3);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        // Peer lands before our publish; the link fails (no hard links), so the
        // fallback's exclusive open must hit EEXIST and leave the peer's file alone.
        onBeforePublish = () => {
            writeFileSync(join(dir, ".dev.vars"), 'AUTH_SECRET="peer-secret"\n', "utf8");
        };
        linkError = Object.assign(new Error("EPERM: operation not permitted, link"), { code: "EPERM" });

        let result: Awaited<ReturnType<typeof ensureDevVariables>>;

        try {
            result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex });
        } finally {
            onBeforePublish = undefined;
            linkError = undefined;
        }

        expect(result.status).toBe("skipped-exists");
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toBe('AUTH_SECRET="peer-secret"\n');
        expect(readdirSync(dir).filter((name) => name.includes(".tmp-"))).toStrictEqual([]);
    });

    it("rethrows an unrelated link error without falling back, leaving no .dev.vars and no temp file", async () => {
        expect.assertions(3);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        linkError = Object.assign(new Error("EIO: i/o error, link"), { code: "EIO" });

        let caught: unknown;

        try {
            await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex });
        } catch (error) {
            caught = error;
        } finally {
            linkError = undefined;
        }

        expect((caught as NodeJS.ErrnoException).code).toBe("EIO");
        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
        expect(readdirSync(dir).filter((name) => name.includes(".tmp-"))).toStrictEqual([]);
    });

    it.skipIf(process.platform === "win32")("creates .dev.vars owner-only and leaves no temp file behind", async () => {
        expect.assertions(3);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex });

        expect(result.status).toBe("generated");
        expect(statSync(join(dir, ".dev.vars")).mode.toString(8).slice(-3)).toBe("600");
        expect(readdirSync(dir).filter((name) => name.includes(".tmp-"))).toStrictEqual([]);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// planDevSecretsFill — pure
// ─────────────────────────────────────────────────────────────────────────────

describe("planDevSecretsFill", () => {
    // A value quoted across lines is a value someone typed: its continuation is neither a key nor a placeholder to rewrite.
    it("keeps a multi-line secret whole, even when its first line reads as a placeholder", () => {
        expect.assertions(3);

        const existing = 'AUTH_SECRET="replace\nreal-tail"\nSIGNING_KEY="x"\n';

        const plan = planDevSecretsFill({ existingContent: existing, randomHex: fixedHex });

        expect(plan.filledKeys).toStrictEqual([]);
        expect(plan.content).toContain('AUTH_SECRET="replace\nreal-tail"');
        expect(plan.content).toContain('SIGNING_KEY="x"');
    });

    it("fills empty secret-keyed values + appends the missing core admin token", () => {
        expect.assertions(5);

        // A `lunora add`-scaffolded .dev.vars: secrets blank, a non-secret URL, no admin token.
        const existing = "# comment\nBETTER_AUTH_SECRET=\nBETTER_AUTH_URL=http://localhost:8787\nSTORAGE_SIGNING_SECRET=\n";

        const plan = planDevSecretsFill({ existingContent: existing, randomHex: fixedHex });

        // Both empty secret-keyed vars are filled.
        expect(plan.filledKeys).toStrictEqual(["BETTER_AUTH_SECRET", "STORAGE_SIGNING_SECRET"]);
        // The core admin token is appended (it was absent).
        expect(plan.addedKeys).toStrictEqual(["LUNORA_ADMIN_TOKEN"]);
        // Filled with a real generated value; the comment + non-secret URL are kept verbatim.
        expect(plan.content).toContain(`BETTER_AUTH_SECRET="${"a".repeat(64)}"`);
        expect(plan.content).toContain("BETTER_AUTH_URL=http://localhost:8787");
        expect(plan.content).toContain(`LUNORA_ADMIN_TOKEN="${"a".repeat(64)}"`);
    });

    it("never overwrites a real (non-placeholder) secret value", () => {
        expect.assertions(2);

        const existing = 'BETTER_AUTH_SECRET="my-real-secret-value-kept"\nLUNORA_ADMIN_TOKEN="my-token"\n';

        const plan = planDevSecretsFill({ existingContent: existing, randomHex: fixedHex });

        expect(plan.filledKeys).toStrictEqual([]);
        expect(plan.addedKeys).toStrictEqual([]);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// fillDevSecrets — I/O
// ─────────────────────────────────────────────────────────────────────────────

describe("a renamed key takes the new name only when no package declares that name as provider-issued", () => {
    it("mints the renamed key under its new name, and not under a provider's", () => {
        expect.assertions(2);

        expect(mintableSecretKeysFor([renameSource("@lunora/auth", "AUTH_SECRET", "AUTH_MATERIAL")]).has("AUTH_MATERIAL")).toBe(true);
        expect(mintableSecretKeysFor([renameSource("@lunora/auth", "AUTH_SECRET", "RESEND_API_KEY"), "@lunora/mail"]).has("RESEND_API_KEY")).toBe(false);
    });
});

describe("the relay secret is withheld only from a client-only project", () => {
    const CLIENT_TEMPLATE = "<copy-from-the-worker-that-hosts-the-registry>";

    it("mints the relay secret unless the project only constructs the client", () => {
        expect.assertions(5);

        expect(mintableSecretKeysFor(["@lunora/do:shardRegistry"]).has("LUNORA_RELAY_SECRET")).toBe(true);
        expect(mintableSecretKeysFor([]).has("LUNORA_RELAY_SECRET")).toBe(true);
        expect(mintableSecretKeysFor(["@lunora/replica:eventLogClient"]).has("LUNORA_RELAY_SECRET")).toBe(false);
        expect(mintableSecretKeysFor(["@lunora/replica:eventLogClient", "@lunora/replica:eventLog"]).has("LUNORA_RELAY_SECRET")).toBe(true);
        expect(MINTABLE_SECRET_KEYS.has("LUNORA_RELAY_SECRET")).toBe(false);
    });

    it("mints the dev payment provider's webhook secret, which any local random value satisfies", () => {
        expect.assertions(1);

        expect(MINTABLE_SECRET_KEYS.has("LUNORA_DEV_PAYMENT_SECRET")).toBe(true);
    });

    it("generates a blank relay line, which a host's dev file can carry before its first fill", () => {
        expect.assertions(1);

        const plan = planDevSecretsFill({ existingContent: 'LUNORA_RELAY_SECRET=""\n', randomHex: fixedHex });

        expect(plan.filledKeys).toContain("LUNORA_RELAY_SECRET");
    });

    it("generates the relay line a host scaffolded, and leaves a client's template for the operator", () => {
        expect.assertions(4);

        const host = planDevSecretsFill({ existingContent: 'LUNORA_RELAY_SECRET="replace-with-openssl-rand-hex-32"\n', randomHex: fixedHex });
        const client = planDevSecretsFill({ existingContent: `LUNORA_RELAY_SECRET="${CLIENT_TEMPLATE}"\n`, randomHex: fixedHex });

        expect(host.filledKeys).toContain("LUNORA_RELAY_SECRET");
        expect(host.content).toContain(`LUNORA_RELAY_SECRET="${fixedHex(32)}"`);
        expect(client.filledKeys).not.toContain("LUNORA_RELAY_SECRET");
        expect(client.content).toContain(`LUNORA_RELAY_SECRET="${CLIENT_TEMPLATE}"`);
    });
});

describe("fillDevSecrets", () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), "lunora-fill-secrets-"));
    });

    afterEach(() => {
        rmSync(dir, { force: true, recursive: true });
    });

    // The wrangler scope is the authority on what the worker needs: an example's `# lunora:optional` does not excuse a required key.
    it("adds a core key the wrangler scope requires even when the example marks it optional", () => {
        expect.assertions(2);

        writeFileSync(join(dir, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } }));
        writeFileSync(join(dir, ".dev.vars.example"), "# lunora:optional\nLUNORA_ADMIN_TOKEN=\n");
        writeFileSync(join(dir, ".dev.vars"), 'OTHER="x"\n');

        const result = fillDevSecrets({ cwd: dir, randomHex: fixedHex });

        expect(result.addedKeys).toStrictEqual(["LUNORA_ADMIN_TOKEN"]);
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toContain(`LUNORA_ADMIN_TOKEN="${"a".repeat(64)}"`);
    });

    it("leaves a .dev.vars that is a directory alone instead of throwing", () => {
        expect.assertions(2);

        // `ensureDevVariables`, which every dev host runs first, is the one that warns.
        mkdirSync(join(dir, ".dev.vars"));

        const info = vi.fn<(message: string) => void>();

        expect(fillDevSecrets({ cwd: dir, info, randomHex: fixedHex })).toStrictEqual({ addedKeys: [], filledKeys: [], status: "unchanged" });
        expect(info).not.toHaveBeenCalled();
    });

    it("fills a key the example marks # lunora:generate, and leaves an unmarked provider key blank", () => {
        expect.assertions(2);

        writeFileSync(join(dir, ".dev.vars.example"), ["# lunora:generate", "ENGINE_SECRET=", "", "PAYMENT_SECRET="].join("\n"), "utf8");
        writeFileSync(join(dir, ".dev.vars"), "ENGINE_SECRET=\nPAYMENT_SECRET=\n", "utf8");

        const result = fillDevSecrets({ cwd: dir, randomHex: (bytes) => "a".repeat(bytes * 2) });

        expect(result.filledKeys).toStrictEqual(["ENGINE_SECRET"]);
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toContain("PAYMENT_SECRET=\n");
    });

    it("fills a feature-scaffolded .dev.vars (blank secrets, no admin token) so dev boots with real values", () => {
        expect.assertions(4);

        // Mirrors what `lunora add auth storage` writes: secrets blank, no admin token.
        writeFileSync(join(dir, ".dev.vars"), "BETTER_AUTH_SECRET=\nBETTER_AUTH_URL=http://localhost:8787\nSTORAGE_SIGNING_SECRET=\n", "utf8");

        const result = fillDevSecrets({ cwd: dir, randomHex: (bytes) => "a".repeat(bytes * 2) });

        expect(result.status).toBe("filled");
        expect(result.filledKeys).toStrictEqual(["BETTER_AUTH_SECRET", "STORAGE_SIGNING_SECRET"]);
        expect(result.addedKeys).toStrictEqual(["LUNORA_ADMIN_TOKEN"]);

        const content = readFileSync(join(dir, ".dev.vars"), "utf8");

        // The Studio reads this token to skip its login gate in dev.
        expect(content).toContain(`LUNORA_ADMIN_TOKEN="${"a".repeat(64)}"`);
    });

    it("names the file relative to projectRoot when it sits beside a wrangler config in a subdirectory", () => {
        expect.assertions(2);

        const worker = join(dir, "worker");

        mkdirSync(worker);

        const info = vi.fn<(message: string) => void>();

        fillDevSecrets({ cwd: worker, info, projectRoot: dir, randomHex: fixedHex });

        expect(info).toHaveBeenCalledExactlyOnceWith(`Generated 1 dev secret(s) in ${join("worker", ".dev.vars")}: LUNORA_ADMIN_TOKEN`);
        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
    });

    it("creates .dev.vars with a generated admin token when none exists", () => {
        expect.assertions(3);

        const result = fillDevSecrets({ cwd: dir, randomHex: (bytes) => "b".repeat(bytes * 2) });

        expect(result.status).toBe("created");
        expect(result.addedKeys).toStrictEqual(["LUNORA_ADMIN_TOKEN"]);
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toContain(`LUNORA_ADMIN_TOKEN="${"b".repeat(64)}"`);
    });

    it("never replaces a peer's .dev.vars that lands after the read, on the create path", () => {
        expect.assertions(3);

        // The peer lands in the window between the read and the publish. The hook
        // fires once, so the publish step's own check is the only one that sees it.
        onBeforePublish = () => {
            onBeforePublish = undefined;
            writeFileSync(join(dir, ".dev.vars"), 'BETTER_AUTH_SECRET="peer-secret"\n', "utf8");
        };

        try {
            const result = fillDevSecrets({ cwd: dir, randomHex: fixedHex });

            expect(result.status).toBe("unchanged");
            expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toBe('BETTER_AUTH_SECRET="peer-secret"\n');
            expect(readdirSync(dir).filter((name) => name.includes(".tmp-"))).toStrictEqual([]);
        } finally {
            onBeforePublish = undefined;
        }
    });

    it("is idempotent — a second run with everything filled changes nothing", () => {
        expect.assertions(2);

        writeFileSync(join(dir, ".dev.vars"), "BETTER_AUTH_SECRET=\n", "utf8");
        fillDevSecrets({ cwd: dir, randomHex: (bytes) => "c".repeat(bytes * 2) });
        const afterFirst = readFileSync(join(dir, ".dev.vars"), "utf8");

        const second = fillDevSecrets({ cwd: dir, randomHex: (bytes) => "d".repeat(bytes * 2) });

        expect(second.status).toBe("unchanged");
        // The second run must not regenerate (and so must not change) the values.
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toBe(afterFirst);
    });
});

describe("which dev-vars file the dev hosts may write", () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), "lunora-devvars-target-"));
        vi.stubEnv("CLOUDFLARE_ENV", "");
        vi.stubEnv("CLOUDFLARE_INCLUDE_PROCESS_ENV", undefined);
        vi.stubEnv("CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV", undefined);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(dir, { force: true, recursive: true });
    });

    const git = (cwd: string, ...arguments_: string[]): void => {
        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
        spawnSync("git", arguments_, { cwd, stdio: "ignore" });
    };

    it("does not create .dev.vars where the worker reads its bindings from .env, which a new file would hide", () => {
        expect.assertions(3);

        const worker = join(dir, "worker");

        mkdirSync(worker);
        writeFileSync(join(worker, ".env"), "API_URL=http://localhost:8787\n", "utf8");

        const info = vi.fn<(message: string) => void>();

        expect(fillDevSecrets({ cwd: worker, info, projectRoot: dir, randomHex: fixedHex }).status).toBe("unchanged");
        expect(existsSync(join(worker, ".dev.vars"))).toBe(false);
        expect(info).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`did not create ${join("worker", ".dev.vars")}`));
    });

    it("writes no dev value into the .dev.vars.<env> that env push uploads, nor into the base file the worker does not read", async () => {
        expect.assertions(6);

        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        writeFileSync(join(dir, ".dev.vars"), "AUTH_SECRET=base\n", "utf8");
        writeFileSync(join(dir, ".dev.vars.staging"), "AUTH_SECRET=staging\n", "utf8");
        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const info = vi.fn<(message: string) => void>();
        const scaffold = await ensureDevVariables({ confirm: async () => true, cwd: dir, info, randomHex: fixedHex });

        expect(scaffold.status).toBe("refused");
        expect(fillDevSecrets({ cwd: dir, info, randomHex: fixedHex }).status).toBe("unchanged");
        expect(readFileSync(join(dir, ".dev.vars.staging"), "utf8")).toBe("AUTH_SECRET=staging\n");
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toBe("AUTH_SECRET=base\n");
        expect(info).toHaveBeenLastCalledWith(expect.stringContaining("`lunora env push --env staging` uploads every entry in it"));
        // A generated value would replace a secret the deployed worker already holds on the next push.
        expect(info).not.toHaveBeenCalledWith(expect.stringContaining("env generate"));
    });

    it("prepares the file of the worker's explicit environment, not the one CLOUDFLARE_ENV names", () => {
        expect.assertions(2);

        vi.stubEnv("CLOUDFLARE_ENV", "development");
        writeFileSync(join(dir, ".dev.vars"), "AUTH_SECRET=base\n", "utf8");
        writeFileSync(join(dir, ".dev.vars.staging"), "AUTH_SECRET=staging\n", "utf8");

        expect(fillDevSecrets({ cwd: dir, environment: "staging", randomHex: fixedHex }).status).toBe("unchanged");
        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toBe("AUTH_SECRET=base\n");
    });

    it("does not create .dev.vars for a required secret the worker takes from the shell", () => {
        expect.assertions(2);

        writeFileSync(join(dir, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["API_KEY"] } }), "utf8");
        vi.stubEnv("API_KEY", "from-the-shell");

        const info = vi.fn<(message: string) => void>();

        expect(fillDevSecrets({ cwd: dir, info, randomHex: fixedHex }).status).toBe("unchanged");
        expect(info).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("reads its bindings from process.env"));
    });

    it("skips a .env link that loops instead of throwing", () => {
        expect.assertions(1);

        writeFileSync(join(dir, "wrangler.jsonc"), JSON.stringify({ name: "app" }), "utf8");
        symlinkSync(join(dir, ".env"), join(dir, ".env"));

        expect(() => fillDevSecrets({ cwd: dir, info: () => undefined, randomHex: fixedHex })).not.toThrow();
    });

    it("counts another environment's .env that is a pipe as a source, without blocking on it", () => {
        expect.assertions(2);

        writeFileSync(join(dir, "wrangler.jsonc"), JSON.stringify({ env: { staging: {} }, name: "app" }), "utf8");
        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `mkfifo` must resolve from PATH; fixed args, no shell.
        spawnSync("mkfifo", [join(dir, ".env.staging")]);

        expect(fillDevSecrets({ cwd: dir, info: () => undefined, randomHex: fixedHex }).status).toBe("unchanged");
        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
    });

    it("creates .dev.vars beside a .env that holds no entry, which it hides nothing from", () => {
        expect.assertions(1);

        writeFileSync(join(dir, ".env"), "# fill in when needed\n", "utf8");

        expect(fillDevSecrets({ cwd: dir, info: () => undefined, randomHex: fixedHex }).status).toBe("created");
    });

    it("does not create .dev.vars for a var the shell overrides under a secrets block", () => {
        expect.assertions(2);

        writeFileSync(
            join(dir, "wrangler.jsonc"),
            JSON.stringify({ name: "app", secrets: { required: [] }, vars: { API_URL: "https://api.example.com" } }),
            "utf8",
        );
        vi.stubEnv("API_URL", "http://localhost:8787");

        const info = vi.fn<(message: string) => void>();

        expect(fillDevSecrets({ cwd: dir, info, randomHex: fixedHex }).status).toBe("unchanged");
        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
    });

    it("does not create a base .dev.vars that would hide another configured environment's .env file", () => {
        expect.assertions(2);

        writeFileSync(join(dir, "wrangler.jsonc"), JSON.stringify({ env: { staging: {} }, name: "app" }), "utf8");
        writeFileSync(join(dir, ".env.staging"), "API_URL=https://staging.example.com\n", "utf8");

        expect(fillDevSecrets({ cwd: dir, info: () => undefined, randomHex: fixedHex }).status).toBe("unchanged");
        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
    });

    it("offers no scaffold from the example where a new .dev.vars would hide a .env file", async () => {
        expect.assertions(3);

        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");
        writeFileSync(join(dir, ".env"), "API_URL=http://localhost:8787\n", "utf8");

        const confirm = vi.fn<Confirm>(async () => true);
        const result = await ensureDevVariables({ confirm, cwd: dir, info: () => undefined, randomHex: fixedHex });

        expect(result.status).toBe("refused");
        expect(confirm).not.toHaveBeenCalled();
        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
    });

    it("skips a named dev-vars file that is a pipe instead of blocking on it", async () => {
        expect.assertions(2);

        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `mkfifo` must resolve from PATH; fixed args, no shell.
        spawnSync("mkfifo", [join(dir, ".dev.vars.staging")]);

        const warn = vi.fn<(message: string) => void>();
        const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, warn });

        expect(result.status).toBe("unreadable");
        expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(".dev.vars.staging is not a readable file (not a regular file)"));
    });

    it("does not recreate a .dev.vars.<env> that is removed between its selection and its read", async () => {
        expect.assertions(3);

        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        writeFileSync(join(dir, ".dev.vars.staging"), "AUTH_SECRET=staging\n", "utf8");
        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        onOpenSync = (path) => {
            if (path.endsWith(".dev.vars.staging")) {
                onOpenSync = undefined;
                rmSync(path);
            }
        };

        const warn = vi.fn<(message: string) => void>();

        try {
            const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, randomHex: fixedHex, warn, yes: true });

            expect(result.status).toBe("refused");
            expect(existsSync(join(dir, ".dev.vars.staging"))).toBe(false);
            expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(".dev.vars.staging was replaced or removed"));
        } finally {
            onOpenSync = undefined;
        }
    });

    it.each([
        ["is", ".dev.vars.example", (): void => undefined],
        [
            "links to",
            "shared.sock",
            (): void => {
                symlinkSync(join(dir, "shared.sock"), join(dir, ".dev.vars.example"));
            },
        ],
    ])("skips an example that %s a socket instead of throwing", async (_label, socketFile, place) => {
        expect.assertions(2);

        const socket = join(dir, socketFile);
        const server = await new Promise<Server>((resolve) => {
            const listening = createServer().listen(socket, () => {
                resolve(listening);
            });
        });

        place();

        try {
            const warn = vi.fn<(message: string) => void>();
            const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, warn });

            expect(result.status).toBe("unreadable");
            expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(".dev.vars.example is not a readable file (not a regular file)"));
        } finally {
            await new Promise((resolve) => {
                server.close(resolve);
            });
        }
    });

    it("skips an example that links to a pipe instead of blocking on it", async () => {
        expect.assertions(2);

        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `mkfifo` must resolve from PATH; fixed args, no shell.
        spawnSync("mkfifo", [join(dir, "shared.fifo")]);
        symlinkSync(join(dir, "shared.fifo"), join(dir, ".dev.vars.example"));

        const warn = vi.fn<(message: string) => void>();
        const result = await ensureDevVariables({ confirm: async () => true, cwd: dir, info: () => undefined, warn });

        expect(result.status).toBe("unreadable");
        expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(".dev.vars.example is not a readable file (not a regular file)"));
    });

    it("keeps a key an editor adds while the fill plans, instead of rewriting from the stale read", () => {
        expect.assertions(2);

        writeFileSync(join(dir, ".dev.vars"), "BETTER_AUTH_SECRET=\n", "utf8");

        let edited = false;
        const randomHex = (bytes: number): string => {
            if (!edited) {
                edited = true;
                writeFileSync(join(dir, ".dev.vars"), "BETTER_AUTH_SECRET=\nPEER_KEY=kept\n", "utf8");
            }

            return fixedHex(bytes);
        };

        fillDevSecrets({ cwd: dir, randomHex });

        const content = readFileSync(join(dir, ".dev.vars"), "utf8");

        expect(content).toContain("PEER_KEY=kept");
        expect(content).toContain(`BETTER_AUTH_SECRET="${"a".repeat(64)}"`);
    });

    it("leaves a link that replaces .dev.vars while the fill plans, keeping the file it moved", () => {
        expect.assertions(3);

        const shared = join(dir, "shared.vars");

        writeFileSync(join(dir, ".dev.vars"), "BETTER_AUTH_SECRET=\n", "utf8");

        // The 2nd `statSync` is the rewrite's check right before its rename, after it read and planned.
        let statCalls = 0;

        onStatSync = () => {
            statCalls += 1;

            if (statCalls === 2) {
                // Moved and linked back: the same inode, mtime and size as the file the fill read.
                renameSync(join(dir, ".dev.vars"), shared);
                symlinkSync(shared, join(dir, ".dev.vars"));
            }
        };

        try {
            fillDevSecrets({ cwd: dir, randomHex: fixedHex, warn: () => undefined });
        } finally {
            onStatSync = undefined;
        }

        expect(lstatSync(join(dir, ".dev.vars")).isSymbolicLink()).toBe(true);
        expect(readFileSync(shared, "utf8")).toBe("BETTER_AUTH_SECRET=\n");
        expect(readdirSync(dir).filter((name) => name.includes(".tmp-"))).toStrictEqual([]);
    });

    it("does not follow a link that replaces .dev.vars while the prompt is open", async () => {
        expect.assertions(3);

        const shared = join(dir, "shared.vars");

        writeFileSync(shared, "AUTH_SECRET=shared\n", "utf8");
        writeFileSync(join(dir, ".dev.vars"), "AUTH_SECRET=local\n", "utf8");
        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const confirm = vi.fn<Confirm>(async () => {
            rmSync(join(dir, ".dev.vars"));
            symlinkSync(shared, join(dir, ".dev.vars"));

            return true;
        });
        const result = await ensureDevVariables({ confirm, cwd: dir, info: () => undefined, randomHex: fixedHex, warn: () => undefined });

        expect(result.status).toBe("refused");
        expect(lstatSync(join(dir, ".dev.vars")).isSymbolicLink()).toBe(true);
        expect(readFileSync(shared, "utf8")).toBe("AUTH_SECRET=shared\n");
    });

    it("asks git again after the prompt, so an ignore rule removed meanwhile stops the write", async () => {
        expect.assertions(2);

        git(dir, "init", "-q");
        writeFileSync(join(dir, ".gitignore"), ".dev.vars\n", "utf8");
        writeFileSync(join(dir, ".dev.vars.example"), EXAMPLE, "utf8");

        const confirm = vi.fn<Confirm>(async () => {
            writeFileSync(join(dir, ".gitignore"), "", "utf8");

            return true;
        });
        const result = await ensureDevVariables({ confirm, cwd: dir, info: () => undefined, randomHex: fixedHex, warn: () => undefined });

        expect(result.status).toBe("refused");
        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
    });

    it("writes no secret in a repository git cannot answer for", () => {
        expect.assertions(2);

        git(dir, "init", "-q");
        writeFileSync(join(dir, ".gitignore"), ".dev.vars\n", "utf8");
        // Without git on PATH every query fails; the `.git` folder still says the file could be staged.
        vi.stubEnv("PATH", "");

        const warn = vi.fn<(message: string) => void>();

        fillDevSecrets({ cwd: dir, randomHex: fixedHex, warn });

        expect(existsSync(join(dir, ".dev.vars"))).toBe(false);
        expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("git could not say whether .dev.vars is ignored"));
    });

    it("leaves a .dev.vars that links to a shared file a link, and says where to add the secret", async () => {
        expect.assertions(4);

        const shared = join(dir, "shared.vars");
        const worker = join(dir, "worker");

        mkdirSync(worker);
        writeFileSync(shared, "AUTH_SECRET=shared\n", "utf8");
        writeFileSync(join(worker, ".dev.vars.example"), "AUTH_SECRET=\nAUTH_URL=http://localhost:5173\n", "utf8");
        symlinkSync(shared, join(worker, ".dev.vars"));

        const warn = vi.fn<(message: string) => void>();
        const scaffold = await ensureDevVariables({
            confirm: async () => true,
            cwd: worker,
            info: vi.fn<(message: string) => void>(),
            projectRoot: dir,
            warn,
            yes: true,
        });

        fillDevSecrets({ cwd: worker, projectRoot: dir, randomHex: fixedHex, warn });

        expect(scaffold.status).toBe("refused");
        expect(readFileSync(shared, "utf8")).toBe("AUTH_SECRET=shared\n");
        expect(lstatSync(join(worker, ".dev.vars")).isSymbolicLink()).toBe(true);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining(`${join("worker", ".dev.vars")} is a link to another file`));
    });

    it("writes no secret into a .dev.vars git would stage: a root-only ignore rule, or a tracked file", () => {
        expect.assertions(4);

        const worker = join(dir, "worker");

        mkdirSync(worker);
        git(dir, "init", "-q");
        writeFileSync(join(dir, ".gitignore"), "/.dev.vars\n", "utf8");

        const warn = vi.fn<(message: string) => void>();

        fillDevSecrets({ cwd: worker, projectRoot: dir, randomHex: fixedHex, warn });

        expect(existsSync(join(worker, ".dev.vars"))).toBe(false);
        expect(warn).toHaveBeenLastCalledWith(expect.stringContaining(`${join("worker", ".dev.vars")} is not ignored by git`));

        writeFileSync(join(dir, ".dev.vars"), "AUTH_SECRET=\n", "utf8");
        git(dir, "add", "-f", ".dev.vars");

        fillDevSecrets({ cwd: dir, projectRoot: dir, randomHex: fixedHex, warn });

        expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toBe("AUTH_SECRET=\n");
        expect(warn).toHaveBeenLastCalledWith(expect.stringContaining(".dev.vars is tracked by git"));
    });
});

describe("the secret-value key is never minted", () => {
    it("leaves its base64 placeholder in place, because hex would decode to the wrong length", () => {
        expect.assertions(3);

        const existing = 'LUNORA_SECRET_VALUE_KEY="<your-base64-32-byte-key>"\n';
        const plan = planDevSecretsFill({ existingContent: existing, randomHex: () => "f".repeat(64) });

        expect(MINTABLE_SECRET_KEYS.has("LUNORA_SECRET_VALUE_KEY")).toBe(false);
        expect(plan.filledKeys).not.toContain("LUNORA_SECRET_VALUE_KEY");
        expect(plan.content).toContain('LUNORA_SECRET_VALUE_KEY="<your-base64-32-byte-key>"');
    });
});

describe("planDevSecretsFill — relay key follows the project's role", () => {
    const hostPlaceholder = 'LUNORA_RELAY_SECRET="replace-with-openssl-rand-hex-32"\n';

    it("mints the relay key for a project that hosts a relay-secured object", () => {
        expect.assertions(1);

        const plan = planDevSecretsFill({
            existingContent: hostPlaceholder,
            mintable: mintableSecretKeysFor(["@lunora/replica:eventLog"]),
            randomHex: fixedHex,
        });

        expect(plan.content).toContain(`LUNORA_RELAY_SECRET="${"a".repeat(64)}"`);
    });

    it("leaves a host placeholder unminted for a project that only constructs the client", () => {
        expect.assertions(2);

        const plan = planDevSecretsFill({
            existingContent: hostPlaceholder,
            mintable: mintableSecretKeysFor(["@lunora/replica:eventLogClient"]),
            randomHex: fixedHex,
        });

        expect(plan.content).toContain(hostPlaceholder);
        expect(plan.filledKeys).not.toContain("LUNORA_RELAY_SECRET");
    });

    it("keeps minting the relay key when no secret sources are given", () => {
        expect.assertions(1);

        const plan = planDevSecretsFill({ existingContent: hostPlaceholder, randomHex: fixedHex });

        expect(plan.content).toContain(`LUNORA_RELAY_SECRET="${"a".repeat(64)}"`);
    });

    it("mints the host placeholder for a project with no relay source, the same as a replica-only one", () => {
        expect.assertions(1);

        const plan = planDevSecretsFill({
            existingContent: hostPlaceholder,
            mintable: mintableSecretKeysFor([]),
            randomHex: fixedHex,
        });

        expect(plan.content).toContain(`LUNORA_RELAY_SECRET="${"a".repeat(64)}"`);
    });
});

describe("fillDevSecrets — a client-only worker's relay key", () => {
    it("says where the relay key comes from when the worker only constructs the client", () => {
        expect.assertions(1);

        const dir = mkdtempSync(join(tmpdir(), "lunora-relay-client-"));

        try {
            writeFileSync(join(dir, ".dev.vars"), 'LUNORA_RELAY_SECRET="<your-eventlogdo-host-relay-secret>"\n');
            const info = vi.fn<(message: string) => void>();

            fillDevSecrets({ cwd: dir, info, secretSources: ["@lunora/replica:eventLogClient"] });

            expect(info).toHaveBeenCalledWith(expect.stringContaining("hosts EventLogDO"));
        } finally {
            rmSync(dir, { force: true, recursive: true });
        }
    });

    it("mints the relay key and says nothing about a host for a project that names no relay source", () => {
        expect.assertions(2);

        const dir = mkdtempSync(join(tmpdir(), "lunora-relay-none-"));

        try {
            writeFileSync(join(dir, ".dev.vars"), 'LUNORA_RELAY_SECRET="replace-with-openssl-rand-hex-32"\n');
            const info = vi.fn<(message: string) => void>();

            fillDevSecrets({ cwd: dir, info, secretSources: [], randomHex: fixedHex });

            expect(readFileSync(join(dir, ".dev.vars"), "utf8")).toContain(`LUNORA_RELAY_SECRET="${"a".repeat(64)}"`);
            expect(info).not.toHaveBeenCalledWith(expect.stringContaining("hosts EventLogDO"));
        } finally {
            rmSync(dir, { force: true, recursive: true });
        }
    });
});
