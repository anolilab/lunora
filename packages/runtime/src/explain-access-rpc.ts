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

const EXPLAIN_ACCESS_OP = "__lunora_admin__:explainAccess";

const OPERATIONS = new Set(["delete", "insert", "read", "update"]);

/** What `fn.rls.explain` accepts: the server's procedure-explain input, as this op fills it in. */
interface ExplainAccessRequest {
    ctx: { auth: { getIdentity: () => Promise<Record<string, unknown> | null>; userId: string | null } };
    identity: { identity: Record<string, unknown> | null; userId: string | null };
    nextRow?: Record<string, unknown>;
    operation: "delete" | "insert" | "read" | "update";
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
        throw badRequest(`\`row\` is required for ${operation}: the ${operation === "insert" ? "inserted" : "current"} row the policies judge`);
    }

    if (operation === "update" && nextRow === undefined) {
        throw badRequest("`nextRow` is required for update: the row after the update, which a request checks too (WITH CHECK)");
    }
};

/** Validate the op's arguments into the explainer's input; `functionPath` is returned beside it. */
const parseExplainAccessArgs = (raw: Record<string, unknown>): { functionPath: string; input: ExplainAccessRequest } => {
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
        throw badRequest("`operation` must be one of read, insert, update, delete");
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

    // eslint-disable-next-line unicorn/no-null -- null is the absent claims, as on a request
    const identity = claims ?? null;

    return {
        functionPath,
        input: {
            // Every request's ctx carries auth, so a policy may read ctx.auth directly; nothing
            // else an upstream middleware adds is available here.
            ctx: { auth: { getIdentity: () => Promise.resolve(identity), userId: caller } },
            identity: { identity, userId: caller },
            operation: operation as ExplainAccessRequest["operation"],
            table,
            ...(row === undefined ? {} : { row }),
            ...(nextRow === undefined ? {} : { nextRow }),
        },
    };
};

/** Build the worker-served handler for {@link EXPLAIN_ACCESS_OP}. */
const buildExplainAccess =
    (deps: ExplainAccessRpcDeps) =>
    async (request: Request, args: Record<string, unknown>): Promise<Response> => {
        // Before parsing, so a caller without a credential learns nothing about the registry.
        deps.assertAdmin(request);

        const { functionPath, input } = parseExplainAccessArgs(args);

        if (functionPath.startsWith("__lunora_")) {
            throw badRequest("cannot explain a reserved function");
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

        const rlsRequired = deps.rlsProtectedTables?.includes(input.table) === true;

        // Same envelope as the shard-served admin ops: `client.query()` reads `decodeWire(body.result)`.
        return Response.json(
            { result: encodeWire(explain(rlsRequired ? { ...input, rlsRequired } : input)) },
            { headers: { "content-type": "application/json" }, status: 200 },
        );
    };

export type { ExplainableFunction, ExplainAccessRequest };
export { buildExplainAccess, EXPLAIN_ACCESS_OP };
