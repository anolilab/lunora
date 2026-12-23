/**
 * Per-shard durable request log — one structured row per `/rpc` dispatch.
 *
 * A reserved, append-only table that records every lunora-function dispatch
 * with the app-level context Cloudflare structurally cannot attribute: the
 * `<file>:<function>` path, the shard key (the DO id name), the acting user /
 * identity, the (redacted) call args, the outcome + (redacted) error message,
 * the handler execution time, the tables the handler read and wrote, whether
 * the result came from the reactive cache, and how many subscriptions the
 * write re-ran. The error-grouping fingerprint hash is captured from the RAW
 * message at write time (before redaction) and stored alongside the row, so
 * masking PII in the message can't change which Issue a row groups into — see
 * {@link buildRequestLogRow} and {@link readErrorIssues}.
 *
 * Each row also carries the dispatch's `trace_id`. Note the deliberate
 * retention asymmetry: this table is DURABLE and bounded by row count, while
 * the `ctx.trace` span ring it correlates to is in-memory and resets on
 * hibernation. A trace id on a row older than the current DO instance therefore
 * resolves in an external collector but NOT against the local waterfall, and
 * the Studio treats a local miss as ordinary rather than as an error. Recording
 * it is still worth it: the id is what joins this row to the collector's spans
 * and to the `Logpush`-shipped console event, which is where a deployed app's
 * traces actually live.
 *
 * Modelled exactly on `audit-log.ts` (the CDC-log helpers in `ctx-db.ts`
 * `migrateCdcLog`/`appendCdcChange`/`readCdcChanges`/`trimCdcChanges` and the
 * reserved-table pattern in `data-migration.ts` `ensureStateTable`). Unlike the
 * audit log — which records only the handful of state-changing admin RPCs — this
 * captures the full request stream, so retention is bounded to the most recent
 * `REQUEST_LOG_RETENTION` rows.
 *
 * This is a **queryable readout, not a log transport** (see
 * `CLOUDFLARE-REUSE-AUDIT.md` #5): the raw firehose stays with Workers Logs /
 * Logpush; this table exists only to power the studio's correlated filters.
 * It must not grow into a pipeline.
 */

import { isLunoraError } from "@lunora/errors";
import { fingerprintError } from "@lunora/fingerprint";
import type { SqlExec } from "@lunora/shard-engine";
import { createRedactor, standardRules } from "@visulima/redact";

import { maskCredentials } from "../../../shared/credential-redaction";
import { evictOldestEntry } from "../../../shared/evict-oldest";
import type { LogEvent } from "../../../shared/log-event";
import type { LogFields } from "../../../shared/log-fields";
import { normalizeLogFields, stringifyFieldValue } from "../../../shared/log-fields";
import type { IssueSeverity, IssueStatus } from "./issue-state";
import { readIssueStates } from "./issue-state";
import { isSmallJsonData } from "./json-data";
import { runSql } from "./run-sql";

/** Reserved append-only table backing the studio Logs tab. Auto-hidden from the data browser by the `__lunora` prefix. */
const REQUEST_LOG_TABLE = "__lunora_reqlog__";

/** Most recent entries kept; older rows are trimmed after each append so the log stays bounded. */
const REQUEST_LOG_RETENTION = 1000;

/** Stable tag on every console-emitted event so a Logpush/SIEM consumer can filter lunora request events out of the raw Workers-trace firehose. */
const REQUEST_LOG_EVENT_SOURCE = "lunora";

/**
 * Columns added after the table's first release, as `<name> <type>` — each one
 * `ALTER`ed in on its own so a shard created before it gains it on the next
 * {@link ensureRequestLogTable}. A new column is one entry here plus the matching
 * line in the `CREATE`; nothing else needs a migration.
 */
const ADDED_COLUMNS = ["error_fingerprint TEXT", "trace_id TEXT", "deployment_id TEXT", "version_tag TEXT", "data_source_env TEXT", "data_source_seq INTEGER"];

/** Outcome of one dispatch — `ok` for a returned result, `error` for a thrown handler. */
type RequestOutcome = "error" | "ok";

/**
 * Where a dispatch's rows came from when they were not this shard's own: `lunora dev --remote-data <env>` answers
 * from a local mirror of the deployed shard (plan 798), and this names that environment and the deployed changelog
 * position the mirror stood at when the dispatch ran.
 */
interface RequestLogDataSource {
    /** The deployed changelog seq the mirror had applied: every deployed change up to it was visible to the dispatch. */
    changelogSeq: number;
    /** The deployed environment the session follows, as passed to `--remote-data`. */
    environment: string;
}

/** One recorded `/rpc` dispatch, in monotonic `seq` order. */
interface RequestLogEntry {
    /** Whether the result was served from the reactive cache; `undefined` when the cache is disabled or the path isn't cached (a write/action). */
    cacheHit?: boolean;
    /** Set when the dispatch read a deployed environment's rows (`lunora dev --remote-data`); absent for local rows. */
    dataSource?: RequestLogDataSource;
    /** Worker deployment id from the `CF_VERSION_METADATA` binding; `undefined` when the binding isn't declared. Group on this to answer "did this start with a deploy?". */
    deploymentId?: string;
    /** Handler wall-clock duration in milliseconds (before the subscription write-flush, matching the per-function metrics). */
    durationMs: number;
    /** Error message when `outcome === "error"`, redacted like args/identity; absent on success. */
    errorMessage?: string;
    /** The `<file>:<function>` identifier dispatched, e.g. `messages:list`. */
    functionPath: string;
    /** Identity-claim envelope forwarded by the runtime, JSON-decoded; leaf values are redacted (the claims are PII), so only the shape survives. Absent for anonymous requests. Correlate on `userId` instead. */
    identity?: Record<string, unknown>;
    /** `ok` for a returned result, `error` for a thrown handler. */
    outcome: RequestOutcome;
    /** Call args with leaf values redacted by default (keys/shape preserved); absent when no args were sent. */
    redactedArgs?: unknown;
    /** Monotonic per-shard cursor — strictly increasing, never reused. */
    seq: number;
    /** Shard key (the DO id name), or `undefined` for the unnamed `__root__` DO. */
    shardKey?: string;
    /** Count of subscriptions re-run by the write this dispatch triggered; `0` when none (or not measured at the dispatch site). */
    subscriptionsReRun: number;
    /** Tables the handler read (from the dependency tracker); empty when the reactive cache is off or the path read nothing. */
    tablesRead: string[];
    /** Tables the handler wrote (from the change tracker); empty for a read-only dispatch. */
    tablesWritten: string[];

    /** W3C trace id (32-hex) of the dispatch; `undefined` on a row appended before this column existed. See the module docstring on the retention asymmetry. */
    traceId?: string;
    /** Wall-clock millis when the dispatch completed. */
    ts: number;
    /** Acting userId forwarded by the runtime, or `undefined` when anonymous. */
    userId?: string;
    /** Worker version tag from the `CF_VERSION_METADATA` binding; `undefined` when the binding isn't declared or the deploy carried no tag. */
    versionTag?: string;
}

/** Fields accepted when appending one request-log entry; `seq` is assigned by the table. */
interface AppendRequestLogEntry {
    cacheHit?: boolean;
    dataSource?: RequestLogDataSource;
    deploymentId?: string;
    durationMs: number;
    errorMessage?: string;
    functionPath: string;
    identity?: Record<string, unknown>;
    outcome: RequestOutcome;

    /**
     * Cloudflare Ray ID of the request (see `shared/ray-id.ts`). Rides the
     * Workers Logs / Logpush event only — the durable `__lunora_reqlog__` row
     * keeps its `trace_id` join key and has no column for it.
     */
    rayId?: string;
    redactedArgs?: unknown;
    shardKey?: string;
    subscriptionsReRun?: number;
    tablesRead?: string[];
    tablesWritten?: string[];
    traceId?: string;
    ts: number;
    userId?: string;
    versionTag?: string;
}

/** The bound column values of one `__lunora_reqlog__` row, built by {@link buildRequestLogRow}: primitives only. */
type RequestLogRowValues = ReadonlyArray<null | number | string>;

/** Knobs the dispatch site threads into a request-log write. */
interface RequestLogWriteOptions {
    /** When `true` (development only), skip args/identity redaction so a developer sees raw values. Defaults to `false` (production-safe). */
    captureRaw?: boolean;
    /** Rows to keep after the append-time trim; defaults to {@link REQUEST_LOG_RETENTION}. The operator's `LUNORA_REQUEST_LOG_RETENTION` override. */
    retention?: number;
}

/** Filters for {@link readRequestLog}, all AND-combined; every value is a bound SQL parameter, so nothing here injects SQL. */
interface ReadRequestLogOptions {
    /** Functions whose path begins with this prefix (a `<file>:` or `<file>:<fn>` correlation). */
    functionPathPrefix?: string;
    /** Upper bound on returned rows, clamped to [1, 10000]. */
    limit?: number;
    /** Keep only `ok` / `error` outcomes. */
    outcome?: RequestOutcome;
    /** Exact shard-key match. */
    shardKey?: string;

    /**
     * Only entries strictly after this cursor. Setting it switches the read to
     * ASCENDING order — see {@link readRequestLog} — because that is the only
     * ordering under which advancing the cursor to the last returned `seq`
     * actually pages forward without a hole.
     */
    sinceSeq?: number;
    /** Keep only entries whose read OR written table set contains this table. */
    tableTouched?: string;
    /** Exact acting-userId match. */
    userId?: string;
}

/** Payload of a `__lunora_admin__:getRequestLog` call: the recorded entries, newest first — or oldest first when the request paged forward with `sinceSeq` (see {@link readRequestLog}). */
interface RequestLogResult {
    entries: RequestLogEntry[];
}

/**
 * One grouped error **Issue**: many `error`-outcome request-log rows that share a
 * fingerprint folded into a single triage row. The `hash` is the same stable key
 * a cloud Incident groups on, so a local Issue and a cloud Incident are the same
 * object.
 */
interface ErrorIssue {
    /** Assignee (a userId or a name) from the persisted triage state; absent when unassigned. */
    assignee?: string;
    /** Number of `error` rows folded into this Issue within the scanned window. */
    count: number;
    /** The `<file>:<function>` (or `container:<name>`) the errors came from. */
    culprit: string;
    /** Wall-clock millis of the oldest folded row. */
    firstSeen: number;

    /**
     * Stable 16-char grouping hash over `functionPath :: bucket(message)`,
     * computed from the RAW (pre-redaction) message at write time and stored on
     * the row — see {@link buildRequestLogRow} — so redacting `sampleMessage`
     * below can't change the grouping.
     */
    hash: string;
    /** Wall-clock millis of the newest folded row. */
    lastSeen: number;
    /** A representative error message (redacted, like the durable row) — taken from the most recent folded row. */
    sampleMessage: string;
    /** Developer-tagged severity from the persisted triage state; absent when untriaged. */
    severity?: IssueSeverity;

    /**
     * Wall-clock millis the persisted triage state was last changed; absent when
     * the Issue has never been triaged. Compared against `lastSeen` to detect a
     * regression (a new error after a resolve).
     */
    stateUpdatedAt?: number;

    /**
     * Triage status folded in from the persisted state (`open` by default). A
     * `resolved` Issue whose `lastSeen` is newer than `stateUpdatedAt` is
     * auto-reopened to `open` here (a regression), so a fresh occurrence never
     * hides behind a stale resolution; `ignored` stays sticky by design.
     */
    status: IssueStatus;
    /** Human-readable title (first line of the sample message, capped). */
    title: string;
}

/** Payload of a `__lunora_admin__:getIssues` call: grouped error Issues, most-recently-active first. */
interface IssuesResult {
    issues: ErrorIssue[];
}

/** Filters for {@link readErrorIssues}; forwarded to {@link readRequestLog} with `outcome` forced to `error`. */
interface ReadIssuesOptions {
    /** Functions whose path begins with this prefix (a `<file>:` or `<file>:<fn>` correlation). */
    functionPathPrefix?: string;
    /** Upper bound on error rows scanned before grouping, clamped to [1, 10000]. */
    limit?: number;
    /** Exact shard-key match. */
    shardKey?: string;
    /** Keep only Issues in this triage status, applied AFTER the persisted-state fold + auto-reopen. */
    status?: IssueStatus;
    /** Exact acting-userId match. */
    userId?: string;
}

/**
 * `standardRules` without its exact `pass` key rule: that rule blanks whatever a
 * `pass` key holds, so a transit or event `pass` object vanished from the log.
 * `maskCredentials` already masks a scalar `pass` and walks a container one.
 */
const redactValue = createRedactor(standardRules, { exclude: ["pass"] });

/**
 * Mask credentials only, leaving PII alone: `maskCredentials` — credential key
 * names, `name=value` pairs, auth schemes, JWTs, PEM keys, URL query / fragment
 * / userinfo. For span, event, link and metric attributes: {@link redactArgs}'
 * PII rules key on names like `id`, `url` and `date` and mask uuids, so they
 * would erase the very `order.id` / `url` attributes a trace is read by, and
 * `@visulima/redact`'s regexes cost ~20 µs per call on the Durable Object's only
 * thread, where every span, event and metric pays it. `captureRaw` as in
 * {@link redactArgs}.
 */
const redactCredentials = (value: unknown, captureRaw = false): unknown => {
    if (captureRaw || value === null || value === undefined) {
        return value;
    }

    return maskCredentials(value);
};

/**
 * Redact the secrets / PII out of a value before it reaches the durable log, a
 * Logpush event, a function-metrics row or a span's error message:
 * `maskCredentials`, then `@visulima/redact`'s `standardRules`. `null` /
 * `undefined` pass through unchanged.
 *
 * On a KEYED object (`args`, `identity`), a key that names a credential
 * (`accessToken`, `client_secret`, `X-Api-Key`, `sessionId`, `otp`, `pin`,
 * `DATABASE_URL`) has its value masked, numbers included; a key that measures
 * credentials (`maxTokens`, `tokenUsage`) keeps its numbers. A header list that
 * carries the name as data — `[name, value]` pairs (`[...request.headers]`) or
 * `{ name, value }` / `{ key, value }` records — is judged by that name, also
 * inside a field that was serialized to JSON. See
 * `shared/credential-redaction.ts` for how keys are judged.
 *
 * On a STRING (`errorMessage`, a URL, a log line), every URL loses its query,
 * fragment and userinfo; `name=value`, `name: value` and `"name":"value"` pairs
 * with a credential name are masked, as is the value after a credential header
 * name quoted with a space (`x-api-key …`); `Basic …`, `Bearer …` and `Digest …` are
 * masked; and so is a bare token in prose with no name attached, when its format
 * has a distinctive vendor prefix (`failed with sk_live_…`, `ghp_…`, `xoxb-…`,
 * `AKIA…`, JWTs, … — see `SECRET_VALUE_RULES`), all by `maskCredentials`.
 * `standardRules`' value patterns (emails, long digit runs) then mask PII. Every
 * string is truncated to 4 KiB in what is stored, and once 16 KiB of one value has
 * been examined the remaining strings are replaced with a marker, so no arg can
 * hold the Durable Object in regex work.
 *
 * Still NOT caught: a bare secret with no name attached and no vendor prefix (a
 * random hex key, a password in a sentence); a lone `[name, value]` held under a
 * key rather than in a list; a serialized record whose `value` is not written
 * right after its name, or holds a container; and a short all-letter value after
 * a header name in prose, which reads as a word. This is a credential-and-PII
 * net, not proof that no secret can reach the log.
 *
 * `captureRaw` is the development escape hatch: in a dev environment the dispatch
 * site (`isDevEnvironment`) passes `true` to skip redaction so a developer can
 * see real arg/identity/error values; production always redacts. The dev
 * decision is made at the call site from the deployment env, never inferred
 * here — so a real deploy that omits the env var stays redacted.
 */
const redactArgs = (value: unknown, captureRaw = false): unknown => {
    if (captureRaw || value === null || value === undefined) {
        return value;
    }

    return redactValue(maskCredentials(value));
};

/** What a `v.sensitive` argument is replaced with before it reaches any log row, Logpush event or dev capture. */
const SENSITIVE_ARG_MASK = "«sensitive»";

/**
 * Replace the named arguments of one dispatch with {@link SENSITIVE_ARG_MASK},
 * leaving every other argument as it was. Applied BEFORE {@link redactArgs}: the
 * `captureRaw` development escape hatch skips redaction entirely, so masking
 * inside `redactArgs` would leak a marked value in dev. Returns `args` itself when
 * nothing is sensitive, and never mutates the caller's object.
 */
const maskSensitiveArgs = (args: Record<string, unknown>, sensitive: ReadonlySet<string>): Record<string, unknown> => {
    if (sensitive.size === 0) {
        return args;
    }

    return Object.fromEntries(Object.entries(args).map(([name, value]) => [name, sensitive.has(name) ? SENSITIVE_ARG_MASK : value]));
};

/**
 * How deep {@link scrubValue} walks a structured value. Past it a container is
 * masked whole rather than returned as it is, so a secret nested deeper than the
 * walk cannot pass through unchanged. {@link sensitiveValues} has no such cut-off:
 * it collects every value under a marked argument, or the secret would never be
 * searched for.
 */
const MAX_SENSITIVE_DEPTH = 8;

/**
 * The shortest marked value replaced as a substring of free text. A substring this
 * short occurs by chance inside ordinary words and numbers, so it is only ever
 * replaced as a whole token ({@link SENSITIVE_TOKEN_MIN_LENGTH}).
 */
const SENSITIVE_SUBSTRING_MIN_LENGTH = 4;

/**
 * The shortest marked value replaced as a whole token inside free text (a CVV or a
 * three-digit PIN is the case this exists for). Below it a value is masked only as the
 * whole text, in its JSON string form, or where a value is written (see {@link maskSecret}).
 * A numeric leaf of a marked object collects its decimal form (`{ count: 3 }` yields `"3"`),
 * so whole-token masking of one digit would erase every standalone digit from the log lines.
 */
const SENSITIVE_TOKEN_MIN_LENGTH = 3;

const escapeRegExp = (text: string): string => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);

/** Matches `secret` as a whole token: no letter or digit on either side. */
const sensitiveTokenPattern = (secret: string): RegExp => new RegExp(String.raw`(?<![\p{L}\p{N}])${escapeRegExp(secret)}(?![\p{L}\p{N}])`, "gu");

/** Matches `secret` as a whole token inside quotes, the way a serializer or a handler quotes a value. */
const quotedTokenPattern = (secret: string): RegExp => new RegExp(String.raw`(?<=["'])${escapeRegExp(secret)}(?=["'])`, "gu");

/**
 * Matches `secret` as a whole token written right after one of `separators` (optionally spaced):
 * `token=ab`, or `token: ab` when `:` is a separator.
 */
const assignedValuePattern = (secret: string, separators: string): RegExp =>
    new RegExp(String.raw`(?<=[${separators}][ ]*)${escapeRegExp(secret)}(?![\p{L}\p{N}])`, "gu");

/**
 * The spellings of a boolean. Matched only where a value is written, never as prose: a `true` in
 * an unrelated sentence or an unrelated JSON field is not the marked flag. A value is written
 * quoted or after `=`. `:` is left out on purpose, since that is how an unrelated boolean sits in a
 * JSON object body.
 */
const BOOLEAN_SPELLINGS: ReadonlySet<string> = new Set(["false", "true"]);

/** A secret made only of digits: the decimal form of a numeric leaf, not a string a handler wrote. */
const DIGITS_ONLY = /^\p{N}+$/u;

/**
 * The text forms of the named arguments of one dispatch: the string leaves of each
 * marked value, the JSON-escaped spelling of each of those leaves, the decimal form of
 * a number or boolean, and the JSON form of an object. A free-text sink (an error
 * message, a span attribute) must not echo any of them back, and no key-name rule
 * catches a handler quoting the argument it rejected.
 */

/**
 * The spellings a non-empty string is searched for under: the raw text, and its
 * JSON-escaped form when JSON changes it. A handler that logs `JSON.stringify(args)`
 * quotes the escaped form (a quote, backslash or control character becomes an escape),
 * never the raw one. Below the substring minimum only the raw text is kept: escaping
 * can lengthen a short value past the threshold (`""` becomes four characters), which
 * would search ordinary text for it at a looser rule than the value itself.
 */
const stringSpellings = (text: string): string[] => {
    const escaped = JSON.stringify(text).slice(1, -1);

    return escaped === text || text.length < SENSITIVE_SUBSTRING_MIN_LENGTH ? [text] : [text, escaped];
};

/**
 * The UTF-8 text of a byte value, or `undefined` when the bytes are not UTF-8. A lenient decode would
 * write U+FFFD for each bad byte, which is not the text a handler logs from them, so nothing is
 * registered for those bytes.
 */
const decodeUtf8 = (bytes: Uint8Array): string | undefined => {
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
        return undefined;
    }
};

const bytesOf = (value: ArrayBuffer | ArrayBufferView): Uint8Array =>
    value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);

/**
 * The encoded forms of a byte value, which a handler logs as text when it encodes the bytes itself.
 * Each one is searched for in free text as it stands, so no escaping applies to them. They are
 * the only spelling of bytes that is not valid UTF-8, which is why non-UTF-8 values need them.
 */
const encodedByteSpellings = (bytes: Uint8Array): string[] => {
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const base64 = btoa(Array.from(bytes, (byte) => String.fromCodePoint(byte)).join(""));
    // Padding sits only at the end, so the text before the first `=` is the unpadded form.
    const base64Url = base64.replaceAll("+", "-").replaceAll("/", "_").split("=")[0] ?? "";

    return [...new Set([base64, base64Url, hex, hex.toUpperCase()])];
};

const byteSpellings = (value: ArrayBuffer | ArrayBufferView): string[] => {
    const bytes = bytesOf(value);

    if (bytes.length === 0) {
        return [];
    }

    const text = decodeUtf8(bytes);

    return [...(text === undefined || text.length === 0 ? [] : stringSpellings(text)), ...encodedByteSpellings(bytes)];
};

/**
 * The message of an Error, which is not an enumerable property and so is never reached by walking
 * the object's values. The name is not registered: it is a class label, and registering it would
 * mask that label wherever it appears in the logs.
 */
const errorMessageSpellings = (value: object): string[] => (value instanceof Error && value.message.length > 0 ? stringSpellings(value.message) : []);

/**
 * The `cause` of an Error, and the `errors` of an AggregateError. Like the message, they are not
 * enumerable properties, so walking the object's values never reaches them.
 */
const errorChildren = (value: object): unknown[] => {
    if (!(value instanceof Error)) {
        return [];
    }

    // `errors` is typed `any` by the lib, so it is read as the array it is documented to be.
    return value instanceof AggregateError ? [value.cause, ...(value.errors as unknown[])] : [value.cause];
};

/**
 * Push every string and number leaf under `root`, however deep, onto `found`. Iterative,
 * and a `seen` set keeps a shared or cyclic reference from being walked twice.
 */
const collectSecretLeaves = (root: unknown, found: string[]): void => {
    const seen = new Set<object>();
    const pending: unknown[] = [root];

    while (pending.length > 0) {
        const value = pending.pop();

        if (typeof value === "string") {
            if (value.length > 0) {
                found.push(...stringSpellings(value));
            }
        } else if (typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
            // A boolean's spelling is matched only where a value is written (see BOOLEAN_SPELLINGS), so
            // an unrelated `true` in the invocation's logs is left alone.
            found.push(String(value));
        } else if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
            found.push(...byteSpellings(value));
        } else if (typeof value === "object" && value !== null && !seen.has(value)) {
            seen.add(value);

            found.push(...errorMessageSpellings(value));

            for (const child of Object.values(value)) {
                pending.push(child);
            }

            pending.push(...errorChildren(value));
        }
    }
};

const sensitiveValues = (args: Record<string, unknown>, sensitive: ReadonlySet<string>): string[] => {
    const found: string[] = [];

    for (const name of sensitive) {
        if (Object.hasOwn(args, name)) {
            const root = args[name];

            // The JSON form of the whole argument. Nested objects' JSON is a substring of
            // it, so only the top level is registered.
            // A byte value's JSON form is `{}`, which is not a secret: its text comes from the leaves below.
            if (typeof root === "object" && root !== null && !(root instanceof ArrayBuffer) && !ArrayBuffer.isView(root)) {
                found.push(stringifyFieldValue(root));
            }

            collectSecretLeaves(root, found);
        }
    }

    return found;
};

/** The non-empty property names of one object. An array's keys are its positions, which are not data. */
const propertyNamesOf = (value: object): string[] => (Array.isArray(value) ? [] : Object.keys(value).filter((key) => key.length > 0));

/** Push the property names of every object under `root`, however deep. */
const collectPropertyNames = (root: unknown, names: string[]): void => {
    const seen = new Set<object>();
    const pending: unknown[] = [root];

    while (pending.length > 0) {
        const value = pending.pop();

        if (typeof value === "object" && value !== null && !seen.has(value)) {
            seen.add(value);

            for (const key of propertyNamesOf(value)) {
                names.push(key);
            }

            for (const child of Object.values(value)) {
                pending.push(child);
            }
        }
    }
};

/**
 * The property names of the marked arguments, taken from every object under them. A
 * marked key can be used as a log field or span-attribute name, so it is matched as a
 * whole field name only (see {@link SecretSet}): a name such as `value` is ordinary
 * prose and must not be masked wherever it appears in text.
 */
const sensitiveNames = (args: Record<string, unknown>, sensitive: ReadonlySet<string>): string[] => {
    const names: string[] = [];

    for (const name of sensitive) {
        if (Object.hasOwn(args, name)) {
            collectPropertyNames(args[name], names);
        }
    }

    return names;
};

/**
 * Replace one registered secret in `text`. A boolean is masked only where a value is written
 * (see {@link BOOLEAN_SPELLINGS}); the other spellings follow the length rules of
 * {@link scrubSensitiveText}.
 */
const maskSecret = (text: string, secret: string): string => {
    if (BOOLEAN_SPELLINGS.has(secret)) {
        return text.replaceAll(quotedTokenPattern(secret), SENSITIVE_ARG_MASK).replaceAll(assignedValuePattern(secret, "="), SENSITIVE_ARG_MASK);
    }

    if (secret.length >= SENSITIVE_SUBSTRING_MIN_LENGTH) {
        return text.replaceAll(secret, SENSITIVE_ARG_MASK);
    }

    if (secret.length >= SENSITIVE_TOKEN_MIN_LENGTH) {
        return text.includes(secret) ? text.replaceAll(sensitiveTokenPattern(secret), SENSITIVE_ARG_MASK) : text;
    }

    // Bare, a one- or two-character value matches ordinary prose, so it is masked only where a
    // value is written: as its JSON string form (a logged `JSON.stringify({ token })` quotes it), or
    // right after `=` or `:`. Prose does not write a value that way.
    const quoted = text.replaceAll(JSON.stringify(secret), JSON.stringify(SENSITIVE_ARG_MASK));

    // A digits-only secret is a numeric leaf of a marked object: `"retries":3` and `attempt: 3` are counts,
    // not the secret. The cost is that a marked two-digit string written as `token=42` is not caught here;
    // the marked object's JSON form is still registered, so it is masked wherever that form is logged.
    return DIGITS_ONLY.test(secret) ? quoted : quoted.replaceAll(assignedValuePattern(secret, "=:"), SENSITIVE_ARG_MASK);
};

/**
 * Replace each sensitive value found in free text with {@link SENSITIVE_ARG_MASK}.
 * A whole-text match is masked at any length. Inside longer text a value of
 * {@link SENSITIVE_SUBSTRING_MIN_LENGTH} characters or more is replaced wherever it
 * occurs; one of {@link SENSITIVE_TOKEN_MIN_LENGTH} or more only as a whole token;
 * shorter ones only where a value is written (see {@link maskSecret}). Longest first, so a value that contains
 * another is masked whole.
 */
const scrubSensitiveText = (text: string, secrets: ReadonlyArray<string>): string => {
    if (secrets.includes(text)) {
        return SENSITIVE_ARG_MASK;
    }

    let scrubbed = text;

    for (const secret of secrets.toSorted((a, b) => b.length - a.length)) {
        scrubbed = maskSecret(scrubbed, secret);
    }

    return scrubbed;
};

/**
 * The marked values of one invocation. `texts` are replaced wherever they stand in a
 * string, a field name included. `names` are matched only as a whole field name,
 * since a property name of a marked object is not a value to search prose for.
 */
interface SecretSet {
    names: ReadonlySet<string>;
    texts: ReadonlyArray<string>;
}

const NO_SECRETS: SecretSet = { names: new Set<string>(), texts: [] };

const hasSecrets = (secrets: SecretSet): boolean => secrets.texts.length > 0 || secrets.names.size > 0;

/** A field name with the marked values removed: a marked name is replaced whole, a marked value inside it as in text. */
const scrubFieldName = (key: string, secrets: SecretSet): string => (secrets.names.has(key) ? SENSITIVE_ARG_MASK : scrubSensitiveText(key, secrets.texts));

/**
 * `name`, or `name#2`, `name#3`… when an earlier key of `out` already holds it. Two
 * marked keys both mask to the placeholder, and one must not overwrite the other. The
 * suffix is deterministic in key order, so the same record always reads the same way.
 */
const uniqueFieldName = (out: Record<string, unknown>, name: string): string => {
    if (!Object.hasOwn(out, name)) {
        return name;
    }

    let index = 2;

    while (Object.hasOwn(out, `${name}#${String(index)}`)) {
        index += 1;
    }

    return `${name}#${String(index)}`;
};

/**
 * Rebuild a container with each child passed through `scrubChild`, and each field name
 * through {@link scrubFieldName}. Returns the container itself when nothing changed.
 */
const scrubContainer = (value: object, secrets: SecretSet, scrubChild: (child: unknown) => unknown): unknown => {
    if (Array.isArray(value)) {
        const mapped = value.map((item) => scrubChild(item));

        return mapped.some((item, index) => item !== value[index]) ? mapped : value;
    }

    let changed = false;
    const out: Record<string, unknown> = {};

    for (const [key, child] of Object.entries(value)) {
        const scrubbed = scrubChild(child);
        const name = uniqueFieldName(out, scrubFieldName(key, secrets));

        changed ||= scrubbed !== child || name !== key;
        out[name] = scrubbed;
    }

    return changed ? out : value;
};

/**
 * Whether a byte value holds a sensitive value, by its UTF-8 text or by one of its encoded forms. Non-UTF-8
 * bytes have no text, so their encoded forms are the only thing they can match on. The encoded forms use a
 * fixed alphabet, so a short secret matches them by chance far more often than it matches prose; they are
 * searched with the free-text rules, not as bare substrings.
 */
const byteValueIsSensitive = (value: ArrayBuffer | ArrayBufferView, secrets: SecretSet): boolean => {
    const bytes = bytesOf(value);

    if (bytes.length === 0) {
        return false;
    }

    const text = decodeUtf8(bytes);

    return (
        (text !== undefined && secrets.texts.some((secret) => text.includes(secret))) ||
        encodedByteSpellings(bytes).some((form) => scrubSensitiveText(form, secrets.texts) !== form)
    );
};

/**
 * Scrub a structured value (a field, an attribute, a log argument) of the same
 * sensitive values. Returns the original reference when nothing matched, so a
 * caller can tell untouched data from a copy and an unmarked sibling keeps its
 * identity.
 */
const scrubValue = (value: unknown, secrets: SecretSet, depth: number, ancestors = new Set<object>()): unknown => {
    if (typeof value === "string") {
        return scrubSensitiveText(value, secrets.texts);
    }

    // A byte value is masked whole when it matches a sensitive value. Its bytes are never walked as numbers:
    // no single byte equals a registered text, so a walk would write every one of them out.
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
        return byteValueIsSensitive(value, secrets) ? SENSITIVE_ARG_MASK : value;
    }

    if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
        const text = String(value);

        // A one- or two-digit leaf (`{ count: 3 }` under a marked object) must not blank every unrelated
        // 0, 1 or 42 in the invocation's counts and status fields; a secret that short stays unmatched.
        return text.length >= SENSITIVE_TOKEN_MIN_LENGTH && secrets.texts.includes(text) ? SENSITIVE_ARG_MASK : value;
    }

    if (value instanceof Error) {
        const text = String(value);
        const scrubbed = scrubSensitiveText(text, secrets.texts);

        return scrubbed === text ? value : scrubbed;
    }

    if (typeof value !== "object" || value === null) {
        return value;
    }

    // A container past the depth limit is withheld whole, not returned as it is: the
    // secrets were collected from the whole marked value, so one may sit down there.
    // A reference to a container still being walked is withheld too, so a cycle
    // cannot fan out into the walk.
    if (depth >= MAX_SENSITIVE_DEPTH || ancestors.has(value)) {
        return SENSITIVE_ARG_MASK;
    }

    ancestors.add(value);

    const scrubbed = scrubContainer(value, secrets, (child) => scrubValue(child, secrets, depth + 1, ancestors));

    ancestors.delete(value);

    return scrubbed;
};

/**
 * The sensitive values of ONE invocation, handed by value to everything that
 * records on its behalf (ctx.log, ctx.trace, ctx.span, ctx.fetch, ctx.metrics and
 * the dispatch's root span). It is the only place the values live: a scope is
 * built when the dispatch starts and {@link SensitiveScope.clear}ed when it
 * settles, after which it scrubs nothing. Nothing reads it from shared state, so
 * two concurrent dispatches on one shard each scrub only their own values.
 */
interface SensitiveScope {
    /**
     * Admit more values into the invocation: a composed call runs inside the
     * caller's invocation, so its own marked arguments are scrubbed from here on.
     * `names` are that call's marked property names (see {@link sensitiveNames}).
     * A no-op once the scope is cleared.
     */
    add: (values: ReadonlyArray<string>, names?: ReadonlyArray<string>) => void;

    /**
     * Mark the dispatch settled. The values are forgotten once no `hold` is
     * outstanding, so a record still open when the dispatch returns is scrubbed.
     */
    clear: () => void;

    /** Scrub a field bag; `undefined` passes through. */
    fields: <T extends Record<string, unknown> | undefined>(bag: T) => T;

    /**
     * Keep the values for a record opened under this scope and not yet written.
     * Returns the release, which is idempotent. A record opened while the scope is
     * live is scrubbed from the values as they stand then.
     */
    hold: () => () => void;

    /**
     * Scrub a telemetry name (an event, span or metric name, or a plain log message). A name that is exactly
     * a marked property name masks whole; any other name is scrubbed as free text.
     */
    name: (name: string) => string;
    /** Scrub a free-text string. */
    text: (text: string) => string;
    /** Scrub one structured value. */
    value: <T>(value: T) => T;
}

/**
 * Build the scope for one invocation from the values and property names of its marked
 * arguments (see {@link sensitiveValues} and {@link sensitiveNames}). The arrays are
 * copied, so the caller keeps no handle on the values it passed in.
 */
const createSensitiveScope = (values: ReadonlyArray<string>, names: ReadonlyArray<string> = []): SensitiveScope => {
    let secrets: SecretSet = { names: new Set(names), texts: [...new Set(values)] };
    let settled = false;
    let holds = 0;

    // A span or fetch that outlives its handler still has to scrub what it writes
    // before it is buffered, so the values drop only when nothing is waiting on them.
    const forgetIfIdle = (): void => {
        if (settled && holds === 0) {
            secrets = NO_SECRETS;
        }
    };

    const scrubText = (text: string): string => (secrets.texts.length === 0 ? text : scrubSensitiveText(text, secrets.texts));

    return {
        add(more, moreNames = []) {
            if (!settled && (more.length > 0 || moreNames.length > 0)) {
                secrets = {
                    names: new Set([...secrets.names, ...moreNames]),
                    texts: [...new Set([...secrets.texts, ...more])],
                };
            }
        },
        clear() {
            settled = true;
            forgetIfIdle();
        },
        hold() {
            holds += 1;

            let released = false;

            return () => {
                if (!released) {
                    released = true;
                    holds -= 1;
                    forgetIfIdle();
                }
            };
        },
        fields: <T extends Record<string, unknown> | undefined>(bag: T): T =>
            bag === undefined || !hasSecrets(secrets) ? bag : (scrubValue(bag, secrets, 0) as T),
        name: (name) => (secrets.names.has(name) ? SENSITIVE_ARG_MASK : scrubText(name)),
        text: scrubText,
        value: <T>(value: T): T => (hasSecrets(secrets) ? (scrubValue(value, secrets, 0) as T) : value),
    };
};

/**
 * The scope of an invocation with no marked arguments. Scrubs nothing, and admits
 * nothing: it is shared by every such invocation, so `add` must not reach it.
 */
const NO_SENSITIVE_SCOPE: SensitiveScope = { ...createSensitiveScope([]), add: () => undefined };

/**
 * SQL handles whose request-log table (and its back-filled columns) have already
 * been ensured in this isolate. Every read and write path calls
 * {@link ensureRequestLogTable} defensively and `appendRequestLogRows` runs on
 * every write, so without memoizing, every write re-ran `CREATE TABLE IF
 * NOT EXISTS` plus the two back-fill `ALTER TABLE`s below — and an `ALTER` for a
 * column that already exists THROWS, so two SQLite errors were being constructed
 * and swallowed per dispatch forever. `getRequestLog`/`getIssues` pay it twice
 * per read, and `getIssues` is a wildcard subscription re-run on every flush.
 *
 * A `WeakSet` so a torn-down shard's handle is collectable, and a fresh handle (a
 * new isolate after hibernation) re-ensures, which is correct — the same pattern
 * and the same reasoning as `function-metrics.ts` and `metric-history.ts`.
 */
const ensuredHandles = new WeakSet<SqlExec>();

/**
 * Create the `__lunora_reqlog__` table. `seq` is an `AUTOINCREMENT` primary
 * key, giving each shard a monotonic cursor the Logs tab pages through; the
 * `args`/`identity`/`tables_read`/`tables_written` columns hold JSON and are
 * `NULL`/empty when none was recorded. Idempotent, so read and write paths can
 * call it defensively.
 *
 * `error_fingerprint` is the {@link fingerprintError} grouping hash captured
 * from the RAW `error_message` at write time, before {@link buildRequestLogRow}
 * redacts it — see that function's docstring. `trace_id` is the dispatch's W3C
 * trace id, the correlation key to the span ring and to whatever collector
 * `otlpSink` ships to.
 *
 * Both are also added via a guarded `ALTER TABLE`, mirroring
 * `function-metrics.ts`'s `ensureFunctionMetricsTables`, so a shard whose
 * `__lunora_reqlog__` predates a column gains it on the next call without a
 * migration. SQLite has no `ADD COLUMN IF NOT EXISTS`, so the duplicate-column
 * error from a re-run (or from the freshly-created schema above) is swallowed
 * per column — the loop is what keeps one column's duplicate from skipping the
 * next column's add.
 */
const ensureRequestLogTable = (sql: SqlExec): void => {
    if (ensuredHandles.has(sql)) {
        return;
    }

    runSql(
        sql,
        `CREATE TABLE IF NOT EXISTS "${REQUEST_LOG_TABLE}" (
            seq INTEGER PRIMARY KEY AUTOINCREMENT,
            ts REAL NOT NULL,
            function_path TEXT NOT NULL,
            shard_key TEXT,
            user_id TEXT,
            identity TEXT,
            args TEXT,
            outcome TEXT NOT NULL,
            error_message TEXT,
            error_fingerprint TEXT,
            trace_id TEXT,
            deployment_id TEXT,
            version_tag TEXT,
            duration_ms REAL NOT NULL,
            tables_read TEXT NOT NULL DEFAULT '[]',
            tables_written TEXT NOT NULL DEFAULT '[]',
            cache_hit INTEGER,
            subscriptions_rerun INTEGER NOT NULL DEFAULT 0,
            data_source_env TEXT,
            data_source_seq INTEGER
        )`,
    );

    for (const column of ADDED_COLUMNS) {
        try {
            runSql(sql, `ALTER TABLE "${REQUEST_LOG_TABLE}" ADD COLUMN ${column}`);
        } catch {
            // Column already exists — no-op.
        }
    }

    ensuredHandles.add(sql);
};

/** Serialise a table list to a sorted, de-duplicated JSON array so the `LIKE` table-touched filter matches deterministically. */
const encodeTables = (tables: string[] | undefined): string => JSON.stringify([...new Set(tables)].toSorted((a, b) => a.localeCompare(b)));

/**
 * SQLite tri-state for a cache-hit flag: `1`/`0` when known, `null` when the cache is off or the path isn't cached.
 * @returns `1` for a hit, `0` for a miss, or `null` when the cache state is unknown
 */
const cacheHitColumn = (cacheHit: boolean | undefined): null | number => {
    if (cacheHit === undefined) {
        // eslint-disable-next-line unicorn/no-null -- SQL NULL: cache hit/miss unknown (cache disabled or non-cached path).
        return null;
    }

    return cacheHit ? 1 : 0;
};

/** How many redacted request-log values {@link rememberedRedaction} keeps per isolate. */
const REDACTED_JSON_MEMO_ENTRIES = 256;

/**
 * The longest input (as JSON) {@link rememberedRedaction} keeps; a larger one is
 * redacted every time. The key is the caller's unredacted text, so this also
 * caps how much raw input the memo holds per entry.
 */
const REDACTED_JSON_MEMO_MAX_CHARS = 1024;

/** One input's redaction, as the durable row stores it and as the Logpush event embeds it. */
interface RedactedValue {
    json: string;
    value: unknown;
}

const redactedJsonMemo = new Map<string, RedactedValue>();

/**
 * `redactArgs(value)`, as text and as a value, remembered per input; `undefined`
 * for an input the memo does not take.
 *
 * The redactor walks every key against the rule list and runs its value regexes
 * over every string, which costs 5–30 µs for an ordinary args object or identity
 * on the Durable Object's only thread — more than the rest of a cached query.
 * Its output depends on nothing but its input, and the same inputs recur: one
 * caller's identity on every request, one channel's query args from every
 * subscriber, and the durable write and the event of one dispatch. So the
 * redaction is kept for each input text, but only for small, pure JSON data (see
 * {@link isSmallJsonData}), whose text identifies it exactly; a large payload is
 * never stringified for a key. Oldest entry out.
 */
const rememberedRedaction = (value: unknown): RedactedValue | undefined => {
    if (!isSmallJsonData(value, REDACTED_JSON_MEMO_MAX_CHARS)) {
        return undefined;
    }

    const key = JSON.stringify(value);

    // The one size limit. `isSmallJsonData` charges at most the text's length, so
    // it can pass a value whose text is longer (escapes, long numerals); this
    // check is what bounds an entry.
    if (key.length > REDACTED_JSON_MEMO_MAX_CHARS) {
        return undefined;
    }

    const remembered = redactedJsonMemo.get(key);

    if (remembered !== undefined) {
        return remembered;
    }

    const json = JSON.stringify(redactArgs(value));
    // Parsed from the text rather than kept from the redactor, so the memo owns the
    // value outright and nothing a caller still holds can change a later hit.
    const redacted: RedactedValue = { json, value: JSON.parse(json) as unknown };

    evictOldestEntry(redactedJsonMemo, REDACTED_JSON_MEMO_ENTRIES);
    redactedJsonMemo.set(key, redacted);

    return redacted;
};

/** `JSON.stringify(redactArgs(value, captureRaw))`, through the memo when it takes `value`. */
const redactedJson = (value: unknown, captureRaw: boolean): string => {
    const remembered = captureRaw ? undefined : rememberedRedaction(value);

    return remembered === undefined ? JSON.stringify(redactArgs(value, captureRaw)) : remembered.json;
};

/** `redactArgs(value, captureRaw)`, through the memo when it takes `value`. */
const redactedValue = (value: unknown, captureRaw: boolean): unknown => {
    const remembered = captureRaw ? undefined : rememberedRedaction(value);

    return remembered === undefined ? redactArgs(value, captureRaw) : remembered.value;
};

/**
 * Build the bound column values of one `__lunora_reqlog__` row from `entry`, in
 * the column order {@link appendRequestLogRows} inserts. Everything is final here:
 * args, identity and error message redacted (raw only under `captureRaw`, dev
 * only), table lists encoded, the error fingerprint computed. A caller that holds
 * a row before writing it, as the Durable Object's batch does, therefore keeps
 * only primitives and never reads the entry's objects again, so a later mutation
 * of the dispatch's args or identity cannot reach the stored row.
 *
 * The error-grouping fingerprint is computed from `entry.errorMessage` BEFORE
 * it's redacted, and the resulting hash is persisted in `error_fingerprint`.
 * `readErrorIssues` groups off that stored hash instead of recomputing
 * `fingerprintError` from the (redacted) `error_message` column, so masking a
 * PII-bearing value — e.g. two different `<n>`-bucketed IDs that redact to two
 * different tag lengths (`<DL>` vs `<BANKACC>`) — can't split an existing Issue
 * or change its identity.
 */
const buildRequestLogRow = (entry: AppendRequestLogEntry, captureRaw = false): RequestLogRowValues => {
    // Fingerprint the RAW message — `fingerprintError` is pure/synchronous and
    // cheap, so this costs nothing on the (rare) error path. `undefined` on a
    // success row: `readErrorIssues` only ever reads `outcome = 'error'` rows.
    const errorFingerprint =
        entry.outcome === "error" && entry.errorMessage !== undefined
            ? fingerprintError({ functionPath: entry.functionPath, message: entry.errorMessage }).hash
            : undefined;

    return [
        entry.ts,
        entry.functionPath,
        // eslint-disable-next-line unicorn/no-null -- SQL NULL is the correct value for a request with no shard key / anonymous caller / absent field.
        entry.shardKey ?? null,
        // eslint-disable-next-line unicorn/no-null -- anonymous request: no acting user.
        entry.userId ?? null,
        // Identity claims (email/name/roles) are PII, so they're redacted by
        // default exactly like args — keeping the envelope's shape for the
        // studio while keeping raw PII out of the durable log. The opaque
        // `user_id` column above stays raw; it's the non-PII correlation key the
        // `getRequestLog` filters key on.
        // eslint-disable-next-line unicorn/no-null -- anonymous request or no claims attached.
        entry.identity === undefined ? null : redactedJson(entry.identity, captureRaw),
        // eslint-disable-next-line unicorn/no-null -- no args were sent on this dispatch.
        entry.redactedArgs === undefined ? null : redactedJson(entry.redactedArgs, captureRaw),
        entry.outcome,
        // eslint-disable-next-line unicorn/no-null -- success path: no error message. Redacted like args/identity — see the module docstring on `redactArgs`.
        entry.errorMessage === undefined ? null : String(redactArgs(entry.errorMessage, captureRaw)),
        // eslint-disable-next-line unicorn/no-null -- success path, or a legacy row appended before this column existed.
        errorFingerprint ?? null,
        // Never redacted: a trace id is a random 32-hex identifier, not user
        // data, and redacting it would destroy the only thing it is for.
        // eslint-disable-next-line unicorn/no-null -- dispatch with no ambient trace, or a legacy row appended before this column existed.
        entry.traceId ?? null,
        // Deploy attribution, never redacted for the same reason as `trace_id`:
        // an opaque deployment id / version tag is Cloudflare's own identifier,
        // not user data, and it is the whole point of the column — grouping the
        // log by it is what answers "did this start with a deploy?".
        // eslint-disable-next-line unicorn/no-null -- `version_metadata` binding not declared, or a legacy row appended before this column existed.
        entry.deploymentId ?? null,
        // eslint-disable-next-line unicorn/no-null -- binding absent, or the deploy carried no version tag.
        entry.versionTag ?? null,
        entry.durationMs,
        encodeTables(entry.tablesRead),
        encodeTables(entry.tablesWritten),
        cacheHitColumn(entry.cacheHit),
        entry.subscriptionsReRun ?? 0,
        // eslint-disable-next-line unicorn/no-null -- local rows: no remote data source.
        entry.dataSource?.environment ?? null,
        // eslint-disable-next-line unicorn/no-null -- local rows: no remote data source.
        entry.dataSource?.changelogSeq ?? null,
    ];
};

/** The host's transient "not this instant" refusal: retryable, and raised before the statement ran. */
const isShardRefusal = (error: unknown): boolean => isLunoraError(error) && error.code === "SHARD_UNAVAILABLE";

/**
 * Insert built rows (see {@link buildRequestLogRow}) in order, so `seq` follows
 * it, then trim the log to the most recent `retention` rows (default
 * {@link REQUEST_LOG_RETENTION}, the operator's `LUNORA_REQUEST_LOG_RETENTION`
 * override). Creates the table first so callers needn't.
 *
 * The trim runs on every call rather than once per minute: the Durable Object
 * batches successful dispatches, so calls are rare, and a windowed trim let a
 * burst inside one minute grow the table far past `retention`.
 *
 * One statement per row rather than one multi-row `INSERT`: 17 bound
 * parameters per row would cross workerd's 100-parameter ceiling at six rows.
 *
 * Not atomic: no synchronous transaction works on every host (`ShardHost.transaction`
 * is async, and a Durable Object rejects raw `BEGIN`/`COMMIT`). So a failing insert
 * does not stop the rest: every row is attempted, an error row behind a failed
 * success still lands, the trim always runs, and the first failure is rethrown
 * afterwards. A failed row is simply missing; the rest keep dispatch order in `seq`.
 * A failing trim is rethrown too, and leaves the table above `retention` until the
 * next call's trim.
 *
 * A `SHARD_UNAVAILABLE` refusal is different: the Node host refuses SQL issued
 * outside an open transaction's task before the statement runs, so nothing of the
 * refused row landed and a later retry can write it. The append stops at the first
 * refused row, skips the trim (it would be refused too) and returns without
 * throwing; rows from that index on were not written, and nothing before it is
 * written twice when the caller retries only those. A non-transient failure earlier
 * in the same call is then not rethrown; its row is simply counted as consumed.
 * @returns how many of `rows`, from the start, were consumed (written, or dropped by
 * a non-transient failure); `rows.length` unless a refusal stopped the append
 */
const appendRequestLogRows = (sql: SqlExec, rows: ReadonlyArray<RequestLogRowValues>, options: { retention?: number } = {}): number => {
    if (rows.length === 0) {
        return 0;
    }

    try {
        ensureRequestLogTable(sql);
    } catch (error) {
        if (isShardRefusal(error)) {
            return 0;
        }

        throw error;
    }

    let failure: { error: unknown } | undefined;

    for (const [index, row] of rows.entries()) {
        try {
            runSql(
                sql,
                `INSERT INTO "${REQUEST_LOG_TABLE}"
                    (ts, function_path, shard_key, user_id, identity, args, outcome, error_message, error_fingerprint, trace_id, deployment_id, version_tag, duration_ms, tables_read, tables_written, cache_hit, subscriptions_rerun, data_source_env, data_source_seq)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                ...row,
            );
        } catch (error) {
            if (isShardRefusal(error)) {
                return index;
            }

            failure ??= { error };
        }
    }

    runSql(
        sql,
        `DELETE FROM "${REQUEST_LOG_TABLE}" WHERE seq <= (SELECT MAX(seq) - ? FROM "${REQUEST_LOG_TABLE}")`,
        options.retention ?? REQUEST_LOG_RETENTION,
    );

    if (failure !== undefined) {
        throw failure.error;
    }

    return rows.length;
};

/**
 * Emit one structured request event to `console` so Cloudflare's Workers Logs /
 * Logpush pipeline carries it to external sinks (SIEMs) — PLAN3 §3.3. This does
 * NOT reimplement a transport: it produces a richer, lunora-attributed event and
 * lets CF's existing trace-log pipe ship it. The event mirrors the durable
 * `__lunora_reqlog__` row (function path, shard, user, outcome, duration, tables
 * read/written, cache hit), with `args`, `identity`, AND `error` redacted
 * exactly like the durable write so no raw PII/secret reaches the log pipeline.
 *
 * An `error` outcome goes to `console.error` (surfacing at error level in the
 * trace so a SIEM can alert on it); everything else to `console.log`. The
 * `source: "lunora"` / `type: "request"` envelope lets a consumer filter these
 * events out of the raw Workers-trace firehose. `captureRaw` (dev only) skips
 * redaction, mirroring the durable write. Best-effort by contract — the caller
 * wraps it so a serialization hiccup can never fail the served request.
 */
const emitRequestLogEvent = (entry: AppendRequestLogEntry, options: RequestLogWriteOptions = {}): void => {
    const captureRaw = options.captureRaw ?? false;
    const event = {
        args: entry.redactedArgs === undefined ? undefined : redactedValue(entry.redactedArgs, captureRaw),
        cacheHit: entry.cacheHit,
        dataSource: entry.dataSource,
        // Deploy attribution on EVERY invocation, so "did this start with a
        // specific deploy?" is a group-by in the Workers Logs Query Builder
        // rather than a correlation against a deploy timeline. Requires the
        // `version_metadata` binding; absent from the event when unbound.
        deploymentId: entry.deploymentId,
        durationMs: entry.durationMs,
        error: entry.errorMessage === undefined ? undefined : redactArgs(entry.errorMessage, captureRaw),
        function: entry.functionPath,
        identity: entry.identity === undefined ? undefined : redactedValue(entry.identity, captureRaw),
        outcome: entry.outcome,
        // Search Cloudflare Traces / Workers Logs by it to reach the platform's
        // view of this request. Absent off the edge.
        rayId: entry.rayId,
        shard: entry.shardKey,
        source: REQUEST_LOG_EVENT_SOURCE,
        tablesRead: entry.tablesRead ?? [],
        tablesWritten: entry.tablesWritten ?? [],
        // The join key on the far side: a SIEM receiving this event and an OTLP
        // collector receiving the same dispatch's spans can only be correlated
        // through the trace id, so emitting it here is most of the point of
        // recording it at all.
        traceId: entry.traceId,
        ts: entry.ts,
        type: "request",
        userId: entry.userId,
        versionTag: entry.versionTag,
    };

    const line = JSON.stringify(event);

    if (entry.outcome === "error") {
        // eslint-disable-next-line no-console -- intentional structured event emission into CF Workers Logs / Logpush (PLAN3 §3.3); error outcome at error level.
        console.error(line);
    } else {
        // eslint-disable-next-line no-console -- intentional structured event emission into CF Workers Logs / Logpush (PLAN3 §3.3).
        console.log(line);
    }
};

/**
 * The `ctx.log` event contract (shape + severity union) lives in
 * `shared/log-event.ts` (inlined into each `dist`) so the DO that builds these
 * events and the `@lunora/runtime` sink that consumes them agree by construction.
 * `LogEventInput` is the DO's historical name for the shared `LogEvent`.
 */
type LogEventInput = LogEvent;

/** Stable `type` tag distinguishing a per-call application-log event from the per-dispatch `"request"` event; both share `source: "lunora"`. */
const LOG_EVENT_TYPE = "log";

/**
 * Render `ctx.log.*` arguments into a single display string, the way `console`
 * does: strings pass through verbatim, an `Error` renders as `Name: message`, and
 * everything else is JSON-serialised (with a `String()` fallback for a
 * circular/unserialisable value so rendering never throws). Values are space-joined. This rendered string is what the dev-server
 * terminal shows; the structured `args` array travels alongside it for sinks
 * that want the raw values.
 */
const renderLogMessage = (args: unknown[]): string => args.map((value) => stringifyFieldValue(value)).join(" ");

/**
 * True only for a **plain** object usable as a structured-fields bag — an object
 * literal or a null-prototype bag, not an array, `Error`, `Date`, `Map`, or any
 * class instance. This keeps the ubiquitous console-style idiom
 * `ctx.log.error("failed", err)` on the render path (where the `Error` is shown)
 * instead of misrouting it into the structured branch, where `normalizeLogFields`
 * would find no own enumerable fields and silently drop it.
 */
const isLogFields = (value: unknown): value is LogFields => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return false;
    }

    const proto: unknown = Object.getPrototypeOf(value);

    return proto === Object.prototype || proto === null;
};

/**
 * Split a `ctx.log.<level>(...)` call's raw arguments into a display `message`
 * and optional structured `fields`. The structured form — a message string plus
 * a plain-object fields bag — is matched only for exactly `(string, object)`;
 * every other shape is console-style and rendered whole (so existing
 * `console`-shaped calls are unchanged). Bound `.with(...)` fields merge under
 * the per-call fields (per-call wins); the result is normalized to a fresh bag
 * of JSON-safe primitives, or `undefined` when empty (see `normalizeLogFields`).
 * An `Error` in the fields keeps its stack and `cause` chain: a log line is where
 * a caller logs an error to read it later. Its own fields are copied too (an HTTP
 * client error's `config.headers`), which the caller never chose to log, so each
 * logged Error's record has its credentials masked by key before it is written:
 * the fields reach the Studio buffer, `sink.onLog` and the archive as they are.
 */
const parseLogArgs = (args: unknown[], boundFields?: LogFields): { fields?: LogFields; message: string } => {
    if (args.length === 2 && typeof args[0] === "string" && isLogFields(args[1])) {
        return { fields: normalizeLogFields(args[1], boundFields, "full", maskCredentials), message: args[0] };
    }

    return { fields: normalizeLogFields(undefined, boundFields, "full", maskCredentials), message: renderLogMessage(args) };
};

/**
 * Emit one application-log event from a `ctx.log.*` call to `console`, tagged
 * `{ source: "lunora", type: "log" }` so the CLI / Vite formatter can pretty-print
 * it in the dev terminal and a Logpush/SIEM consumer can filter it out of the
 * raw Workers-trace firehose.
 *
 * Only the rendered `message` is emitted here, NOT the structured `args` array:
 * the console event rides CF Workers Logs / Logpush to prod, and shipping raw,
 * un-redacted arg objects on a `source: "lunora"` line a SIEM is told to trust
 * would be a surprising PII/secret surface. The raw `args` stay on the in-process
 * `sink.onLog` path (`recordUserLog`), which the operator opts into and controls.
 * `message` already carries the developer's rendered values, exactly like a raw
 * `console.log` line.
 *
 * `error`/`fatal` go to `console.error`, `warn` to `console.warn` (so they
 * surface at the right level in the trace); every other level to `console.log`.
 *
 * Structured `fields` (plus `traceId`/`spanId` for correlation) ARE emitted here
 * — they are intentional metadata a log pipeline filters on, unlike raw `args`.
 * Unlike `args`, `fields` IS redacted before it rides this console line — a
 * developer can attach anything to a fields bag (`ctx.log.info("charged",
 * { email, cardLast4 })`), and this is the one line that's told to a SIEM as
 * trustworthy, exactly like the request-log `args`/`identity`/`error` columns.
 * `options.captureRaw` (dev only) skips it, mirroring every other redaction
 * point in this module; the sole current caller (`ShardDO.recordUserLog`)
 * doesn't yet thread a dev flag through, so `fields` redacts unconditionally
 * there today — a conservative default, never a correctness gap. A field value
 * that can't be serialised (a circular object) would make `JSON.stringify`
 * throw and drop the whole line, so serialisation falls back to a fields-free
 * line rather than losing the event.
 */
const emitLogEvent = (input: LogEventInput, options: RequestLogWriteOptions = {}): void => {
    const captureRaw = options.captureRaw ?? false;
    const payload = {
        fields: input.fields === undefined ? undefined : redactArgs(input.fields, captureRaw),
        function: input.functionPath,
        level: input.level,
        // The rendered message carries whatever the handler logged, and this line
        // is what Workers Logs / Logpush keep — redacted like `fields`.
        message: redactArgs(input.message, captureRaw) as string,
        rayId: input.rayId,
        shard: input.shardKey,
        source: REQUEST_LOG_EVENT_SOURCE,
        spanId: input.spanId,
        traceId: input.traceId,
        ts: input.ts,
        type: LOG_EVENT_TYPE,
        userId: input.userId,
    };

    let line: string;

    try {
        line = JSON.stringify(payload);
    } catch {
        // A non-serialisable field (e.g. circular) must not swallow the line —
        // drop `fields` and emit the rest.
        line = JSON.stringify({ ...payload, fields: undefined });
    }

    if (input.level === "error" || input.level === "fatal") {
        // eslint-disable-next-line no-console -- intentional structured ctx.log event emission into CF Workers Logs / Logpush; error level.
        console.error(line);
    } else if (input.level === "warn") {
        // eslint-disable-next-line no-console -- intentional structured ctx.log event emission into CF Workers Logs / Logpush; warn level.
        console.warn(line);
    } else {
        // eslint-disable-next-line no-console -- intentional structured ctx.log event emission into CF Workers Logs / Logpush.
        console.log(line);
    }
};

/**
 * A prefix / substring test that is not a `LIKE` pattern.
 *
 * Workerd caps `SQLITE_LIMIT_LIKE_PATTERN_LENGTH` at 50 bytes and this table
 * lives in a Durable Object, so `function_path LIKE 'prefix%'` failed the whole
 * read with "LIKE or GLOB pattern too complex" once the prefix passed ~49
 * characters — which a Lunora function path reaches easily
 * (`api/admin/billing/subscriptions/reconcileStripeWebhook` is 54). `substr` and
 * `instr` carry no pattern, so they have no length ceiling, and they take the
 * term literally — which also retires the wildcard escaping this used to need.
 *
 * Both sides go through SQLite's `lower()` because that is the case folding
 * `LIKE` applied and therefore the behaviour callers already have — folding in
 * JS instead would diverge on non-ASCII, where `lower()` is a no-op and
 * `toLowerCase()` is not.
 *
 * `substr`'s length is the term's code-point count (what SQLite counts), not its
 * UTF-16 length, and it is interpolated as an integer literal rather than bound
 * so the comparison stays a plain equality.
 */
const prefixTest = (column: string, term: string): string =>
    // eslint-disable-next-line @typescript-eslint/no-misused-spread -- code points is exactly the unit wanted: SQLite's `substr` counts them, so `term.length` (UTF-16 units) would over-count any astral character and slice a longer prefix than the term.
    `lower(substr(${column}, 1, ${String([...term].length)})) = lower(?)`;

/** Append the scope filters {@link readRequestLog} and {@link readErrorIssues} share (function-path prefix, exact userId/shardKey), each as a bound parameter. */
const pushScopeFilters = (conjuncts: string[], parameters: unknown[], options: { functionPathPrefix?: string; shardKey?: string; userId?: string }): void => {
    if (options.functionPathPrefix !== undefined && options.functionPathPrefix !== "") {
        conjuncts.push(prefixTest("function_path", options.functionPathPrefix));
        parameters.push(options.functionPathPrefix);
    }

    if (options.userId !== undefined && options.userId !== "") {
        conjuncts.push("user_id = ?");
        parameters.push(options.userId);
    }

    if (options.shardKey !== undefined && options.shardKey !== "") {
        conjuncts.push("shard_key = ?");
        parameters.push(options.shardKey);
    }
};

/** Shape of one persisted row, before it's mapped back to a {@link RequestLogEntry}. */
interface RequestLogRow {
    args: null | string;
    cache_hit: null | number;
    data_source_env: null | string;
    data_source_seq: null | number;
    deployment_id: null | string;
    duration_ms: number;
    error_message: null | string;
    function_path: string;
    identity: null | string;
    outcome: string;
    seq: number;
    shard_key: null | string;
    subscriptions_rerun: number;
    tables_read: string;
    tables_written: string;
    trace_id: null | string;
    ts: number;
    user_id: null | string;
    version_tag: null | string;
}

/** The correlation and provenance columns of a row, each key present only when its column is set. */
const attributionOf = (row: RequestLogRow): Pick<RequestLogEntry, "dataSource" | "deploymentId" | "traceId" | "versionTag"> => {
    return {
        ...(row.trace_id === null ? {} : { traceId: row.trace_id }),
        ...(row.deployment_id === null ? {} : { deploymentId: row.deployment_id }),
        ...(row.version_tag === null ? {} : { versionTag: row.version_tag }),
        ...(row.data_source_env === null || row.data_source_seq === null
            ? {}
            : { dataSource: { changelogSeq: row.data_source_seq, environment: row.data_source_env } }),
    };
};

/** Parse a JSON string array column back to `string[]`, tolerating a malformed/empty value. */
const decodeTables = (text: string): string[] => {
    try {
        const value = JSON.parse(text) as unknown;

        return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
    } catch {
        return [];
    }
};

/** Parse a stored `identity` JSON blob back into an object, tolerating a malformed value rather than throwing on a read — the field is simply omitted, not replaced with a placeholder. */
const decodeIdentity = (raw: string): Record<string, unknown> | undefined => {
    try {
        const value = JSON.parse(raw) as unknown;

        return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
    } catch {
        return undefined;
    }
};

/** Parse a stored `args` JSON blob back into the redacted-args value, tolerating a malformed value rather than throwing on a read — the field is simply omitted, not replaced with a placeholder. */
const decodeRedactedArgs = (raw: string): unknown => {
    try {
        return JSON.parse(raw) as unknown;
    } catch {
        return undefined;
    }
};

/**
 * Read request-log entries, AND-combining the supplied filters (function-path
 * prefix, exact userId/shardKey/outcome, and a table-touched match against the
 * read OR written table sets), up to `limit` (clamped to [1, 10000]). Each value
 * is a bound parameter, so no filter can inject SQL. Creates the table first so
 * reads on a never-logged shard return `[]` instead of throwing. Mirrors
 * `readAuditLog`/`readCdcChanges`.
 *
 * **Ordering follows `sinceSeq`.** Without a cursor this is a "show me the tail"
 * read and returns NEWEST FIRST, which is what the studio's Logs tab renders.
 * With `sinceSeq` it is forward paging and returns OLDEST FIRST, starting at the
 * cursor: descending there silently loses rows, because `ORDER BY seq DESC LIMIT
 * n` answers "the newest n after the cursor", so a consumer that advances to the
 * largest returned `seq` skips everything between `sinceSeq` and that page
 * whenever more than `limit` rows accumulated between polls — the more traffic
 * the shard takes, the more it drops.
 */
const readRequestLog = (sql: SqlExec, options: ReadRequestLogOptions = {}): RequestLogEntry[] => {
    ensureRequestLogTable(sql);

    const limit = Math.max(1, Math.min(options.limit ?? REQUEST_LOG_RETENTION, 10_000));

    const conjuncts: string[] = ["seq > ?"];
    const parameters: unknown[] = [options.sinceSeq ?? 0];

    pushScopeFilters(conjuncts, parameters, options);

    if (options.outcome !== undefined) {
        conjuncts.push("outcome = ?");
        parameters.push(options.outcome);
    }

    if (options.tableTouched !== undefined && options.tableTouched !== "") {
        // Tables are stored as a JSON string array (e.g. `["a","b"]`), so a
        // quoted-substring test matches an exact table name without colliding on
        // a prefix (`"posts"` never matches inside `"posts_archive"`).
        const needle = JSON.stringify(options.tableTouched);

        conjuncts.push("(instr(lower(tables_read), lower(?)) > 0 OR instr(lower(tables_written), lower(?)) > 0)");
        parameters.push(needle, needle);
    }

    parameters.push(limit);

    // See the ordering paragraph above: a cursored read pages FORWARD from it.
    const direction = options.sinceSeq === undefined ? "DESC" : "ASC";

    const rows = runSql<RequestLogRow>(
        sql,
        `SELECT seq, ts, function_path, shard_key, user_id, identity, args, outcome, error_message, trace_id, deployment_id, version_tag, duration_ms, tables_read, tables_written, cache_hit, subscriptions_rerun, data_source_env, data_source_seq
         FROM "${REQUEST_LOG_TABLE}" WHERE ${conjuncts.join(" AND ")} ORDER BY seq ${direction} LIMIT ?`,
        ...parameters,
    ).toArray();

    return rows.map((row): RequestLogEntry => {
        const base: RequestLogEntry = {
            durationMs: row.duration_ms,
            functionPath: row.function_path,
            outcome: row.outcome === "error" ? "error" : "ok",
            seq: row.seq,
            subscriptionsReRun: row.subscriptions_rerun,
            tablesRead: decodeTables(row.tables_read),
            tablesWritten: decodeTables(row.tables_written),
            ts: row.ts,
        };

        if (row.shard_key !== null) {
            base.shardKey = row.shard_key;
        }

        if (row.user_id !== null) {
            base.userId = row.user_id;
        }

        if (row.identity !== null) {
            const identity = decodeIdentity(row.identity);

            if (identity !== undefined) {
                base.identity = identity;
            }
        }

        if (row.args !== null) {
            const redactedArgs = decodeRedactedArgs(row.args);

            if (redactedArgs !== undefined) {
                base.redactedArgs = redactedArgs;
            }
        }

        if (row.error_message !== null) {
            base.errorMessage = row.error_message;
        }

        if (row.cache_hit !== null) {
            base.cacheHit = row.cache_hit === 1;
        }

        return { ...base, ...attributionOf(row) };
    });
};

/**
 * Group the recent `error`-outcome request-log rows into stable **Issues**.
 *
 * A pure read-side aggregation over the bounded readout — no new storage beyond
 * the `error_fingerprint` column, no transport (see the module docstring): it
 * reads the recent `error` rows and folds them by grouping hash, matching the
 * grouping a cloud Incident uses. `@lunora/fingerprint`'s `fingerprintError`
 * canonical hash is `functionPath :: bucket(message)`, which collapses
 * per-occurrence noise — a route-scanner sweep (`/wp-admin`, `/.env`), a
 * per-request id in the message (`user 12345 not found`) — onto one Issue.
 * Container crashes fold in too, since they land as `error` rows under
 * `functionPath: "container:<name>"`.
 *
 * The grouping hash used per row is `row.error_fingerprint` when present —
 * computed by {@link buildRequestLogRow} from the RAW message, before
 * redaction, at write time — falling back to recomputing `fingerprintError`
 * from the stored (redacted) `error_message` only for a row written before that
 * column existed. `title`/`culprit` are always (re)computed from the stored
 * message here, so they track whatever `sampleMessage` shows (redacted, for a
 * post-migration row). A pre-migration fallback row's stored `error_message` is
 * itself still the original raw text (this redaction fix and the
 * `error_fingerprint` column ship together, so no row has a redacted message
 * without also having a stored hash), so its recomputed hash matches history —
 * it doesn't actually re-bucket in practice, but even if some future change
 * broke that invariant the blast radius is bounded: `__lunora_reqlog__` caps at
 * `REQUEST_LOG_RETENTION` rows per shard and ages out fast.
 *
 * Rows come back in `seq` (insert) order, which is NOT `ts` order: a container
 * lifecycle row carries the caller's envelope `ts`, so an out-of-order or
 * clock-skewed push can land an older-`ts` row at a higher `seq`. The
 * representative `title`/`sampleMessage` are therefore tracked by maximum `ts`,
 * not by first sighting, so they always describe the same occurrence `lastSeen`
 * points at. `culprit` needs no such tracking — it is derived from
 * `functionPath` alone, which is invariant across a group. Result is ordered
 * most-recently-active first.
 *
 * This projects only the four columns grouping needs (`function_path`,
 * `error_message`, `error_fingerprint`, `ts`) instead of going through
 * {@link readRequestLog}'s full 14-column hydrate + per-row `JSON.parse` of
 * args/identity/tables — none of which the fold reads. The `getIssues`
 * subscription carries the admin wildcard, so it re-runs on every write-flush;
 * keeping this read lean matters.
 */

/**
 * Join each derived Issue with its persisted triage state, in place. A hash with
 * no state row keeps the implicit `open` default; otherwise status/assignee/
 * severity/`stateUpdatedAt` are folded in — with the auto-reopen rule: a
 * `resolved` Issue that erred again AFTER it was resolved surfaces as `open` (a
 * regression, so the fix isn't silently undone), while `ignored` stays sticky.
 */
const applyIssueStates = (sql: SqlExec, issues: Map<string, ErrorIssue>): void => {
    const states = readIssueStates(sql, [...issues.keys()]);

    for (const issue of issues.values()) {
        const state = states.get(issue.hash);

        if (state === undefined) {
            continue;
        }

        issue.stateUpdatedAt = state.updatedAt;

        if (state.assignee !== undefined) {
            issue.assignee = state.assignee;
        }

        if (state.severity !== undefined) {
            issue.severity = state.severity;
        }

        issue.status = state.status === "resolved" && issue.lastSeen > state.updatedAt ? "open" : state.status;
    }
};

const readErrorIssues = (sql: SqlExec, options: ReadIssuesOptions = {}): ErrorIssue[] => {
    ensureRequestLogTable(sql);

    const limit = Math.max(1, Math.min(options.limit ?? REQUEST_LOG_RETENTION, 10_000));

    const conjuncts: string[] = ["outcome = 'error'"];
    const parameters: unknown[] = [];

    pushScopeFilters(conjuncts, parameters, options);

    parameters.push(limit);

    const rows = runSql<{ error_fingerprint: null | string; error_message: null | string; function_path: string; ts: number }>(
        sql,
        `SELECT function_path, error_message, error_fingerprint, ts
         FROM "${REQUEST_LOG_TABLE}" WHERE ${conjuncts.join(" AND ")} ORDER BY seq DESC LIMIT ?`,
        ...parameters,
    ).toArray();

    const issues = new Map<string, ErrorIssue>();
    /** `ts` of the row currently supplying each Issue's `title`/`sampleMessage`. */
    const sampleTs = new Map<string, number>();

    for (const row of rows) {
        const message = row.error_message ?? "";
        // `culprit`/`title` always come from the stored (possibly redacted)
        // message, so they stay consistent with `sampleMessage`; the grouping
        // `hash` prefers the write-time value captured from the RAW message
        // (see the docstring above) and only falls back to this recomputation
        // for a row with no stored fingerprint. It runs only where its result is
        // read: that row, the first row of a group, and a newer sample.
        let fingerprint: ReturnType<typeof fingerprintError> | undefined;
        const fingerprintOf = (): ReturnType<typeof fingerprintError> => {
            fingerprint ??= fingerprintError({ functionPath: row.function_path, message });

            return fingerprint;
        };
        const hash = row.error_fingerprint ?? fingerprintOf().hash;
        const existing = issues.get(hash);

        if (existing === undefined) {
            const { culprit, title } = fingerprintOf();

            // `status` seeds to `open`; the persisted-state fold below overrides it.
            issues.set(hash, { count: 1, culprit, firstSeen: row.ts, hash, lastSeen: row.ts, sampleMessage: message, status: "open", title });
            sampleTs.set(hash, row.ts);

            continue;
        }

        existing.count += 1;
        existing.firstSeen = Math.min(existing.firstSeen, row.ts);
        existing.lastSeen = Math.max(existing.lastSeen, row.ts);

        // Strictly newer only, so a `ts` tie keeps the higher-`seq` (later-written) row.
        if (row.ts > (sampleTs.get(hash) ?? Number.NEGATIVE_INFINITY)) {
            sampleTs.set(hash, row.ts);
            existing.sampleMessage = message;
            existing.title = fingerprintOf().title;
        }
    }

    // Fold in the persisted triage state, batched over the folded hash set so the
    // subscription's per-flush re-run stays a single extra `WHERE hash IN (...)`.
    applyIssueStates(sql, issues);

    const folded = [...issues.values()];
    const filtered = options.status === undefined ? folded : folded.filter((issue) => issue.status === options.status);

    return filtered.toSorted((a, b) => b.lastSeen - a.lastSeen);
};

export {
    appendRequestLogRows,
    buildRequestLogRow,
    createSensitiveScope,
    emitLogEvent,
    emitRequestLogEvent,
    ensureRequestLogTable,
    maskSensitiveArgs,
    NO_SENSITIVE_SCOPE,
    parseLogArgs,
    readErrorIssues,
    readRequestLog,
    redactArgs,
    redactCredentials,
    renderLogMessage,
    REQUEST_LOG_RETENTION,
    REQUEST_LOG_TABLE,
    SENSITIVE_ARG_MASK,
    sensitiveNames,
    sensitiveValues,
};
export type {
    AppendRequestLogEntry,
    ErrorIssue,
    IssuesResult,
    LogEventInput,
    ReadIssuesOptions,
    ReadRequestLogOptions,
    RequestLogDataSource,
    RequestLogEntry,
    RequestLogResult,
    RequestLogRowValues,
    RequestLogWriteOptions,
    RequestOutcome,
    SensitiveScope,
};
export { type ContextLogLevel } from "../../../shared/log-event";
