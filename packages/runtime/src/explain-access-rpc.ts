/**
 * The `__lunora_admin__:explainAccess` op: whether RLS lets a caller run an
 * operation on a table through a procedure, and which policies decided it.
 *
 * Served at the worker, not a shard: the answer reads only the procedure's
 * policies and touches no stored row, and the worker already holds the function
 * registry. The explaining itself is `@lunora/server`'s, hoisted onto the
 * registered function as `fn.rls.explain` — this module only decodes the
 * request, finds the procedure and encodes the answer, so the Studio, the CLI and
 * the MCP tool all see the one verdict `explainProcedureAccess` computes.
 */
import { decodeWire, encodeWire, isPlainObject } from "@lunora/wire";

import { LunoraError } from "./errors";
import type { IdentityContractLike } from "./identity-resolvers";

const EXPLAIN_ACCESS_OP = "__lunora_admin__:explainAccess";

// `restore` is `ctx.db.restore`: gated by the update policies on the current row only, as the
// writer owns the soft-delete marker it clears and takes no post-image check.
const OPERATIONS = new Set(["delete", "insert", "read", "restore", "update"]);

/** What `fn.rls.explain` accepts: the server's procedure-explain input, as this op fills it in. */
interface ExplainAccessRequest {
    ctx: { auth: { getIdentity: () => Promise<Record<string, unknown> | null>; userId: string | null } };
    identity: { identity: Record<string, unknown> | null; userId: string | null };
    nextRow?: Record<string, unknown>;
    operation: "delete" | "insert" | "read" | "update";
    /** A `restore` operation, explained as the update it is gated as, on a soft-deleted row. */
    restore?: boolean;
    /** {@link ExplainAccessRpcDeps.rlsProtectedTables}, for the tables a relation filter reaches. */
    rlsProtectedTables?: ReadonlyArray<string>;
    /** `table` is one of {@link ExplainAccessRpcDeps.rlsProtectedTables}. */
    rlsRequired?: boolean;
    row?: Record<string, unknown>;
    table: string;
}

/** The part of a registered function this op reads. */
interface ExplainableFunction {
    rls?: { explain?: (input: ExplainAccessRequest) => unknown };
}

interface ExplainAccessRpcDeps {
    /** Throw 403 (`ADMIN_FORBIDDEN`) unless the request carries a valid admin credential. */
    assertAdmin: (request: Request) => void;
    /** The registered function at `functionPath`, loaded when the registry is lazy. */
    getFunction: (functionPath: string) => ExplainableFunction | Promise<ExplainableFunction | undefined> | undefined;

    /**
     * The app's `defineIdentity(...)` contract. A request whose identity fails it never reaches a
     * policy as that caller, so the op refuses to explain one.
     */
    identityContract?: IdentityContractLike;

    /** The schema's table names; absent when the worker was not given them, and then not checked. */
    knownTables?: () => ReadonlyArray<string>;

    /**
     * Codegen's list of the tables an `.rls("required")` schema protects (every table not `.public()`).
     * The worker holds no schema, and without the list a read the guarded `ctx.db` refuses would be
     * explained as allowed.
     */
    rlsProtectedTables?: ReadonlyArray<string>;
}

const badRequest = (message: string): LunoraError => new LunoraError(`explainAccess: ${message}`, { code: "BAD_REQUEST", status: 400 });

const requiredString = (args: Record<string, unknown>, key: string): string => {
    const value = args[key];

    if (typeof value !== "string" || value === "") {
        throw badRequest(`\`${key}\` is required`);
    }

    return value;
};

const optionalObject = (args: Record<string, unknown>, key: string): Record<string, unknown> | undefined => {
    const value = args[key];

    if (value === undefined || value === null) {
        return undefined;
    }

    if (!isPlainObject(value)) {
        throw badRequest(`\`${key}\` must be an object`);
    }

    return value;
};

/**
 * A request always has these rows, and without them a write policy's predicate cannot be judged: the
 * explanation would deny what the request allows.
 */
const assertWriteRows = (operation: string, row: Record<string, unknown> | undefined, nextRow: Record<string, unknown> | undefined): void => {
    if (operation !== "read" && row === undefined) {
        throw badRequest(
            operation === "insert"
                ? "`row` is required for insert: the document the request inserts (a request judges the stored row too, once defaults fill it in)"
                : `\`row\` is required for ${operation}: the current row the policies judge`,
        );
    }

    if (operation === "update" && nextRow === undefined) {
        throw badRequest("`nextRow` is required for update: the row after the update, which a request checks too (WITH CHECK)");
    }
};

/**
 * The claims a policy sees for `caller`, as the worker forwards a request's identity: `userId` is the
 * caller's only id, never a claim, and no claims left is null.
 */
const forwardedClaims = (
    claims: Record<string, unknown> | undefined,
    caller: string | null,
    identityContract: IdentityContractLike | undefined,
): Record<string, unknown> | null => {
    const decoded = Object.fromEntries(Object.entries(claims ?? {}).filter(([key]) => key !== "userId"));

    // A request's resolver checks the claims as decoded, before they cross to the shard as JSON, so the
    // contract judges a Date claim as a Date here too.
    if (identityContract !== undefined && caller !== null) {
        const validation = identityContract.validate({ ...decoded, userId: caller });

        if (!validation.ok) {
            const outcome = identityContract.onInvalid === "reject" ? "is refused (401)" : "runs as the anonymous caller";

            throw badRequest(`the identity fails the app's defineIdentity contract (${validation.error}), so a request with it ${outcome}`);
        }
    }

    // The policies then see the claims as the shard does: a date claim is its string, never a Date.
    let rest: Record<string, unknown>;

    try {
        // eslint-disable-next-line unicorn/prefer-structured-clone -- the JSON round trip is the point: structuredClone keeps a Date a Date
        rest = JSON.parse(JSON.stringify(decoded)) as Record<string, unknown>;
    } catch {
        throw badRequest("`identity` claims must be JSON values: a request forwards them to the shard as JSON");
    }

    // Counted before the round trip, as the worker counts them: a claim that is undefined still makes
    // the shard see an (empty) claims object rather than none.
    // eslint-disable-next-line unicorn/no-null -- null is the absent claims, as on a request
    return Object.keys(decoded).length > 0 ? rest : null;
};

/** Validate the op's arguments into the explainer's input; `functionPath` is returned beside it. */
const parseExplainAccessArgs = (
    raw: Record<string, unknown>,
    identityContract: IdentityContractLike | undefined,
): { functionPath: string; input: ExplainAccessRequest } => {
    let args: Record<string, unknown>;

    // Rows may carry a bigint, a Date or bytes, which reach the worker wire-encoded. A malformed
    // tag or over-deep nesting is the caller's input to fix, not a worker fault.
    try {
        args = decodeWire(raw) as Record<string, unknown>;
    } catch {
        throw badRequest("the arguments are not valid wire-encoded values");
    }

    const functionPath = requiredString(args, "functionPath");
    const table = requiredString(args, "table");
    const operation = requiredString(args, "operation");

    if (!OPERATIONS.has(operation)) {
        throw badRequest("`operation` must be one of read, insert, update, delete, restore");
    }

    const { userId } = args;

    if (userId !== undefined && userId !== null && typeof userId !== "string") {
        throw badRequest("`userId` must be a string");
    }

    const row = optionalObject(args, "row");
    const nextRow = optionalObject(args, "nextRow");

    assertWriteRows(operation, row, nextRow);

    const claims = optionalObject(args, "identity");
    // The anonymous caller when no userId is given: the admin request carries no caller of its own
    // to fall back on. A request never carries claims without a user, so roles in them would grant
    // what no anonymous request can get.
    // eslint-disable-next-line unicorn/no-null -- null is the explainer's anonymous caller
    const caller = typeof userId === "string" && userId !== "" ? userId : null;

    if (caller === null && claims !== undefined) {
        throw badRequest("`identity` claims need a `userId`: the anonymous caller has none");
    }

    const identity = forwardedClaims(claims, caller, identityContract);

    return {
        functionPath,
        input: {
            // Every request's ctx carries auth, so a policy may read ctx.auth directly; nothing
            // else an upstream middleware adds is available here.
            ctx: { auth: { getIdentity: () => Promise.resolve(identity), userId: caller } },
            identity: { identity, userId: caller },
            operation: operation === "restore" ? "update" : (operation as ExplainAccessRequest["operation"]),
            ...(operation === "restore" ? { restore: true } : {}),
            table,
            ...(row === undefined ? {} : { row }),
            ...(nextRow === undefined || operation === "restore" ? {} : { nextRow }),
        },
    };
};

/** Build the worker-served handler for {@link EXPLAIN_ACCESS_OP}. */
const buildExplainAccess =
    (deps: ExplainAccessRpcDeps) =>
    async (request: Request, args: Record<string, unknown>): Promise<Response> => {
        // Before parsing, so a caller without a credential learns nothing about the registry.
        deps.assertAdmin(request);

        const { functionPath, input } = parseExplainAccessArgs(args, deps.identityContract);

        if (functionPath.startsWith("__lunora_")) {
            throw badRequest("cannot explain a reserved function");
        }

        // A table the schema lacks has no policy, so every step would allow what the store refuses.
        if (deps.knownTables !== undefined && !deps.knownTables().includes(input.table)) {
            // Its own code, as an unregistered function has, so a client can point at the field.
            throw new LunoraError(`explainAccess: table "${input.table}" is not in the schema`, { code: "UNKNOWN_TABLE", status: 404 });
        }

        const registered = await deps.getFunction(functionPath);

        if (registered === undefined) {
            throw new LunoraError(`function not registered: ${functionPath}`, { code: "FUNCTION_NOT_FOUND", status: 404 });
        }

        const explain = registered.rls?.explain;

        if (explain === undefined) {
            throw badRequest(
                `"${functionPath}" has no .use(rls(...)) step, so no RLS policy decides its access (on an .rls("required") schema a protected table refuses it)`,
            );
        }

        const { rlsProtectedTables } = deps;
        const guarded =
            rlsProtectedTables === undefined
                ? input
                : { ...input, rlsProtectedTables, ...(rlsProtectedTables.includes(input.table) ? { rlsRequired: true } : {}) };

        // Same envelope as the shard-served admin ops: `client.query()` reads `decodeWire(body.result)`.
        return Response.json({ result: encodeWire(explain(guarded)) }, { headers: { "content-type": "application/json" }, status: 200 });
    };

export type { ExplainableFunction, ExplainAccessRequest };
export { buildExplainAccess, EXPLAIN_ACCESS_OP };
