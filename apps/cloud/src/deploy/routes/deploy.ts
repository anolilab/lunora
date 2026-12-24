/**
 * The deploy core wired to the Worker (`./release-core`, `../release`): what
 * `POST /v1/deploy`, both rollback routes and a git build's release run on.
 *
 * - `POST /v1/deploy` — `deployKey`: the CLI's deploy, streamed as NDJSON.
 * - `POST /v1/deployments/rollback` — `deployKey`: the CLI's rollback.
 * - `POST /v1/rollback` — `session`: the studio's rollback.
 *
 * {@link createDeployRoutes} is built once per router, so its {@link CellScheduler}
 * paces every converge of this Worker instance (≈ per cell) against the
 * account's API budget (§2.5).
 */
import { LunoraError } from "@lunora/errors";

import { api } from "../../../lunora/_generated/api";
import { internal } from "../../../lunora/_generated/internal";
import { captureServerEvent } from "../../analytics/capture";
import { dispatchBuilds, runBuildStage } from "../../builds/control-plane";
import type { BuildJob } from "../../builds/runner-job";
import { runtimeColumn, storedRuntime } from "../../project-runtime";
import type { DeployKind } from "../../provision-contract";
import type { EncryptedSecret } from "../../secrets/select";
import { decryptSecrets } from "../../secrets/select";
import type { TargetDriver } from "../../targets/driver";
import type { Placement, StoredPlacement } from "../../targets/placement";
import { resolvePlacement, targetOf } from "../../targets/placement";
import { resolveTargetDriver } from "../../targets/registry";
import { resolveTelemetryConfig } from "../../telemetry/ingest-key";
import type { ProvisionStep } from "../../telemetry/platform-metrics";
import { recordProvisionFailure } from "../../telemetry/platform-metrics";
import type { StoredAdminToken } from "../admin-token";
import { resolveAdminToken, sealAdminToken } from "../admin-token";
import { HALTED_REFUSAL } from "../halt";
import { handleDeployRequest } from "../handler";
import type { DeployPacer } from "../pacing";
import type { ReleaseDeps } from "../release";
import { rollbackRelease } from "../release";
import type { DeployBackend, DeployHandlerDeps, DeployTarget } from "../release-core";
import { createReleaseStore } from "../release-store";
import type { ConvergeRecorder } from "../worker-classes";
import { recordingDriver } from "../worker-classes";
import type { LunoraActionContext, RouterEnv } from "./shared";
import { jsonError, readJsonObject, rejected, requireContext, strictBearer } from "./shared";

/** The cell this control-plane deployment runs in — the only thing `LUNORA_CELL` decides (`src/targets/placement.ts`). */
const thisCell = (environment: RouterEnv): string => environment.LUNORA_CELL ?? "default";

/** A project's placement, read per project and checked against this control plane's cell. */
export const placementFor = async (context: LunoraActionContext, environment: RouterEnv, organizationId: string, projectId: string): Promise<Placement> =>
    resolvePlacement(await context.runQuery<StoredPlacement>(internal.projects.placement, { organizationId, projectId }), thisCell(environment));

/** Decrypt the project's stored secrets at the edge for the deploy spec (`decryptSecrets`). */
const resolveSecrets =
    (context: LunoraActionContext, environment: RouterEnv): NonNullable<ReleaseDeps["backend"]["resolveSecrets"]> =>
    async ({ key, kind, organizationId, projectId }) =>
        decryptSecrets(
            await context.runQuery<EncryptedSecret[]>(api.secrets.listEncrypted, { deployKey: key, environment: kind, organizationId, projectId }),
            { organizationId, projectId },
            environment.SECRET_ENCRYPTION_KEY,
        );

/**
 * The deploy edge's converge recorder: the class record of each alias's Worker
 * (`src/deploy/worker-classes.ts`), written through internal mutations.
 */
const mutationRecorder = (context: LunoraActionContext): ConvergeRecorder => {
    return {
        begin: async (input) => {
            await context.runMutation(internal.halts.beginConverge, { ...input });
        },
        end: async (input) => {
            await context.runMutation(internal.halts.endConverge, { ...input });
        },
    };
};

/**
 * Every converge the deploy edge runs — deploys, a failed health check's
 * revert, rollbacks, git-build releases — goes through this driver:
 *
 * - The last check before anything lands on an alias's Worker: refuse to
 *   converge onto a halted alias. Deploys, rollbacks and reverts are refused up
 *   front (`deployments.create`, `releaseTarget`, `rollback`), but one already
 *   queued on the pacer when the halt was asked for would otherwise land on top
 *   of the emergency stop's stub.
 * - The converge is recorded, so the classes on the alias's Worker are known to
 *   a later halt and its resume (`recordingDriver`). A record that cannot be
 *   written refuses the converge: it fails closed, so a control-plane D1 write
 *   now gates every converge on a target that drops unbound classes.
 *
 * The halt sweep converges stubs and resumes through its own drivers, never
 * through this one.
 */
export const guardedDriver = (context: LunoraActionContext, driver: TargetDriver): TargetDriver => {
    const recorded = recordingDriver(driver, mutationRecorder(context));

    return {
        ...recorded,
        deploy: async (spec, options) => {
            if (await context.runQuery<boolean>(internal.halts.aliasHalted, { alias: spec.alias })) {
                throw new LunoraError("CONFLICT", HALTED_REFUSAL);
            }

            return recorded.deploy(spec, options);
        },
    };
};

/**
 * Everything re-provisioning a release needs, wired to this request's
 * control-plane context — shared by the deploy core (its automatic revert) and
 * both rollback routes. `undefined` when the cell has no `RELEASES` bucket:
 * without stored releases there is nothing to roll back to, so a deploy is
 * refused rather than shipped unrecoverable.
 */
const releaseDeps = (context: LunoraActionContext, environment: RouterEnv, pacer: DeployPacer): ReleaseDeps | undefined => {
    if (!environment.RELEASES) {
        return undefined;
    }

    return {
        backend: {
            placement: ({ organizationId, projectId }) => placementFor(context, environment, organizationId, projectId),
            releaseTarget: async ({ deploymentId, key, organizationId }) => {
                const row = await context.runQuery<
                    StoredAdminToken & {
                        alias: string;
                        cronSpecs?: string[];
                        kind: DeployKind;
                        liveDeploymentId?: string;
                        projectId: string;
                        runtime?: null | string;
                        target?: string;
                    }
                >(internal.deployments.releaseTarget, { deployKey: key, id: deploymentId, organizationId });
                // Unsealed here, at the edge, exactly as the studio proxy does. The
                // query answered this row only after checking it is in `organizationId`.
                const adminToken = await resolveAdminToken(row, { deploymentId, organizationId }, environment.SECRET_ENCRYPTION_KEY);

                if (!adminToken) {
                    throw new LunoraError("CONFLICT", "this deployment has no usable admin token");
                }

                return {
                    adminToken,
                    alias: row.alias,
                    ...(row.cronSpecs === undefined ? {} : { cronSpecs: row.cronSpecs }),
                    kind: row.kind,
                    ...(row.liveDeploymentId === undefined ? {} : { liveDeploymentId: row.liveDeploymentId }),
                    organizationId,
                    projectId: row.projectId,
                    runtime: storedRuntime(row.runtime),
                    target: targetOf(row.target),
                };
            },
            resolveSecrets: resolveSecrets(context, environment),
            rollbackDeployment: ({ deploymentId, expectedLiveId, key, organizationId }) =>
                context.runMutation<{ scriptName: string; version?: number }>(internal.deployments.rollback, {
                    deployKey: key,
                    ...(expectedLiveId === undefined ? {} : { expectedLiveId }),
                    id: deploymentId,
                    organizationId,
                }),
        },
        driverFor: (placement) => guardedDriver(context, resolveTargetDriver(placement, environment)),
        releases: createReleaseStore(environment.RELEASES),
        // Provision (once per org) the scoped ingest key + hand the tenant its
        // OTLP endpoint/token (src/telemetry/ingest-key).
        pacer,
        resolveTelemetry: (input) => resolveTelemetryConfig(context, environment, input),
    };
};

/** A probe that hangs past this counts as a failed release, not an open request. */
const HEALTH_CHECK_TIMEOUT_MS = 10_000;

/**
 * Probe the project's Worker once the release is on it (GAPS.md A1): any
 * response below 500 counts as healthy (the app may 404 its root route); a
 * network error, a timeout or 5xx fails the release and reverts to the previous one.
 */
const healthCheck = async (url: string): Promise<boolean> => {
    try {
        const response = await fetch(url, { method: "GET", signal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS) });

        return response.status < 500;
    } catch {
        return false;
    }
};

/**
 * Everything the deploy core needs, wired to this request's control-plane
 * context — the ONE wiring both callers share: `POST /v1/deploy`, and a git
 * build's release. `undefined` without the `RELEASES` bucket, for the reason
 * {@link releaseDeps} gives.
 */
export const deployDeps = (context: LunoraActionContext, environment: RouterEnv, pacer: DeployPacer): DeployHandlerDeps | undefined => {
    const release = releaseDeps(context, environment, pacer);

    if (!release) {
        return undefined;
    }

    const cell = thisCell(environment);

    // Fire-and-forget, on the execution context so it outlives the response
    // rather than being cancelled with it. Keyed on the ORGANIZATION: a
    // platform event is about a tenant, not about a person.
    const analytics = (event: string, properties: Record<string, boolean | number | string>): void => {
        environment.__executionCtx?.waitUntil?.(
            captureServerEvent(environment, event, { cell, organizationId: String(properties.organizationId ?? "") }, properties),
        );
    };

    const backend: DeployBackend = {
        ...release.backend,
        // Record the health-checked release live and supersede the previous
        // live release of its alias (GAPS.md A1).
        activateDeployment: async ({ deploymentId, key }) => {
            await context.runMutation(api.deployments.activate, { deployKey: key, id: deploymentId });
        },
        createDeployment: async ({
            adminToken,
            allowDeleteClasses,
            branch,
            cronSpecs,
            expectedPlacement,
            statefulClasses,
            key,
            kind,
            organizationId,
            projectId,
            runtime,
            scriptName,
        }) => {
            const created = await context.runMutation<{ deploymentId: string; previousDeploymentId?: string; version: number }>(api.deployments.create, {
                ...(allowDeleteClasses === undefined ? {} : { allowDeleteClasses }),
                branch,
                statefulClasses,
                ...(cronSpecs && cronSpecs.length > 0 ? { cronSpecs } : {}),
                deployKey: key,
                expectedPlacementRef: expectedPlacement.placementRef,
                expectedTarget: expectedPlacement.target,
                kind,
                organizationId,
                projectId,
                ...runtimeColumn(runtime),
                scriptName,
            });
            // Sealed at the edge for the row just created — the control-plane D1 stores
            // ciphertext + IV (plaintext only in dev without a master key).
            const sealed = await sealAdminToken(adminToken, { deploymentId: created.deploymentId, organizationId }, environment.SECRET_ENCRYPTION_KEY);

            try {
                await context.runMutation(internal.deployments.attachAdminToken, { ...sealed, deployKey: key, id: created.deploymentId, organizationId });
            } catch (error) {
                // A row without the token its Worker gets would deploy into a tenant nothing can administer.
                await context.runMutation(api.deployments.updateStatus, { deployKey: key, id: created.deploymentId, status: "failed" }).catch(() => undefined);

                throw error;
            }

            return created;
        },
        updateStatus: async ({ bundleHash, deploymentId, key, status, url }) => {
            await context.runMutation(api.deployments.updateStatus, { bundleHash, deployKey: key, id: deploymentId, status, url });
        },
        verifyKey: (key) => context.runMutation<DeployTarget | null>(api.deploy_keys.verify, { key }),
    };

    const provisionFailed = (step: ProvisionStep, reason: string): void => {
        recordProvisionFailure(environment.PLATFORM_METRICS, { cell, reason, step });
    };

    const executionContext = environment.__executionCtx;
    const waitUntil = executionContext?.waitUntil?.bind(executionContext);

    return { ...release, analytics, backend, healthCheck, provisionFailed, ...(waitUntil === undefined ? {} : { waitUntil }) };
};

type RouteHandler = (request: Request, environment: RouterEnv) => Promise<Response>;

/** The deploy, rollback and build-dispatch routes over one pacer. */
export const createDeployRoutes = (
    pacer: DeployPacer,
): {
    handleBuildDispatchRoute: RouteHandler;
    handleBuildRunRoute: RouteHandler;
    handleDeployRoute: RouteHandler;
    handleRollbackRoute: RouteHandler;
    handleSessionRollbackRoute: RouteHandler;
} => {
    const handleDeployRoute: RouteHandler = async (request, environment) => {
        const deps = deployDeps(requireContext(environment), environment, pacer);

        if (!deps) {
            return jsonError(500, "the RELEASES bucket is not configured; a deploy without a stored release could never be rolled back");
        }

        return handleDeployRequest(request, deps);
    };

    /**
     * Roll a project back to a retained release: re-provision its stored bundle
     * onto the alias's Worker, then record it live (GAPS.md A1). `key` is the
     * deploy key, or `undefined` for the studio, whose member session authorizes.
     */
    const rollback = async (request: Request, environment: RouterEnv, key: string | undefined): Promise<Response> => {
        const release = releaseDeps(requireContext(environment), environment, pacer);

        if (!release) {
            return jsonError(500, "the RELEASES bucket is not configured");
        }

        const body = await readJsonObject(request);

        if (!body) {
            return jsonError(400, "invalid JSON body");
        }

        const { deploymentId, organizationId } = body;

        if (typeof deploymentId !== "string" || !deploymentId || typeof organizationId !== "string" || !organizationId) {
            return jsonError(400, "deploymentId and organizationId are required");
        }

        try {
            const result = await rollbackRelease({ deploymentId, key, organizationId }, release);

            return Response.json({ ok: true, ...result });
        } catch (error) {
            return rejected(error, "rollback failed");
        }
    };

    return {
        /**
         * `POST /v1/builds/dispatch` — claim queued git builds and hand each to
         * its build runner (GAPS.md A3). Called in-process by the Worker's own
         * every-minute `scheduled()` (`drainBuildQueue` in
         * `src/sweeps/scheduled.ts`), which is what hands it the request-scoped
         * Lunora context every route runs on. Admin-token gated by the router's
         * admin table, like every other platform-internal route.
         */
        handleBuildDispatchRoute: async (_request, environment) => Response.json(await dispatchBuilds({ context: requireContext(environment), environment })),

        /**
         * `POST /v1/builds/run` — run one half of a build (`{ job, stage }`),
         * called in-process by its build runner's alarm (`src/builds/runner-do.ts`).
         * A route, and not code in the runner, because a build's mutations and
         * its release need the Lunora context and this Worker's bindings, which
         * a route is handed. Admin-token gated by the router's admin table; the
         * body is the runner's own.
         */
        handleBuildRunRoute: async (request, environment) => {
            const body = await readJsonObject(request);
            const job: unknown = body?.["job"];
            const stage: unknown = body?.["stage"];

            if (
                typeof job !== "object" ||
                job === null ||
                (stage !== "build" && stage !== "build-interrupted" && stage !== "release" && stage !== "interrupted")
            ) {
                return jsonError(400, "job and stage are required");
            }

            const context = requireContext(environment);

            // The job is the runner's own, handed back unchanged on an admin-token call; only its shape is checked here.
            return Response.json(await runBuildStage({ context, deploy: deployDeps(context, environment, pacer), environment }, job as BuildJob, stage));
        },
        handleDeployRoute,
        // POST /v1/deployments/rollback — the CLI's rollback, deploy-key authorized.
        handleRollbackRoute: async (request, environment) => {
            const key = strictBearer(request);

            return key ? rollback(request, environment, key) : jsonError(401, "missing bearer deploy key");
        },
        // POST /v1/rollback — the studio's rollback, under the caller's member session.
        handleSessionRollbackRoute: (request, environment) => rollback(request, environment, undefined),
    };
};
