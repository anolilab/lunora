/**
 * Pin a Durable Object namespace to a data-residency jurisdiction, once, for
 * every package that does it.
 *
 * The pin is `namespace.jurisdiction("eu")`. The local runtime (workerd under
 * `wrangler dev`, miniflare and `@cloudflare/vitest-plugin`) does not implement
 * it and throws `Jurisdiction restrictions are not implemented in workerd.`, so
 * without a guard an app that declares `.jurisdiction("eu")` cannot run locally
 * at all: every shard, scheduler and registry call throws.
 *
 * ## The rule
 *
 * 1. Always attempt the real pin first. That is the feature detection: a runtime
 *    that implements jurisdictions pins, in development as anywhere else, with no
 *    version sniffing.
 * 2. When the call throws that exact "not implemented in workerd" error **and** the
 *    Worker's `env` names a development environment ({@link isDevelopmentEnvironment})
 *    **and** strict mode is off, use the un-pinned namespace and log one line per
 *    isolate saying so (the notice is deduplicated on the isolate's global, so a worker
 *    and a container lifecycle handler in separate isolates each log it once).
 * 3. Every other failure rethrows. That includes the same error in a deployed
 *    Worker, an unrelated error from a runtime that does implement the pin, and a
 *    namespace without a `.jurisdiction()` method at all (an old `workers-types`
 *    or a bad test double). A deployed Worker never silently runs un-pinned.
 *
 * "Development" is the repo's one definition (`shared/dev-environment.ts`): at
 * least one of `CF_ENV`, `ENVIRONMENT`, `NODE_ENV`, `WORKER_ENV` is set and every
 * one that is set names a dev or test environment. `lunora dev`, the Vite and
 * Rspack plugins and celld set `WORKER_ENV=development`; a Worker that sets none
 * is production, so a missing variable fails closed.
 *
 * Set `LUNORA_JURISDICTION_STRICT=1` to rethrow in development too, for a team
 * that wants to catch a pin that cannot be honoured early, or that runs a workerd
 * which does implement it and wants a regression to be loud.
 *
 * ## Where the environment comes from
 *
 * A call site passes `env` when it has one. The rest read the record
 * {@link recordRuntimeEnvironment} keeps per isolate: `createWorker` records the
 * Worker's `env` before it pins anything, and a Durable Object class records its
 * own on construction. A site that has neither sees no development signal and
 * stays strict.
 *
 * Like the sibling `shared/*` helpers this is inlined by each consumer's bundler,
 * so keep it dependency-free (relative imports of other `shared/` files only). A
 * consumer must drop `outDir`/`rootDir` from its `tsconfig.json` (TS6059).
 */
import { getAppJurisdiction } from "./app-jurisdiction";
import { isDevelopmentEnvironment } from "./dev-environment";
import { isEnvEnabled } from "./env-flag";

/** Cloudflare Durable Object data-residency jurisdiction (widening union). */
type PinJurisdiction = "eu" | "fedramp" | "us";

/**
 * The jurisdiction an app-level client pins to: the caller's own value when it passes one, else the one
 * the app declared on its schema (the generated worker records it with `declareAppJurisdiction`).
 *
 * - a jurisdiction string: that one, always. An explicit option wins over the declaration.
 * - `false`: none. The un-pinned namespace, for an app that already holds data there and wants to keep
 *   addressing it. The only way to opt out of the declared default.
 * - `undefined`: the declared one, or none when the app declared none.
 *
 * Only for callers that choose a namespace by hand (`createShardClient`, a hand-written worker, the
 * scheduler and container clients). The generated worker always passes its jurisdiction explicitly, and
 * DO-backed auth never follows the declaration: pinning it moves users into a new, empty object, which
 * the schema must acknowledge (`{ pinAuth: true }`).
 */
const resolveJurisdiction = (explicit: PinJurisdiction | false | undefined): PinJurisdiction | undefined =>
    explicit === false ? undefined : (explicit ?? getAppJurisdiction());

/** The env var that turns the development fallback off, so an unpinnable namespace throws everywhere. */
const JURISDICTION_STRICT_VAR = "LUNORA_JURISDICTION_STRICT";

/**
 * The message workerd's open-source build throws from `namespace.jurisdiction(...)`, matched in full and case-sensitively:
 * an error that merely contains the phrase (an adapter wrapping it, a different failure) is not this error and must
 * not be swallowed.
 */
const UNSUPPORTED_IN_WORKERD = /^Jurisdiction restrictions are not implemented in workerd\.$/u;

interface RuntimeEnvironment {
    /** `env` names a development environment. */
    development: boolean;
    /** `LUNORA_JURISDICTION_STRICT` is on. */
    strict: boolean;
}

const ENVIRONMENT_KEY = Symbol.for("lunora:runtime-environment");
const NOTICE_KEY = Symbol.for("lunora:jurisdiction-pin-skipped");

// `Symbol.for` slots, so copies of this file inlined into separate bundles of ONE isolate still share one record and one notice.
// Separate isolates have separate globals: each keeps its own record and logs its own notice.
// Each key has its own value type, so a swapped key or a wrong-typed write does not compile and a read needs no cast.
interface PinSlots {
    [ENVIRONMENT_KEY]?: RuntimeEnvironment;
    [NOTICE_KEY]?: true;
}

const slot = globalThis as unknown as PinSlots;

/**
 * `LUNORA_JURISDICTION_STRICT` as a string (`"1"`, `"true"`, …, the shared flag spellings) or as the JSON `1` / `true`
 * a wrangler `vars` block can hold: a strict flag that is ignored would let a pin fall back silently.
 */
const isStrictFlag = (value: unknown): boolean => value === true || value === 1 || isEnvEnabled(value);

const describeEnvironment = (env: unknown): RuntimeEnvironment => ({
    development: isDevelopmentEnvironment(env),
    strict: isStrictFlag((env as Record<string, unknown> | null | undefined)?.[JURISDICTION_STRICT_VAR]),
});

/**
 * Remember this isolate's environment for the call sites that have no `env` in hand.
 *
 * The record only ever tightens. A Worker's `env` does not change within an isolate, but a host can build several
 * workers in one (a test pool, a composed app), and a later development worker must not relax the policy a strict or
 * deployed one set: an env-less call site cannot tell whose pin it is making, so it follows the strictest of them. A
 * call site that has its own `env` passes it and is judged by that alone.
 *
 * Anything that is not an object records nothing, which leaves the isolate strict.
 */
const recordRuntimeEnvironment = (env: unknown): void => {
    if (typeof env !== "object" || env === null) {
        return;
    }

    const next = describeEnvironment(env);
    const previous = slot[ENVIRONMENT_KEY];

    slot[ENVIRONMENT_KEY] = previous === undefined ? next : { development: previous.development && next.development, strict: previous.strict || next.strict };
};

const currentEnvironment = (env: unknown): RuntimeEnvironment =>
    env === undefined ? (slot[ENVIRONMENT_KEY] ?? { development: false, strict: false }) : describeEnvironment(env);

interface PinOptions {
    /** The Worker's `env`. Omit it to use the isolate's recorded environment. */
    env?: unknown;
    /** Who is pinning, as the package name or what the namespace is: `@lunora/scheduler`, `SHARD`. Names the warning and the error. */
    label: string;
    /** Called when the development fallback is taken, so the caller can tell a skipped pin from an applied one. */
    onSkip?: () => void;
}

/** The namespace shape this needs: an optional `.jurisdiction()` returning the same type. */
interface PinnableNamespace<Namespace> {
    jurisdiction?: (jurisdiction: PinJurisdiction) => Namespace;
}

const noticeSkipped = (label: string, jurisdiction: PinJurisdiction): void => {
    if (slot[NOTICE_KEY]) {
        return;
    }

    slot[NOTICE_KEY] = true;

    // eslint-disable-next-line no-console -- the one line that says the residency pin is off locally
    console.warn(
        `[lunora] jurisdiction("${jurisdiction}") was not applied to ${label}: the local runtime does not implement jurisdictions, so every Durable Object namespace runs un-pinned in development. A deployed Worker still pins, and fails if it cannot. Set ${JURISDICTION_STRICT_VAR}=1 to fail here instead.`,
    );
};

/**
 * `namespace` restricted to `jurisdiction`, or `namespace` itself when
 * `jurisdiction` is `undefined`. See the module comment for when the pin may be
 * skipped; it never is outside development.
 */
const pinToJurisdiction = <Namespace extends PinnableNamespace<Namespace>>(
    namespace: Namespace,
    jurisdiction: PinJurisdiction | undefined,
    options: PinOptions,
): Namespace => {
    if (jurisdiction === undefined) {
        return namespace;
    }

    if (typeof namespace.jurisdiction !== "function") {
        throw new TypeError(
            `${options.label}: Durable Object namespace does not support jurisdiction("${jurisdiction}") — update @cloudflare/workers-types or remove the jurisdiction option`,
        );
    }

    try {
        return namespace.jurisdiction(jurisdiction);
    } catch (error) {
        const { development, strict } = currentEnvironment(options.env);

        if (!development || strict || !(error instanceof Error) || !UNSUPPORTED_IN_WORKERD.test(error.message.trim())) {
            throw error;
        }

        noticeSkipped(options.label, jurisdiction);
        options.onSkip?.();

        return namespace;
    }
};

/** Forget the recorded environment and the one-time notice. Tests only. */
const resetJurisdictionPinState = (): void => {
    delete slot[ENVIRONMENT_KEY];
    delete slot[NOTICE_KEY];
};

export { JURISDICTION_STRICT_VAR, pinToJurisdiction, recordRuntimeEnvironment, resetJurisdictionPinState, resolveJurisdiction };
export type { PinJurisdiction, PinOptions };
