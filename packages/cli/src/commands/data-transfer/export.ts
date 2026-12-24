/**
 * `lunora export` — stream the worker's NDJSON dump to stdout or a file.
 *
 * Authentication mirrors `vis migrate`: an admin bearer via `--token` or
 * `LUNORA_ADMIN_TOKEN`. `--prod` (with `--url` or a production link) is the guardrail
 * against accidentally targeting localhost in production scripts.
 */
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rename, unlink } from "node:fs/promises";

import { LunoraError } from "@lunora/errors";

import { displaySafe } from "../../../../../shared/display-safe";
import { exportEndRows } from "../../../../../shared/export-end";
import { resolveAdminCredential } from "../../util/admin-token";
import { adminFetch, resolveAdminBaseUrl } from "../../util/admin-url";
import type { Refusal } from "../../util/exit-code";
import { EXIT_CODE, exitCodeForStatus, isRefusal } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { CommandResult, OutputFormat } from "../../util/output-format";
import type { StreamingFetchLike } from "./shared";
import { EXPORT_ENDPOINT_PATH } from "./shared";

interface ExportCommandOptions {
    cwd?: string;
    fetchImpl?: StreamingFetchLike;

    /**
     * Output format: `pretty` (default) or `json`. `json` reports the run as a
     * single document and therefore requires a file destination — with `--out -`
     * (or none) stdout already carries the NDJSON stream.
     */
    format?: OutputFormat;

    /** `url` was read from `.lunora/project.json`, not given as `--url`: a remote one then needs `--yes`. */
    linked?: boolean;
    logger: Logger;
    /** Logged when `prod` is set with no `url`. The CLI names `--url` and `lunora link`; other callers get the bare refusal. */
    missingUrlHint?: string;
    /** Output file path; `undefined`/`-` streams to stdout. */
    out?: string;
    /** Guardrail: refuse to target localhost when set. */
    prod?: boolean;

    /**
     * Non-table sections to ask for (`kv`, `storage`, `auth`). Omitted, the worker picks its default: every non-auth
     * section for a whole-deployment export, none when `tables` names some. `[]` asks for schema tables only.
     */
    sections?: ReadonlyArray<string>;
    /** Comma-separated table list; omit to export every table. */
    tables?: string;
    /** Admin bearer token (or `LUNORA_ADMIN_TOKEN`). */
    token?: string;
    /** Worker URL (default `http://localhost:8787`). */
    url?: string;
    /** `--yes`: accept a linked `--prod` target off this machine. */
    yes?: boolean;
}

/** The `--format json` payload: what was dumped, from which tables, and where to. */
interface ExportCommandData {
    bytes: number;
    /** The file the dump landed in. */
    out: string;
    rows: number;
    /** The table allowlist, omitted when the export covered every table. */
    tables?: string[];
}

interface ExportCommandResult extends CommandResult<ExportCommandData> {
    bytes: number;
    /** Number of NDJSON lines streamed (0 on error). */
    rows: number;
}

const resolveTables = (raw: string | undefined): string[] | undefined => {
    if (raw === undefined) {
        return undefined;
    }

    const tables = raw
        .split(",")
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0);

    return tables.length > 0 ? tables : undefined;
};

/**
 * Honour backpressure: if the sink can't keep up (slow filesystem, piped
 * stdout consumer), `sink.write` returns false — wait for `drain` before
 * resuming. Otherwise Node buffers writes in the heap and a 10M-row export
 * materialises in memory, defeating the streaming goal.
 *
 * The wait also has to lose to `error`. A sink that fails while we are parked on
 * `drain` — a full disk, `EPIPE` from a closed pipe — emits `error` and never
 * emits `drain`, so waiting on `drain` alone hangs the export forever. Rejecting
 * here is what lets the caller run `discardPartialExport` instead.
 */
const writeWithBackpressure = async (sink: NodeJS.WritableStream, line: string): Promise<void> => {
    if (!sink.write(line)) {
        await new Promise<void>((resolve, reject) => {
            // Seeded before `onDrain` closes over it so the two can unregister
            // each other — whichever event arrives, the other listener goes with
            // it rather than accumulating across every backpressured write.
            let onError = (_error: Error): void => {};

            const onDrain = (): void => {
                sink.removeListener("error", onError);
                resolve();
            };

            onError = (error: Error): void => {
                sink.removeListener("drain", onDrain);
                reject(error);
            };

            sink.once("drain", onDrain);
            sink.once("error", onError);
        });
    }
};

/** A line's JSON, or `undefined` when it is not valid JSON. */
const parseLine = (line: string): unknown => {
    try {
        return JSON.parse(line);
    } catch {
        return undefined;
    }
};

/**
 * Drain the worker's NDJSON response into the sink, counting bytes and rows.
 * Pipes straight through so a 10M-row export never materialises in memory.
 */
const streamNdjsonToSink = async (body: ReadableStream<Uint8Array>, sink: NodeJS.WritableStream): Promise<{ bytes: number; rows: number }> => {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let rows = 0;
    let leftover = "";
    let lastLine = "";
    let done = false;

    try {
        while (!done) {
            // eslint-disable-next-line no-await-in-loop -- stream chunks must be read sequentially
            const read = await reader.read();

            done = read.done;

            if (read.value === undefined) {
                continue;
            }

            bytes += read.value.length;
            leftover += decoder.decode(read.value, { stream: true });

            let newlineIndex = leftover.indexOf("\n");

            while (newlineIndex !== -1) {
                rows += 1;
                lastLine = leftover.slice(0, newlineIndex);
                const line = `${lastLine}\n`;

                // eslint-disable-next-line no-await-in-loop -- backpressure is intentionally sequential
                await writeWithBackpressure(sink, line);
                leftover = leftover.slice(newlineIndex + 1);
                newlineIndex = leftover.indexOf("\n");
            }
        }

        if (leftover.length > 0) {
            rows += 1;
            lastLine = leftover;
            await writeWithBackpressure(sink, `${leftover}\n`);
        }

        // A response cut on a row boundary is still valid NDJSON, so the dump is only complete when its last line is the end
        // marker and the marker's count is the rows before it. The marker stays in the file: `lunora import` checks it again.
        if (rows === 0 || exportEndRows(parseLine(lastLine)) !== rows - 1) {
            throw new LunoraError(
                "INTERNAL",
                "export failed: the response has no end marker with a matching row count, so it may have been cut short; nothing was kept",
            );
        }

        return { bytes, rows: rows - 1 };
    } finally {
        // Release the body lock even on a thrown write/decode error so the
        // response stream isn't left locked.
        reader.releaseLock();
    }
};

/**
 * Close the write stream and remove the staged file after a mid-stream export
 * failure. No-op for the stdout sink (`stagePath === undefined`).
 */
const discardPartialExport = async (sink: NodeJS.WritableStream, stagePath: string | undefined): Promise<void> => {
    if (stagePath === undefined) {
        return;
    }

    const stream = sink as ReturnType<typeof createWriteStream>;

    // `createWriteStream` opens its file asynchronously. Unlinking straight
    // after `destroy()` can run before that open completes: the unlink then
    // misses (ENOENT, ignored) and the open creates the `.partial` afterwards,
    // leaving it on disk. Wait for the stream to close first.
    await new Promise<void>((resolve) => {
        if (stream.closed) {
            resolve();

            return;
        }

        stream.once("close", () => {
            resolve();
        });
        stream.destroy();
    });

    try {
        await unlink(stagePath);
    } catch {
        /* ignore — the staged file may not exist */
    }
};

/**
 * Flush and close the file sink, turning any write failure into a thrown error
 * over a discarded partial file. A failure captured mid-write must not be
 * reported as a clean export.
 */
const closeFileSink = async (sink: NodeJS.WritableStream, stagePath: string, getError: () => Error | undefined): Promise<void> => {
    await new Promise<void>((resolve, reject) => {
        (sink as ReturnType<typeof createWriteStream>).end((error?: Error) => {
            const failure = error ?? getError();

            if (failure === undefined) {
                resolve();
            } else {
                reject(failure);
            }
        });
    });

    const failure = getError();

    if (failure !== undefined) {
        await discardPartialExport(sink, stagePath);

        throw failure;
    }
};

/**
 * Close the staged file and move it onto `--out`.
 *
 * Commit: the bytes are all on disk, so replacing `--out` is atomic. A rejected
 * rename (`--out` is a directory, a cross-device stage, a read-only parent)
 * leaves the COMPLETE plaintext export sitting in the stage file — the
 * disclosure the staging exists to prevent — so discard it before the failure
 * propagates.
 */
const commitStagedExport = async (sink: NodeJS.WritableStream, file: { path: string; stage: string }, getError: () => Error | undefined): Promise<void> => {
    await closeFileSink(sink, file.stage, getError);

    try {
        await rename(file.stage, file.path);
    } catch (error) {
        await discardPartialExport(sink, file.stage);

        throw error;
    }
};

/** The one refusal `resolveExportOutput` and the envelope must agree on, verbatim. */
const EXPORT_JSON_NEEDS_FILE = "export --format json needs a file destination (--out <file>) — with --out - the NDJSON stream already owns stdout.";

/**
 * Resolve where the dump lands, before anything is fetched. Returns the file
 * destination (`destination: undefined` means stdout), or `undefined` — having
 * logged the reason — when the requested combination cannot produce one.
 */
const resolveExportOutput = (options: ExportCommandOptions): { destination: string | undefined } | undefined => {
    const destination = options.out === undefined || options.out === "-" ? undefined : options.out;

    // The dump itself is the payload, and with no file destination it IS stdout.
    // A result document there would be spliced into the NDJSON, so this is
    // refused rather than interleaved.
    if (options.format === "json" && destination === undefined) {
        options.logger.error(EXPORT_JSON_NEEDS_FILE);

        return undefined;
    }

    return { destination };
};

/** The export request body: a key is sent only when set, so the worker applies its own default for the rest. */
const exportRequestBody = (sections: ReadonlyArray<string> | undefined, tables: string[] | undefined): string =>
    JSON.stringify({ ...(sections === undefined ? {} : { sections }), ...(tables ? { tables } : {}) });

/** Where the dump is fetched from, and with what. */
interface ExportRequest {
    fetchImpl: StreamingFetchLike;
    requestUrl: string;
    sections: ReadonlyArray<string> | undefined;
    tables: string[] | undefined;
    token: string;
}

/**
 * Resolve the worker this export reads from and the bearer it reads with —
 * every precondition that has to hold before a byte is fetched. Logs the reason
 * and returns a {@link Refusal} carrying its exit code when one does not: the
 * reasons land in different buckets (a flag combination is usage, a missing
 * bearer is auth). The sibling `import` resolves its request the same way.
 */
const EXPORT_MISSING_URL = "--prod needs a Worker url (refusing to export from the implicit localhost worker)";

const resolveExportRequest = async (options: ExportCommandOptions): Promise<ExportRequest | Refusal> => {
    if (options.prod && options.url === undefined) {
        options.logger.error(options.missingUrlHint ?? EXPORT_MISSING_URL);

        return { refused: EXIT_CODE.USAGE };
    }

    // Resolve the target FIRST: the `.dev.vars` fallback is gated on the request's
    // real destination, and with no `--url` that comes from the dev-server record,
    // not from the (undefined) flag.
    const baseUrl = resolveAdminBaseUrl(options.url, options.logger, options.cwd, { linked: options.linked, prod: options.prod, yes: options.yes });

    if (baseUrl === undefined) {
        // `resolveAdminBaseUrl` logged an invalid `--url`, or its refusal to put a
        // bearer on the wire in cleartext — both are the target you named.
        return { refused: EXIT_CODE.USAGE };
    }

    const { token } = await resolveAdminCredential({ cwd: options.cwd ?? process.cwd(), token: options.token, url: baseUrl });

    if (!token) {
        options.logger.error(
            "admin token required — pass --token, set LUNORA_ADMIN_TOKEN, or add it to .dev.vars (local targets only); behind Cloudflare Access, `lunora access login <url> --client-id <id>`",
        );

        return { refused: EXIT_CODE.AUTH };
    }

    const fetchImpl = options.fetchImpl ?? adminFetch;

    return { fetchImpl, requestUrl: `${baseUrl}${EXPORT_ENDPOINT_PATH}`, sections: options.sections, tables: resolveTables(options.tables), token };
};

/**
 * Stream an export. The worker emits NDJSON; we count newlines as we go and
 * pipe straight to the output sink, so a 10M-row export doesn't materialise
 * the body in memory.
 */
const runExportCommand = async (options: ExportCommandOptions): Promise<ExportCommandResult> => {
    const resolvedOutput = resolveExportOutput(options);

    if (resolvedOutput === undefined) {
        // `--format json` without the `--out <file>` it needs: the invocation
        // asks for two things on one stdout, which is a usage error. The reason
        // travels with it, or a machine consumer sees exit 2 and no cause.
        return { bytes: 0, code: EXIT_CODE.USAGE, error: EXPORT_JSON_NEEDS_FILE, rows: 0 };
    }

    const { destination } = resolvedOutput;
    const request = await resolveExportRequest(options);

    if (isRefusal(request)) {
        // `resolveExportRequest` logged the reason; its code says which kind, and a missing --prod url keeps its hint.
        const error =
            options.prod && options.url === undefined
                ? (options.missingUrlHint ?? EXPORT_MISSING_URL)
                : "export: could not resolve the worker URL and admin token";

        return { bytes: 0, code: request.refused, error, rows: 0 };
    }

    const { fetchImpl, requestUrl, sections, tables, token } = request;

    options.logger.info(`POST ${requestUrl} -> export${tables ? ` (tables: ${tables.join(",")})` : ""}`);

    const response = await fetchImpl(requestUrl, {
        body: exportRequestBody(sections, tables),
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        method: "POST",
    });

    if (!response.ok) {
        const errorText = await response.text();
        const message = `export failed: HTTP ${String(response.status)}: ${displaySafe(errorText)}`;

        options.logger.error(message);

        return { bytes: 0, code: exitCodeForStatus(response.status), error: message, rows: 0 };
    }

    if (!response.body) {
        options.logger.error("export response carried no body");

        return { bytes: 0, code: 1, error: "export response carried no body", rows: 0 };
    }

    // Open the output sink: stdout when `out` is `undefined` / `-`, otherwise
    // a file stream so a 10M-row dump never bloats Node's heap.
    //
    // The file form writes to a sibling `.partial` and renames into place on
    // success — the same stage/commit the backup destinations use. Streaming
    // straight at `--out` truncated whatever was there the moment the request
    // opened, and the mid-stream failure path then unlinked it: refreshing
    // yesterday's dump over itself and losing the connection left neither copy.
    const file = destination === undefined ? undefined : { path: destination, stage: `${destination}.${randomUUID()}.partial` };
    // `mode: 0o600` on the stage: `createWriteStream` defaults to 0o666 before
    // the umask, so under the common `umask 022` the staged file is world-readable
    // for the length of the dump — and a dump is every row of every table. The
    // rename carries the mode onto `--out`, so the committed file is private too.
    const sink = file === undefined ? process.stdout : createWriteStream(file.stage, { encoding: "utf8", mode: 0o600 });

    // A write stream with no `error` listener turns any write failure into an
    // unhandled `error` event, which takes the process down instead of surfacing
    // as a failed export. Hold the first one so the paths below can report it.
    let sinkError: Error | undefined;

    if (file !== undefined) {
        sink.on("error", (error: Error) => {
            sinkError ??= error;
        });
    }

    let bytes: number;
    let rows: number;

    try {
        ({ bytes, rows } = await streamNdjsonToSink(response.body, sink));
    } catch (error) {
        // On a mid-stream failure, close the file descriptor and remove the
        // staged file so we don't leak the fd or leave a truncated dump. `--out`
        // itself was never opened, so any previous dump there survives.
        await discardPartialExport(sink, file?.stage);

        throw error;
    }

    if (file !== undefined) {
        await commitStagedExport(sink, file, () => sinkError);

        options.logger.success(`wrote ${String(rows)} rows to ${file.path} (${String(bytes)} bytes)`);
    }

    // `--format json` is only reachable with a file destination (see
    // `resolveExportOutput`), so `destination` is present whenever the document is.
    return { bytes, code: 0, data: destination === undefined ? undefined : { bytes, out: destination, rows, tables }, rows };
};

export type { ExportCommandData, ExportCommandOptions, ExportCommandResult };
export { runExportCommand };
