import { LunoraError } from "@lunora/errors";
import type { ReactElement, ReactNode } from "react";
import { createContext, use, useState } from "react";

import useStudioClient from "../../../hooks/use-studio-client";
import { useT } from "../../../i18n/i18n-context";
import { adminRef, callOptions, dispatchByKind, errorMessage, fireAndForget } from "../../../lib/internal";
import restDispatch from "../../../lib/rest-dispatch";
import type { ApiOperation } from "./openapi-model";
import buildRestRequest from "./rest-request";
import { exampleForSchema } from "./schema-view";

/** Terminal/transient states of a single try-it invocation. */
type RunStatus = "error" | "idle" | "running" | "success";

/** Seed the args editor from the operation's argument schema (empty object when none). */
const seedArgs = (operation: ApiOperation): string => JSON.stringify(exampleForSchema(operation.argsSchema) ?? {}, undefined, 2);

/** The shared run state for one operation, consumed by the request controls and the response panel. */
interface OperationRun {
    argsText: string;
    durationMs: null | number;
    error: null | string;
    /** The live reply's HTTP status; `null` before one lands and for an RPC op, whose client reports none. */
    httpStatus: null | number;
    operation: ApiOperation;
    response: unknown;
    send: () => void;
    setArgsText: (value: string) => void;
    setShardKey: (value: string) => void;
    shardKey: string;
    status: RunStatus;
}

const OperationRunContext = createContext<null | OperationRun>(null);

/**
 * Read the current operation's live run state. Must be used inside an
 * {@link OperationRunProvider} (the reference view wraps the centre + right rail
 * in one, so the request console and the response panel share a single run).
 */
const useOperationRun = (): OperationRun => {
    const value = use(OperationRunContext);

    if (value === null) {
        throw new LunoraError("INTERNAL", "useOperationRun must be used within an OperationRunProvider");
    }

    return value;
};

interface OperationRunProviderProps {
    readonly children: ReactNode;
    readonly operation: ApiOperation;
}

/**
 * Owns the live "try it" state for one operation and shares it with both the
 * request console (centre) and the response panel (right rail). Lunora RPC
 * operations dispatch through the kind-appropriate client method
 * (`query` / `mutation` / `action`) by `functionPath`; a plain REST route falls
 * back to a `fetch` of its path. The provider is keyed on the operation by its
 * consumer, so switching operations remounts it with a freshly-seeded editor and
 * a cleared result — no reset effect.
 *
 * This replaces Scalar's embedded "API Client" modal: no portal, no overlay,
 * just in-panel state, so it can never intercept clicks or freeze the studio.
 */
const OperationRunProvider = ({ children, operation }: OperationRunProviderProps): ReactElement => {
    const t = useT();
    const client = useStudioClient();

    const [argsText, setArgsText] = useState<string>(() => seedArgs(operation));
    const [shardKey, setShardKey] = useState<string>("");
    const [status, setStatus] = useState<RunStatus>("idle");
    const [response, setResponse] = useState<unknown>(undefined);
    const [error, setError] = useState<null | string>(null);
    const [durationMs, setDurationMs] = useState<null | number>(null);
    const [httpStatus, setHttpStatus] = useState<null | number>(null);

    const refuse = (message: string): void => {
        setStatus("error");
        setResponse(undefined);
        setDurationMs(null);
        setHttpStatus(null);
        setError(message);
    };

    const send = async (): Promise<void> => {
        let parsedArgs: unknown;

        try {
            parsedArgs = argsText.trim() === "" ? {} : JSON.parse(argsText);
        } catch (parseError) {
            refuse(t("Invalid JSON args: {message}", { message: errorMessage(parseError) }));

            return;
        }

        const request = buildRestRequest(operation, parsedArgs);

        if (request.missing.length > 0) {
            refuse(t("Fill in the path parameters before sending: {names}", { names: request.missing.join(", ") }));

            return;
        }

        if (request.invalid.length > 0) {
            refuse(t("A path parameter cannot be `.` or `..`: {names}", { names: request.invalid.join(", ") }));

            return;
        }

        setStatus("running");
        setError(null);
        setHttpStatus(null);
        const startedAt = performance.now();

        try {
            let ok = true;

            if (operation.functionPath === undefined) {
                const reply = await restDispatch({ httpPath: request.path, method: operation.method }, request.body, client.url, client.getAuthToken());

                ok = reply.ok;
                setResponse(reply.body);
                setHttpStatus(reply.status);
            } else {
                setResponse(await dispatchByKind(client, operation.kind, adminRef(operation.functionPath), parsedArgs, callOptions(shardKey)));
            }

            setDurationMs(Math.round(performance.now() - startedAt));
            setStatus(ok ? "success" : "error");
        } catch (runError) {
            setResponse(undefined);
            setDurationMs(Math.round(performance.now() - startedAt));
            setError(errorMessage(runError));
            setStatus("error");
        }
    };

    const onSend = (): void => {
        fireAndForget(send());
    };

    const value = { argsText, durationMs, error, httpStatus, operation, response, send: onSend, setArgsText, setShardKey, shardKey, status };

    return <OperationRunContext value={value}>{children}</OperationRunContext>;
};

export { OperationRunProvider, useOperationRun };
