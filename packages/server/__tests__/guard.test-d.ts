/**
 * Compile-time only: included by `tsc --noEmit`, never run. See `types.test-d.ts` for why the chains sit in a function.
 */
import type { GuardOptions, QueryCtx } from "../src/index";
import { initLunora, v } from "../src/index";

type Assert<T extends true> = T;
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- canonical type-equality idiom, as in types.test-d.ts
type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;

const check = (): unknown[] => {
    const proofs: true[] = [];
    const values: unknown[] = [];
    const c = initLunora.dataModel<Record<string, never>>().create();
    const member = async ({ args, ctx }: GuardOptions<{ channelId: string }>): Promise<{ role: "admin" | "member" }> => {
        return { role: args.channelId === ctx.auth.userId ? "admin" : "member" };
    };

    const list = c.query
        .input({ channelId: v.string(), limit: v.number() })
        .guard(member)
        .query(({ args, ctx, grant }) => {
            proofs.push(
                true satisfies Assert<Equal<(typeof grant)["role"], "admin" | "member">>,
                true satisfies Assert<Equal<(typeof args)["limit"], number>>,
                true satisfies Assert<Equal<(typeof ctx)["db"], QueryCtx["db"]>>,
            );

            values.push(
                // @ts-expect-error -- the result is shared, so the handler has no caller to read
                ctx.auth,
                // @ts-expect-error -- as above
                ctx.ip,
            );

            return args.limit;
        });

    proofs.push(true satisfies Assert<Equal<(typeof list)["kind"], "query">>);

    // A guard that returns nothing adds nothing.
    c.query
        .guard(() => undefined)
        .guard(() => {
            return { tenant: "acme" };
        })
        .query(({ grant }) => {
            proofs.push(true satisfies Assert<Equal<(typeof grant)["tenant"], string>>);

            return null;
        });

    // @ts-expect-error -- the guard needs an argument this query does not declare
    c.query.guard(member);

    // @ts-expect-error -- a stream runs for one caller
    values.push(c.query.guard(() => undefined).stream);

    return [...proofs, ...values];
};

export default check;
