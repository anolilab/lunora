import { LunoraError } from "@lunora/errors";

import extendContext from "./extend-context";
import type { Middleware, MiddlewareNext } from "./types";

/**
 * Shared onion executor for a middleware chain. Each middleware receives `next`,
 * which advances to the following link; a `{ ctx }` argument shallow-merges into
 * the context handed to the rest of the chain. Calling `next()` twice for the
 * same link is a programming error and throws (`lastIndex` tripwire) — the one
 * guard both the builder's `.use()` chain and the plugin-middleware composer
 * must share so they behave identically.
 *
 * Resolving WITHOUT calling `next()` throws too: returning `ctx` would skip every later `.use()`
 * (`rls()`, `mask()`, `storageRules()`) and run the handler against the unwrapped `ctx.db`, a silent
 * authorization bypass. To deny, THROW (`LunoraError("FORBIDDEN")`); to change the context,
 * `return next({ ctx })`. A `next()` that is never awaited is covered too (see `next` below).
 *
 * `terminal` runs when the chain is exhausted, with the fully accumulated
 * context: the builder returns it verbatim; the plugin composer hands it to the
 * surrounding builder's own `next` so the composed unit is transparent.
 */
const runMiddlewareChain = async (
    middlewares: ReadonlyArray<Middleware<unknown, unknown>>,
    baseContext: unknown,
    terminal: (context: unknown) => unknown,
): Promise<unknown> => {
    let lastIndex = -1;

    const dispatch = async (index: number, context: unknown): Promise<unknown> => {
        if (index <= lastIndex) {
            throw new LunoraError("INTERNAL", "middleware next() called multiple times");
        }

        lastIndex = index;

        const middleware = middlewares[index];

        if (!middleware) {
            return terminal(context);
        }

        // A holder rather than a plain `let`: the field is written inside `next`,
        // and control-flow analysis would otherwise pin a local to its
        // initializer and read the check below as statically true.
        const downstream: { promise: Promise<unknown> | undefined } = { promise: undefined };

        const next = ((options?: { ctx: Record<string, unknown> }) => {
            downstream.promise = dispatch(index + 1, options?.ctx ? extendContext(context, options.ctx) : context);

            return downstream.promise;
        }) as MiddlewareNext<unknown>;

        const result = await middleware({ ctx: context, next });

        if (downstream.promise === undefined) {
            throw new LunoraError(
                "INTERNAL",
                `middleware at position ${String(index)} resolved without calling next(): every later .use() step (rls/mask/storageRules) and the handler's context were skipped. Return next() — or next({ ctx }) to extend the context — and throw to deny.`,
            );
        }

        // Await the rest of the chain unconditionally, INCLUDING when the
        // middleware already awaited it and swallowed a rejection.
        //
        // `void next(); return ctx;` satisfied the check above while the chain
        // resolved early — the handler then ran against a context the later
        // `.use()` steps had not finished building, and a downstream rejection
        // detached into an unhandled rejection.
        //
        // Re-throwing something a middleware deliberately caught is the point,
        // not a cost. The terminal here only BUILDS the context
        // (`(context) => context` in the builder; the composer forwards to its
        // surrounding `next`) and the handler runs after this resolves — so a
        // rejection reaching here is never a handler error a middleware might
        // legitimately recover from. It is a later middleware refusing: an
        // `rls()` denial, or this very guard firing one link down. Letting a
        // link swallow that and return a fallback context is the authorization
        // bypass this function exists to prevent.
        await downstream.promise;

        return result;
    };

    return dispatch(0, baseContext);
};

export default runMiddlewareChain;
