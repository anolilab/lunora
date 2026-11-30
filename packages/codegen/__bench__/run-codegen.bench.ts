import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, bench, describe } from "vitest";

import { createCodegenProject, refreshCodegenProject, runCodegen } from "../src/index";
import writeLargeFixture from "./large-fixture";

/**
 * Codegen runs on every schema/function file save in dev. The Vite plugin's
 * HMR budget is roughly 200 ms end-to-end — codegen is a non-trivial slice
 * of that.
 *
 * Simple fixture: the canonical golden fixture (schema + a few function files)
 * in an OS temp dir. Cold builds a fresh workdir per iteration; warm re-runs
 * over a primed workdir, so only the `writeIfChanged` no-op emit differs; reuse
 * adds a cached Project refreshed with `refreshCodegenProject`. Its imports do
 * not resolve there, so it measures setup, AST walking and emit, not type
 * inference.
 *
 * Large fixture: a synthetic app whose handlers import `./_generated/server`
 * like a real one. Its workdirs live inside the repository (`__bench__/.tmp-*`,
 * gitignored) so `createCodegenProject` finds `packages/codegen/tsconfig.json`
 * and the workspace `node_modules`, and every handler's return type is inferred
 * for real — the dominant cost of a real app. An OS temp dir would infer
 * `unknown` everywhere and time a fraction of the work; `primedLargeWorkdir`
 * throws if that happens. The edited-save cases are the dev loop: one handler
 * file changes, the cached Project is refreshed, and codegen runs again — once
 * with a body edit that leaves the generated output unchanged, once with a
 * return-type edit that changes `api.ts`.
 *
 * The large-fixture cases are shrunk under CodSpeed (`CODSPEED_ENV`, or `CI`).
 * That is the CI job budget, not a measurement choice: the `Benchmarks` job
 * runs every package's benches instrumented (50-100x slower) inside a 30 minute
 * timeout it already nearly fills. There only the reuse and edited-save cases
 * run, on a smaller app and 2 iterations; the full 200 procedure / 40 table
 * matrix runs locally.
 */

const reduced = process.env["CODSPEED_ENV"] !== undefined || process.env["CI"] === "true";
const largeProcedures = reduced ? 60 : 200;
const largeTables = reduced ? 12 : 40;
const largeIterations = reduced ? 2 : 5;

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "..", "__tests__", "fixtures", "simple");

/** Under `__bench__`, not `os.tmpdir()`, so the large fixture's imports resolve (see the header). */
const largeWorkdirPrefix = join(here, ".tmp-");

let warmWorkdir: string | undefined;
let largeWorkdir: string | undefined;
let reuseProject: ReturnType<typeof createCodegenProject> | undefined;
let largeReuseProject: ReturnType<typeof createCodegenProject> | undefined;

const resolvedProcedure = 'list0: FunctionReference<"query", { ownerId: string }, ';

/**
 * A fixture whose imports stop resolving still generates, with every return type
 * `unknown`, and times far faster — so the bench refuses to run over one.
 * @param root the primed large workdir
 */
const assertReturnTypesResolve = (root: string): void => {
    const api = readFileSync(join(root, "lunora", "_generated", "api.ts"), "utf8");
    const start = api.indexOf(resolvedProcedure);
    const returned = start === -1 ? undefined : api.slice(start + resolvedProcedure.length, api.indexOf(">;\n", start));

    if (returned === undefined || returned === "unknown") {
        throw new Error(`large fixture: mod0.list0 returns ${returned ?? "nothing"} in the generated api.ts; its imports did not resolve from ${root}`);
    }
};

/** A primed synthetic 200-procedure / 40-table app, created lazily like `primedWorkdir`. */
const primedLargeWorkdir = (): string => {
    largeWorkdir ??= (() => {
        const created = mkdtempSync(largeWorkdirPrefix);

        writeLargeFixture(created, largeProcedures, largeTables);
        try {
            runCodegen({ projectRoot: created, wranglerQueueProducers: [] });
            assertReturnTypesResolve(created);
        } catch (error) {
            rmSync(created, { force: true, recursive: true });

            throw error;
        }

        return created;
    })();

    return largeWorkdir;
};

const largeProject = (root: string): ReturnType<typeof createCodegenProject> => {
    largeReuseProject ??= createCodegenProject(join(root, "lunora"));

    return largeReuseProject;
};

/**
 * Each call rewrites `module` to the other of its original text and `edit` of it,
 * so every save differs from the one before, as a developer's does. A new root
 * (re-primed after `afterAll`) holds the original again, so the alternation restarts there.
 * @param module the module file under `lunora/`
 * @param edit turns the original text into the edited one
 * @returns writes the next text of `module` into `root`
 */
const alternatingSave = (module: string, edit: (source: string) => string): ((root: string) => void) => {
    let savedRoot: string | undefined;
    let texts: [string, string] | undefined;
    let showsEdit = false;

    return (root) => {
        const path = join(root, "lunora", module);

        if (root !== savedRoot) {
            savedRoot = root;
            texts = undefined;
            showsEdit = false;
        }

        texts ??= (() => {
            const original = readFileSync(path, "utf8");
            const edited = edit(original);

            if (edited === original) {
                throw new Error(`edited save: the edit leaves ${module} unchanged`);
            }

            return [original, edited];
        })();
        showsEdit = !showsEdit;
        writeFileSync(path, showsEdit ? texts[1] : texts[0]);
    };
};

// `take(50)` → `take(25)` keeps `list0`'s return type; `take(50)` → `first()` turns
// `list1`'s array into a single document, so `api.ts` changes on every save.
const saveBodyEdit = alternatingSave("mod0.ts", (source) => source.replace(".take(50)", ".take(25)"));
const saveReturnTypeEdit = alternatingSave("mod1.ts", (source) => source.replace(".take(50)", ".first()"));

/**
 * A workdir with `_generated/*` already written, created on first use.
 *
 * tinybench's `setup`/`teardown` options are ignored by the instrumented
 * runner outright, so the priming cannot live there.
 *
 * `beforeAll`/`afterAll` DO run under it — `AnalysisRunner` calls the suite's
 * hooks around the benchmarks, in the same process as the bodies.
 *
 * Priming lazily on first use is still the better shape: the workdir is owned
 * by the code that needs it, a cold run stays entirely self-contained, and it
 * runs in whichever context the bench body runs in, priming exactly once per
 * context — again after `afterAll` has removed it, should a body run later.
 * @returns the primed workdir path
 */
const primedWorkdir = (): string => {
    warmWorkdir ??= (() => {
        const created = mkdtempSync(join(tmpdir(), "lunora-codegen-bench-warm-"));

        cpSync(join(fixtureRoot, "lunora"), join(created, "lunora"), { recursive: true });
        // Prime the on-disk output so the bench exercises the `writeIfChanged`
        // no-op path rather than a first write.
        runCodegen({ projectRoot: created, wranglerQueueProducers: [] });

        return created;
    })();

    return warmWorkdir;
};

// `afterAll`, not `process.on("exit")`: vitest ends its worker without firing
// `exit`, which left every primed workdir behind — a stray `.tmp-*` in the
// repository for the large one. Resetting the handles lets a later body re-prime.
afterAll(() => {
    for (const dir of [warmWorkdir, largeWorkdir]) {
        if (dir !== undefined) {
            rmSync(dir, { force: true, recursive: true });
        }
    }

    warmWorkdir = undefined;
    largeWorkdir = undefined;
    reuseProject = undefined;
    largeReuseProject = undefined;
});

describe("runCodegen end-to-end (simple fixture)", () => {
    bench(
        "cold run — fresh workdir, full project setup",
        () => {
            const coldWorkdir = mkdtempSync(join(tmpdir(), "lunora-codegen-bench-"));

            cpSync(join(fixtureRoot, "lunora"), join(coldWorkdir, "lunora"), { recursive: true });

            try {
                runCodegen({ projectRoot: coldWorkdir, wranglerQueueProducers: [] });
            } finally {
                rmSync(coldWorkdir, { force: true, recursive: true });
            }
        },
        { iterations: 20 },
    );

    bench(
        "warm run — same workdir, only emit phase changes",
        () => {
            runCodegen({ projectRoot: primedWorkdir(), wranglerQueueProducers: [] });
        },
        { iterations: 20 },
    );
});

describe("runCodegen end-to-end (simple fixture, reused Project)", () => {
    bench(
        "reuse run — cached Project + refreshCodegenProject",
        () => {
            const root = primedWorkdir();

            reuseProject ??= createCodegenProject(join(root, "lunora"));
            refreshCodegenProject(reuseProject, join(root, "lunora"));
            runCodegen({ project: reuseProject, projectRoot: root, wranglerQueueProducers: [] });
        },
        { iterations: 20 },
    );
});

describe(`runCodegen end-to-end (large fixture: ${String(largeProcedures)} procedures, ${String(largeTables)} tables)`, () => {
    bench.skipIf(reduced)(
        "large cold run — fresh workdir",
        () => {
            const root = mkdtempSync(largeWorkdirPrefix);

            writeLargeFixture(root, largeProcedures, largeTables);

            try {
                runCodegen({ projectRoot: root, wranglerQueueProducers: [] });
            } finally {
                rmSync(root, { force: true, recursive: true });
            }
        },
        { iterations: 5, time: 0 },
    );

    bench.skipIf(reduced)(
        "large warm run — same workdir, no Project reuse",
        () => {
            runCodegen({ projectRoot: primedLargeWorkdir(), wranglerQueueProducers: [] });
        },
        { iterations: 5, time: 0 },
    );

    bench(
        "large reuse run — cached Project + refreshCodegenProject",
        () => {
            const root = primedLargeWorkdir();
            const project = largeProject(root);

            refreshCodegenProject(project, join(root, "lunora"));
            runCodegen({ project, projectRoot: root, wranglerQueueProducers: [] });
        },
        { iterations: largeIterations, time: 0 },
    );

    bench(
        "large edited save — handler body changes, generated output does not",
        () => {
            const root = primedLargeWorkdir();
            const project = largeProject(root);

            saveBodyEdit(root);
            refreshCodegenProject(project, join(root, "lunora"));
            runCodegen({ project, projectRoot: root, wranglerQueueProducers: [] });
        },
        { iterations: largeIterations, time: 0 },
    );

    bench(
        "large edited save — handler return type changes",
        () => {
            const root = primedLargeWorkdir();
            const project = largeProject(root);

            saveReturnTypeEdit(root);
            refreshCodegenProject(project, join(root, "lunora"));
            runCodegen({ project, projectRoot: root, wranglerQueueProducers: [] });
        },
        { iterations: largeIterations, time: 0 },
    );
});
