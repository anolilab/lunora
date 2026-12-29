type Handler = { handler: (ctx: unknown, args: Record<string, unknown>) => Promise<unknown> };

type Run = (reference: unknown, args?: Record<string, unknown>) => Promise<unknown>;

/** The `module:name` a generated function reference points at. */
export const referenceOf = (reference: unknown): string => (reference as { __lunoraRef: string }).__lunoraRef;

/** The action context the edge runs with: each reference runs its real handler, from `handlers` by `module:name`, on `ctx`. */
export const bridgeFor = (handlers: Record<string, unknown>, ctx: unknown): Record<"runAction" | "runMutation" | "runQuery", Run> => {
    const run: Run = async (reference, args = {}) => {
        const fn = handlers[referenceOf(reference)] as Handler | undefined;

        if (!fn) {
            throw new Error(`bridge: no handler for ${referenceOf(reference)}`);
        }

        return fn.handler(ctx, args);
    };

    return { runAction: run, runMutation: run, runQuery: run };
};
