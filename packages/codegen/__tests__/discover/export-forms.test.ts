import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { Project } from "ts-morph";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { discoverAgents } from "../../src/discover/agents";
import { discoverContainers } from "../../src/discover/containers";
import { discoverEnv } from "../../src/discover/env";
import discoverFunctions from "../../src/discover/functions";
import { discoverIdentity } from "../../src/discover/identity";
import discoverMigrations from "../../src/discover/migrations";
import { discoverMutators } from "../../src/discover/mutators";
import { discoverQueues } from "../../src/discover/queues";
import { discoverShapes } from "../../src/discover/shapes";
import { discoverWorkflows } from "../../src/discover/workflows";

/**
 * One table of the ways a module can declare, export and import a registration, run against every
 * discovery pass that reads a registration module. A form either registers under the same name the
 * plain `export const zeta = …` does, or is refused with a diagnostic, or is deliberately not a
 * registration. Anything else is a discovery pass that silently skips a form its sibling reads, so
 * a lint or a binding quietly does not run.
 */

/** One discovery pass: the module it reads, the call that declares a registration, and what it reports. */
interface Kind {
    /** The registration call, written with the local name `make`. */
    call: string;
    discover: (project: Project, directory: string) => ReadonlyArray<string>;
    /** The exported function the call invokes, and the package it comes from. */
    factory: string;
    /** The module the pass reads, relative to the directory handed to `discover`. */
    file: string;
    /** Further names the call needs from the same package. */
    helpers?: ReadonlyArray<string>;
    kind: string;
    packageName: string;
    /** The pass's source file under `src/discover`, without its extension. */
    source: string;
}

const KINDS: ReadonlyArray<Kind> = [
    {
        call: "(MAKE)({ handler: async () => undefined })",
        discover: (project, directory) => discoverWorkflows(project, directory).map((entry) => entry.exportName),
        factory: "defineWorkflow",
        file: "workflows.ts",
        kind: "workflow",
        source: "workflows",
        packageName: "@lunora/workflow",
    },
    {
        call: '(MAKE)({ image: "./containers/transcoder" })',
        discover: (project, directory) => discoverContainers(project, directory).map((entry) => entry.exportName),
        factory: "defineContainer",
        file: "containers.ts",
        kind: "container",
        source: "containers",
        packageName: "@lunora/container",
    },
    {
        call: '(MAKE)({ model: "m" })',
        discover: (project, directory) => discoverAgents(project, directory).map((entry) => entry.exportName),
        factory: "defineAgent",
        file: "agents.ts",
        kind: "agent",
        source: "agents",
        packageName: "@lunora/agent",
    },
    {
        call: "(MAKE)({ handler: async () => {} })",
        discover: (project, directory) => discoverQueues(project, directory).map((entry) => entry.exportName),
        factory: "defineQueue",
        file: "queues.ts",
        kind: "queue",
        source: "queues",
        packageName: "@lunora/queue",
    },
    {
        call: '(MAKE)({ table: "messages", where: () => ({}) })',
        discover: (project, directory) => discoverShapes(project, directory).map((entry) => entry.exportName),
        factory: "defineShape",
        file: "shapes.ts",
        kind: "shape",
        source: "shapes",
        packageName: "@lunora/server",
    },
    {
        call: '(MAKE)({ id: "backfill", table: "messages", up: (document) => document })',
        discover: (project, directory) => discoverMigrations(project, directory).map((entry) => entry.exportName),
        factory: "defineMigration",
        file: "migrations.ts",
        kind: "migration",
        source: "migrations",
        packageName: "@lunora/server",
    },
    {
        call: "(MAKE)({ userId: v.string() })",
        discover: (project, directory) => [discoverIdentity(project, directory)?.exportName].filter((name): name is string => name !== undefined),
        factory: "defineIdentity",
        file: "identity.ts",
        helpers: ["v"],
        kind: "identity",
        source: "identity",
        packageName: "@lunora/server",
    },
    {
        call: "(MAKE)({ API_KEY: v.string() })",
        discover: (project, directory) => [discoverEnv(project, directory)?.exportName].filter((name): name is string => name !== undefined),
        factory: "defineEnv",
        file: "env.ts",
        helpers: ["v"],
        kind: "env",
        source: "env",
        packageName: "@lunora/server",
    },
    {
        call: "(MAKE)({ server: async () => {} })",
        discover: (project, directory) => discoverMutators(project, directory).map((entry) => entry.exportName),
        factory: "defineMutator",
        file: "mutators.ts",
        kind: "mutator",
        source: "mutators",
        packageName: "@lunora/server",
    },
    {
        call: "(MAKE)(async () => 1)",
        discover: (project, directory) => discoverFunctions(project, directory).map((entry) => entry.exportName),
        factory: "query",
        file: "functions.ts",
        kind: "function",
        source: "functions/index",
        packageName: "@lunora/server",
    },
];

/** What a form is expected to do. `unsupported` forms are refused with a diagnostic naming the problem. */
type Outcome = { names: ReadonlyArray<string> } | { refusal: RegExp };

interface Form {
    /** `callee` is how the call spells its factory; `declaration` how it is imported. */
    build: (parts: { call: (callee: string) => string; importLine: (specifier: string) => string; kind: Kind }) => string;
    expected: (kind: Kind) => Outcome;
    name: string;
}

/** Kinds whose registration is read off the module's exports, so `default` is a valid name to register under. */
const MEMBER_KINDS: ReadonlySet<string> = new Set(["function", "migration", "mutator"]);

/**
 * The project's one identity and one env contract are read by name: a form codegen cannot read is refused
 * with a diagnostic, because dropping it would leave the worker accepting claims or env it never validated.
 */
const CONTRACT_KINDS: ReadonlySet<string> = new Set(["env", "identity"]);

/** Procedures and mutators are addressable under every name they are exported as; the rest keep the `export` keyword's name. */
const ADDRESSABLE_KINDS: ReadonlySet<string> = new Set(["function", "mutator"]);

const CONTRACT_REFUSAL = /export it as one named const/u;

const registers =
    (...names: string[]) =>
    (): Outcome => {
        return { names };
    };

/** What a form that is not a plain named binding does: a refusal for a contract, `default` for a member kind, nothing for a binding kind. */
const unreadableForm = (kind: Kind): Outcome => {
    if (CONTRACT_KINDS.has(kind.kind)) {
        return { refusal: CONTRACT_REFUSAL };
    }

    return { names: MEMBER_KINDS.has(kind.kind) ? ["default"] : [] };
};

const FORMS: ReadonlyArray<Form> = [
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nexport const zeta = ${call(kind.factory)};\n`,
        expected: registers("zeta"),
        name: "export const",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nexport let zeta = ${call(kind.factory)};\n`,
        expected: registers("zeta"),
        name: "export let",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nexport var zeta = ${call(kind.factory)};\n`,
        expected: registers("zeta"),
        name: "export var",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nexport const zeta = ${call(kind.factory)} satisfies unknown;\n`,
        expected: registers("zeta"),
        name: "satisfies",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nexport const zeta = ${call(kind.factory)} as unknown;\n`,
        expected: registers("zeta"),
        name: "as",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nexport const zeta = (${call(kind.factory)});\n`,
        expected: registers("zeta"),
        name: "parenthesised",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nexport const zeta = ${call(kind.factory)}!;\n`,
        expected: registers("zeta"),
        name: "non-null assertion",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nconst zeta = ${call(kind.factory)};\nexport { zeta };\n`,
        expected: registers("zeta"),
        name: "export { local }",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nconst zeta = ${call(kind.factory)};\nexport { zeta as alpha };\n`,
        expected: registers("alpha"),
        name: "export { local as alias }",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nconst zeta = ${call(kind.factory)};\nexport { zeta as "alpha" };\n`,
        expected: registers("alpha"),
        name: 'export { local as "alias" }',
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nconst zeta = ${call(kind.factory)};\nexport type { zeta };\n`,
        expected: (kind) => (CONTRACT_KINDS.has(kind.kind) ? { refusal: CONTRACT_REFUSAL } : { names: [] }),
        name: "export type { local } (not a value export)",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nexport const zeta = ${call(kind.factory)};\nexport default zeta;\n`,
        expected: (kind) => {
            return { names: ADDRESSABLE_KINDS.has(kind.kind) ? ["default", "zeta"] : ["zeta"] };
        },
        name: "named export beside export default",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nexport default ${call(kind.factory)};\n`,
        expected: unreadableForm,
        name: "export default <call>",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nconst zeta = ${call(kind.factory)};\nexport default zeta;\n`,
        expected: (kind) => (CONTRACT_KINDS.has(kind.kind) ? { names: ["default"] } : unreadableForm(kind)),
        name: "export default <identifier>",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(`${kind.factory} as make`)}\nexport const zeta = ${call("make")};\n`,
        expected: registers("zeta"),
        name: "aliased import",
    },
    {
        build: ({ call, kind }) =>
            `import * as pkg from "${kind.packageName}";\n${kind.helpers === undefined ? "" : `const { ${kind.helpers.join(", ")} } = pkg;\n`}export const zeta = ${call(`pkg.${kind.factory}`)};\n`,
        expected: registers("zeta"),
        name: "namespace import",
    },
    {
        build: ({ call, importLine, kind }) => `${importLine(kind.factory)}\nexport const { zeta } = { zeta: ${call(kind.factory)} };\n`,
        expected: (kind) => {
            if (CONTRACT_KINDS.has(kind.kind)) {
                return { refusal: CONTRACT_REFUSAL };
            }

            // A procedure is read through the destructuring; the registrations that derive a class or binding name from the export are not.
            return { names: kind.kind === "function" ? ["zeta"] : [] };
        },
        name: "destructured export of an object literal",
    },
];

/** What a pass is expected to report: the names it registers, or a refusal whose message matches. */
const observation = (outcome: Outcome): unknown => ("refusal" in outcome ? { refusal: expect.stringMatching(outcome.refusal) } : outcome);

let workdir: string;
let project: Project;

/** The discovery passes read `lunora/`-relative files; each case rewrites the one file its pass reads. */
const writeModule = (kind: Kind, source: string): void => {
    for (const entry of readdirSync(workdir)) {
        rmSync(join(workdir, entry), { force: true, recursive: true });
    }

    mkdirSync(workdir, { recursive: true });
    writeFileSync(join(workdir, kind.file), source);
};

describe("every registration form reaches every discovery pass", () => {
    beforeAll(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-export-forms-"));
        project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
    });

    afterAll(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    describe.each(KINDS)("$kind", (kind) => {
        it.each(FORMS)("$name", (form) => {
            expect.assertions(1);

            const importLine = (specifier: string): string => `import { ${[specifier, ...(kind.helpers ?? [])].join(", ")} } from "${kind.packageName}";`;
            const call = (callee: string): string => kind.call.replace("(MAKE)", callee);

            writeModule(kind, form.build({ call, importLine, kind }));

            // Passes share one parsed project; a rewritten file is re-read from disk, never served stale.
            const cached = project.getSourceFile(join(workdir, kind.file));

            cached?.refreshFromFileSystemSync();

            const outcome = form.expected(kind);
            const observed = (() => {
                try {
                    return { names: kind.discover(project, workdir) };
                } catch (error: unknown) {
                    return { refusal: error instanceof Error ? error.message : String(error) };
                }
            })();

            expect(observed).toStrictEqual(observation(outcome));
        });
    });
});

describe("the form table covers every registration pass", () => {
    it("has a row for each discoverer that recognises a `define*` factory by import", () => {
        expect.assertions(1);

        const discoverDirectory = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "discover");
        // Passes built on `callsPackageFactory` (alerts, the dataset reader) already read the namespace form from the call's own imports, and
        // the `cronJobs()` and flags passes read a default-exported builder or a provider module, not a registration export, so none has a row.
        // A pass that tells its factory by a symbol lookup of one identifier (`isDefineX`, `queueFactoryOf`) reads a registration module. A new one has to
        // be added to KINDS above, so the forms every other pass reads are tried on it too.
        const recognising = readdirSync(discoverDirectory)
            .filter((entry) => entry.endsWith(".ts"))
            .filter((entry) =>
                /^const (?:isDefine[A-Za-z]+|queueFactoryOf) = \(identifier: Identifier\)/mu.test(readFileSync(join(discoverDirectory, entry), "utf8")),
            )
            .map((entry) => entry.replace(/\.ts$/u, ""))
            .toSorted((left, right) => left.localeCompare(right));

        expect(recognising).toStrictEqual(
            KINDS.map((kind) => kind.source)
                .filter((source) => recognising.includes(source))
                .toSorted((left, right) => left.localeCompare(right)),
        );
    });
});
