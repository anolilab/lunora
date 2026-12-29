/**
 * `lunora backup create | list | restore | pitr` — managed snapshot backups on
 * top of the export/import admin endpoints, plus native point-in-time recovery.
 *
 * `create` exports every table to a timestamped NDJSON snapshot and records it
 * in a manifest; `list` prints the manifest; `restore <id|file>` imports a
 * chosen snapshot back through the import endpoint. Schedule `create` (CI cron,
 * or a cron-triggered action) for automated backups — this is the off-platform
 * / portable / >30-day tier.
 *
 * `retention` and `prune` are the platform's own retention: what a prune would
 * remove, and the removal itself. `prune` is the only verb here that deletes a
 * backup — the scheduled backup reports what is past the window and leaves it.
 *
 * Where a snapshot lands is a destination, not a format: with no `--bucket` it
 * is a local directory, with one it is an R2 bucket reached through the admin
 * storage routes (`./destination`, `./r2-destination`). The NDJSON and the
 * manifest are identical either way.
 *
 * `pitr` is the complementary in-place tier: it drives the platform's own
 * Durable-Object change log to restore a shard to any moment in the last 30
 * days (`getPitrBookmark` / `pitrRestore` via the admin-gated PITR endpoint),
 * no R2 read and no snapshot replay.
 */
import { join } from "node:path";

import { isInteractive, promptYesNo } from "@lunora/config/cli";
import type { BackupManifestEntry, BackupRetentionPreview, PrunedBackups } from "@lunora/runtime";
import { backupObjectKeyOfManifest } from "@lunora/runtime";

import { displaySafe } from "../../../../../shared/display-safe";
import { resolveAdminCredential, targetsRemoteWorker } from "../../util/admin-token";
import { adminFetch, resolveAdminBaseUrl } from "../../util/admin-url";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import type { Refusal } from "../../util/exit-code";
import { EXIT_CODE, exitCodeForStatus, isRefusal } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { CommandResult, OutputFormat } from "../../util/output-format";
import readJson from "../../util/read-json";
import { resolveProductionTarget } from "../../util/resolve-target";
import { runExportCommand } from "../data-transfer/export";
import { runImportCommand } from "../data-transfer/import";
import type { ImportMode, ImportPlan } from "../data-transfer/import-plan";
import { IMPORT_MODES, parseImportMode } from "../data-transfer/import-plan";
import type { StreamingFetchLike } from "../data-transfer/shared";
import type { FetchLike } from "../run/handler";
import { readAndLogBody } from "../run/handler";
import type { BackupDestination } from "./destination";
import { createDirectoryDestination, digestFile } from "./destination";
import type { BackupOptions } from "./index";
import { createR2Destination } from "./r2-destination";

/** Default directory (relative to cwd) backups and their manifest live in. */
const DEFAULT_BACKUP_DIR = ".lunora-backups";

/** Read-only worker endpoint reporting what the platform's retention would delete next (see `@lunora/runtime`). */
const RETENTION_ENDPOINT_PATH = "/_lunora/admin/backup/retention";

/** The only endpoint that deletes a backup (see `@lunora/runtime`). */
const PRUNE_ENDPOINT_PATH = "/_lunora/admin/backup/prune";

/** Worker endpoint that forwards a per-shard native-PITR admin op (see `@lunora/runtime`). */
const PITR_ENDPOINT_PATH = "/_lunora/admin/pitr";
const GET_PITR_BOOKMARK_OP = "__lunora_admin__:getPitrBookmark";
const PITR_RESTORE_OP = "__lunora_admin__:pitrRestore";

type BackupSubcommand = "create" | "list" | "pitr" | "prune" | "restore" | "retention";

interface BackupCommandOptions {
    /** Injectable fetch for the JSON admin endpoints — `pitr`, `retention`, `prune` (not the streaming export fetch). */
    adminFetch?: FetchLike;
    /** `pitr`: restore to the bookmark nearest this time (ISO or epoch-ms), within 30 days. */
    at?: string;

    /** `pitr restore`: an explicit bookmark to restore to (e.g. an undo bookmark). Wins over `--at`. */
    bookmark?: string;

    /**
     * Store snapshots in an R2 bucket instead of a directory. The value is the
     * bucket name the worker knows (`GET /_lunora/admin/storage/buckets` lists
     * them); pass `default` for a single-bucket deployment.
     */
    bucket?: string;
    /** Injectable confirmer for `prune` (tests, non-TTY callers). Returns `true` on confirmation. */
    confirm?: (prompt: string) => Promise<boolean>;
    cwd?: string;
    /** Backup directory (relative to cwd). Defaults to `.lunora-backups`. */
    dir?: string;
    /** `restore`: print the plan against the target's rows and write nothing. */
    dryRun?: boolean;
    fetchImpl?: StreamingFetchLike;
    /** Output format: `pretty` (default) or `json`. */
    format?: OutputFormat;
    /** `url` was read from `.lunora/project.json`, not given as `--url`: a remote one then needs `--yes`. */
    linked?: boolean;
    logger: Logger;
    /** `restore`: how the rows the target already holds are treated. Defaults to `require-empty`, so a restore never lands on live rows unasked. */
    mode?: ImportMode;
    /** Injectable clock for deterministic backup ids in tests. */
    now?: () => Date;
    /** Key prefix bucket-backed backups live under. Defaults to `backups/`. */
    prefix?: string;
    prod?: boolean;
    /** `pitr restore`: also restart the shard now (`ctx.abort()`) so recovery applies immediately. */
    restart?: boolean;
    /** `pitr`: perform a restore (`pitrRestore`) instead of just reading the current/for-a-time bookmark. */
    restore?: boolean;
    /** `pitr`: target shard key; omit for the default (root) shard. */
    shard?: string;
    subcommand: BackupSubcommand;
    /** Comma-separated table allowlist for `create`; omit to back up everything. */
    tables?: string;
    /** `restore` target: a backup id (from the manifest) or a direct NDJSON path. */
    target?: string;
    token?: string;
    url?: string;
    /** `restore`: check the snapshot's SHA-256 against the manifest before importing a byte of it. */
    verify?: boolean;
    /** Confirm a destructive step without prompting: `pitr restore --prod`, or `prune`. */
    yes?: boolean;
}

/**
 * The `--format json` payload — one shape per verb, discriminated by
 * `subcommand`. The six verbs answer six different questions, so a merged
 * document would say which one it is holding only by which fields happened to
 * be null.
 */
interface BackupCommandData {
    deleted?: string[];
    entries?: ReadonlyArray<BackupManifestEntry>;
    entry?: BackupManifestEntry;
    /** `restore` — what the import would do or did, per table (the plan a `--dry-run` exists to show). */
    plan?: ImportPlan["tables"];
    preview?: BackupRetentionPreview;
    restored?: number;
    /** `pitr` — the endpoint's own answer (a bookmark, or a restore receipt). */
    result?: unknown;
    subcommand: BackupSubcommand;
}

interface BackupCommandResult extends CommandResult<BackupCommandData> {
    /** Set on `pitr` — the endpoint's own answer (a bookmark, or a restore receipt). */
    body?: unknown;
    /** Set on `prune` — the sidecar keys the worker reported it deleted. */
    deleted?: string[];
    /** Set on `list` — the destination's manifest. */
    entries?: ReadonlyArray<BackupManifestEntry>;
    /** Set on `create` — the written backup's manifest entry. */
    entry?: BackupManifestEntry;
    /** Set on `restore` — the import leg's per-table plan, when it made one. */
    plan?: ImportPlan["tables"];
    /** Set on `retention` — what the worker reported it would delete next. */
    preview?: BackupRetentionPreview;
    /** Set on `restore` — how many rows the import leg wrote back. */
    restored?: number;
}

/** Refuse `--prod` with no Worker url. create and restore reach a Worker even for a local directory, and every verb does for a bucket. */
const refuseMissingWorker = (options: BackupCommandOptions): BackupCommandResult | undefined => {
    if (options.prod !== true || options.url !== undefined) {
        return undefined;
    }

    const error = "--prod needs --url or a project linked to production with `lunora link` (refusing to target the implicit localhost worker)";

    options.logger.error(error);

    return { code: EXIT_CODE.USAGE, error };
};

/**
 * Export every selected table and land the snapshot at `destination`. The
 * export itself is destination-blind — it always streams NDJSON to a local
 * path — so the only thing that varies is where `stage` puts that path and
 * what `commit` then does with it. The manifest entry is recorded LAST, after
 * the bytes are known to have landed, so the index never points at a snapshot
 * that is not there.
 */
const runBackupCreate = async (options: BackupCommandOptions, destination: BackupDestination): Promise<BackupCommandResult> => {
    const refused = refuseMissingWorker(options);

    if (refused !== undefined) {
        return refused;
    }

    const id = (options.now ?? (() => new Date()))().toISOString();
    const staged = await destination.stage(id);

    // However this ends, staging goes with it. A remote destination stages into
    // a temp directory, and every failure between here and `commit` — a 500
    // mid-export, an unreadable file, a refused upload — used to leave a copy of
    // production rows in it.
    try {
        const result = await runExportCommand({
            cwd: options.cwd,
            fetchImpl: options.fetchImpl,
            logger: options.logger,
            linked: options.linked,
            out: staged.path,
            prod: options.prod,
            tables: options.tables,
            token: options.token,
            url: options.url,
            yes: options.yes,
        });

        if (result.code !== 0) {
            return { code: result.code, ...(result.error === undefined ? {} : { error: result.error }) };
        }

        const file = destination.locate(id);
        // Digest the snapshot once, here: the destination declares it on the way
        // up (the admin upload route refuses a body that does not match) and the
        // manifest records it for `restore --verify` on the way back down.
        // `digest.bytes` is the file's own length — the export's byte counter
        // counts what came off the wire, which is the same thing only as long as
        // the response ends in a newline.
        const digest = await digestFile(staged.path);

        await destination.commit(file, staged.path, digest);

        const entry: BackupManifestEntry = {
            bytes: digest.bytes,
            createdAt: id,
            file,
            id,
            rows: result.rows,
            sha256: digest.sha256,
            tables: options.tables,
        };

        await destination.record(entry);

        options.logger.success(`backup created: ${file} (${result.rows.toString()} rows, ${digest.bytes.toString()} bytes)`);

        return { code: 0, entry };
    } finally {
        // Cleanup failing cannot make a backup that landed report failure —
        // `logger.success` has already printed, and a script reading the exit
        // code would retry a snapshot that is sitting in the bucket.
        await staged.release().catch((error: unknown) => {
            options.logger.warn(`backup: could not clean up staging (${error instanceof Error ? error.message : String(error)})`);
        });
    }
};

/**
 * `--verify`: re-digest the snapshot and compare it with the checksum recorded
 * when it was written, BEFORE a single row is imported. A snapshot with no
 * recorded checksum fails closed rather than passing silently — "unverifiable"
 * and "verified" must never read the same on a restore.
 */
const verifySnapshot = async (path: string, entry: BackupManifestEntry | undefined, logger: Logger): Promise<BackupCommandResult | undefined> => {
    if (entry?.sha256 === undefined) {
        logger.error(
            entry === undefined
                ? "--verify needs a recorded checksum, and a snapshot restored by path/key has no manifest entry — restore it by its backup id instead"
                : `--verify: backup ${displaySafe(entry.id)} carries no recorded checksum — it was taken by a release before checksums existed`,
        );

        return { code: EXIT_CODE.USAGE };
    }

    const digest = await digestFile(path);

    if (digest.sha256 !== entry.sha256) {
        logger.error(
            `--verify: ${displaySafe(entry.file)} does not match its recorded checksum (expected ${displaySafe(entry.sha256)}, got ${digest.sha256}) — nothing was imported`,
        );

        return { code: 1 };
    }

    logger.success(`verified ${displaySafe(entry.file)} against its recorded sha256`);

    return undefined;
};

const runBackupList = async (options: BackupCommandOptions, destination: BackupDestination): Promise<BackupCommandResult> => {
    const manifest = await destination.list();

    if (manifest.length === 0) {
        options.logger.info(`no backups found in ${destination.label}`);

        return { code: 0, entries: [] };
    }

    for (const entry of manifest) {
        options.logger.info(`${displaySafe(entry.id)}  ${displaySafe(entry.rows)} rows  ${displaySafe(entry.bytes)} bytes  ${displaySafe(entry.file)}`);
    }

    return { code: 0, entries: manifest };
};

const refuseRestoreWithoutTarget = (logger: BackupCommandOptions["logger"]): BackupCommandResult => {
    logger.error("restore requires a backup id or file path. Usage: lunora backup restore <id|file>");

    return { code: EXIT_CODE.USAGE };
};

/**
 * An R2 bucket is reached through the Worker, so even a listing needs one; the hint goes in the result too.
 * With --dir as well, the destination conflict is the error to report, and a restore with no backup named
 * gets that answer first, as it does with --dir.
 */
const refuseUnreachableBucket = (options: BackupCommandOptions): BackupCommandResult | undefined => {
    if (options.bucket === undefined || options.dir !== undefined) {
        return undefined;
    }

    if (options.subcommand === "restore" && (options.target ?? "") === "") {
        return refuseRestoreWithoutTarget(options.logger);
    }

    return refuseMissingWorker(options);
};

const runBackupRestore = async (options: BackupCommandOptions, destination: BackupDestination): Promise<BackupCommandResult> => {
    const { target } = options;

    if (target === undefined || target.length === 0) {
        return refuseRestoreWithoutTarget(options.logger);
    }

    // Resolve the target: a manifest id maps to its recorded file; otherwise
    // treat it as a direct path (absolute, or relative to cwd) / object key.
    const manifest = await destination.list();
    const matched = manifest.find((entry) => entry.id === target);
    const snapshot = await destination.materialize(matched, target);

    if (snapshot === undefined) {
        options.logger.error(`backup not found: ${target}`);

        return { code: EXIT_CODE.NOT_FOUND };
    }

    try {
        if (options.verify === true) {
            const failure = await verifySnapshot(snapshot.path, matched, options.logger);

            if (failure !== undefined) {
                return failure;
            }
        }

        // After the snapshot checks, so a missing id or file gets its own answer first.
        const refused = refuseMissingWorker(options);

        if (refused !== undefined) {
            return refused;
        }

        const result = await runImportCommand({
            cwd: options.cwd,
            fetchImpl: options.fetchImpl,
            file: snapshot.path,
            // Without it the import's json guard never fires, and a prompt would draw on the stdout the summary owns.
            format: options.format,
            linked: options.linked,
            logger: options.logger,
            dryRun: options.dryRun,
            mode: options.mode ?? "require-empty",
            prod: options.prod,
            token: options.token,
            url: options.url,
            yes: options.yes,
        });

        // Plain snapshot import — the off-platform / portable restore. For in-place
        // time-travel to an arbitrary moment in the last 30 days, use native PITR
        // (`lunora backup pitr` / the studio) rather than replaying a snapshot.
        return {
            code: result.code,
            entry: matched,
            ...(result.error === undefined ? {} : { error: result.error }),
            ...(result.body?.plan === undefined ? {} : { plan: result.body.plan }),
            restored: result.inserted + (result.replaced ?? 0),
        };
    } finally {
        await snapshot.release().catch((error: unknown) => {
            options.logger.warn(`backup: could not clean up the downloaded snapshot (${error instanceof Error ? error.message : String(error)})`);
        });
    }
};

/**
 * `lunora backup pitr` — native Durable-Object point-in-time recovery (the
 * in-place ≤30-day tier). With no flags it reads the shard's current bookmark;
 * `--at <time>` previews the bookmark nearest that moment. `--restore` arms a
 * restore (to `--bookmark`, or the one nearest `--at`) and returns an undo
 * bookmark; `--restart` applies it immediately. Hits the admin-gated
 * `/_lunora/admin/pitr` endpoint, which forwards the op to one shard.
 */
interface PitrRequest {
    fetchImpl: FetchLike;
    requestUrl: string;
    token: string;
}

/** Validate the guards and resolve the token / URL / fetch for a `pitr` call. Logs and returns a `Refusal` on any failure. */
const resolvePitrRequest = async (options: BackupCommandOptions): Promise<PitrRequest | Refusal> => {
    if (options.prod && options.url === undefined) {
        options.logger.error("--prod needs --url or a project linked to production with `lunora link` (refusing to target the implicit localhost worker)");

        return { refused: EXIT_CODE.USAGE };
    }

    if (options.restore === true && options.at === undefined && options.bookmark === undefined) {
        options.logger.error("pitr --restore requires --at <time> or --bookmark <bookmark>");

        return { refused: EXIT_CODE.USAGE };
    }

    const baseUrl = resolveAdminBaseUrl(options.url, options.logger, options.cwd, { linked: options.linked, prod: options.prod, yes: options.yes });

    if (baseUrl === undefined) {
        // `resolveAdminBaseUrl` logged an invalid `--url`, or its refusal to put a
        // bearer on the wire in cleartext — both are the target you named.
        return { refused: EXIT_CODE.USAGE };
    }

    // Gated on the RESOLVED destination, not on `--prod`: a `--restore` at a
    // deployed `--url` is an in-place restore of live data whether or not the
    // operator remembered to also declare the flag.
    if (options.restore === true && targetsRemoteWorker({ prod: options.prod, url: baseUrl }) && options.yes !== true) {
        options.logger.error(`pitr --restore restores data in place at ${baseUrl}, which is not local. Re-run with --yes to confirm.`);

        return { refused: EXIT_CODE.USAGE };
    }

    // Through the shared resolver, like this file's other two admin paths, and
    // after `baseUrl` because the `.dev.vars` fallback is loopback-gated. `pitr`
    // was the one leg still reading `--token`/the environment only.
    const { token } = await resolveAdminCredential({ cwd: options.cwd ?? process.cwd(), token: options.token, url: baseUrl });

    if (!token) {
        options.logger.error(
            "admin token required — pass --token, set LUNORA_ADMIN_TOKEN, or add it to .dev.vars (local targets only); behind Cloudflare Access, `lunora access login <url> --client-id <id>`",
        );

        return { refused: EXIT_CODE.AUTH };
    }

    const fetchImpl: FetchLike = options.adminFetch ?? adminFetch;

    return { fetchImpl, requestUrl: `${baseUrl}${PITR_ENDPOINT_PATH}`, token };
};

/** Build the RPC args payload for a `pitr` call from the flags. */
const buildPitrArgs = (options: BackupCommandOptions, isRestore: boolean): Record<string, unknown> => {
    const args: Record<string, unknown> = {};

    if (options.at !== undefined) {
        args.time = options.at;
    }

    if (isRestore && options.bookmark !== undefined) {
        args.bookmark = options.bookmark;
    }

    if (isRestore && options.restart === true) {
        args.restart = true;
    }

    return args;
};

const runBackupPitr = async (options: BackupCommandOptions): Promise<BackupCommandResult> => {
    const request = await resolvePitrRequest(options);

    if (isRefusal(request)) {
        // The resolver logged the reason; its code says which kind it was.
        return { code: request.refused };
    }

    const isRestore = options.restore === true;
    const functionPath = isRestore ? PITR_RESTORE_OP : GET_PITR_BOOKMARK_OP;
    const args = buildPitrArgs(options, isRestore);
    const action = isRestore ? "restore" : "bookmark";

    options.logger.info(`POST ${request.requestUrl} -> pitr ${action}${options.shard === undefined ? "" : ` (shard "${options.shard}")`}`);

    const response = await request.fetchImpl(request.requestUrl, {
        body: JSON.stringify({ args, functionPath, shardKey: options.shard }),
        headers: { authorization: `Bearer ${request.token}`, "content-type": "application/json" },
        method: "POST",
    });

    const body = await readAndLogBody(response, options.logger);

    return { body, code: response.ok ? 0 : exitCodeForStatus(response.status) };
};

/**
 * Pick the destination once, for every verb. `--bucket` selects R2 (reached
 * through the worker's admin storage routes, so the bucket binding is the auth
 * and no credentials are involved); anything else is a local directory.
 *
 * The two are never mixed in one invocation: a merged listing would leave an
 * operator unable to say which copy of a snapshot they are about to restore.
 * A `Refusal` means the target could not be resolved and the reason is logged.
 */
const resolveDestination = async (options: BackupCommandOptions, cwd: string): Promise<BackupDestination | Refusal> => {
    if (options.bucket === undefined) {
        // `--prefix` selects a key prefix INSIDE an R2 bucket; a local directory
        // has no such thing. Refused rather than ignored, exactly as `retention`
        // and `prune` refuse a destination flag that does not apply to them:
        // `backup list --prefix archive/` silently listed the local directory and
        // reported "no backups found" for an archive that was there all along.
        if (options.prefix !== undefined) {
            options.logger.error("--prefix applies only to an R2 destination — pass --bucket alongside it, or use --dir to point at a local directory.");

            return { refused: EXIT_CODE.USAGE };
        }

        return createDirectoryDestination(join(cwd, options.dir ?? DEFAULT_BACKUP_DIR));
    }

    if (options.dir !== undefined) {
        options.logger.error("--dir applies only to a local destination and does not apply alongside --bucket — drop one.");

        return { refused: EXIT_CODE.USAGE };
    }

    const baseUrl = resolveAdminBaseUrl(options.url, options.logger, options.cwd, { linked: options.linked, prod: options.prod, yes: options.yes });

    if (baseUrl === undefined) {
        // `resolveAdminBaseUrl` logged an invalid `--url`, or its refusal to put a
        // bearer on the wire in cleartext — both are the target you named.
        return { refused: EXIT_CODE.USAGE };
    }

    const { token } = await resolveAdminCredential({ cwd, token: options.token, url: baseUrl });

    if (!token) {
        options.logger.error(
            "admin token required — pass --token, set LUNORA_ADMIN_TOKEN, or add it to .dev.vars (local targets only); behind Cloudflare Access, `lunora access login <url> --client-id <id>`",
        );

        return { refused: EXIT_CODE.AUTH };
    }

    const fetchImpl = options.fetchImpl ?? adminFetch;

    return createR2Destination({
        // `default` is how the worker names its unnamed bucket; the storage
        // routes want the parameter absent for it.
        context: { baseUrl, bucket: options.bucket === "default" ? undefined : options.bucket, fetchImpl, token },
        logger: options.logger,
        prefix: options.prefix,
    });
};

/**
 * Resolve the admin bearer + base URL for the two worker-answered backup verbs
 * (`retention`, `prune`). Logs and returns a `Refusal` on any failure.
 */
const resolveBackupAdminRequest = async (options: BackupCommandOptions): Promise<{ baseUrl: string; fetchImpl: FetchLike; token: string } | Refusal> => {
    // `--bucket` / `--prefix` / `--dir` choose a destination for the snapshot
    // verbs; these two ask the worker about its own configured store, so a
    // destination flag would be silently ignored. On the command with no undo,
    // that is worth refusing over: `prune --bucket archive-2024` reads as
    // "prune that bucket" and would prune whatever the worker is wired to.
    const ignored = [
        options.bucket === undefined ? undefined : "--bucket",
        options.prefix === undefined ? undefined : "--prefix",
        options.dir === undefined ? undefined : "--dir",
    ].filter((flag) => flag !== undefined);

    if (ignored.length > 0) {
        options.logger.error(
            `${ignored.join(" / ")} ${ignored.length === 1 ? "does" : "do"} not apply here — retention and prune act on the store the worker itself is configured with (\`backupStore\`), not a destination you name.`,
        );

        return { refused: EXIT_CODE.USAGE };
    }

    if (options.prod === true && options.url === undefined) {
        options.logger.error("--prod needs --url or a project linked to production with `lunora link` (refusing to target the implicit localhost worker)");

        return { refused: EXIT_CODE.USAGE };
    }

    const baseUrl = resolveAdminBaseUrl(options.url, options.logger, options.cwd, { linked: options.linked, prod: options.prod, yes: options.yes });

    if (baseUrl === undefined) {
        // `resolveAdminBaseUrl` logged an invalid `--url`, or its refusal to put a
        // bearer on the wire in cleartext — both are the target you named.
        return { refused: EXIT_CODE.USAGE };
    }

    // The same resolution `backup list --bucket` uses, so one command does not
    // have two token stories: against a local dev worker `list` reads
    // `.dev.vars` and these would have failed without a flag.
    const { token } = await resolveAdminCredential({ cwd: options.cwd ?? process.cwd(), token: options.token, url: baseUrl });

    if (!token) {
        options.logger.error(
            "admin token required — pass --token, set LUNORA_ADMIN_TOKEN, or add it to .dev.vars (local targets only); behind Cloudflare Access, `lunora access login <url> --client-id <id>`",
        );

        return { refused: EXIT_CODE.AUTH };
    }

    const fetchImpl: FetchLike = options.adminFetch ?? adminFetch;

    return { baseUrl, fetchImpl, token };
};

/** Print a retention selection the way the cron reports it and the prune records it. */
const reportSelection = (options: BackupCommandOptions, preview: BackupRetentionPreview): void => {
    options.logger.info(
        `backup retention would keep the newest ${displaySafe(preview.keep)} of ${displaySafe(preview.eligible)} under ${displaySafe(preview.prefix)} and delete ${preview.wouldDelete.length.toString()}`,
    );

    for (const key of preview.wouldDelete) {
        options.logger.info(`  ${displaySafe(backupObjectKeyOfManifest(key))}`);
    }
};

/**
 * `lunora backup retention` — what the platform's own retention would delete on
 * its next run, and nothing else.
 *
 * A read. Retention itself stays on the cron; there is no `--apply` here and no
 * code path in this command deletes an object. The worker answers because it is
 * the only party that knows its own `backupCron` and `backupRetain`, and
 * because eligibility turns on a marker the CLI cannot see from a listing.
 */
const runBackupRetention = async (options: BackupCommandOptions): Promise<BackupCommandResult> => {
    const request = await resolveBackupAdminRequest(options);

    if (isRefusal(request)) {
        // The resolver logged the reason; its code says which kind it was.
        return { code: request.refused };
    }

    const response = await request.fetchImpl(`${request.baseUrl}${RETENTION_ENDPOINT_PATH}`, {
        headers: { authorization: `Bearer ${request.token}` },
        method: "GET",
    });

    if (!response.ok) {
        await readAndLogBody(response, options.logger);

        return { code: exitCodeForStatus(response.status) };
    }

    const preview = await readJson<BackupRetentionPreview>(response, "the worker's retention answer");

    if (preview.cron === undefined) {
        options.logger.info("no scheduled backup is configured (`backupCron`), so retention would delete nothing");

        return { code: 0, preview };
    }

    if (preview.keep <= 0) {
        options.logger.info(
            `retention is off for cron "${displaySafe(preview.cron)}" (\`backupRetain\` unset) — every snapshot under ${displaySafe(preview.prefix)} is kept`,
        );

        return { code: 0, preview };
    }

    // Phrased like the line the cron writes and the prune records, so a
    // prediction, a confirmation and an aftermath read as one story.
    reportSelection(options, preview);

    if (preview.eligible === 0) {
        // The likeliest surprise on a real bucket: snapshots exist, but none
        // carry this cron's marker, so retention owns none of them.
        options.logger.info(`no snapshot under ${displaySafe(preview.prefix)} was written by this cron, so retention has nothing of its own to remove`);
    }

    return { code: 0, preview };
};

/**
 * Say what a prune actually did — which is not always what it predicted, and
 * every way it can differ matters to whoever is reading.
 */
const reportPruneResult = (options: BackupCommandOptions, result: PrunedBackups): void => {
    options.logger.success(`deleted ${result.deleted.length.toString()} backup(s)`);

    for (const key of result.deleted) {
        options.logger.info(`  ${displaySafe(backupObjectKeyOfManifest(key))}`);
    }

    if (result.failed.length > 0) {
        options.logger.warn(
            `${result.failed.length.toString()} could not be removed — the snapshot may be gone with its manifest left behind; run again to retry`,
        );
    }

    if (result.ignored > 0) {
        options.logger.info(`${displaySafe(result.ignored)} were already gone by the time the delete ran`);
    }

    if (result.remaining > 0) {
        options.logger.info(`${displaySafe(result.remaining)} more are past the window — run \`lunora backup prune\` again`);
    }
};

/**
 * `lunora backup prune` — delete every snapshot past the retention window.
 *
 * The only command that deletes a backup. Nothing else does: the scheduled
 * backup reports what is past the window and leaves it, so the destructive step
 * is one an operator takes deliberately.
 *
 * It prints what will go before asking, and asks by default. Without a TTY it
 * refuses rather than proceeding — a prune that deletes silently because it
 * happened to run in a pipeline is the failure this whole workstream exists to
 * prevent — so a script says `--yes` and means it.
 */
const runBackupPrune = async (options: BackupCommandOptions): Promise<BackupCommandResult> => {
    const request = await resolveBackupAdminRequest(options);

    if (isRefusal(request)) {
        // The resolver logged the reason; its code says which kind it was.
        return { code: request.refused };
    }

    // Show it first, from the same endpoint `lunora backup retention` reads, so
    // the prediction an operator confirms is the one they were shown.
    const previewResponse = await request.fetchImpl(`${request.baseUrl}${RETENTION_ENDPOINT_PATH}`, {
        headers: { authorization: `Bearer ${request.token}` },
        method: "GET",
    });

    if (!previewResponse.ok) {
        await readAndLogBody(previewResponse, options.logger);

        return { code: exitCodeForStatus(previewResponse.status) };
    }

    const preview = await readJson<BackupRetentionPreview>(previewResponse, "the worker's retention answer");

    if (preview.keep <= 0 || preview.cron === undefined) {
        options.logger.error(
            "backup prune needs a retention window: set `backupRetain` (and `backupCron`) on the worker. Without one there is nothing past the window to remove.",
        );

        return { code: EXIT_CODE.USAGE, preview };
    }

    if (preview.wouldDelete.length === 0) {
        options.logger.info(
            `nothing to prune — ${displaySafe(preview.eligible)} snapshot(s) under ${displaySafe(preview.prefix)} and retention keeps the newest ${displaySafe(preview.keep)}`,
        );

        return { code: 0, preview };
    }

    reportSelection(options, preview);

    if (options.yes !== true) {
        const confirmer = options.confirm ?? (isInteractive() ? promptYesNo : undefined);

        if (confirmer === undefined) {
            options.logger.error("refusing to delete backups without confirmation — re-run with --yes (there is no undo for an object-store delete)");

            return { code: EXIT_CODE.USAGE, preview };
        }

        const confirmed = await confirmer(`delete ${preview.wouldDelete.length.toString()} backup(s)? This cannot be undone. [y/N] `);

        if (!confirmed) {
            options.logger.info("nothing was deleted");

            return { code: 0, preview };
        }
    }

    // Send back exactly what was shown and agreed to. The worker deletes the
    // intersection of that with what is still eligible, so a snapshot that
    // became eligible while the prompt was open — a cron fire is enough — is
    // not swept up in a confirmation that never covered it.
    const response = await request.fetchImpl(`${request.baseUrl}${PRUNE_ENDPOINT_PATH}`, {
        body: JSON.stringify({ confirm: preview.wouldDelete }),
        headers: { authorization: `Bearer ${request.token}`, "content-type": "application/json" },
        method: "POST",
    });

    if (!response.ok) {
        await readAndLogBody(response, options.logger);

        return { code: exitCodeForStatus(response.status), preview };
    }

    // Report what actually went, which is not always what was predicted.
    const result = await readJson<PrunedBackups>(response, "the worker's prune answer");

    reportPruneResult(options, result);

    return { code: result.failed.length > 0 ? 1 : 0, deleted: result.deleted, preview };
};

/** Route one validated `backup` invocation to its subcommand. */
const dispatchBackupSubcommand = async (options: BackupCommandOptions, cwd: string): Promise<BackupCommandResult> => {
    try {
        // `pitr` is the in-place tier and reads no snapshot at all, and
        // `retention` asks the worker about its own config — neither reads a
        // destination, so both are answered before one exists.
        if (options.subcommand === "pitr") {
            return await runBackupPitr(options);
        }

        if (options.subcommand === "retention") {
            return await runBackupRetention(options);
        }

        if (options.subcommand === "prune") {
            return await runBackupPrune(options);
        }

        const unreachable = refuseUnreachableBucket(options);

        if (unreachable !== undefined) {
            return unreachable;
        }

        const destination = await resolveDestination(options, cwd);

        if (isRefusal(destination)) {
            // The resolver logged the reason; its code says which kind it was.
            return { code: destination.refused };
        }

        if (options.subcommand === "create") {
            return await runBackupCreate(options, destination);
        }

        if (options.subcommand === "list") {
            return await runBackupList(options, destination);
        }

        return await runBackupRestore(options, destination);
    } catch (error: unknown) {
        // Surface a corrupt-manifest (or other) failure as a clean non-zero exit
        // instead of an unhandled rejection — and never clobber an unreadable index.
        options.logger.error(error instanceof Error ? error.message : String(error));

        return { code: 1 };
    }
};

const runBackupCommand = async (options: BackupCommandOptions): Promise<BackupCommandResult> => {
    const cwd = options.cwd ?? process.cwd();
    // Routed once: the export/import legs `create` and `restore` drive are handed
    // this same logger, so in json mode every human line lands on stderr and
    // stdout carries only the result document.
    const result = await dispatchBackupSubcommand(options, cwd);

    // One shape per verb, discriminated by `subcommand`: the six verbs answer six
    // different questions and a merged document would say which one it is only by
    // which fields happened to be null. No `ok` — the envelope's `code` is the
    // verdict.
    return {
        ...result,
        data: {
            subcommand: options.subcommand,
            ...(result.entries === undefined ? {} : { entries: result.entries }),
            ...(result.entry === undefined ? {} : { entry: result.entry }),
            ...(result.plan === undefined ? {} : { plan: result.plan }),
            ...(result.restored === undefined ? {} : { restored: result.restored }),
            ...(result.preview === undefined ? {} : { preview: result.preview }),
            ...(result.deleted === undefined ? {} : { deleted: result.deleted }),
            ...(result.body === undefined ? {} : { result: result.body }),
        },
    };
};

/** Narrow a raw argument to a known {@link BackupSubcommand}. */
const isBackupSubcommand = (value: unknown): value is BackupSubcommand =>
    value === "create" || value === "list" || value === "pitr" || value === "prune" || value === "restore" || value === "retention";

/** `lunora backup <subcommand>` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<BackupOptions> = defineHandler<BackupOptions, BackupCommandData>(async ({ argument, cwd, format, logger, options }) => {
    const sub = argument[0];

    if (!isBackupSubcommand(sub)) {
        const message = `backup: unknown subcommand "${sub ?? ""}" — expected create | list | restore | retention | prune | pitr`;

        logger.error(message);

        return { code: EXIT_CODE.USAGE, error: message };
    }

    const mode = parseImportMode(options.mode, "require-empty");

    if (mode === undefined) {
        const message = `--mode ${String(options.mode)} is not a known mode. Expected one of: ${IMPORT_MODES.join(", ")}.`;

        logger.error(message);

        return { code: EXIT_CODE.USAGE, error: message };
    }

    const result = await runBackupCommand({
        at: options.at,
        bookmark: options.bookmark,
        bucket: options.bucket,
        cwd,
        dir: options.dir,
        format,
        logger,
        prefix: options.prefix,
        dryRun: options.dryRun === true,
        mode,
        prod: options.prod === true,
        restart: options.restart === true,
        restore: options.restore === true,
        shard: options.shard,
        subcommand: sub,
        tables: options.tables,
        target: argument[1],
        token: options.token,
        ...resolveProductionTarget({ cwd, prod: options.prod === true, url: options.url }),
        verify: options.verify === true,
        yes: options.yes === true,
    });

    return { code: result.code, data: result.data, error: result.error };
});

export { execute };
export type { BackupCommandData, BackupCommandOptions, BackupCommandResult, BackupSubcommand };
export { runBackupCommand };
