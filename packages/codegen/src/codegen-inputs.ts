/**
 * What a codegen run read, so a dev server can start without running codegen again when none of it changed.
 *
 * On a large backend a dev start spent most of its time regenerating `_generated/` that was already current. Codegen's
 * inputs are not a list anyone could keep: the type checker loads every module the functions import, `.d.ts` files in
 * `node_modules` included, and some thirty discovery passes read files of their own. So the run records them. For one
 * synchronous call {@link recordCodegenReads} swaps the read-shaped `node:fs` functions for ones that note each path,
 * and `syncBuiltinESMExports()` carries the swap to every ES module that imported them by name.
 *
 * Reading too much only costs an unneeded run; missing a read would skip one that was needed, so every uncertain case
 * writes no record. Paths under `node_modules` are known to be missed when another step of the same process already
 * loaded them (binding inference does, before codegen), so the lockfile is part of the key instead.
 */
import { createHash } from "node:crypto";
import fs, { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import type { Project } from "ts-morph";

import type { CodegenResult } from "./run-codegen-types";

/** Bumped whenever the record's shape or meaning changes, so an older record is ignored rather than trusted. */
const RECORD_FORMAT = 1;

/** Where the record lives, beside the dev server's other per-checkout state. */
const RECORD_FILE = join(".lunora", "codegen-inputs.json");

/** The read-shaped `node:fs` functions a codegen run calls, found by counting them on a real run. */
const RECORDED_READS = ["accessSync", "existsSync", "lstatSync", "openSync", "readdirSync", "readFileSync", "realpathSync", "statSync"] as const;

/** Lockfiles, nearest first: an install that changes any dependency changes one of these. */
const LOCKFILES = ["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "bun.lock", "bun.lockb"];

/** TypeScript's standard library, which ts-morph serves from memory under this path; it changes only with the toolchain. */
const IN_MEMORY_LIB = `${sep}node_modules${sep}typescript${sep}lib${sep}`;

/**
 * Marks a recorded path as a folder that was listed, not only probed: its contents matter, where a `stat` or `existsSync`
 * of a folder (a walk up to the nearest `package.json`, say) depends only on it being one. No real path holds a NUL.
 */
const LISTED = "\0";

const unmarked = (path: string): { listed: boolean; path: string } =>
    path.endsWith(LISTED) ? { listed: true, path: path.slice(0, -LISTED.length) } : { listed: false, path };

/** One recorded input: its path (relative to the project when inside it, {@link LISTED} after a listed folder) and what it was. */
type InputEntry = [path: string, digest: string];

/** What a reused start reports and applies in place of the run it skipped: the findings it logged and the cron triggers it reconciled. */
type CodegenFindings = Pick<CodegenResult, "advisories" | "cronTriggers" | "platformDiagnostics">;

interface CodegenInputRecord {
    /** Which inputs the record covers: one path set per session, updated by each run. */
    entries: InputEntry[];
    findings: CodegenFindings;
    format: number;
    /** Toolchain, lockfile and options: see {@link codegenInputKey}. */
    key: string;
    /** The `_generated/` content the record vouches for, hashed after the run that wrote it. */
    output: string;
}

/** Code-point order: the same on every machine and locale, which a digest over a sorted list depends on. */
const byCodePoint = (left: string, right: string): number => {
    if (left === right) {
        return 0;
    }

    return left < right ? -1 : 1;
};

const sha256 = (data: Buffer | string): string => createHash("sha256").update(data).digest("hex");

const toPath = (value: unknown): string | undefined => {
    if (typeof value === "string") {
        return resolve(value);
    }

    if (value instanceof URL) {
        return value.protocol === "file:" ? fileURLToPath(value) : undefined;
    }

    return Buffer.isBuffer(value) ? resolve(value.toString()) : undefined;
};

/**
 * Run `run` and return the paths it read, stat'ed, listed or probed. `run` must be synchronous: the swap is global for
 * as long as it lasts, and an `await` inside would let unrelated code read through it (harmless, but noise in the record).
 */
const recordCodegenReads = <T>(run: () => T): { paths: Set<string>; result: T } => {
    const paths = new Set<string>();
    const mutable = fs as unknown as Record<string, unknown>;
    const originals = new Map<string, unknown>();
    const note = (target: unknown, listed = false): void => {
        const path = toPath(target);

        if (path !== undefined) {
            paths.add(listed ? `${path}${LISTED}` : path);
        }
    };

    for (const name of RECORDED_READS) {
        const original = mutable[name] as (...arguments_: unknown[]) => unknown;

        originals.set(name, original);

        const recorded = function (this: unknown, ...arguments_: unknown[]): unknown {
            note(arguments_[0], name === "readdirSync");

            return original.apply(this, arguments_);
        };

        // `realpathSync.native` hangs off the function itself; a wrapper without it breaks every caller that uses it.
        if (name === "realpathSync") {
            const { native } = original as unknown as { native: (...arguments_: unknown[]) => unknown };

            (recorded as unknown as { native: unknown }).native = (...arguments_: unknown[]): unknown => {
                note(arguments_[0]);

                return native(...arguments_);
            };
        }

        mutable[name] = recorded;
    }

    syncBuiltinESMExports();

    try {
        return { paths, result: run() };
    } finally {
        for (const [name, original] of originals) {
            mutable[name] = original;
        }

        syncBuiltinESMExports();
    }
};

const isInside = (path: string, directory: string): boolean => {
    const fromDirectory = relative(directory, path);

    return fromDirectory === "" || (!fromDirectory.startsWith("..") && !isAbsolute(fromDirectory));
};

/**
 * What a path is now. Inside the project and outside `node_modules` a file is hashed, because an editor or `git checkout`
 * can keep its size and modification time; elsewhere size and modification time stand for it, which keeps the check of
 * several thousand dependency files under a second.
 */
const digestOf = (path: string, projectRoot: string, listed: boolean): string => {
    let stats: fs.Stats;

    try {
        stats = statSync(path);
    } catch {
        return "absent";
    }

    if (stats.isDirectory()) {
        if (!listed) {
            return "dir";
        }

        let names: string[];

        try {
            // Dot-names are left out: the dev server keeps its own state in them (`.lunora`, `.wrangler`, `.dev.vars`), and
            // the include globs that list a folder never match them. A dotfile codegen reads is recorded on its own.
            names = readdirSync(path)
                .filter((name) => !name.startsWith("."))
                .toSorted(byCodePoint);
        } catch {
            return "unreadable";
        }

        return `dir:${sha256(names.join("\0"))}`;
    }

    if (!stats.isFile()) {
        return `other:${String(stats.mode)}`;
    }

    if (isInside(path, projectRoot) && !path.includes(`${sep}node_modules${sep}`)) {
        try {
            return `file:${sha256(readFileSync(path))}`;
        } catch {
            return "unreadable";
        }
    }

    return `stat:${String(stats.size)}:${String(stats.mtimeMs)}`;
};

/** Every file under `directory`, recursively, as paths relative to it. */
const filesUnder = (directory: string): string[] => {
    if (!existsSync(directory)) {
        return [];
    }

    return readdirSync(directory, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(directory, join(entry.parentPath, entry.name)))
        .toSorted(byCodePoint);
};

/**
 * A hash of the generated output: every file's path and bytes, so an edit, a deletion or an addition changes it. Paths
 * with a dot-named part are not output: wrangler keeps the companion Worker's bundle in `companion/.wrangler/` while dev
 * runs, and codegen writes no such path.
 */
const outputDigest = (projectRoot: string, lunoraDirectory: string): string => {
    const generated = join(projectRoot, lunoraDirectory, "_generated");
    const hash = createHash("sha256");

    for (const file of filesUnder(generated).filter((path) => !path.split(sep).some((part) => part.startsWith(".")))) {
        hash.update(file)
            .update("\0")
            .update(readFileSync(join(generated, file)))
            .update("\0");
    }

    return hash.digest("hex");
};

/** The nearest lockfile's content, walking up from the project; empty when there is none. */
const lockfileDigest = (projectRoot: string): string => {
    let directory = resolve(projectRoot);

    for (;;) {
        for (const name of LOCKFILES) {
            const candidate = join(directory, name);

            if (existsSync(candidate)) {
                return `${name}:${sha256(readFileSync(candidate))}`;
            }
        }

        const parent = dirname(directory);

        if (parent === directory) {
            return "none";
        }

        directory = parent;
    }
};

/** Whether a dependency is one of the framework's own packages, whose build shapes what codegen is given and emits. */
const isLunoraPackage = (name: string): boolean => name.startsWith("@lunora/") || name === "lunorash";

/** The installed folder of `name` as Node would resolve it from `fromDirectory`: the nearest `node_modules` holding it. */
const installedPackage = (name: string, fromDirectory: string): string | undefined => {
    for (let directory = fromDirectory; ; directory = dirname(directory)) {
        const candidate = join(directory, "node_modules", name);

        if (existsSync(join(candidate, "package.json"))) {
            return realpathSync(candidate);
        }

        if (dirname(directory) === directory) {
            return undefined;
        }
    }
};

const lunoraDependencies = (manifest: Record<string, unknown>): string[] =>
    ["dependencies", "devDependencies"]
        .flatMap((field) => Object.keys((manifest[field] as Record<string, unknown> | undefined) ?? {}))
        .filter((name) => isLunoraPackage(name));

/**
 * The framework build the output is made with: every Lunora package the project depends on, directly or through another
 * one (the CLI or a bundler plugin, `@lunora/config`, codegen, the platform matrix), by its manifest and the time its
 * `dist/` was built. A published version is already in the lockfile; this is what makes a local rebuild of a linked
 * workspace package count too. A clean build recreates `dist/`, so the folder's time moves with every build.
 */
const toolchainDigest = (projectRoot: string): string => {
    let codegenDirectory = dirname(fileURLToPath(import.meta.url));

    while (!existsSync(join(codegenDirectory, "package.json")) && dirname(codegenDirectory) !== codegenDirectory) {
        codegenDirectory = dirname(codegenDirectory);
    }

    const seen = new Set<string>();
    const hash = createHash("sha256");
    const visit = (directory: string): void => {
        if (seen.has(directory)) {
            return;
        }

        seen.add(directory);

        let manifest: Record<string, unknown>;

        try {
            manifest = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as Record<string, unknown>;
        } catch {
            return;
        }

        const dist = join(directory, "dist");

        hash.update(directory)
            .update("\0")
            .update(JSON.stringify(manifest))
            .update(existsSync(dist) ? `:${String(statSync(dist).mtimeMs)}\0` : ":none\0");

        for (const name of lunoraDependencies(manifest)) {
            const installed = installedPackage(name, directory);

            if (installed !== undefined) {
                visit(installed);
            }
        }
    };

    visit(realpathSync(codegenDirectory));

    try {
        const manifest = JSON.parse(readFileSync(join(projectRoot, "package.json"), "utf8")) as Record<string, unknown>;

        for (const name of lunoraDependencies(manifest)) {
            const installed = installedPackage(name, resolve(projectRoot));

            if (installed !== undefined) {
                visit(installed);
            }
        }
    } catch {
        // No readable manifest: the project's own packages cannot be named, and codegen's are already in.
    }

    return hash.digest("hex");
};

/** Sorts object keys at every level, so equal options serialise equally. */
const stable = (value: unknown): unknown => {
    if (Array.isArray(value)) {
        return value.map((item) => stable(item));
    }

    if (value !== null && typeof value === "object") {
        return Object.fromEntries(
            Object.keys(value)
                .toSorted(byCodePoint)
                .map((key) => [key, stable((value as Record<string, unknown>)[key])]),
        );
    }

    return value;
};

/** What every input is read against: the toolchain, the installed dependencies and the options codegen was given. */
const codegenInputKey = (projectRoot: string, options: Readonly<Record<string, unknown>>): string =>
    sha256(JSON.stringify([RECORD_FORMAT, toolchainDigest(projectRoot), lockfileDigest(projectRoot), stable(options)]));

const recordPath = (projectRoot: string): string => join(projectRoot, RECORD_FILE);

const readRecord = (projectRoot: string): CodegenInputRecord | undefined => {
    try {
        const parsed = JSON.parse(readFileSync(recordPath(projectRoot), "utf8")) as Partial<CodegenInputRecord>;

        return parsed.format === RECORD_FORMAT &&
            Array.isArray(parsed.entries) &&
            typeof parsed.key === "string" &&
            typeof parsed.output === "string" &&
            typeof parsed.findings === "object"
            ? (parsed as CodegenInputRecord)
            : undefined;
    } catch {
        return undefined;
    }
};

/** Drop the record, so the next start runs codegen: after a failed run, or one whose inputs could not be vouched for. */
const clearCodegenInputRecord = (projectRoot: string): void => {
    rmSync(recordPath(projectRoot), { force: true });
};

/**
 * The record of the run that wrote the current `_generated/`, when nothing it read has changed since: its key, every
 * recorded input and the output itself. `undefined` means run codegen.
 */
const unchangedCodegenInputs = (projectRoot: string, lunoraDirectory: string, options: Readonly<Record<string, unknown>>): CodegenInputRecord | undefined => {
    const record = readRecord(projectRoot);

    if (record?.key !== codegenInputKey(projectRoot, options) || record.output !== outputDigest(projectRoot, lunoraDirectory)) {
        return undefined;
    }

    const root = resolve(projectRoot);

    return record.entries.every(([entry, digest]) => {
        const { listed, path } = unmarked(entry);

        return digestOf(isAbsolute(path) ? path : join(root, path), root, listed) === digest;
    })
        ? record
        : undefined;
};

/**
 * Write the record for a run that just succeeded, over `paths`: every input of this session's runs, not only this one's,
 * because a later run reuses the parsed program and reads only what changed. Nothing is written, and any older record
 * goes, when a file of the type-checked program was not seen being read: the record could not vouch for it.
 * @returns Whether a record was written.
 */
const writeCodegenInputRecord = (
    projectRoot: string,
    lunoraDirectory: string,
    options: Readonly<Record<string, unknown>>,
    paths: ReadonlySet<string>,
    run: { findings: CodegenFindings; project: Project },
): boolean => {
    const root = resolve(projectRoot);
    const generated = join(root, lunoraDirectory, "_generated");
    const programFiles = run.project.getProgram().compilerObject.getSourceFiles();

    if (programFiles.some((file) => !resolve(file.fileName).includes(IN_MEMORY_LIB) && !paths.has(resolve(file.fileName)))) {
        clearCodegenInputRecord(projectRoot);

        return false;
    }

    const own = recordPath(root);
    // One entry per path; a folder that was both probed and listed is recorded as listed.
    const listedByPath = new Map<string, boolean>();

    for (const entry of paths) {
        const { listed, path } = unmarked(entry);
        const real = resolve(path);

        listedByPath.set(real, listed || listedByPath.get(real) === true);
    }

    const entries: InputEntry[] = [...listedByPath]
        .filter(([path]) => path !== own && !isInside(path, generated))
        .toSorted(([left], [right]) => byCodePoint(left, right))
        .map(([path, listed]) => [`${isInside(path, root) ? relative(root, path) : path}${listed ? LISTED : ""}`, digestOf(path, root, listed)]);
    const record: CodegenInputRecord = {
        entries,
        // Only what a reused start reads back: a full result also carries the generated source.
        findings: { advisories: run.findings.advisories, cronTriggers: run.findings.cronTriggers, platformDiagnostics: run.findings.platformDiagnostics },
        format: RECORD_FORMAT,
        key: codegenInputKey(root, options),
        output: outputDigest(root, lunoraDirectory),
    };
    const target = recordPath(root);
    const staging = `${target}.${String(process.pid)}.tmp`;

    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(staging, `${JSON.stringify(record)}\n`);
    renameSync(staging, target);

    return true;
};

export type { CodegenFindings, CodegenInputRecord };
export { clearCodegenInputRecord, recordCodegenReads, unchangedCodegenInputs, writeCodegenInputRecord };
