import { randomBytes } from "node:crypto";
import { existsSync, linkSync, lstatSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import { LunoraError } from "@lunora/errors";

import { atomicWrite, temporaryPathFor } from "./atomic-write";
import { DEV_VARS_EXAMPLE_FILE, DEV_VARS_FILE, DEV_VARS_NEWLINE, parseDevVariableEntries, parseDevVariableLine } from "./dev-variables-format";
import { gitSecretFileStatus } from "./git-check-ignore";
import { activeWranglerEnvironment, devVariablesFileName, resolveLocalWorkerEnv } from "./local-worker-env";
import type { SecretEntry } from "./package-secrets-registry";
import {
    CORE_SECRETS,
    MINTABLE_SECRET_KEYS,
    mintableSecretKeysFor,
    secretsForPackages,
    SHARD_RELAY_HOST_PLACEHOLDER,
    SHARD_RELAY_SECRET_KEY,
} from "./package-secrets-registry";

/** Core (always-scaffolded) secrets followed by the package-specific ones for the detected capabilities. */
const requiredSecrets = (packageNames: ReadonlyArray<string>): SecretEntry[] => [...CORE_SECRETS, ...secretsForPackages(packageNames)];

/**
 * Scaffolding `.dev.vars` from `.dev.vars.example`.
 *
 * `@cloudflare/vite-plugin` (and `wrangler dev`) load `.dev.vars` automatically,
 * but the file is gitignored — so a fresh clone has none, and the worker throws
 * the moment it reads a required secret (e.g. `AUTH_SECRET is required`). Rather
 * than make every contributor hand-copy the example and run `openssl` by hand,
 * `lunora dev` and the Vite plugin offer to generate it: we read the committed
 * `.dev.vars.example`, fill in the secret-looking placeholders with real random
 * values, and keep everything else (comments, non-secret URLs) verbatim.
 *
 * The planner is pure: it turns the two file contents into the text to write.
 * The orchestrator (`ensureDevVariables`) wraps it with file I/O + a prompt.
 * The `.dev.vars` line grammar itself lives in {@link ./dev-variables-format}.
 */

/** Bytes of entropy per generated secret — 32 bytes → 64 hex chars (matches `openssl rand -hex 32`). */
const SECRET_BYTES = 32;

/**
 * Markers that flag a value as a fill-me-in placeholder rather than a usable
 * default. We only replace these — a secret-like key the example already pins to
 * a real value (rare, but e.g. a shared dev token) is left untouched. The list
 * leans toward catching the common placeholder conventions: missing one means a
 * `*_SECRET` ships verbatim (a worthless secret the user might even push to
 * prod), which is worse than the bounded, locally-recoverable cost of a false hit.
 *
 * Matching is **whole-token**, not raw substring (see {@link isPlaceholderValue}):
 * a marker matches only when it stands alone — bounded by the string edges or a
 * non-alphanumeric neighbour — so `todoist.com` / `examples-of-x` are NOT hits.
 * Markers ending in `-`/`_` (e.g. `your-`, `your_`) are **prefix** markers: their
 * trailing `-`/`_` is itself the boundary, so they match `your-key`, `your_token`, …
 * When adding a marker, keep this in mind: a plain word matches only as a whole
 * token, a `-`/`_`-terminated one matches as a prefix.
 */
const PLACEHOLDER_MARKERS = [
    "replace",
    "openssl",
    "changeme",
    "change-me",
    "change_me",
    "change-this",
    "change_this",
    "your-",
    "your_",
    "example",
    "placeholder",
    "todo",
    "fill-me",
    "fill_me",
    "fill-in",
    "fill_in",
    "xxx",
];

/** RegExp metacharacters escaped before a marker is spliced into a dynamic pattern. */
const REGEXP_SPECIAL_CHARS = /[.*+?^${}()|[\]\\]/gu;

/** A marker that ends in an alphanumeric char needs an explicit trailing word boundary. */
const MARKER_ENDS_ALPHANUMERIC = /[a-z0-9]$/u;

/**
 * Whether an (already-unquoted) value looks like a fill-me-in placeholder —
 * empty, angle-bracketed, or containing a known marker — rather than a real
 * value. Used both when scaffolding (which values to regenerate) and by
 * `lunora env doctor` (which set values are still unfilled).
 */
const isPlaceholderValue = (value: string): boolean => {
    const normalised = value.trim().toLowerCase();

    if (normalised === "") {
        return true;
    }

    if (normalised.startsWith("<") && normalised.endsWith(">")) {
        return true;
    }

    return PLACEHOLDER_MARKERS.some((marker) => {
        const escaped = marker.replaceAll(REGEXP_SPECIAL_CHARS, String.raw`\$&`);
        // A marker must stand alone: bounded on the left by a string edge or a
        // non-alphanumeric char. On the right we require the same boundary *unless*
        // the marker already ends in a non-alphanumeric char (a `-`/`_` prefix
        // marker like `your-`), whose own terminator is the boundary. This stops
        // `todoist` / `examples-of-x` matching while keeping `todo`, `change-me`,
        // and the `your-`/`your_` prefixes working.
        const needsTrailingBoundary = MARKER_ENDS_ALPHANUMERIC.test(marker);
        const pattern = needsTrailingBoundary ? `(^|[^a-z0-9])${escaped}([^a-z0-9]|$)` : `(^|[^a-z0-9])${escaped}`;

        return new RegExp(pattern, "u").test(normalised);
    });
};

/** Default secret generator — 64 hex chars, like `openssl rand -hex 32`. */
const defaultRandomHex = (bytes: number): string => randomBytes(bytes).toString("hex");

/**
 * The keys minted when the caller names no secret sources: every registry key, and the relay key on its host placeholder. A caller that
 * names its sources narrows the set with {@link mintableSecretKeysFor}, so a project that only constructs the client is not minted a key.
 */
const DEFAULT_MINTABLE_KEYS: ReadonlySet<string> = new Set([...MINTABLE_SECRET_KEYS, SHARD_RELAY_SECRET_KEY]);

/**
 * True for a secret key the registry says Lunora can mint locally (a random
 * 32-byte hex, like `openssl rand -hex 32`) — `AUTH_SECRET`,
 * `LUNORA_ADMIN_TOKEN`, `STORAGE_SIGNING_SECRET`, …
 *
 * Registry membership, NOT the key's name shape, is the rule. A secret-looking
 * key nothing in the registry declares (`OPENAI_API_KEY`,
 * `GITHUB_CLIENT_SECRET`, a project's own `*_TOKEN`) is provider-issued as far
 * as Lunora knows, so minting for it would write a value the provider rejects at
 * runtime — over the developer's own half-filled `.dev.vars` — and hide the gap
 * from `lunora env doctor`, whose job is to report it as unfilled.
 */
const isMintableSecretKey = (key: string, value: string, mintable: ReadonlySet<string> = DEFAULT_MINTABLE_KEYS): boolean =>
    key === SHARD_RELAY_SECRET_KEY ? mintable.has(key) && (value.trim() === "" || value === SHARD_RELAY_HOST_PLACEHOLDER) : mintable.has(key);

/**
 * The fresh secret to substitute for an example `key=value` entry, or `undefined`
 * when the example value should be used as-is (non-secret key, a provider-issued
 * key we cannot mint locally, or a value the example already pins to something
 * real). The single rule both the full-file generate and the missing-key augment
 * share.
 *
 * Only {@link isMintableSecretKey mintable} secret keys are regenerated:
 * provider-issued placeholders (e.g. `RESEND_API_KEY`, `STRIPE_SECRET_KEY`) and
 * every key outside the registry (`OPENAI_API_KEY`, a project's own
 * `*_CLIENT_SECRET`) are left verbatim so they stay detectable as unfilled by
 * `lunora env doctor` — minting a random value for one would be actively wrong
 * (the provider would reject it) and would hide the misconfiguration.
 */
const generatedSecretFor = (key: string, value: string, randomHex: (bytes: number) => string, mintable: ReadonlySet<string>): string | undefined =>
    isMintableSecretKey(key, value, mintable) && isPlaceholderValue(value) ? randomHex(SECRET_BYTES) : undefined;

/** Mint a fresh strong secret value — 64 hex chars (32 bytes), like `openssl rand -hex 32`. */
const generateSecretValue = (randomHex: (bytes: number) => string = defaultRandomHex): string => randomHex(SECRET_BYTES);

/**
 * The content's lines with every mintable placeholder secret replaced by a
 * fresh generated value (recorded into `filledKeys`); comments and every other
 * line are preserved verbatim. Shared by the full-file scaffold and the
 * in-place fill.
 */
const fillSecretLines = (
    content: string,
    randomHex: (bytes: number) => string,
    filledKeys: string[],
    mintable: ReadonlySet<string> = DEFAULT_MINTABLE_KEYS,
): string[] =>
    content.split(DEV_VARS_NEWLINE).map((line) => {
        const parsed = parseDevVariableLine(line);
        const secret = parsed ? generatedSecretFor(parsed.key, parsed.value, randomHex, mintable) : undefined;

        if (!parsed || secret === undefined) {
            return line;
        }

        filledKeys.push(parsed.key);

        return `${parsed.key}="${secret}"`;
    });

/**
 * The outcome of planning a scaffold — a discriminated union so the orchestrator
 * never has to re-derive whether `content` is present.
 *
 * `exists`: `.dev.vars` is already there; nothing to do.
 * `no-example`: nothing to scaffold from (stay silent — the project may not use secrets).
 * `generate`: write `content`, a copy of the example with secret-looking placeholders replaced by fresh random hex (`generatedKeys` lists which).
 */
type ScaffoldPlan = { content: string; generatedKeys: string[]; status: "generate" } | { status: "exists" } | { status: "no-example" };

/** Decide whether (and what) to scaffold. Pure — given the current state of the two files. */
const planDevVariablesScaffold = (input: {
    devVarsExists: boolean;
    exampleContent: string | undefined;
    /** Injectable for deterministic tests; defaults to `crypto.randomBytes`. */
    randomHex?: (bytes: number) => string;
}): ScaffoldPlan => {
    if (input.devVarsExists) {
        return { status: "exists" };
    }

    if (input.exampleContent === undefined) {
        return { status: "no-example" };
    }

    const generatedKeys: string[] = [];
    const lines = fillSecretLines(input.exampleContent, input.randomHex ?? defaultRandomHex, generatedKeys);

    return { content: lines.join("\n"), generatedKeys, status: "generate" };
};

interface AugmentPlan {
    /** The `.dev.vars` lines to append, in example order. */
    additions: string[];
    /** The subset of `missingKeys` whose values were freshly generated. */
    generatedKeys: string[];
    /** Keys present in the example but absent from the current `.dev.vars`. */
    missingKeys: string[];
}

/**
 * Render `value` for interpolation into a double-quoted `.dev.vars` entry.
 *
 * `parseDevVariableLine` runs dotenv's own parser, which EXPANDS `\n` and `\r`
 * inside a double-quoted example value. Re-emitting that expansion verbatim
 * would put a physical line break inside the entry, and every rewrite here is
 * line-oriented (`env set` / `env unset` replace whole lines), so the tail would
 * be left behind as an orphaned fragment. Re-escaping puts the value back in the
 * form dotenv expands to exactly what it read.
 *
 * A literal `"` or `\` has no such form — dotenv does not unescape `\"`, so
 * there is no way to spell one inside a double-quoted value. Rather than emit a
 * line whose quote closes early and silently truncates the value, those render
 * empty for the developer to fill in, which is what an example placeholder is
 * for anyway.
 */
const renderExampleValue = (value: string): string => {
    if (value.includes('"') || value.includes("\\")) {
        return "";
    }

    return value.replaceAll("\r", String.raw`\r`).replaceAll("\n", String.raw`\n`);
};

/**
 * Plan how to top up an existing `.dev.vars` from the example: every example key
 * not already present becomes an appended line (secret placeholders filled with
 * fresh random hex, other values copied). Pure — no I/O. Empty `missingKeys`
 * means the file is already complete.
 */
const planDevVariablesAugment = (input: {
    exampleContent: string;
    existingContent: string;
    /** Injectable for deterministic tests; defaults to `crypto.randomBytes`. */
    randomHex?: (bytes: number) => string;
}): AugmentPlan => {
    const randomHex = input.randomHex ?? defaultRandomHex;
    const present = new Set(parseDevVariableEntries(input.existingContent).map((entry) => entry.key));

    const additions: string[] = [];
    const generatedKeys: string[] = [];
    const missingKeys: string[] = [];

    for (const line of input.exampleContent.split(DEV_VARS_NEWLINE)) {
        const parsed = parseDevVariableLine(line);

        if (!parsed || present.has(parsed.key)) {
            continue;
        }

        const secret = generatedSecretFor(parsed.key, parsed.value, randomHex, DEFAULT_MINTABLE_KEYS);

        missingKeys.push(parsed.key);

        if (secret === undefined) {
            additions.push(`${parsed.key}="${renderExampleValue(parsed.value)}"`);
        } else {
            generatedKeys.push(parsed.key);
            additions.push(`${parsed.key}="${secret}"`);
        }
    }

    return { additions, generatedKeys, missingKeys };
};

interface EnsureDevVariablesDeps {
    /**
     * Ask the user to confirm generating the file. Return `true` to generate.
     * Consumers pass a TTY-aware prompt; in non-interactive contexts they should
     * resolve `false` (we then report `"declined"` and the caller can hint).
     */
    confirm: (message: string) => Promise<boolean>;
    /** The directory holding `.dev.vars` and its example: wrangler reads them beside the config the worker runs. */
    cwd: string;
    /** Emit a human-facing line (success / hint). */
    info: (message: string) => void;
    /** What the file names in messages are relative to, when `cwd` is not the project root; defaults to `cwd`. */
    projectRoot?: string;
    /** Injectable for tests; defaults to `crypto.randomBytes` hex. */
    randomHex?: (bytes: number) => string;
    /** Emit a warning; defaults to {@link EnsureDevVariablesDeps.info}. */
    warn?: (message: string) => void;
    /** Generate without prompting (e.g. a `--yes` flag). */
    yes?: boolean;
}

// Distinct from `ScaffoldPlan["status"]` on purpose: the plan is pre-prompt,
// the result is post-prompt. `generated` = wrote a fresh file, `augmented` =
// topped up an existing one, `declined` = user said no.
// `skipped-exists` = another process created `.dev.vars` between our existence
// check and the atomic rename (a create-race), so we left its file untouched.
// `unreadable` = `.dev.vars` or its example exists but is not a readable file.
// `refused` = the file may not take a secret (a link, not ignored or tracked by git, or no file CLOUDFLARE_ENV can
// name); the reason was reported, and `fillDevSecrets` would be refused the same way.
type EnsureDevVariablesStatus = "augmented" | "declined" | "exists" | "generated" | "no-example" | "refused" | "skipped-exists" | "unreadable";

interface EnsureDevVariablesResult {
    /** Keys appended to an existing file, when `status` is `"augmented"`. */
    addedKeys: string[];
    /** Keys whose values were freshly generated, when `status` is `"generated"`/`"augmented"`. */
    generatedKeys: string[];
    status: EnsureDevVariablesStatus;
}

/** `" (generated A, B)"` for a log line, or `""` when nothing was generated. */
const generatedSuffix = (keys: string[]): string => (keys.length > 0 ? ` (generated ${keys.join(", ")})` : "");

/**
 * Exclusive create without hard links, for filesystems that refuse `link`
 * (`EPERM` / `ENOTSUP`). A `wx` open fails with `EEXIST` when a peer already
 * created `path`, so the create stays exclusive.
 */
const createDirectlyExclusively = (path: string, content: string): boolean => {
    try {
        writeFileSync(path, content, { encoding: "utf8", flag: "wx", mode: 0o600 });

        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") {
            return false;
        }

        throw error;
    }
};

/**
 * Create `path` with `content` only if nothing is there. Returns `false` when
 * a peer already created it. The content goes to a sibling temp file, which is
 * then hard-linked to `path`: `link` fails with `EEXIST` when `path` exists, so
 * the create is exclusive on the final path. A `rename` here would silently
 * replace a peer's (possibly secret-bearing) file that landed after the
 * caller's existence check. The temp file is removed on every path, and the
 * hard link shares the temp file's inode, so `mode: 0o600` carries over.
 * Where the filesystem has no hard links (`EPERM` / `ENOTSUP`), it falls back
 * to {@link createDirectlyExclusively}.
 */
const createExclusively = (path: string, content: string): boolean => {
    const temporaryPath = temporaryPathFor(path);

    try {
        writeFileSync(temporaryPath, content, { encoding: "utf8", flag: "wx", mode: 0o600 });

        try {
            linkSync(temporaryPath, path);

            return true;
        } catch (error) {
            const { code } = error as NodeJS.ErrnoException;

            if (code === "EEXIST") {
                return false;
            }

            if (code === "EPERM" || code === "ENOTSUP") {
                return createDirectlyExclusively(path, content);
            }

            throw error;
        }
    } finally {
        rmSync(temporaryPath, { force: true });
    }
};

/**
 * Atomically (over)write a `.dev.vars`-shaped file, owner-only. For a file
 * holding secrets a torn write would destroy every other local value alongside
 * the new one, and the new value itself has no other recoverable copy if it
 * was never disclosed anywhere else (Cloudflare secrets are write-only).
 * Exported so a caller writing to a `.dev.vars`-shaped path outside this
 * module (`lunora deploy`'s minted-secret disclosure) reuses this instead of
 * hand-rolling another copy of the pattern.
 */
const writeDevVariablesFileAtomically = (path: string, content: string): void => {
    atomicWrite(path, content, { mode: 0o600 });
};

/** What a look at the dev-vars file found. */
type DevVariablesFileState = { kind: "changed" } | { kind: "gone" } | { kind: "irregular" } | { kind: "linked" } | { content: string; kind: "plain" };

/**
 * Read the dev-vars file only if it is a regular, unlinked file, checking before and after the read that it is still the
 * same one. Every dev-vars writer replaces the file atomically, which turns a link into a regular copy of the linked
 * file's contents; `lunora env push` recognises a named file that is a link to another and refuses to send it, but would
 * not recognise the copy and would upload it. A file that is gone (or goes while it is being looked at) is a file with
 * nothing to top up, never an error.
 */
const inspectDevVariablesFile = (path: string): DevVariablesFileState => {
    try {
        const before = lstatSync(path);

        if (before.isSymbolicLink() || before.nlink > 1) {
            return { kind: "linked" };
        }

        // Only a regular file is ever read. A named pipe with no writer would block the synchronous read for ever, and
        // this runs in a dev-server startup hook; a socket or device is no dev-vars file either.
        if (!before.isFile()) {
            return { kind: "irregular" };
        }

        const content = readFileSync(path, "utf8");
        const after = lstatSync(path);

        if (after.isSymbolicLink() || after.nlink > 1) {
            return { kind: "linked" };
        }

        // Two regular, unlinked files, but not the same one: an editor or another tool replaced the file between the two looks.
        // That is not a link, but the content just read may belong to the file that is gone, so it is not used either.
        if (after.ino !== before.ino || after.dev !== before.dev) {
            return { kind: "changed" };
        }

        return { content, kind: "plain" };
    } catch {
        return { kind: "gone" };
    }
};

/** Retry budget for {@link appendDevVariables}'s compare-and-swap loop. */
const APPEND_MAX_ATTEMPTS = 5;

/** The bits of file identity we compare before trusting our read was still current at rename time. */
interface FileFingerprint {
    mtimeMs: number;
    size: number;
}

/** `undefined` when the path doesn't exist (e.g. it was deleted between attempts). */
const fingerprintOf = (path: string): FileFingerprint | undefined => {
    try {
        const stats = statSync(path);

        return { mtimeMs: stats.mtimeMs, size: stats.size };
    } catch {
        return undefined;
    }
};

const sameFingerprint = (a: FileFingerprint | undefined, b: FileFingerprint | undefined): boolean => {
    if (a === undefined || b === undefined) {
        return false;
    }

    return a.mtimeMs === b.mtimeMs && a.size === b.size;
};

/**
 * Append lines to an existing `.dev.vars`, atomically and owner-only, via a
 * compare-and-swap retry loop.
 *
 * Mirrors {@link atomicWrite} in shape (sibling temp file, `mode:
 * 0o600`, atomic `rename`), but a plain read-modify-write is not enough here:
 * two concurrent `lunora dev` / Vite processes could both read the same old
 * content, each append their own additions, and the second `rename` would
 * silently discard the first writer's lines. To close that window:
 *
 * 1. Each attempt reads the file and fingerprints it (`mtimeMs` + `size`).
 * 2. `buildAdditions(existing)` re-derives the lines to append from that fresh
 * read (the caller re-runs its planner, e.g. {@link planDevVariablesAugment},
 * so a peer's already-landed keys are recognised as present and skipped).
 * 3. The new content is written to an attempt-unique temp file (pid + random
 * suffix, so two processes never collide on the temp path itself).
 * 4. The target is re-fingerprinted immediately before the rename. If it
 * changed since step 1, a peer won the race — discard the temp file and
 * retry from a fresh read/merge instead of clobbering their append.
 *
 * Returns the additions actually written (from the attempt that won), or `[]`
 * if a fresh read showed nothing left to add (a peer already added everything
 * this call wanted). Throws after {@link APPEND_MAX_ATTEMPTS} losing attempts;
 * the error names only the path, never file content or additions.
 */
const appendDevVariables = (path: string, buildAdditions: (existing: string) => string[]): string[] => {
    for (let attempt = 0; attempt < APPEND_MAX_ATTEMPTS; attempt += 1) {
        const beforeFingerprint = fingerprintOf(path);
        const existing = readFileSync(path, "utf8");
        const additions = buildAdditions(existing);

        if (additions.length === 0) {
            return [];
        }

        const separator = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
        const content = `${existing}${separator}${additions.join("\n")}\n`;

        const temporaryPath = `${path}.tmp-${String(process.pid)}-${randomBytes(6).toString("hex")}`;

        try {
            writeFileSync(temporaryPath, content, { encoding: "utf8", mode: 0o600 });

            // Re-check the target's identity right before the swap: if it moved
            // since our read, another writer won the race — discard our temp file
            // and retry from a fresh read/merge instead of clobbering their append.
            const beforeRenameFingerprint = fingerprintOf(path);

            if (!sameFingerprint(beforeFingerprint, beforeRenameFingerprint)) {
                rmSync(temporaryPath, { force: true });

                continue;
            }

            renameSync(temporaryPath, path);

            return additions;
        } catch (error) {
            rmSync(temporaryPath, { force: true });

            throw error;
        }
    }

    throw new LunoraError("INTERNAL", `Failed to append to ${path} after ${String(APPEND_MAX_ATTEMPTS)} attempts — a concurrent writer kept winning the race.`);
};

/** Read failures meaning the path exists but is not a file this process can read. */
const UNREADABLE_FILE_CODES: ReadonlySet<string> = new Set(["EACCES", "EISDIR", "EPERM"]);

type DevFileRead = { code: string; kind: "unreadable" } | { content: string; kind: "read" } | { kind: "missing" };

/**
 * A dev env file's content, or why there is none. A directory or a file this
 * process may not read is the user's to fix, and wrangler reports it when it
 * loads `.dev.vars`, so dev startup reports it rather than throwing. Any other
 * failure still throws.
 */
const readDevFile = (path: string): DevFileRead => {
    try {
        return { content: readFileSync(path, "utf8"), kind: "read" };
    } catch (error: unknown) {
        const { code } = error as NodeJS.ErrnoException;

        if (code === "ENOENT") {
            return { kind: "missing" };
        }

        if (code !== undefined && UNREADABLE_FILE_CODES.has(code)) {
            return { code, kind: "unreadable" };
        }

        throw error;
    }
};

/**
 * `file` in `cwd` as a message names it: relative to the project root, so a `.dev.vars` beside a wrangler config in a
 * subdirectory is not mistaken for one in the root.
 */
const shownFile = (deps: { cwd: string; projectRoot?: string }, file: string): string =>
    deps.projectRoot === undefined ? file : relative(deps.projectRoot, join(deps.cwd, file)) || file;

/**
 * Why no secret may be written to the dev-vars file at `path` (named `shown`), or `undefined` when one may. The file
 * sits beside the wrangler config the worker runs, so git is asked about that exact path: a root-anchored `/.dev.vars`
 * rule does not cover one in a subdirectory, and a tracked file is never written. Outside a repository nothing can stage
 * it. A link is left alone, since the atomic rewrite would replace it with a copy of the file it points to.
 */
const secretWriteRefusal = (path: string, shown: string): string | undefined => {
    if (inspectDevVariablesFile(path).kind === "linked") {
        return `${shown} is a link to another file, so no secret was written there: writing it would replace the link with a copy. Add the keys to the file it links to.`;
    }

    switch (gitSecretFileStatus(path)) {
        case "not-ignored": {
            return `${shown} is not ignored by git, so no secret was written there. Add it to .gitignore first.`;
        }
        case "timed-out": {
            return `git did not say in time whether ${shown} is ignored, so no secret was written there. It is tried again the next time the dev server starts.`;
        }
        case "tracked": {
            return `${shown} is tracked by git, so no secret was written there. Run \`git rm --cached ${shown}\` first.`;
        }
        default: {
            return undefined;
        }
    }
};

/**
 * What the worker reads its bindings from while `cwd` holds no dev-vars file (the `.env` files, the shell), as
 * wrangler falls back; a new `.dev.vars` would hide every one of them.
 */
const fallbackSources = (cwd: string, environment: string | undefined): string[] => {
    try {
        return resolveLocalWorkerEnv({ config: undefined, configPath: undefined, environment, projectRoot: cwd }).sources;
    } catch {
        // A malformed wrangler flag makes wrangler refuse to start, and it says why; there is nothing here to keep.
        return [];
    }
};

/** The `ensureDevVariables` branch for a missing file: offer to generate the whole thing from the example. */
const generateDevVariables = async (
    deps: EnsureDevVariablesDeps,
    names: { devVariables: string; example: string },
    devVariablesPath: string,
    exampleContent: string,
): Promise<EnsureDevVariablesResult> => {
    const plan = planDevVariablesScaffold({ devVarsExists: false, exampleContent, randomHex: deps.randomHex });

    if (plan.status !== "generate") {
        return { addedKeys: [], generatedKeys: [], status: "no-example" };
    }

    const refusal = secretWriteRefusal(devVariablesPath, names.devVariables);

    if (refusal !== undefined) {
        (deps.warn ?? deps.info)(refusal);

        return { addedKeys: [], generatedKeys: [], status: "refused" };
    }

    const proceed = deps.yes === true || (await deps.confirm(`No ${names.devVariables} found. Generate it from ${names.example} (secrets auto-filled)?`));

    if (!proceed) {
        deps.info(`Skipped — copy ${names.example} to ${names.devVariables} and fill it in when you're ready.`);

        return { addedKeys: [], generatedKeys: [], status: "declined" };
    }

    // Create exclusively: a peer can create the file after the existence check
    // above, and `createExclusively` refuses to replace it.
    if (!createExclusively(devVariablesPath, plan.content)) {
        return { addedKeys: [], generatedKeys: [], status: "skipped-exists" };
    }

    deps.info(`Created ${names.devVariables}${generatedSuffix(plan.generatedKeys)}.`);

    return { addedKeys: [], generatedKeys: plan.generatedKeys, status: "generated" };
};

/**
 * Reconcile the project's `.dev.vars` with its `.dev.vars.example`:
 *
 * - file missing → offer to generate it (secret placeholders auto-filled);
 * - file present but missing keys the example lists → offer to append them;
 * - file present and complete → nothing to do;
 * - either one not a readable file (a directory, no permission) → one warning,
 * status `"unreadable"`, nothing written;
 * - a file that may not take a secret (a link, one git tracks or does not ignore) → one warning, status
 * `"refused"`, nothing written.
 *
 * The file is the one wrangler reads: `.dev.vars.<env>` when `CLOUDFLARE_ENV` selects one that exists.
 *
 * Prompts via `confirm` (skipped when `yes`); never overwrites existing values.
 * Returns what happened so the caller can tailor any follow-up. Shared by
 * `lunora dev` and the `@lunora/vite` dev server. All side effects funnel
 * through `confirm`/`info`/`randomHex`.
 */
const ensureDevVariables = async (deps: EnsureDevVariablesDeps): Promise<EnsureDevVariablesResult> => {
    const environment = activeWranglerEnvironment();
    // The file wrangler reads: `.dev.vars.<env>` when the active environment has one, else `.dev.vars`.
    const devVariablesFile = devVariablesFileName(deps.cwd, environment);

    if (devVariablesFile === undefined) {
        (deps.warn ?? deps.info)(
            `skipped the ${DEV_VARS_FILE} scaffold: CLOUDFLARE_ENV "${String(environment)}" cannot name a dev-vars file (use letters, digits, "_" and "-", and not "example").`,
        );

        return { addedKeys: [], generatedKeys: [], status: "refused" };
    }

    const devVariablesPath = join(deps.cwd, devVariablesFile);
    const devVariables = readDevFile(devVariablesPath);
    const example = readDevFile(join(deps.cwd, DEV_VARS_EXAMPLE_FILE));
    const devVariablesName = shownFile(deps, devVariablesFile);
    const exampleName = shownFile(deps, DEV_VARS_EXAMPLE_FILE);

    // `.dev.vars` is checked even without an example, so that `fillDevSecrets`,
    // which skips an unreadable one silently, never leaves it unreported.
    for (const [file, read] of [
        [devVariablesName, devVariables],
        [exampleName, example],
    ] as const) {
        if (read.kind === "unreadable") {
            (deps.warn ?? deps.info)(`skipped the ${devVariablesName} scaffold: ${file} is not a readable file (${read.code})`);

            return { addedKeys: [], generatedKeys: [], status: "unreadable" };
        }
    }

    if (example.kind !== "read") {
        return { addedKeys: [], generatedKeys: [], status: "no-example" };
    }

    const exampleContent = example.content;

    // File missing entirely → offer to generate the whole thing.
    if (devVariables.kind !== "read") {
        return generateDevVariables(deps, { devVariables: devVariablesName, example: exampleName }, devVariablesPath, exampleContent);
    }

    // File present → top up any keys the example lists but the file lacks.
    const augment = planDevVariablesAugment({ existingContent: devVariables.content, exampleContent, randomHex: deps.randomHex });

    if (augment.missingKeys.length === 0) {
        return { addedKeys: [], generatedKeys: [], status: "exists" };
    }

    const refusal = secretWriteRefusal(devVariablesPath, devVariablesName);

    if (refusal !== undefined) {
        (deps.warn ?? deps.info)(refusal);

        return { addedKeys: [], generatedKeys: [], status: "refused" };
    }

    const list = augment.missingKeys.join(", ");
    const proceed =
        deps.yes === true ||
        (await deps.confirm(`${devVariablesName} is missing ${String(augment.missingKeys.length)} key(s) from ${exampleName} (${list}). Add them?`));

    if (!proceed) {
        deps.info(`Skipped — add ${list} to ${devVariablesName} when you're ready.`);

        return { addedKeys: [], generatedKeys: [], status: "declined" };
    }

    // Re-plan from whatever `.dev.vars` looks like on each attempt: a concurrent
    // writer may have already landed some (or all) of these keys between our
    // initial read above and the rename, and re-running the (pure) planner
    // against the fresh content naturally treats those keys as already-present
    // and skips them, instead of clobbering the peer's append.
    const written = appendDevVariables(
        devVariablesPath,
        (currentContent) => planDevVariablesAugment({ existingContent: currentContent, exampleContent, randomHex: deps.randomHex }).additions,
    );
    const writtenKeys = written.map((line) => parseDevVariableLine(line)?.key).filter((key): key is string => key !== undefined);

    // A concurrent writer may have landed every missing key between our plan and
    // the CAS append, leaving nothing for us to write. Report that as an
    // unchanged file rather than logging a dangling "added ." line.
    if (writtenKeys.length === 0) {
        return { addedKeys: [], generatedKeys: [], status: "exists" };
    }

    const writtenGeneratedKeys = augment.generatedKeys.filter((key) => writtenKeys.includes(key));

    deps.info(`Updated ${devVariablesName} — added ${writtenKeys.join(", ")}${generatedSuffix(writtenGeneratedKeys)}.`);

    return { addedKeys: writtenKeys, generatedKeys: writtenGeneratedKeys, status: "augmented" };
};

// ─────────────────────────────────────────────────────────────────────────────
// Package-aware .dev.vars.example scaffolding
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The block of text that represents a single {@link SecretEntry} in a
 * `.dev.vars.example` file: a comment block (description + docs URL) followed
 * by the `KEY="…"` assignment holding its placeholder.
 *
 * Written through the dev-variables-format grammar so the format stays
 * consistent with every other reader/writer. The value is always a placeholder
 * — this function never writes a real secret.
 */
const secretEntryBlock = (entry: SecretEntry): string => {
    const lines: string[] = [`# ${entry.description}`, `# Docs: ${entry.docsUrl}`, `${entry.key}="${entry.placeholderValue}"`];

    return lines.join("\n");
};

/**
 * Build the text that should be merged into `.dev.vars.example` for the given
 * set of package names. Only entries whose key is not already present in
 * `existingKeys` are included (additive / idempotent). Returns an empty string
 * when there is nothing to add.
 *
 * The output is grouped by package with a blank-line separator so the file
 * reads cleanly when multiple packages each contribute several keys.
 *
 * **Safety invariant:** this function never writes a real secret — every value
 * in the output is the entry's `placeholderValue`.
 */
const buildPackageSecretsBlock = (packageNames: ReadonlyArray<string>, existingKeys: ReadonlySet<string>): string => {
    const entries = requiredSecrets(packageNames).filter((entry) => !existingKeys.has(entry.key));

    if (entries.length === 0) {
        return "";
    }

    return entries.map((entry) => secretEntryBlock(entry)).join("\n\n");
};

/**
 * Write (or update) `.dev.vars.example` so that it contains the secrets
 * required by `packageNames`. Existing lines are never removed or rewritten;
 * new entries are appended (with a blank-line separator after existing content).
 *
 * Idempotent: re-running with the same `packageNames` does not duplicate keys
 * already in the file. Returns the list of keys that were actually appended.
 *
 * **Safety invariant:** only placeholder values are written — no real secrets.
 */
const ensureDevVariablesExample = (cwd: string, packageNames: ReadonlyArray<string>): string[] => {
    const examplePath = join(cwd, DEV_VARS_EXAMPLE_FILE);
    const existing = existsSync(examplePath) ? readFileSync(examplePath, "utf8") : "";
    const existingKeys = new Set(parseDevVariableEntries(existing).map((entry) => entry.key));

    const block = buildPackageSecretsBlock(packageNames, existingKeys);

    if (block === "") {
        return [];
    }

    const separator = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";

    // `.dev.vars.example` is committed and public — no need for 0o600.
    atomicWrite(examplePath, `${existing}${separator}\n${block}\n`);

    // Return the keys we actually added.
    return requiredSecrets(packageNames)
        .filter((entry) => !existingKeys.has(entry.key))
        .map((entry) => entry.key);
};

interface DevSecretsFillPlan {
    /** {@link CORE_SECRETS} keys appended because they were absent (each generated). */
    addedKeys: string[];
    /** The full new file content to write. */
    content: string;
    /** Existing empty/placeholder secret-keyed entries filled with fresh values. */
    filledKeys: string[];
}

/**
 * Plan the in-place generation of dev secrets for a `.dev.vars`. First, every
 * line whose key is {@link isMintableSecretKey mintable} — registry membership,
 * NOT the key's name shape — and whose value is empty or a placeholder gets a
 * freshly generated value, so a `lunora add`-scaffolded `.dev.vars` (which
 * writes each secret blank) becomes usable on `lunora dev` / `vite dev` without
 * the user running `openssl` by hand. A provider-issued key (`OPENAI_API_KEY`,
 * `STRIPE_SECRET_KEY`) is left verbatim so `lunora env doctor` can still report
 * it as unfilled. Second, any {@link CORE_SECRETS} key absent from
 * the file is appended (generated) — notably `LUNORA_ADMIN_TOKEN`, which the
 * local Studio needs to call the worker's admin gate in dev (without it the
 * Studio shows its login gate).
 *
 * Pure (given `randomHex`): real (non-placeholder) values are never touched, and
 * comments + non-secret entries are preserved verbatim.
 */
const planDevSecretsFill = (input: { existingContent: string; mintable?: ReadonlySet<string>; randomHex?: (bytes: number) => string }): DevSecretsFillPlan => {
    const randomHex = input.randomHex ?? defaultRandomHex;
    const filledKeys: string[] = [];

    // 1. Fill empty/placeholder secret-keyed values in place.
    const lines = fillSecretLines(input.existingContent, randomHex, filledKeys, input.mintable);

    // 2. Append any missing core secret (a present-but-empty one is already
    //    handled by the fill pass — every CORE_SECRETS key is secret-named).
    const present = new Set(parseDevVariableEntries(input.existingContent).map((entry) => entry.key));
    const addedKeys: string[] = [];
    const additions: string[] = [];

    for (const entry of CORE_SECRETS) {
        if (present.has(entry.key)) {
            continue;
        }

        addedKeys.push(entry.key);
        additions.push(`# ${entry.description}`, `${entry.key}="${randomHex(SECRET_BYTES)}"`);
    }

    const body = lines.join("\n");

    if (additions.length === 0) {
        return { addedKeys, content: body, filledKeys };
    }

    const separator = body === "" || body.endsWith("\n") ? "" : "\n";

    return { addedKeys, content: `${body}${separator}${additions.join("\n")}\n`, filledKeys };
};

interface FillDevSecretsResult {
    /** Core secret keys appended (generated) because they were missing. */
    addedKeys: string[];
    /** Existing empty/placeholder secrets filled with generated values. */
    filledKeys: string[];
    /** `created` = no `.dev.vars` existed; `filled` = topped up an existing one; `unchanged` = nothing to do. */
    status: "created" | "filled" | "unchanged";
}

/**
 * Generate any missing/empty dev secrets in the project's `.dev.vars`, in place.
 *
 * Complements {@link ensureDevVariables} (which scaffolds `.dev.vars` from
 * `.dev.vars.example`). A `lunora add`-scaffolded project writes secrets blank
 * straight into `.dev.vars` (no example) and never includes `LUNORA_ADMIN_TOKEN`
 * — so the worker boots with empty secrets and the Studio shows its login gate.
 * This fills those gaps at dev startup, so both `lunora dev` and the
 * `@lunora/vite` dev server give a working project with zero manual `openssl`.
 *
 * Never overwrites a real (non-placeholder) value. Two writers, on purpose: when
 * the file does not exist yet, the create goes through {@link createExclusively}
 * and loses to a peer that creates it first; when it exists, the fill rewrites
 * it through {@link atomicWrite} (temp + rename, owner-only) with the keys it
 * just read and planned against.
 */
const fillDevSecrets = (deps: {
    /** The directory holding `.dev.vars`: wrangler reads it beside the config the worker runs. */
    cwd: string;
    info?: (message: string) => void;
    /** What the file name in messages is relative to, when `cwd` is not the project root; defaults to `cwd`. */
    projectRoot?: string;
    randomHex?: (bytes: number) => string;

    /**
     * The project's secret sources (`secretSourcesFromBindings`). They narrow what is minted to the keys its role needs. Omit them to mint
     * every registry key.
     */
    secretSources?: ReadonlyArray<string>;
    /** Emit a warning; defaults to `info`. */
    warn?: (message: string) => void;
}): FillDevSecretsResult => {
    const environment = activeWranglerEnvironment();
    const file = devVariablesFileName(deps.cwd, environment);

    // Reported once, by `ensureDevVariables`, which every dev host runs first.
    if (file === undefined) {
        return { addedKeys: [], filledKeys: [], status: "unchanged" };
    }

    const devVariablesPath = join(deps.cwd, file);
    const read = readDevFile(devVariablesPath);

    // Reported once, by `ensureDevVariables`, which every dev host runs first.
    if (read.kind === "unreadable") {
        return { addedKeys: [], filledKeys: [], status: "unchanged" };
    }

    const exists = read.kind === "read";
    const existingContent = exists ? read.content : "";

    const mintable = deps.secretSources === undefined ? undefined : mintableSecretKeysFor(deps.secretSources);
    const plan = planDevSecretsFill({ existingContent, mintable, randomHex: deps.randomHex });

    // A worker that only constructs the client takes the host's value, which fill cannot mint. Say so here: the template would otherwise
    // reach a request as a secret and fail every signed call with a 403.
    const relayValue = parseDevVariableEntries(plan.content).find((entry) => entry.key === SHARD_RELAY_SECRET_KEY)?.value;

    if (mintable !== undefined && !mintable.has(SHARD_RELAY_SECRET_KEY) && relayValue !== undefined && isPlaceholderValue(relayValue)) {
        deps.info?.(
            `${SHARD_RELAY_SECRET_KEY} is still a placeholder. This worker only calls an event log hosted elsewhere, so set it to the ${SHARD_RELAY_SECRET_KEY} of the worker that hosts EventLogDO.`,
        );
    }

    if (plan.filledKeys.length === 0 && plan.addedKeys.length === 0) {
        return { addedKeys: [], filledKeys: [], status: "unchanged" };
    }

    const shown = shownFile(deps, file);
    const fallback = exists ? [] : fallbackSources(deps.cwd, environment);

    if (fallback.length > 0) {
        deps.info?.(
            `did not create ${shown}: while there is none the worker reads its bindings from ${fallback.join(", ")}, and a new ${shown} would hide them. Move them into ${shown} to have Lunora generate the dev secrets there.`,
        );

        return { addedKeys: [], filledKeys: [], status: "unchanged" };
    }

    const refusal = secretWriteRefusal(devVariablesPath, shown);

    if (refusal !== undefined) {
        (deps.warn ?? deps.info)?.(refusal);

        return { addedKeys: [], filledKeys: [], status: "unchanged" };
    }

    if (exists) {
        atomicWrite(devVariablesPath, plan.content, { mode: 0o600 });
    } else if (!createExclusively(devVariablesPath, plan.content)) {
        // A peer created `.dev.vars` after the read above. Leave its file alone; it
        // fills its own keys.
        return { addedKeys: [], filledKeys: [], status: "unchanged" };
    }

    const generated = [...plan.filledKeys, ...plan.addedKeys];

    deps.info?.(`Generated ${String(generated.length)} dev secret(s) in ${shown}: ${generated.join(", ")}`);

    return { addedKeys: plan.addedKeys, filledKeys: plan.filledKeys, status: exists ? "filled" : "created" };
};

export type { AugmentPlan, DevSecretsFillPlan, EnsureDevVariablesDeps, EnsureDevVariablesResult, EnsureDevVariablesStatus, FillDevSecretsResult, ScaffoldPlan };
export {
    buildPackageSecretsBlock,
    ensureDevVariables,
    ensureDevVariablesExample as ensureDevVarsExample,
    fillDevSecrets,
    generateSecretValue,
    inspectDevVariablesFile,
    isMintableSecretKey,
    isPlaceholderValue,
    planDevSecretsFill,
    planDevVariablesAugment,
    planDevVariablesScaffold,
    requiredSecrets,
    writeDevVariablesFileAtomically,
};
