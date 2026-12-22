/**
 * `lunora doctor`'s service-binding check (plan 457). A Worker the app reaches
 * through a `services[]` binding needs no public URL, so a declared service
 * that still serves on `*.workers.dev` with no route of its own is open to the
 * internet for nothing — the default an HMAC-era service keeps.
 */
import { dirname, join } from "node:path";

import type { ServiceBindingIR, ServiceIdentityIR } from "@lunora/codegen";
import { readServiceBindings, resolveServiceIdentity } from "@lunora/codegen";
import { readDevVariablesRecord } from "@lunora/config";

import { CALLER_KEYS_VARIABLE, KEY_ID_VARIABLE, parseCallerKeys } from "../../../../../shared/service-call-token";
import { devVariablesFileFor } from "../../util/dev-variables-file";
import type { Finding } from "./handler";

/**
 * The variables of one `.dev.vars` file: none when the file is absent, which is the dev loop's normal state for a service
 * whose keys are not in the tree. A file that exists but cannot be read (a directory, a permission) is reported, because
 * skipping it would pass the identity check on keys nobody looked at.
 */
const readVariables = (directory: string, file: string, findings: Finding[]): Record<string, string> | undefined => {
    const path = join(directory, file);

    try {
        return readDevVariablesRecord(path);
    } catch (error: unknown) {
        findings.push({
            code: "service-identity-vars-unreadable",
            fix: `Make ${path} a readable file, or remove it.`,
            level: "warn",
            message: `${path} could not be read (${error instanceof Error ? error.message : String(error)}), so its service identity keys were not checked.`,
        });

        return undefined;
    }
};

/**
 * A variable that is set to a real value. The scaffold's placeholder is an angle-bracketed word (`<your-service-key-id>`), the
 * unfilled state the secrets check already reports. Only that shape counts: a whole key list is JSON, and an app whose name
 * happens to be a placeholder word (`todo`) is still a filled list.
 */
const filled = (variables: Record<string, string> | undefined, name: string): string | undefined => {
    const value = variables?.[name]?.trim();

    return value === undefined || value === "" || (value.startsWith("<") && value.endsWith(">")) ? undefined : value;
};

/** One finding per thing wrong with a `LUNORA_SERVICE_CALLER_KEYS` the runtime would refuse part of or all of. */
const reportKeyProblems = (where: string, problems: ReadonlyArray<string>, findings: Finding[]): void => {
    for (const problem of problems) {
        findings.push({
            code: "service-identity-config",
            fix: 'Write it as JSON: { "<app>": [{ "kid": "<key id>", "key": "<public key from lunora services keygen>" }] }.',
            level: "fail",
            message: `${where}: ${problem}`,
        });
    }
};

const resolveIdentity = (cwd: string, services: ReadonlyArray<ServiceBindingIR>, findings: Finding[]): ServiceIdentityIR | undefined => {
    try {
        return resolveServiceIdentity(cwd, services);
    } catch (error: unknown) {
        findings.push({
            code: "service-identity-config",
            fix: "Add `name` to the app's wrangler.jsonc, or set `serviceApp` in lunora.config; write `incomingCalls` as `app: true` entries.",
            level: "fail",
            message: error instanceof Error ? error.message : String(error),
        });

        return undefined;
    }
};

/**
 * Both ends of a signed service call. A call carries a token only if the calling app holds a signing key, and the callee only
 * accepts it if it lists the matching public key, so each end's `.dev.vars` is read for the other's half. A missing file is
 * skipped: production values are not in the tree, so this is the dev loop's check.
 *
 * The keys themselves are `LUNORA_SERVICE_*` secrets the ordinary `.dev.vars` check already reports unfilled.
 */
const checkServiceIdentity = (cwd: string, file: string, findings: Finding[]): void => {
    const { services } = readServiceBindings(cwd);
    const identity = resolveIdentity(cwd, services, findings);

    if (identity === undefined) {
        return;
    }

    const own = readVariables(cwd, file, findings);
    const keyId = filled(own, KEY_ID_VARIABLE);

    for (const service of services.filter((entry) => entry.identity !== undefined)) {
        const calleeVariables = readVariables(dirname(service.wranglerPath), file, findings);
        const calleeKeys = filled(calleeVariables, CALLER_KEYS_VARIABLE);

        if (keyId === undefined || calleeKeys === undefined) {
            continue;
        }

        const parsed = parseCallerKeys(calleeKeys);

        reportKeyProblems(`service ${service.name}`, parsed.problems, findings);

        if (!(parsed.keys.get(identity.app) ?? []).some((entry) => entry.kid === keyId)) {
            findings.push({
                code: "service-identity-key-unlisted",
                fix: `Add this app's public key under "${identity.app}" with the id ${keyId} to the service's ${CALLER_KEYS_VARIABLE}. Keep the key pair this app signs with: a new \`lunora services keygen\` makes a different pair, whose private half must then replace LUNORA_SERVICE_SIGNING_KEY here.`,
                level: "warn",
                message: `service ${service.name} does not list key ${keyId} for ${identity.app} in ${CALLER_KEYS_VARIABLE}, so it will refuse this app's calls (SERVICE_TOKEN_INVALID).`,
            });
        }
    }

    const ownKeys = filled(own, CALLER_KEYS_VARIABLE);

    if (own === undefined || identity.incomingCalls === undefined) {
        return;
    }

    const parsed = parseCallerKeys(ownKeys ?? "{}");

    reportKeyProblems("this app", ownKeys === undefined ? [] : parsed.problems, findings);

    for (const caller of identity.incomingCalls) {
        if ((parsed.keys.get(caller) ?? []).length === 0) {
            findings.push({
                code: "service-identity-caller-key-missing",
                fix: `Add ${caller}'s public key to ${CALLER_KEYS_VARIABLE}: ask the app that signs as ${caller} for the line it printed (\`lunora services keygen --app ${caller}\` makes a new pair, which that app must then sign with).`,
                level: "warn",
                message: `incomingCalls accepts ${caller}, but ${CALLER_KEYS_VARIABLE} holds no usable key for it, so its calls are refused.`,
            });
        }
    }
};

/**
 * WARN (`service-workers-dev`) for each declared service, and each of its
 * environments, that leaves `workers_dev` on (wrangler's default without
 * routes) and declares no route. A service with a route is public on purpose
 * and owns its own auth there. A declaration codegen rejects is codegen's to
 * report, so it is skipped here.
 */
const checkServices = (cwd: string, environment: string | undefined, findings: Finding[]): void => {
    // The selected environment's own file, as the other `.dev.vars` checks read it. A name that is no file (reported there) has none to check.
    const file = devVariablesFileFor(environment);

    if (file !== undefined) {
        checkServiceIdentity(cwd, file, findings);
    }

    for (const service of readServiceBindings(cwd).services) {
        for (const scope of service.publicScopes) {
            const where = scope === "" ? "" : ` (env.${scope})`;

            findings.push({
                code: "service-workers-dev",
                // This check reads only the service's wrangler config. A custom domain is often
                // attached outside it (Alchemy's `alchemy.run.ts`, the dashboard), so a
                // Worker can be publicly reachable here without this file showing a route. The
                // advice therefore never says the binding is the only way in: turning off
                // workers.dev is safe only when no public route exists, and internal auth stays.
                fix: `If ${service.name} has no public route (custom domain or route, including ones set outside ${service.wranglerPath}), set \`"workers_dev": false\`${where}. Keep its internal auth (HMAC) either way.`,
                level: "warn",
                message: `service ${service.name} (${service.worker}) has no route in its wrangler config and still serves on workers.dev${where}; a custom domain set elsewhere would also be public.`,
            });
        }
    }
};

export default checkServices;
