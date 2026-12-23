/**
 * Coverage for the *real* shipped registry items under the repo's `registry/`
 * (ratelimit, presence, …) — distinct from `add.test.ts`, which exercises the
 * `add` command mechanics against minimal hermetic fixtures.
 *
 * Data-driven: every subdirectory of `registry/` that carries a `registry.json`
 * is discovered and run through the full `lunora add` flow into a throwaway
 * project. New registry items get this coverage automatically — no edit here.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { discoverRlsProcedures, runCodegen } from "@lunora/codegen";
import { applyEdits, modify, parse as parseJsonc } from "jsonc-parser";
import type { Node as TsNode } from "ts-morph";
import { Node, Project, ts } from "ts-morph";
import { ScriptTarget, transpileModule } from "typescript";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { parseManifest, runAddCommand, runBuildIndexCommand } from "../../src/commands/registry/index";
import type { Logger } from "../../src/util/logger";

const silentLogger = (): Logger => {
    const noop = (): void => {};

    return { error: noop, info: noop, success: noop, warn: noop };
};

const testDirectory = dirname(fileURLToPath(import.meta.url));
// __tests__/commands → packages/cli → packages → repo root → registry
const registryRoot = resolve(testDirectory, "..", "..", "..", "..", "registry");

const BASE_SCHEMA = `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    messages: defineTable({ text: v.string() }),
});
`;

/** {@link BASE_SCHEMA} in the mode `lunora init --here` scaffolds. */
const REQUIRED_SCHEMA = BASE_SCHEMA.replace("});\n", '}).rls("required");\n');

/** Every item directory under `registry/` that ships a manifest. */
const itemNames = readdirSync(registryRoot).filter((entry) => {
    const full = join(registryRoot, entry);

    return statSync(full).isDirectory() && existsSync(join(full, "registry.json"));
});

/** Every shipped item's parsed manifest — the source sweeps below all start here. */
const manifests = itemNames.map((name) => {
    return { manifest: parseManifest(JSON.parse(readFileSync(join(registryRoot, name, "registry.json"), "utf8")), name), name };
});

/** Every file an item ships, with its source — one flat list to sweep. */
const itemSources = manifests.flatMap(({ manifest, name }) =>
    manifest.files.map((file) => {
        return { from: file.from, name, source: readFileSync(join(registryRoot, name, file.from), "utf8") };
    }),
);

/**
 * Wrangler's own `config-schema.json` `required` lists, for the binding kinds
 * this registry scaffolds. A missing required field is not a warning: wrangler
 * refuses to load the config, so an item shipping one breaks validation for the
 * WHOLE Worker.
 */
const REQUIRED_BINDING_FIELDS: Record<string, ReadonlyArray<string>> = {
    ai: ["binding"],
    browser: ["binding"],
    d1_databases: ["binding"],
    hyperdrive: ["binding", "id"],
    r2_buckets: ["binding", "bucket_name"],
    send_email: ["name"],
};

/**
 * Binding kinds that are a NAME→VALUE map rather than resource entries: the key
 * IS the binding name, so there is no per-entry field wrangler could require and
 * {@link REQUIRED_BINDING_FIELDS} has nothing to say about them. Listed here
 * rather than keyed to `[]` there so that map keeps one meaning and its "unknown
 * binding kind" branch keeps its teeth for a kind nobody has thought about.
 */
const MAP_SHAPED_BINDINGS = new Set(["vars"]);

/** Bindings whose scaffolded value omits something wrangler requires. */
const bindingsMissingRequiredFields = (): string[] => {
    const offenders: string[] = [];

    for (const { manifest, name } of manifests) {
        for (const binding of manifest.bindings ?? []) {
            const kind = binding.path[0] ?? "";

            if (MAP_SHAPED_BINDINGS.has(kind)) {
                continue;
            }

            const required = REQUIRED_BINDING_FIELDS[kind];

            if (required === undefined) {
                offenders.push(`${name}: unknown binding kind \`${kind}\` — add its wrangler-required fields to REQUIRED_BINDING_FIELDS`);

                continue;
            }

            const entries = (Array.isArray(binding.value) ? binding.value : [binding.value]) as Record<string, unknown>[];

            for (const entry of entries) {
                offenders.push(...required.filter((field) => entry[field] === undefined).map((field) => `${name}: ${kind} entry is missing \`${field}\``));
            }
        }
    }

    return offenders;
};

/**
 * UI frameworks an item deliberately does not declare: it is scaffolded INTO a
 * React/Vue/Solid app, so pinning that app's own framework would be wrong. A
 * package belongs here only when the consumer necessarily already has it.
 */
const CONSUMER_PROVIDED = new Set(["@angular/core", "react", "solid-js", "svelte", "vue"]);

/**
 * Source dialects an item can carry an import in. `.vue`/`.svelte` are here
 * because the Vue and Svelte ports author their view layer as single-file
 * components: 41 of the registry's bare specifiers live in an SFC, and a sweep
 * that reads only `.ts`/`.tsx` never opens the 114 files where a Vue- or
 * Svelte-only dependency would be the one to go undeclared.
 */
const SCANNED_DIALECTS = /\.(?:tsx?|vue|svelte)$/u;

/**
 * Every bare package specifier the items import, and the subset of those an item
 * does not name in its `deps`.
 */
const itemImports = (): { scanned: string[]; undeclared: string[] } => {
    const scanned: string[] = [];
    const undeclared: string[] = [];
    const declaredBy = new Map(manifests.map(({ manifest, name }) => [name, new Set(Object.keys(manifest.deps ?? {}))]));

    for (const { from, name, source } of itemSources.filter((entry) => SCANNED_DIALECTS.test(entry.from))) {
        // Bare specifiers only — a relative import or a `#lunora/…` subpath
        // resolves inside the user's own project.
        for (const match of source.matchAll(/from "((?:@[a-z\d-]+\/)?[a-z\d][a-z\d._-]*)(?:\/[^"]*)?"/gu)) {
            const packageName = match[1] as string;

            scanned.push(`${name} → ${packageName} (${from})`);

            if (!declaredBy.get(name)?.has(packageName) && !CONSUMER_PROVIDED.has(packageName)) {
                undeclared.push(`${name} → ${packageName} (${from})`);
            }
        }
    }

    return { scanned, undeclared };
};

/**
 * The dependencies an item pulls in through the code CODEGEN emits, not through
 * the code the item itself imports.
 *
 * `itemImports()` above cannot see these: `lunora/crons.ts` imports `cronJobs`
 * from `@lunora/server` and nothing else, yet the declaration it makes is what
 * puts `import { createScheduler } from "@lunora/scheduler"` into
 * `_generated/app.ts`. An item that declares a cron without declaring
 * `@lunora/scheduler` therefore scaffolds cleanly and then fails the project's
 * very next `lunora codegen` with "this schema's generated code imports packages
 * the project does not declare" — exit 1, no dev server.
 *
 * So the signals here mirror the signal-driven arms of
 * `packages/codegen/src/assert-required-packages.ts`: the declaration codegen
 * reads, and the package the emitted output will import because of it. Keep the
 * two in step when a new signal is added there.
 *
 * The storage row currently matches nothing in the registry — no shipped item
 * declares a `v.storage()` column or reads `ctx.storage` outside a comment. It
 * is the other half of the same contract, not evidence of coverage; the guard
 * below pins only what the scan really finds.
 */
const EMITTED_DEPENDENCY_SIGNALS: ReadonlyArray<{ package: string; pattern: RegExp }> = [
    { package: "@lunora/scheduler", pattern: /\bcronJobs\s*\(|\bcrons\.(?:cron|daily|interval|monthly|weekly)\s*\(/u },
    { package: "@lunora/storage", pattern: /\bctx\.storage\b|\bv\.storage\s*\(/u },
];

/**
 * Comments removed, so prose counts for nothing.
 *
 * Codegen discovers these declarations by AST, so a sentence mentioning
 * `ctx.storage` is not a `ctx.storage` read — and `backup.ts`, `crons/jobs.ts`
 * and `mail.ts` all mention `ctx.scheduler` in a doc comment. A comment-blind
 * scan would demand a dependency the generated code never imports.
 */
const withoutComments = (source: string): string =>
    transpileModule(source, { compilerOptions: { removeComments: true, target: ScriptTarget.ESNext } }).outputText;

/**
 * Every (item, package) pair the emitted output will need, and whether the
 * manifest declares it.
 *
 * The scan surface is what `lunora add <item>` puts in front of the user: the
 * `.ts` files it writes, AND the manifest's `docs` string, which the command
 * prints as the item's next step. `backup` ships no cron of its own — its `docs`
 * tells the reader to add two `crons.daily(...)` lines — so a files-only scan
 * would read it as clean and leave the same defect standing in the item that
 * documents the cron rather than writing it.
 */
const emittedDependencies = (): { needed: string[]; undeclared: string[] } => {
    const needed: string[] = [];
    const undeclared: string[] = [];

    for (const { manifest, name } of manifests) {
        const declared = new Set(Object.keys(manifest.deps ?? {}));
        const surfaces: ReadonlyArray<[string, string]> = [
            ["docs", manifest.docs ?? ""],
            ...manifest.files
                .filter((file) => /\.tsx?$/u.test(file.from))
                .map((file): [string, string] => [file.from, withoutComments(readFileSync(join(registryRoot, name, file.from), "utf8"))]),
        ];

        for (const signal of EMITTED_DEPENDENCY_SIGNALS) {
            for (const [where] of surfaces.filter(([, text]) => signal.pattern.test(text))) {
                const entry = `${name} → ${signal.package} (${where})`;

                needed.push(entry);

                if (!declared.has(signal.package)) {
                    undeclared.push(entry);
                }
            }
        }
    }

    return { needed, undeclared };
};

/** Whether `node` itself reads `.db`: `ctx.db`, or `db` destructured out of something. */
const readsDatabase = (node: TsNode): boolean =>
    (Node.isPropertyAccessExpression(node) && node.getName() === "db") ||
    (Node.isBindingElement(node) && (node.getPropertyNameNode()?.getText() ?? node.getName()) === "db");

/** The declarations inside `lunoraDirectory` an identifier names, through an import alias too. */
const declarationsNamedBy = (identifier: TsNode, lunoraDirectory: string): TsNode[] => {
    const symbol = identifier.getSymbol();
    const target = symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol;

    return (target?.getDeclarations() ?? []).filter(
        (declaration) =>
            declaration.getSourceFile().getFilePath().startsWith(lunoraDirectory) &&
            (Node.isVariableDeclaration(declaration) || Node.isFunctionDeclaration(declaration)),
    );
};

/** Whether `root`, or a declaration it names anywhere in `lunoraDirectory`, reads `.db`. */
const reachesDatabase = (root: TsNode, lunoraDirectory: string): boolean => {
    const seen = new Set<TsNode>();
    const queue: TsNode[] = [root];

    while (queue.length > 0) {
        const node = queue.pop() as TsNode;

        if (!seen.has(node)) {
            seen.add(node);

            const descendants = [node, ...node.getDescendants()];

            if (descendants.some((descendant) => readsDatabase(descendant))) {
                return true;
            }

            queue.push(
                ...descendants.filter((descendant) => Node.isIdentifier(descendant)).flatMap((identifier) => declarationsNamedBy(identifier, lunoraDirectory)),
            );
        }
    }

    return false;
};

/** A procedure's builder chain, root first: `.input(…)`, each `.use(…)`, then the terminal `.query/.mutation/.action(handler)`. */
const chainSteps = (initializer: TsNode): { args: TsNode[]; method: string }[] => {
    const steps: { args: TsNode[]; method: string }[] = [];

    for (let call: TsNode = initializer; Node.isCallExpression(call);) {
        const callee = call.getExpression();

        if (!Node.isPropertyAccessExpression(callee)) {
            break;
        }

        steps.unshift({ args: call.getArguments(), method: callee.getName() });
        call = callee.getExpression();
    }

    return steps;
};

const isRlsStep = ({ args, method }: { args: TsNode[]; method: string }): boolean =>
    method === "use" && Node.isCallExpression(args[0]) && args[0].getExpression().getText() === "rls";

/**
 * Every `.rls("required")` refusal an item would hit on its first call, found statically.
 *
 * Under that mode the generated `ctx.db` throws `RLS_REQUIRED` for any non-`.public()` table a
 * procedure reaches before a `.use(rls(...))` step has wrapped it — internal procedures, crons and
 * actions included, since only `onShardInit` and reactors dispatch trusted. `lunora init --here`
 * scaffolds that mode, so an item that reaches `ctx.db` unguarded breaks the project it lands in.
 *
 * Codegen's own table discovery cannot answer this: it reads table names only from string
 * literals inside the procedure, so a table named through a constant, a same-file helper that is
 * handed `ctx`, or a rate-limit store bound to `ctx.db` inside a middleware are all invisible to
 * it. So this walks the procedure's builder chain in order and follows every identifier into its
 * declaration inside the project's `lunora/` directory (imports included), and reports a step
 * that touches `.db` before any `rls(...)` step. It does not judge whether the policies cover the
 * tables; that is what the item's own policy tests are for.
 */
const unguardedDatabaseReaches = (lunoraDirectory: string): string[] => {
    const project = new Project({
        compilerOptions: { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, noEmit: true },
        skipAddingFilesFromTsConfig: true,
    });

    project.addSourceFilesAtPaths(join(lunoraDirectory, "**/*.ts"));

    return discoverRlsProcedures(project, lunoraDirectory)
        .flatMap((procedure) => {
            const initializer = project
                .getSourceFileOrThrow(join(lunoraDirectory, `${procedure.file}.ts`))
                .getVariableDeclarationOrThrow(procedure.exportName)
                .getInitializerOrThrow();
            const steps = chainSteps(initializer);
            const firstRls = steps.findIndex((step) => isRlsStep(step));
            const unguarded = firstRls === -1 ? steps : steps.slice(0, firstRls);

            return unguarded
                .filter(({ args, method }) => method !== "input" && args.some((argument) => reachesDatabase(argument, lunoraDirectory)))
                .map(({ method }) => `${procedure.file}:${procedure.exportName} (.${method})`);
        })
        .toSorted((a, b) => a.localeCompare(b));
};

/** Every named import from a relative module under `directory` that the module it names does not export. */
const missingRelativeImports = (directory: string): string[] => {
    const project = new Project({
        compilerOptions: { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, noEmit: true },
        skipAddingFilesFromTsConfig: true,
    });

    project.addSourceFilesAtPaths(join(directory, "**/*.ts"));

    return project.getSourceFiles().flatMap((sourceFile) =>
        sourceFile
            .getImportDeclarations()
            .filter((declaration) => declaration.getModuleSpecifierValue().startsWith("."))
            .flatMap((declaration) => {
                const target = declaration.getModuleSpecifierSourceFile();
                const exported = target?.getExportedDeclarations();

                return declaration
                    .getNamedImports()
                    .map((named) => named.getName())
                    .filter((name) => exported?.has(name) !== true)
                    .map((name) => `${sourceFile.getBaseName()}: ${name} from ${declaration.getModuleSpecifierValue()}`);
            }),
    );
};

/** The message shapes that mark a throw as an authorization refusal rather than a server fault. */
const AUTHORIZATION_MESSAGE = /requires an authenticated user|belongs to a different user|is not allowed/iu;

/**
 * Items generated from `packages/auth-ui/src` by `scripts/sync-auth-ui-registry.mjs`
 * and held to their source by `pnpm run lint:registry:sync`.
 *
 * Skipped by the advisor sweep below for cost, not for trust: each ships ~80-125
 * files into `lunora/auth-ui/**`, six times over, and they are client-side view
 * code — no `ctx.db` write, no `ctx.browser` navigation, nothing the static lints
 * key on. Reviewing the copy also reviews nothing the source review missed. The
 * ONE lunora-side thing they scaffold is the base `auth` item they `require`,
 * which the sweep covers on its own row.
 *
 * Derived from the sync script's own output prefix rather than listed by hand, so
 * a seventh dialect is excluded automatically and — more to the point — a
 * non-generated item can never be dropped into this set by a typo.
 */
const SYNCED_AUTH_UI_PREFIX = "auth-ui-";

/** Items the advisor sweep covers: everything `lunora registry add` can put in front of a user, minus the synced copies. */
const advisorSweepItems = itemNames.filter((name) => !name.startsWith(SYNCED_AUTH_UI_PREFIX));

/** Authorization refusals thrown as a bare `Error`, which `toErrorBody` redacts to a 500. */
const uncodedAuthorizationThrows = (): string[] =>
    itemSources
        .filter(({ source }) =>
            [...source.matchAll(/throw new Error\((?<head>[^;]*)/gu)].some((match) => AUTHORIZATION_MESSAGE.test(match.groups?.["head"] ?? "")),
        )
        .map(({ from, name }) => `${name} → ${from}`);

let workdir: string;

/**
 * The schema step an item's docs leave to the user because its tables ship in an npm package that `add` cannot merge.
 * The sweep takes that step as a consumer would, so codegen reads the tables the item's `rls()` policies name. The
 * package is linked from `@lunora/cli`'s own devDependencies: unresolved, the extension would be skipped, and with
 * it the check that a policy's table exists.
 */
const PACKAGE_SCHEMA_EXTENSIONS: Readonly<Record<string, { binding: string; packageName: string }>> = {
    payment: { binding: "paymentExtension", packageName: "@lunora/payment" },
};

const applyPackageSchemaExtension = (item: string): void => {
    const extension = PACKAGE_SCHEMA_EXTENSIONS[item];

    if (extension === undefined) {
        return;
    }

    const link = join(workdir, "node_modules", ...extension.packageName.split("/"));

    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(realpathSync(resolve(testDirectory, "..", "..", "node_modules", extension.packageName)), link, "dir");

    const schemaPath = join(workdir, "lunora", "schema.ts");
    const schema = readFileSync(schemaPath, "utf8");

    writeFileSync(
        schemaPath,
        `import { ${extension.binding} } from "${extension.packageName}";\n${schema.replace("});\n", `}).extend(${extension.binding});\n`)}`,
        "utf8",
    );
};

const seedProject = (schema: string = BASE_SCHEMA): void => {
    const lunoraDirectory = join(workdir, "lunora");

    mkdirSync(lunoraDirectory, { recursive: true });
    writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: {}, name: "demo" }, undefined, 4), "utf8");
    writeFileSync(join(workdir, "wrangler.jsonc"), '{\n    // demo\n    "name": "demo"\n}\n', "utf8");
    writeFileSync(join(lunoraDirectory, "schema.ts"), schema, "utf8");
};

describe("shipped registry items", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-registry-"));
        seedProject();
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("discovers at least the ratelimit and presence items", () => {
        expect.assertions(2);

        expect(itemNames).toContain("ratelimit");
        expect(itemNames).toContain("presence");
    });

    it("index.json catalog matches the item directories (no drift)", () => {
        expect.assertions(1);

        const index = JSON.parse(readFileSync(join(registryRoot, "index.json"), "utf8")) as { items: { name: string }[] };
        const indexed = index.items.map((entry) => entry.name).toSorted((a, b) => a.localeCompare(b));

        expect(indexed).toStrictEqual(itemNames.toSorted((a, b) => a.localeCompare(b)));
    });

    it("the committed index.json is current (registry build --check passes)", async () => {
        expect.assertions(1);

        const result = await runBuildIndexCommand({ check: true, from: registryRoot, logger: silentLogger(), names: [] });

        expect(result.code).toBe(0);
    });

    it("array bindings (r2_buckets) merge across items instead of overwriting", async () => {
        expect.assertions(2);

        // storage + backup each contribute an r2_buckets entry; adding both must
        // keep both bindings (the second must not clobber the first).
        await runAddCommand({ cwd: workdir, from: registryRoot, logger: silentLogger(), names: ["storage"], yes: true });
        await runAddCommand({ cwd: workdir, from: registryRoot, logger: silentLogger(), names: ["backup"], yes: true });

        const wrangler = readFileSync(join(workdir, "wrangler.jsonc"), "utf8");

        expect(wrangler).toContain("UPLOADS");
        expect(wrangler).toContain("BACKUP_BUCKET");
    });

    it("keeps a project's existing binding instead of adding a second under the same name", async () => {
        expect.assertions(4);

        // `auth` contributes a `d1_databases` entry bound to
        // DB with placeholder ids. Structural dedupe alone let that sit ALONGSIDE
        // a real DB entry, so wrangler saw two bindings named DB and the app
        // could deploy against `replace-me-db`.
        const wranglerPath = join(workdir, "wrangler.jsonc");
        // The fixture is real JSONC (comments), so it is edited structurally
        // rather than round-tripped through JSON.parse.
        const seeded = applyEdits(
            readFileSync(wranglerPath, "utf8"),
            modify(readFileSync(wranglerPath, "utf8"), ["d1_databases"], [{ binding: "DB", database_id: "real-id-0001", database_name: "production" }], {}),
        );

        writeFileSync(wranglerPath, seeded);

        const { logger, messages } = ((): { logger: Logger; messages: string[] } => {
            const captured: string[] = [];
            const record = (message: string): void => {
                captured.push(message);
            };

            return { logger: { error: record, info: record, success: record, warn: record }, messages: captured };
        })();

        await runAddCommand({ cwd: workdir, from: registryRoot, logger, names: ["auth"], yes: true });

        const databases = (parseJsonc(readFileSync(wranglerPath, "utf8")) as { d1_databases: { binding: string; database_id: string }[] }).d1_databases;

        expect(databases).toHaveLength(1);
        expect(databases[0]?.database_id).toBe("real-id-0001");
        expect(JSON.stringify(databases)).not.toContain("replace-me-db");
        // Silently keeping it would be its own trap — the skip is reported.
        expect(messages.some((message) => message.includes("binding DB already exists"))).toBe(true);
    });

    it("object-shaped bindings (ai/browser/images/vars) are single objects, not arrays", () => {
        expect.assertions(1);

        // Cloudflare's `ai`/`browser`/`images` bindings are single objects
        // (`{ "binding": "NAME" }`), and `vars` is a name→value map — unlike list
        // bindings such as `r2_buckets`. Wrapping one in an array writes a
        // wrangler.jsonc wrangler rejects on dev/deploy, and `mergedBindingValue`
        // takes its array branch and appends, so the damage is a config that no
        // longer loads for the WHOLE Worker. Guard every shipped item.
        const selfDescribing = new Set(["ai", "browser", "images", ...MAP_SHAPED_BINDINGS]);
        const offenders: string[] = [];

        for (const name of itemNames) {
            const manifest = parseManifest(JSON.parse(readFileSync(join(registryRoot, name, "registry.json"), "utf8")), name);

            for (const binding of manifest.bindings ?? []) {
                if (selfDescribing.has(binding.path[0] ?? "") && Array.isArray(binding.value)) {
                    offenders.push(`${name}:${binding.path.join(".")}`);
                }
            }
        }

        expect(offenders).toStrictEqual([]);
    });

    it("every scaffolded binding carries the fields wrangler requires", () => {
        expect.assertions(1);

        // `lunora registry add hyperdrive` left a `wrangler.jsonc` that failed
        // validation for the whole Worker: the hyperdrive entry was the one
        // shipped without a placeholder for its required `id`, while `auth`,
        // `mail` and `storage` all had one for theirs.
        expect(bindingsMissingRequiredFields()).toStrictEqual([]);
    });

    it("every package an item imports is declared in its `deps`", () => {
        expect.assertions(2);

        // `deps` is written verbatim into a USER's package.json by `lunora add`,
        // so a package an item imports but does not declare is simply absent from
        // the scaffolded project. `storage`, `payment` and `presence` each reached
        // for `@lunora/errors` without declaring it while their `ai`/`browser`
        // siblings did, and the Solid 2 port used `@solidjs/web` — its JSX import
        // source, a package that exists only on the 2.x line — in 15 files without
        // naming it anywhere.
        const { scanned, undeclared } = itemImports();

        expect(undeclared).toStrictEqual([]);
        // Guard the guard. This sweep passes by finding nothing, so a filter that
        // stops matching a dialect — the way it silently skipped every `.vue` and
        // `.svelte` file — turns it green rather than red. Require positive
        // evidence that the SFC ports were read.
        expect(scanned.filter((entry) => /\((?:vue|svelte)\/[^)]+\.(?:vue|svelte)\)$/u.test(entry))).not.toHaveLength(0);
    });

    it("every package an item's GENERATED code needs is declared in its `deps`", () => {
        expect.assertions(2);

        // The dependency no import scan can see. `crons` declared `@lunora/server`
        // and stopped there, so `lunora add crons` succeeded ("2 written") and the
        // project's next `lunora codegen` exited 1 on `@lunora/scheduler` — a
        // package the item never imports and `_generated/app.ts` does. `backup`,
        // whose docs instruct the same cron registration, carried the same gap.
        const { needed, undeclared } = emittedDependencies();

        expect(undeclared).toStrictEqual([]);
        // Guard the guard: this passes by finding nothing undeclared, so a pattern
        // that stops matching, or a scan surface that stops being read, turns it
        // green instead of red. Demand the two signals that are really there — one
        // from a scaffolded file, one from a manifest's `docs`.
        expect(needed).toStrictEqual(expect.arrayContaining(["crons → @lunora/scheduler (crons.ts)", "backup → @lunora/scheduler (docs)"]));
    });

    it("authorization guards throw a coded error, not a bare `Error`", () => {
        expect.assertions(1);

        // `toErrorBody` maps a non-`LunoraError` to a redacted `INTERNAL` 500, so
        // an uncoded throw tells the caller "server fault" where it meant "sign in
        // first" / "not yours". Item authors keep rediscovering this — `ai` and
        // `browser` carry a comment about it — so it is checked here.
        expect(uncodedAuthorizationThrows()).toStrictEqual([]);
    });

    it("the `auth-emails` recipe passes only fields `sendAuthEmail` accepts", () => {
        expect.assertions(1);

        // The item's only documented integration is
        // `sendAuthEmail(env, { html, subject, text, to })`, and `renderEmail`
        // really does return `{ html, text }` — but the base `auth` item's
        // signature named only `{ subject, text, to }`, so the recipe did not
        // compile against the item it `requires`.
        const { docs } = JSON.parse(readFileSync(join(registryRoot, "auth-emails", "registry.json"), "utf8")) as { docs: string };
        const signature =
            /const sendAuthEmail = async \(env: AuthEnv, message: \{(?<fields>[^}]*)\}/u.exec(readFileSync(join(registryRoot, "auth", "index.ts"), "utf8"))
                ?.groups?.["fields"] ?? "";

        const passed = /sendAuthEmail\(env, \{(?<fields>[^}]*)\}/u
            .exec(docs)
            ?.groups?.["fields"]?.split(",")
            .map((field) => (field.split(":")[0] as string).trim())
            .filter((field) => field.length > 0);

        expect(passed?.filter((field) => !new RegExp(String.raw`\b${field}\??:`, "u").test(signature))).toStrictEqual([]);
    });

    it("auth mail call sites pass the rendered html through, so the styled swap is an import change", () => {
        expect.assertions(2);

        // The `auth-emails` item documents swapping `createAuthEmails()` for
        // `createStyledAuthEmails()` as the whole change. A call site that keeps only
        // `{ subject, text }` from `render()` would silently send the plain-text mail.
        const callSites = [
            join(registryRoot, "auth", "index.ts"),
            join(registryRoot, "auth-magic-link", "magic-link.ts"),
            join(registryRoot, "auth-otp", "otp.ts"),
            join(registryRoot, "..", "templates", "saas", "lunora", "auth", "index.ts"),
        ];
        const renders = callSites.flatMap((path) =>
            [...readFileSync(path, "utf8").matchAll(/const \{(?<fields>[^}]*)\} = await [\w.]+\.render\(/gu)].map((match) => {
                return { fields: match.groups?.["fields"] ?? "", site: `${relative(registryRoot, path)}: ${match[0]}` };
            }),
        );

        // Guard the guard: a pattern that stops matching would pass by finding nothing.
        expect(renders).toHaveLength(6);
        expect(renders.filter(({ fields }) => !/\bhtml\b/u.test(fields)).map(({ site }) => site)).toStrictEqual([]);
    });

    it.each(["auth", "auth-emails", "auth-magic-link", "auth-otp", "mail"])(
        "`%s` refuses an app pinned to a mail release without the localized templates it imports",
        async (name) => {
            expect.assertions(2);

            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({ dependencies: { "@lunora/mail": "1.0.0-alpha.144" }, name: "demo" }, undefined, 4),
                "utf8",
            );

            const lines: string[] = [];
            const capturing: Logger = { error: (m) => lines.push(m), info: (m) => lines.push(m), success: (m) => lines.push(m), warn: (m) => lines.push(m) };
            const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: capturing, names: [name], yes: true });

            expect(result.code).toBe(1);
            expect(lines.join("\n")).toContain("Install a @lunora/mail version in that range first");
        },
    );

    it.each([
        [">=1.0.0-alpha.144 <1.0.0-alpha.145", 1],
        ["^1.0.0-alpha.144", 0],
    ])("checks a declared mail range %s against the localized templates' minimum", async (range, code) => {
        expect.assertions(2);

        writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: { "@lunora/mail": range }, name: "demo" }, undefined, 4), "utf8");

        const lines: string[] = [];
        const capturing: Logger = { error: (m) => lines.push(m), info: (m) => lines.push(m), success: (m) => lines.push(m), warn: (m) => lines.push(m) };
        const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: capturing, names: ["mail"], yes: true });

        expect(result.code).toBe(code);
        expect(lines.join("\n").includes("Install a @lunora/mail version in that range first")).toBe(code === 1);
    });

    it.each([
        ["workspace:1.0.0-alpha.144", 1],
        ["workspace:>=1.0.0-alpha.144 <1.0.0-alpha.145", 1],
        ["workspace:^1.0.0-alpha.145", 0],
        ["workspace:*", 0],
    ])("checks the version a declared %s carries against the localized templates' minimum", async (range, code) => {
        expect.assertions(2);

        writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: { "@lunora/mail": range }, name: "demo" }, undefined, 4), "utf8");

        const lines: string[] = [];
        const capturing: Logger = { error: (m) => lines.push(m), info: (m) => lines.push(m), success: (m) => lines.push(m), warn: (m) => lines.push(m) };
        const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: capturing, names: ["mail"], yes: true });

        expect(result.code).toBe(code);
        expect(lines.join("\n").includes("Install a @lunora/mail version in that range first")).toBe(code === 1);
    });

    it.each([
        ["24.0.0", 1],
        ["^24.0.0", 1],
        ["23.2.0", 0],
        [">=23.5.0", 0],
        ["^22.0.0", 1],
    ])("checks a declared stripe %s against the whole range payment peers on", async (range, code) => {
        expect.assertions(2);

        writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: { stripe: range }, name: "demo" }, undefined, 4), "utf8");

        const lines: string[] = [];
        const capturing: Logger = { error: (m) => lines.push(m), info: (m) => lines.push(m), success: (m) => lines.push(m), warn: (m) => lines.push(m) };
        const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: capturing, names: ["payment"], yes: true });

        expect(result.code).toBe(code);
        expect(lines.join("\n").includes("Install a stripe version in that range first")).toBe(code === 1);
    });

    it.each([
        ["^1.0.0-alpha.144", "1.0.0-alpha.144", 1],
        ["^1.0.0-alpha.144", "1.0.0-alpha.145", 0],
        ["workspace:^1.0.0-alpha.144", "1.0.0-alpha.144", 1],
        ["workspace:*", "1.0.0-alpha.144", 1],
        ["^1.0.0-alpha.145", "1.0.0-alpha.144", 0],
        ["file:../mail", "1.0.0-alpha.144", 1],
        ["link:../mail", "1.0.0-alpha.144", 1],
        ["file:../mail", "1.0.0-alpha.145", 0],
        ["npm:@lunora/mail@^1.0.0-alpha.144", "1.0.0-alpha.144", 1],
        ["npm:@lunora/mail@^1.0.0-alpha.144", "1.0.0-alpha.145", 0],
    ])("checks a declared mail %s through the installed %s it keeps, before writing", async (range, installed, code) => {
        expect.assertions(3);

        writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: { "@lunora/mail": range }, name: "demo" }, undefined, 4), "utf8");
        mkdirSync(join(workdir, "node_modules", "@lunora", "mail"), { recursive: true });
        writeFileSync(join(workdir, "node_modules", "@lunora", "mail", "package.json"), JSON.stringify({ name: "@lunora/mail", version: installed }), "utf8");

        const lines: string[] = [];
        const capturing: Logger = { error: (m) => lines.push(m), info: (m) => lines.push(m), success: (m) => lines.push(m), warn: (m) => lines.push(m) };
        const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: capturing, names: ["mail"], yes: true });

        expect(result.code).toBe(code);
        expect(lines.join("\n").includes(`which keeps the installed ${installed}`)).toBe(code === 1);
        expect(existsSync(join(workdir, "lunora", "mail", "index.ts"))).toBe(code === 0);
    });

    it("refuses an app whose catalog pins a mail release without the localized templates, before writing", async () => {
        expect.assertions(3);

        writeFileSync(
            join(workdir, "package.json"),
            JSON.stringify({ dependencies: { "@lunora/mail": "catalog:lunora" }, name: "demo" }, undefined, 4),
            "utf8",
        );
        writeFileSync(join(workdir, "pnpm-workspace.yaml"), 'catalogs:\n    lunora:\n        "@lunora/mail": 1.0.0-alpha.143\n', "utf8");

        const before = readdirSync(workdir, { recursive: true });
        const lines: string[] = [];
        const capturing: Logger = { error: (m) => lines.push(m), info: (m) => lines.push(m), success: (m) => lines.push(m), warn: (m) => lines.push(m) };
        const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: capturing, names: ["mail"], yes: true });

        expect(result.code).toBe(1);
        expect(lines.join("\n")).toContain('the "lunora" catalog pins @lunora/mail to 1.0.0-alpha.143');
        expect(readdirSync(workdir, { recursive: true })).toStrictEqual(before);
    });

    it("`list` reads the catalog and reports every item", async () => {
        // eslint-disable-next-line vitest/prefer-expect-assertions -- one assertion per discovered item; data-driven, so not a literal
        expect.assertions(itemNames.length);

        const lines: string[] = [];
        const capturing: Logger = { error: (m) => lines.push(m), info: (m) => lines.push(m), success: (m) => lines.push(m), warn: (m) => lines.push(m) };

        await runAddCommand({ cwd: workdir, from: registryRoot, list: true, logger: capturing, names: [] });

        const output = lines.join("\n");

        for (const name of itemNames) {
            expect(output).toContain(name);
        }
    });

    // `add` refuses a declared version below the item's range, so a range above the peer floor of
    // `@lunora/ai` would turn away an app the package itself supports.
    it.each([
        { code: 0, sdk: { "@ai-sdk/provider-utils": "5.0.85", ai: "7.0.184" } },
        { code: 1, sdk: { ai: "6.0.0" } },
    ])("`ai` answers $code to an app that declares $sdk", async ({ code, sdk }) => {
        expect.assertions(2);

        const packageJsonPath = join(workdir, "package.json");

        writeFileSync(packageJsonPath, JSON.stringify({ dependencies: sdk, name: "app" }), "utf8");

        const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: silentLogger(), names: ["ai"], yes: true });

        expect(result.code).toBe(code);
        expect(JSON.parse(readFileSync(packageJsonPath, "utf8"))).toMatchObject({ dependencies: sdk });
    });

    describe("advisor", () => {
        it("sweeps every item that is not a synced auth-ui copy", () => {
            expect.assertions(3);

            // Guard the guard. The sweep below passes by finding nothing, so a
            // filter that stops matching turns it green rather than red — and the
            // registry is exactly where that goes unnoticed, because nothing else
            // in CI runs the advisor over it. Pin the shape of the covered set.
            expect(advisorSweepItems.length).toBeGreaterThanOrEqual(15);
            expect(advisorSweepItems).toStrictEqual(expect.arrayContaining(["ai", "auth", "browser", "crons", "payment", "presence", "storage"]));
            expect(advisorSweepItems.filter((name) => name.startsWith(SYNCED_AUTH_UI_PREFIX))).toStrictEqual([]);
        });

        it.each(advisorSweepItems)("`%s` scaffolds with no ERROR-level advisory", async (name) => {
            expect.assertions(1);

            // Registry items are copy-in code that `lunora registry add` writes
            // into a user's project VERBATIM, so an ERROR-level advisory in one
            // ships to every consumer — a wider blast radius than an example. Yet
            // `registry/` is not a vis project and `scripts/check-generated-files.mjs`
            // reads `examples/` only, so until this ran, `tsc -p registry/tsconfig.json`
            // was the directory's entire CI coverage and an item could carry an
            // `owner_field_from_args_not_auth` (ERROR, act-as-any-user IDOR) with
            // nothing to notice.
            //
            // Scaffolded and then read exactly as a consumer's project is: `add`
            // writes the item's files and merges its schema extension, then the
            // real `runCodegen` discovery feeds the real advisor. `dryRun`, so
            // nothing is emitted.
            await runAddCommand({ cwd: workdir, from: registryRoot, logger: silentLogger(), names: [name], yes: true });
            applyPackageSchemaExtension(name);

            const { advisories } = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(advisories.filter((finding) => finding.level === "ERROR").map((finding) => `${finding.name}: ${finding.detail}`)).toStrictEqual([]);
        });
    });

    describe('under a .rls("required") schema', () => {
        it("the static check sees a procedure that reaches ctx.db through a helper and one that is guarded", async () => {
            expect.assertions(2);

            // Guard the guard: the sweep below passes by finding nothing, so prove the walk still
            // follows an identifier into a helper (`limiter` binds a store to `ctx.db` one hop away)
            // and still credits an `rls(...)` step.
            seedProject(REQUIRED_SCHEMA);
            writeFileSync(
                join(workdir, "lunora", "probe.ts"),
                [
                    'import { mutation, query } from "./_generated/server";',
                    "const limiter = (ctx: { db: unknown }) => ({ store: ctx.db });",
                    "const policies = [] as never[];",
                    "export const open = mutation.use(rateLimit(limiter)).mutation(async () => {});",
                    'export const closed = query.use(rls(policies)).query(async ({ ctx }) => ctx.db.query("messages").collect());',
                    "declare const rateLimit: (factory: unknown) => never;",
                    "declare const rls: (policies: unknown) => never;",
                    "",
                ].join("\n"),
            );

            const offenders = unguardedDatabaseReaches(join(workdir, "lunora"));

            expect(offenders).toContain("probe:open (.use)");
            expect(offenders.filter((entry) => entry.startsWith("probe:closed"))).toStrictEqual([]);
        });

        it("re-adding ratelimit over an install that predates its policies leaves no import unresolved", async () => {
            expect.assertions(3);

            seedProject(REQUIRED_SCHEMA);

            const add = async (): Promise<unknown> =>
                runAddCommand({ cwd: workdir, from: registryRoot, logger: silentLogger(), names: ["ratelimit"], yes: true });

            await add();

            // The earlier install: a schema.ts the user has edited, with no policy export, and no
            // policies file. Re-adding never rewrites schema.ts, so the upgraded procedures cannot
            // import anything new from it.
            const directory = join(workdir, "lunora", "ratelimit");
            const schemaPath = join(directory, "schema.ts");
            const earlierSchema = `${readFileSync(schemaPath, "utf8").replace(/export const ratelimitPolicies[\s\S]*?\]\);\n/u, "")}\nexport const appLimit = 1;\n`;

            writeFileSync(schemaPath, earlierSchema);
            rmSync(join(directory, "policies.ts"), { force: true });

            await add();

            expect(readFileSync(schemaPath, "utf8")).toBe(earlierSchema);
            expect(earlierSchema).not.toContain("ratelimitPolicies =");
            expect(missingRelativeImports(join(workdir, "lunora"))).toStrictEqual([]);
        });

        it.each(advisorSweepItems)("`%s` reaches ctx.db only behind an rls() step", async (name) => {
            expect.assertions(1);

            seedProject(REQUIRED_SCHEMA);
            await runAddCommand({ cwd: workdir, from: registryRoot, logger: silentLogger(), names: [name], yes: true });

            expect(unguardedDatabaseReaches(join(workdir, "lunora"))).toStrictEqual([]);
        });
    });

    describe.each(itemNames)("%s", (name) => {
        const manifestRaw = JSON.parse(readFileSync(join(registryRoot, name, "registry.json"), "utf8")) as unknown;
        const manifest = parseManifest(manifestRaw, name);

        it("manifest name matches its directory", () => {
            expect.assertions(1);

            expect(manifest.name).toBe(name);
        });

        it("ships a README", () => {
            expect.assertions(1);

            // The README is the only prose a copy-in item has once it lands in
            // someone's repo — `auth-emails` was the one item of 26 without one.
            expect(existsSync(join(registryRoot, name, "README.md"))).toBe(true);
        });

        it("every declared source file exists in the item directory", () => {
            // eslint-disable-next-line vitest/prefer-expect-assertions -- count is one-per-file plus the non-empty guard; data-driven, so not a literal
            expect.assertions(manifest.files.length + 1);

            // An item with no files would be degenerate — guard so the assertion count holds.
            expect(manifest.files.length).toBeGreaterThan(0);

            for (const file of manifest.files) {
                expect(existsSync(join(registryRoot, name, file.from))).toBe(true);
            }
        });

        it("add writes every destination file and merges any schema extension", async () => {
            // eslint-disable-next-line vitest/prefer-expect-assertions -- count is exit-code + schema-merge + one-per-file; data-driven, so not a literal
            expect.assertions(2 + manifest.files.length);

            const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: silentLogger(), names: [name], yes: true });

            expect(result.code).toBe(0);

            const schema = readFileSync(join(workdir, "lunora", "schema.ts"), "utf8");
            // Items shipping a schema-extension file must have wired themselves into schema.ts.
            const hasExtension = manifest.files.some((file) => file.merge === "schema-extension");

            expect(hasExtension ? schema.includes(`.extend(${name}.extension)`) : true).toBe(true);

            for (const file of manifest.files) {
                expect(existsSync(join(workdir, file.to))).toBe(true);
            }
        });

        it("is idempotent — a second add skips without duplicating the schema extension", async () => {
            expect.assertions(1);

            await runAddCommand({ cwd: workdir, from: registryRoot, logger: silentLogger(), names: [name], yes: true });
            await runAddCommand({ cwd: workdir, from: registryRoot, logger: silentLogger(), names: [name], yes: true });

            const schema = readFileSync(join(workdir, "lunora", "schema.ts"), "utf8");
            const extendCount = schema.split(`.extend(${name}.extension)`).length - 1;

            // 0 for items with no schema extension, exactly 1 for those that have one — never duplicated.
            expect(extendCount).toBeLessThanOrEqual(1);
        });
    });
});
