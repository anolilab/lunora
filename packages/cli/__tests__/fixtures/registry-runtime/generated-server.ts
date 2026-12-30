/**
 * Runtime stand-in for `#lunora/_generated/server.js` — the module codegen emits
 * into a real project, which does not exist inside this package.
 *
 * `registry/tsconfig.json` already TYPE-checks the shipped items against
 * `registry/lunora-generated-server.d.ts`; that stub is declarations only, so
 * nothing can RUN an item. This one is the runtime half: the builders are the
 * identity, so `internalAction.input(…).action(handler)` evaluates to `handler`
 * and a test can invoke it directly with its own `{ args, ctx }`. A `.guard()` is
 * not dropped as a `.use()` is: it runs first, so a test of who may read still
 * tests that.
 *
 * Wired in by `packages/cli/vitest.config.ts`'s `resolve.alias`.
 */

type Options = Record<string, unknown>;
type Guard = (options: Options) => unknown;

interface Builder {
    action: (handler: unknown) => unknown;
    guard: (check: Guard) => Builder;
    input: (schema: unknown) => Builder;
    mutation: (handler: unknown) => unknown;
    query: (handler: unknown) => unknown;
    use: (middleware: unknown) => Builder;
}

const builder = (guards: ReadonlyArray<Guard> = []): Builder => {
    return {
        action: (handler) => handler,
        guard: (check) => builder([...guards, check]),
        input: () => builder(guards),
        mutation: (handler) => handler,
        query: (handler) =>
            guards.length === 0
                ? handler
                : async (options: Options) => {
                      let grant = {};

                      for (const check of guards) {
                          grant = { ...grant, ...((await check(options)) as object | undefined) };
                      }

                      return (handler as Guard)({ ...options, grant });
                  },
        use: () => builder(guards),
    };
};

/** Chainable no-op validator: the items only ever build these, never run them. */
interface ValidatorStub {
    max: (limit: number) => ValidatorStub;
}

const validator = (): ValidatorStub => {
    const self: ValidatorStub = { max: () => self };

    return self;
};

const v = {
    array: (): ValidatorStub => validator(),
    boolean: (): ValidatorStub => validator(),
    id: (): ValidatorStub => validator(),
    literal: (): ValidatorStub => validator(),
    null: (): ValidatorStub => validator(),
    number: (): ValidatorStub => validator(),
    object: (): ValidatorStub => validator(),
    optional: (): ValidatorStub => validator(),
    record: (): ValidatorStub => validator(),
    string: (): ValidatorStub => validator(),
    union: (): ValidatorStub => validator(),
};

const action = builder();
const internalAction = builder();
const internalMutation = builder();
const mutation = builder();
const query = builder();

export { action, internalAction, internalMutation, mutation, query, v };
