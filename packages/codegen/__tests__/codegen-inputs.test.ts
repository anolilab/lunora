import fs, {
    appendFileSync,
    cpSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
    symlinkSync,
    unlinkSync,
    utimesSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { CodegenFindings } from "../src/index";
import { clearCodegenInputRecord, createCodegenProject, recordCodegenReads, runCodegen, unchangedCodegenInputs, writeCodegenInputRecord } from "../src/index";

const fixtureRoot = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "simple");
const OPTIONS = { lunoraDirectory: "lunora", target: "cloudflare" };

let workdir: string;

/** A codegen run as the dev watcher makes one: recorded, then written down. */
const generate = (paths = new Set<string>()): { project: Project; written: boolean } => {
    const { paths: reads, result } = recordCodegenReads(() => {
        const project = createCodegenProject(join(workdir, "lunora"));

        return { codegen: runCodegen({ lint: false, project, projectRoot: workdir, wranglerQueueProducers: [] }), project };
    });

    for (const path of reads) {
        paths.add(path);
    }

    const written = writeCodegenInputRecord(workdir, "lunora", OPTIONS, paths, { findings: result.codegen, project: result.project });

    return { project: result.project, written };
};

const reusable = (options: Readonly<Record<string, unknown>> = OPTIONS): boolean => unchangedCodegenInputs(workdir, "lunora", options) !== undefined;

const recordFile = (): string => join(workdir, ".lunora", "codegen-inputs.json");

describe("codegen input record", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-codegen-inputs-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
        writeFileSync(
            join(workdir, "tsconfig.json"),
            JSON.stringify({ compilerOptions: { module: "esnext", moduleResolution: "bundler", strict: true, target: "es2022" } }),
            "utf8",
        );
        mkdirSync(join(workdir, "src"), { recursive: true });
        writeFileSync(
            join(workdir, "src", "validators.ts"),
            `import { v } from "@lunora/values";\n\nexport const itemValidator = v.object({ title: v.string() });\n`,
        );
        writeFileSync(
            join(workdir, "lunora", "listItems.ts"),
            `import { query } from "@lunora/server";\n\nimport { itemValidator } from "../src/validators";\n\nexport const listItems = query({\n    args: { item: itemValidator },\n    handler: async (_context, args) => args.item,\n});\n`,
        );
        writeFileSync(join(workdir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("vouches for the output while nothing the run read has changed", () => {
        expect.assertions(3);

        expect(generate().written).toBe(true);
        expect(reusable()).toBe(true);
        // Checking reads the same inputs again; it must not count itself as a change.
        expect(reusable()).toBe(true);
    });

    it("does not vouch after an edit to a function file", () => {
        expect.assertions(1);

        generate();
        appendFileSync(join(workdir, "lunora", "listItems.ts"), "\nexport const extra = 1;\n");

        expect(reusable()).toBe(false);
    });

    it("does not vouch after an edit to a module outside the Lunora folder that a function imports", () => {
        expect.assertions(1);

        generate();
        appendFileSync(join(workdir, "src", "validators.ts"), "\nexport const other = 2;\n");

        expect(reusable()).toBe(false);
    });

    it("still vouches after the dev server's own dotfiles appear in the project", () => {
        expect.assertions(1);

        generate();
        writeFileSync(join(workdir, ".dev.vars"), "LUNORA_ADMIN_TOKEN=x\n");
        mkdirSync(join(workdir, ".wrangler"));

        expect(reusable()).toBe(true);
    });

    it("still vouches while wrangler keeps a bundle inside the generated companion folder", () => {
        expect.assertions(1);

        generate();

        const bundle = join(workdir, "lunora", "_generated", "companion", ".wrangler", "tmp");

        mkdirSync(bundle, { recursive: true });
        writeFileSync(join(bundle, "worker.js"), "export default {};\n");

        expect(reusable()).toBe(true);
    });

    it("does not vouch after a new file appears in the Lunora folder", () => {
        expect.assertions(1);

        generate();
        writeFileSync(
            join(workdir, "lunora", "added.ts"),
            `import { query } from "@lunora/server";\n\nexport const added = query({ handler: async () => 1 });\n`,
        );

        expect(reusable()).toBe(false);
    });

    it("does not vouch after the tsconfig changes", () => {
        expect.assertions(1);

        generate();
        writeFileSync(
            join(workdir, "tsconfig.json"),
            JSON.stringify({ compilerOptions: { module: "esnext", moduleResolution: "bundler", strict: false, target: "es2022" } }),
        );

        expect(reusable()).toBe(false);
    });

    it("does not vouch after an install changes the lockfile", () => {
        expect.assertions(1);

        generate();
        appendFileSync(join(workdir, "pnpm-lock.yaml"), "# reinstalled\n");

        expect(reusable()).toBe(false);
    });

    it("does not vouch after a Lunora package the project depends on is rebuilt, and ignores other packages' builds", () => {
        expect.assertions(2);

        const lunora = join(workdir, "node_modules", "@lunora", "linked");
        const other = join(workdir, "node_modules", "other");

        for (const [directory, name] of [
            [lunora, "@lunora/linked"],
            [other, "other"],
        ]) {
            mkdirSync(join(directory as string, "dist"), { recursive: true });
            writeFileSync(join(directory as string, "package.json"), JSON.stringify({ name }));
        }

        writeFileSync(
            join(workdir, "package.json"),
            JSON.stringify({
                // The add-ons the fixture's schema needs: with a manifest present, codegen refuses to run without them.
                dependencies: { "@lunora/d1": "*", "@lunora/linked": "workspace:*", "@lunora/storage": "*", other: "1.0.0" },
                name: "app",
            }),
        );
        generate();
        // A clean build recreates `dist/`; only the folder's time is what changes.
        utimesSync(join(other, "dist"), 1_700_000_000, 1_700_000_000);

        expect(reusable()).toBe(true);

        utimesSync(join(lunora, "dist"), 1_700_000_000, 1_700_000_000);

        expect(reusable()).toBe(false);
    });

    it("does not vouch for a run with other options", () => {
        expect.assertions(1);

        generate();

        expect(reusable({ ...OPTIONS, lazyFunctions: true })).toBe(false);
    });

    it("does not vouch after the generated output is edited or a file of it deleted", () => {
        expect.assertions(2);

        generate();

        const generated = join(workdir, "lunora", "_generated");
        const first = readdirSync(generated).find((name) => statSync(join(generated, name)).isFile());

        appendFileSync(join(generated, first as string), "\n// hand edit\n");

        expect(reusable()).toBe(false);

        generate();
        unlinkSync(join(generated, first as string));

        expect(reusable()).toBe(false);
    });

    it("does not vouch after an edit that keeps a file's size and modification time", () => {
        expect.assertions(2);

        const path = join(workdir, "src", "validators.ts");

        // A whole-second time, which `utimesSync` restores exactly; a `Date` would round off the sub-millisecond part.
        utimesSync(path, 1_700_000_000, 1_700_000_000);
        generate();

        const before = statSync(path);

        writeFileSync(path, readFileSync(path, "utf8").replace("title", "label"));
        utimesSync(path, 1_700_000_000, 1_700_000_000);

        // The edit is invisible to size and modification time, so only the content hash can catch it.
        expect([statSync(path).size, statSync(path).mtimeMs]).toStrictEqual([before.size, before.mtimeMs]);
        expect(reusable()).toBe(false);
    });

    it("does not vouch after a symlinked input is pointed at other content", () => {
        expect.assertions(2);

        const first = join(workdir, "src", "first.ts");
        const second = join(workdir, "src", "second.ts");
        const link = join(workdir, "src", "linked.ts");

        writeFileSync(first, "export const value = 1;\n");
        writeFileSync(second, "export const value = 2;\n");
        symlinkSync(first, link);
        appendFileSync(join(workdir, "lunora", "listItems.ts"), `\nexport { value } from "../src/linked";\n`);
        generate();

        expect(reusable()).toBe(true);

        unlinkSync(link);
        symlinkSync(second, link);

        expect(reusable()).toBe(false);
    });

    it("ignores a corrupt record and one of another format", () => {
        expect.assertions(2);

        generate();
        writeFileSync(recordFile(), "{ not json");

        expect(reusable()).toBe(false);

        generate();

        const record = JSON.parse(readFileSync(recordFile(), "utf8")) as Record<string, unknown>;

        writeFileSync(recordFile(), JSON.stringify({ ...record, format: 0 }));

        expect(reusable()).toBe(false);
    });

    it("writes no record, and drops the last one, when a file of the program was not seen being read", () => {
        expect.assertions(3);

        generate();

        // A path set missing everything but one file: what a run that loaded modules before recording began would leave.
        const { project } = generate();
        const written = writeCodegenInputRecord(workdir, "lunora", OPTIONS, new Set([join(workdir, "lunora", "schema.ts")]), {
            findings: { advisories: [], cronTriggers: [], platformDiagnostics: [] },
            project,
        });

        expect(written).toBe(false);
        expect(fs.existsSync(recordFile())).toBe(false);
        expect(reusable()).toBe(false);
    });

    it("hands back the findings and cron triggers of the run it vouches for, and nothing else of its result", () => {
        expect.assertions(2);

        const { project } = generate();
        const findings = {
            advisories: [{ detail: "messages.authorId has no index", level: "WARN", name: "unindexed_foreign_key" }],
            cronTriggers: ["*/5 * * * *"],
            platformDiagnostics: [{ level: "warning", message: "vectors are not supported", name: "platform_unsupported_feature" }],
        };

        writeCodegenInputRecord(
            workdir,
            "lunora",
            OPTIONS,
            new Set(
                project
                    .getProgram()
                    .compilerObject.getSourceFiles()
                    .map((file) => file.fileName),
            ),
            // A result's findings carry more fields than these; the record keeps whatever the run reported.
            { findings: { ...findings, generated: { functions: "export {}" } } as unknown as CodegenFindings, project },
        );

        const record = unchangedCodegenInputs(workdir, "lunora", OPTIONS);

        expect(record?.findings).toStrictEqual(findings);
        // A full result also holds the generated source, which is already on disk and would only bloat the record.
        expect(Object.keys(record ?? {})).not.toContain("generated");
    });

    it("is dropped on request", () => {
        expect.assertions(1);

        generate();
        clearCodegenInputRecord(workdir);

        expect(reusable()).toBe(false);
    });
});

describe("folder inputs", () => {
    it("counts a new file in a folder that was listed, but not in one that was only probed", () => {
        expect.assertions(3);

        const root = mkdtempSync(join(tmpdir(), "lunora-codegen-folders-"));
        const listed = join(root, "listed");
        const probed = join(root, "probed");

        mkdirSync(listed);
        mkdirSync(probed);

        try {
            const { paths } = recordCodegenReads(() => {
                readdirSync(listed);
                statSync(probed);
            });
            const project = createCodegenProject(join(fixtureRoot, "lunora"));
            const program = new Set(
                project
                    .getProgram()
                    .compilerObject.getSourceFiles()
                    .map((file) => file.fileName),
            );

            writeCodegenInputRecord(root, "lunora", OPTIONS, new Set([...paths, ...program]), {
                findings: { advisories: [], cronTriggers: [], platformDiagnostics: [] },
                project,
            });
            writeFileSync(join(probed, "new.ts"), "");

            expect(unchangedCodegenInputs(root, "lunora", OPTIONS)).toBeDefined();

            writeFileSync(join(listed, "new.ts"), "");

            expect(unchangedCodegenInputs(root, "lunora", OPTIONS)).toBeUndefined();

            rmSync(probed, { recursive: true });

            // A probed folder that is gone is still a change: something walked to it and found it.
            expect(unchangedCodegenInputs(root, "lunora", OPTIONS)).toBeUndefined();
        } finally {
            rmSync(root, { force: true, recursive: true });
        }
    });
});

describe(recordCodegenReads, () => {
    it("notes the paths a run reads, stats, lists or resolves, and only during the run", () => {
        expect.assertions(5);

        const directory = mkdtempSync(join(tmpdir(), "lunora-codegen-reads-"));
        const file = join(directory, "a.txt");

        writeFileSync(file, "a");

        try {
            const { paths } = recordCodegenReads(() => {
                readFileSync(file);
                readdirSync(directory);
                fs.realpathSync.native(file);
            });

            expect(paths.has(file)).toBe(true);
            // Marked as listed, since its contents matter: see "folder inputs".
            expect(paths.has(`${directory}\0`)).toBe(true);
            expect(typeof fs.realpathSync.native).toBe("function");

            readFileSync(join(directory, "a.txt"));

            expect(paths.size).toBe(2);
            expect(fs.readFileSync).toBe(readFileSync);
        } finally {
            rmSync(directory, { force: true, recursive: true });
        }
    });

    it("puts the real functions back when the run throws", () => {
        expect.assertions(3);

        const original = fs.statSync;

        expect(() =>
            recordCodegenReads(() => {
                throw new Error("codegen failed");
            }),
        ).toThrow("codegen failed");
        expect(fs.statSync).toBe(original);
        expect(statSync).toBe(original);
    });
});
