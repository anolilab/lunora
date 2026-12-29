/**
 * Reconcile the `services[]` entries for the sibling Workers declared in
 * `lunora.config` `services` (plan 457), top level and in every `env.<name>`
 * block the app's wrangler config declares (`services` is non-inheritable).
 *
 * Lunora owns an entry it wrote, recorded in `package.json` `lunora.services`
 * (scope → binding names, like `lunora.queueTuning`): an owned entry follows
 * its declaration and goes when the declaration does. Every other entry is
 * hand-written and never touched — one that claims a declared service's
 * binding is reported, not overwritten.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import type { ServiceBindingIR } from "@lunora/codegen";

import { compareCodeUnits } from "../../../../shared/compare-code-units";
import { applyModify } from "../jsonc-edit";
import type { Manifest } from "./lunora-manifest";
import { canonical, recordManifestKey } from "./lunora-manifest";
import { readWranglerJsonc } from "./wrangler-path";
import type { ReconcileStep, WranglerShape } from "./wrangler-shape";

/** The `package.json` `lunora` key holding the binding names this reconciler wrote, per scope. */
const SERVICES_RECORD = "services";

/** The top-level scope's key in the record; an env block's is `env.<name>.services`. */
const TOP_LEVEL_SCOPE = "services";

/**
 * The dev-only config the SvelteKit / Nuxt `wrangler dev` sidecar runs. Its
 * worker owns the `ShardDO` the actions run in, so its `services[]` needs the
 * same bindings; recorded under {@link DEV_CONFIG_SCOPE}.
 */
const DEV_CONFIG = "wrangler.dev.jsonc";

const DEV_CONFIG_SCOPE = "dev:services";

/** Scope (`services` / `env.<name>.services` / `dev:services`) → the binding names Lunora wrote there. */
type OwnedServices = Record<string, string[]>;

interface ServiceEntry {
    binding?: unknown;
    entrypoint?: unknown;
    service?: unknown;
}

type ServicesShape = WranglerShape & { services?: ReadonlyArray<ServiceEntry | null | undefined> };

/**
 * The entry Lunora writes for `service` in `environment` (top level when `undefined`). An env copy takes the
 * entrypoint its top-level entry names when the declaration names none: a hand-written top-level
 * `entrypoint` (e.g. an internal `WorkerEntrypoint` rather than the public `fetch`) must not be dropped there.
 */
const entryFor = (service: ServiceBindingIR, environment: string | undefined, inheritedEntrypoint: string | undefined): Record<string, string> => {
    const worker = environment === undefined ? service.worker : (service.envWorkers[environment] ?? `${service.worker}-${environment}`);
    const entrypoint = service.entrypoint ?? (environment === undefined ? undefined : inheritedEntrypoint);

    return { binding: service.binding, ...(entrypoint === undefined ? {} : { entrypoint }), service: worker };
};

const bindingOf = (entry: ServiceEntry | null | undefined): string => (typeof entry?.binding === "string" ? entry.binding : "");

/** One scope's `services[]` brought in line with the declarations. */
const reconcileScope = (
    text: string,
    path: ReadonlyArray<string>,
    current: ReadonlyArray<ServiceEntry | null | undefined>,
    declared: ReadonlyArray<ServiceBindingIR>,
    owned: ReadonlySet<string>,
    environment: string | undefined,
    topLevelEntrypoints: ReadonlyMap<string, string>,
): ReconcileStep & { owned: string[] } => {
    const scope = path.join(".");
    const desired = new Map(declared.map((service) => [service.binding, entryFor(service, environment, topLevelEntrypoints.get(service.binding))]));
    const handWritten = current.filter((entry) => !owned.has(bindingOf(entry)));
    const handWrittenBindings = new Set(handWritten.map((entry) => bindingOf(entry)));
    const previous = new Map(current.filter((entry) => owned.has(bindingOf(entry))).map((entry) => [bindingOf(entry), entry]));
    // A hand-written entry wins over a declaration of the same binding.
    const ours = [...desired].filter(([binding]) => !handWrittenBindings.has(binding));
    const next = [...handWritten, ...ours.map(([, entry]) => entry)];
    const added = ours.filter(([binding]) => !previous.has(binding)).map(([binding, entry]) => `${scope}/${binding} → ${entry.service ?? ""}`);
    const updated = [
        ...ours
            .filter(([binding, entry]) => previous.has(binding) && canonical(previous.get(binding)) !== canonical(entry))
            .map(([binding]) => `${scope}/${binding}`),
        ...[...previous.keys()].filter((binding) => !desired.has(binding)).map((binding) => `${scope}/${binding} (removed)`),
    ];
    const warnings = handWritten
        .filter((entry) => desired.has(bindingOf(entry)) && canonical(entry) !== canonical(desired.get(bindingOf(entry))))
        .map(
            (entry) =>
                `${scope}: the hand-written "${bindingOf(entry)}" entry is left as is — remove it to let lunora.config \`services\` manage that binding.`,
        );
    const changed = added.length > 0 || updated.length > 0;
    // An emptied list goes rather than lingering as `[]`.
    const written = next.length === 0 ? undefined : next;

    return {
        added,
        owned: ours.map(([binding]) => binding).toSorted(compareCodeUnits),
        text: changed ? applyModify(text, path, written) : text,
        updated,
        warnings,
    };
};

/** The recorded ownership, or `{}` (owning nothing) when it is absent or not a map of scope → binding names. */
const readOwnedServices = (manifest: Manifest | undefined): OwnedServices => {
    const recorded = manifest?.lunora?.[SERVICES_RECORD];

    if (typeof recorded !== "object" || recorded === null || Array.isArray(recorded)) {
        return {};
    }

    return Object.fromEntries(
        Object.entries(recorded).filter((scope): scope is [string, string[]] => Array.isArray(scope[1]) && scope[1].every((name) => typeof name === "string")),
    );
};

/**
 * The service bindings Lunora wrote in one config scope (`[]` for the top level, `["env", name]` for an
 * environment) — the ones that run locally beside the app in dev. Each scope records its own ownership, since an
 * environment's `services[]` does not inherit the top level's.
 */
const ownedServiceBindings = (manifest: Manifest | undefined, scope: ReadonlyArray<string> = []): ReadonlySet<string> =>
    new Set(readOwnedServices(manifest)[[...scope, TOP_LEVEL_SCOPE].join(".")]);

/** The service bindings Lunora wrote into {@link DEV_CONFIG}'s top level, which run locally beside the sidecar's worker. */
const ownedDevConfigServiceBindings = (manifest: Manifest | undefined): ReadonlySet<string> => new Set(readOwnedServices(manifest)[DEV_CONFIG_SCOPE]);

/**
 * Bring the top-level and every `env.<name>` `services[]` in line with
 * `declared`. Returns the step plus the ownership to record once the config is
 * written (see {@link recordOwnedServices}).
 */
const reconcileServices = (
    text: string,
    parsed: ServicesShape,
    declared: ReadonlyArray<ServiceBindingIR>,
    recorded: OwnedServices,
): ReconcileStep & { owned: OwnedServices } => {
    const scopes: { current: ReadonlyArray<ServiceEntry | null | undefined>; environment?: string; path: string[] }[] = [
        { current: parsed.services ?? [], path: [TOP_LEVEL_SCOPE] },
        ...Object.entries(parsed.env ?? {}).map(([environment, block]) => {
            return { current: (block as ServicesShape | undefined)?.services ?? [], environment, path: ["env", environment, "services"] };
        }),
    ];
    const step: ReconcileStep & { owned: OwnedServices } = { added: [], owned: {}, text, updated: [], warnings: [] };
    // The entrypoints the hand-written top-level `services[]` entries name, by binding, for the env copies to
    // inherit. An owned top-level entry is rewritten from its declaration, so its old entrypoint must not leak.
    const ownedTopLevel = new Set(recorded[TOP_LEVEL_SCOPE]);
    const topLevelEntrypoints = new Map<string, string>();

    for (const entry of parsed.services ?? []) {
        if (typeof entry?.binding === "string" && typeof entry.entrypoint === "string" && !ownedTopLevel.has(entry.binding)) {
            topLevelEntrypoints.set(entry.binding, entry.entrypoint);
        }
    }

    for (const { current, environment, path } of scopes) {
        const key = path.join(".");
        const result = reconcileScope(step.text, path, current, declared, new Set(recorded[key]), environment, topLevelEntrypoints);

        step.text = result.text;
        step.added.push(...result.added);
        step.updated?.push(...(result.updated ?? []));
        step.warnings?.push(...(result.warnings ?? []));

        if (result.owned.length > 0) {
            step.owned[key] = result.owned;
        }
    }

    return step;
};

/** The planned rewrite of the project's {@link DEV_CONFIG}: `text` is what it should hold, `original` what it holds now. */
interface DevConfigServicesPlan {
    added: string[];
    original: string;
    owned: OwnedServices;
    path: string;
    /** What was recorded for the dev config before this plan, kept when its write fails. */
    previouslyOwned: OwnedServices;
    text: string;
    updated: string[];
    warnings: string[];
}

/**
 * Plan the top-level `services[]` of the project's {@link DEV_CONFIG}, when it
 * has one, in line with `declared`. Writes nothing: the caller writes `text`
 * once it differs from `original`. Returns the labels and the ownership to merge
 * into the record (empty when there is no such file).
 */
const planDevConfigServices = (projectRoot: string, declared: ReadonlyArray<ServiceBindingIR>, recorded: OwnedServices): DevConfigServicesPlan => {
    const path = join(projectRoot, DEV_CONFIG);
    const previous = recorded[DEV_CONFIG_SCOPE];
    const previouslyOwned: OwnedServices = previous === undefined || previous.length === 0 ? {} : { [DEV_CONFIG_SCOPE]: previous };
    const unchanged = { added: [], original: "", path, previouslyOwned, text: "", updated: [], warnings: [] };

    // Nothing declared and nothing of ours to remove.
    if (declared.length === 0 && recorded[DEV_CONFIG_SCOPE] === undefined) {
        return { ...unchanged, owned: {} };
    }

    const { parsed, text } = existsSync(path) ? readWranglerJsonc<ServicesShape>(path) : { parsed: undefined, text: "" };

    if (parsed === undefined) {
        // Absent or unreadable: nothing to reconcile, but what was owned stays owned for the next pass.
        return { ...unchanged, owned: previouslyOwned };
    }

    const step = reconcileScope(text, ["services"], parsed.services ?? [], declared, new Set(recorded[DEV_CONFIG_SCOPE]), undefined, new Map());

    return {
        added: step.added,
        original: text,
        owned: step.owned.length > 0 ? { [DEV_CONFIG_SCOPE]: step.owned } : {},
        path,
        previouslyOwned,
        text: step.text,
        updated: step.updated ?? [],
        warnings: (step.warnings ?? []).map((entry) => `${DEV_CONFIG} ${entry}`),
    };
};

/** Record `owned`, dropping the key once nothing is owned. */
const recordOwnedServices = (manifest: Manifest, owned: OwnedServices): void => {
    recordManifestKey(manifest, SERVICES_RECORD, Object.keys(owned).length === 0 ? undefined : owned);
};

export type { DevConfigServicesPlan, OwnedServices };
export { DEV_CONFIG, ownedDevConfigServiceBindings, ownedServiceBindings, planDevConfigServices, readOwnedServices, reconcileServices, recordOwnedServices };
