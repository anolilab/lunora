import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { JURISDICTION_STRICT_VAR, pinToJurisdiction, recordRuntimeEnvironment, resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";

/** What the local workerd throws from `namespace.jurisdiction(...)`. */
const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";

interface FakeNamespace {
    calls: string[];
    jurisdiction?: (jurisdiction: "eu" | "fedramp" | "us") => FakeNamespace;
    name: string;
}

/** A namespace that, like the local runtime, throws when asked to pin. */
const throwingNamespace = (message = WORKERD_ERROR): FakeNamespace => {
    const namespace: FakeNamespace = {
        calls: [],
        jurisdiction: (jurisdiction) => {
            namespace.calls.push(jurisdiction);

            throw new Error(message);
        },
        name: "unpinned",
    };

    return namespace;
};

/** A namespace that implements the pin and hands back a distinct view. */
const pinningNamespace = (): FakeNamespace => {
    const pinned: FakeNamespace = { calls: [], name: "pinned" };
    const namespace: FakeNamespace = {
        calls: [],
        jurisdiction: (jurisdiction) => {
            namespace.calls.push(jurisdiction);

            return pinned;
        },
        name: "unpinned",
    };

    return namespace;
};

const label = { label: "@lunora/test" };

describe("pinToJurisdiction", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    describe("a namespace whose runtime cannot pin (local workerd)", () => {
        it.each([{ WORKER_ENV: "development" }, { NODE_ENV: "test" }, { CF_ENV: "local", WORKER_ENV: "development" }])(
            "skips the pin in development (%j) and warns exactly once",
            (env) => {
                expect.assertions(5);

                const namespace = throwingNamespace();
                const other = throwingNamespace();

                expect(pinToJurisdiction(namespace, "eu", { ...label, env })).toBe(namespace);
                expect(pinToJurisdiction(other, "eu", { label: "@lunora/other", env })).toBe(other);
                expect(namespace.calls).toStrictEqual(["eu"]);
                expect(warn).toHaveBeenCalledTimes(1);
                expect(warn.mock.calls[0]?.[0]).toMatch(
                    /jurisdiction\("eu"\) was not applied to @lunora\/test.*local runtime does not implement jurisdictions/u,
                );
            },
        );

        it("propagates the error in production, so a deployed worker never runs un-pinned", () => {
            expect.assertions(2);

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", { ...label, env: { WORKER_ENV: "production" } })).toThrow(WORKERD_ERROR);
            expect(warn).not.toHaveBeenCalled();
        });

        it.each([
            ["no env at all", undefined],
            ["an env that names no environment", {}],
            ["a production env that kept a stale NODE_ENV=development", { NODE_ENV: "development", WORKER_ENV: "production" }],
            ["an empty WORKER_ENV", { WORKER_ENV: "" }],
            ["a staging env", { CF_ENV: "staging", WORKER_ENV: "development" }],
        ])("propagates the error for %s", (_name, env) => {
            expect.assertions(2);

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", { ...label, env })).toThrow(WORKERD_ERROR);
            expect(warn).not.toHaveBeenCalled();
        });

        it("propagates the error in development when strict mode is on", () => {
            expect.assertions(2);

            const env = { WORKER_ENV: "development", [JURISDICTION_STRICT_VAR]: "1" };

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", { ...label, env })).toThrow(WORKERD_ERROR);
            expect(warn).not.toHaveBeenCalled();
        });

        it.each([
            ["the JSON number 1", 1],
            ["the JSON boolean true", true],
        ])("propagates the error in development when strict mode is %s from wrangler `vars`", (_name, value) => {
            expect.assertions(1);

            const env = { WORKER_ENV: "development", [JURISDICTION_STRICT_VAR]: value };

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", { ...label, env })).toThrow(WORKERD_ERROR);
        });

        it("skips the pin in development when strict mode is explicitly off", () => {
            expect.assertions(1);

            const namespace = throwingNamespace();

            expect(pinToJurisdiction(namespace, "eu", { ...label, env: { WORKER_ENV: "development", [JURISDICTION_STRICT_VAR]: "0" } })).toBe(namespace);
        });

        it("rethrows an unrelated error from a namespace that does implement the pin, even in development", () => {
            expect.assertions(2);

            const namespace = throwingNamespace("jurisdiction is not valid for this account");

            expect(() => pinToJurisdiction(namespace, "eu", { ...label, env: { WORKER_ENV: "development" } })).toThrow("not valid for this account");
            expect(warn).not.toHaveBeenCalled();
        });

        it.each([`${WORKERD_ERROR} (details)`, `adapter failed: ${WORKERD_ERROR}`, WORKERD_ERROR.toLowerCase(), WORKERD_ERROR.replace(/\.$/u, "")])(
            "rethrows an error that only contains the workerd message, even in development: %s",
            (message) => {
                expect.assertions(2);

                const namespace = throwingNamespace(message);

                expect(() => pinToJurisdiction(namespace, "eu", { ...label, env: { WORKER_ENV: "development" } })).toThrow(message);
                expect(warn).not.toHaveBeenCalled();
            },
        );

        it("tolerates whitespace around the exact workerd message", () => {
            expect.assertions(1);

            const namespace = throwingNamespace(`${WORKERD_ERROR}\n`);

            expect(pinToJurisdiction(namespace, "eu", { ...label, env: { WORKER_ENV: "development" } })).toBe(namespace);
        });

        it("rethrows a thrown value that is not an Error", () => {
            expect.assertions(1);

            const namespace: FakeNamespace = {
                calls: [],
                jurisdiction: () => {
                    // eslint-disable-next-line @typescript-eslint/only-throw-error -- a non-Error rejection is the case under test
                    throw WORKERD_ERROR;
                },
                name: "weird",
            };

            expect(() => pinToJurisdiction(namespace, "eu", { ...label, env: { WORKER_ENV: "development" } })).toThrow(WORKERD_ERROR);
        });
    });

    describe("the skip callback", () => {
        it("fires once when the development fallback is taken", () => {
            expect.assertions(1);

            const onSkip = vi.fn<() => void>();

            pinToJurisdiction(throwingNamespace(), "eu", { ...label, env: { WORKER_ENV: "development" }, onSkip });

            expect(onSkip).toHaveBeenCalledTimes(1);
        });

        it("does not fire when the pin is applied, or when the error is rethrown", () => {
            expect.assertions(2);

            const onSkip = vi.fn<() => void>();

            pinToJurisdiction(pinningNamespace(), "eu", { ...label, env: { WORKER_ENV: "development" }, onSkip });

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", { ...label, env: { WORKER_ENV: "production" }, onSkip })).toThrow(WORKERD_ERROR);
            expect(onSkip).not.toHaveBeenCalled();
        });
    });

    describe("a namespace whose runtime can pin", () => {
        it.each([
            ["development", { WORKER_ENV: "development" }],
            ["production", { WORKER_ENV: "production" }],
            ["strict development", { WORKER_ENV: "development", [JURISDICTION_STRICT_VAR]: "1" }],
            ["no env", undefined],
        ])("pins in %s, and never warns", (_name, env) => {
            expect.assertions(3);

            const namespace = pinningNamespace();
            const result = pinToJurisdiction(namespace, "eu", { ...label, env });

            expect(result.name).toBe("pinned");
            expect(namespace.calls).toStrictEqual(["eu"]);
            expect(warn).not.toHaveBeenCalled();
        });
    });

    describe("an app that declares no jurisdiction", () => {
        it.each([undefined, { WORKER_ENV: "development" }, { WORKER_ENV: "production" }])(
            "returns the namespace untouched and never calls it (env %j)",
            (env) => {
                expect.assertions(3);

                const namespace = throwingNamespace();

                expect(pinToJurisdiction(namespace, undefined, { ...label, env })).toBe(namespace);
                expect(namespace.calls).toStrictEqual([]);
                expect(warn).not.toHaveBeenCalled();
            },
        );
    });

    describe("a namespace with no `.jurisdiction()` method", () => {
        it.each([{ WORKER_ENV: "development" }, { WORKER_ENV: "production" }, undefined])(
            "fails closed with the package name in the message (env %j)",
            (env) => {
                expect.assertions(1);

                const namespace: FakeNamespace = { calls: [], name: "legacy" };

                expect(() => pinToJurisdiction(namespace, "eu", { ...label, env })).toThrow(
                    '@lunora/test: Durable Object namespace does not support jurisdiction("eu") — update @cloudflare/workers-types or remove the jurisdiction option',
                );
            },
        );
    });

    describe("the isolate's recorded environment", () => {
        it("lets a call site with no env follow the Worker's environment", () => {
            expect.assertions(2);

            recordRuntimeEnvironment({ WORKER_ENV: "development" });

            const namespace = throwingNamespace();

            expect(pinToJurisdiction(namespace, "us", label)).toBe(namespace);
            expect(warn).toHaveBeenCalledTimes(1);
        });

        it("stays strict when the recorded environment is production", () => {
            expect.assertions(1);

            recordRuntimeEnvironment({ WORKER_ENV: "production" });

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", label)).toThrow(WORKERD_ERROR);
        });

        it("stays strict when the recorded environment is strict", () => {
            expect.assertions(1);

            recordRuntimeEnvironment({ WORKER_ENV: "development", [JURISDICTION_STRICT_VAR]: "true" });

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", label)).toThrow(WORKERD_ERROR);
        });

        it("is overridden by an explicit env, in both directions", () => {
            expect.assertions(2);

            recordRuntimeEnvironment({ WORKER_ENV: "development" });

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", { ...label, env: { WORKER_ENV: "production" } })).toThrow(WORKERD_ERROR);

            resetJurisdictionPinState();
            recordRuntimeEnvironment({ WORKER_ENV: "production" });

            const namespace = throwingNamespace();

            expect(pinToJurisdiction(namespace, "eu", { ...label, env: { WORKER_ENV: "development" } })).toBe(namespace);
        });

        it("only tightens: a later development record never relaxes a deployed one", () => {
            expect.assertions(1);

            recordRuntimeEnvironment({ WORKER_ENV: "production" });
            recordRuntimeEnvironment({ WORKER_ENV: "development" });

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", label)).toThrow(WORKERD_ERROR);
        });

        it("only tightens: a later non-strict record never relaxes a strict one", () => {
            expect.assertions(1);

            recordRuntimeEnvironment({ WORKER_ENV: "development", [JURISDICTION_STRICT_VAR]: "1" });
            recordRuntimeEnvironment({ WORKER_ENV: "development" });

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", label)).toThrow(WORKERD_ERROR);
        });

        it("tightens the other way too: a deployed record after a development one makes the isolate strict", () => {
            expect.assertions(1);

            recordRuntimeEnvironment({ WORKER_ENV: "development" });
            recordRuntimeEnvironment({ WORKER_ENV: "production" });

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", label)).toThrow(WORKERD_ERROR);
        });

        it("keeps the fallback when every record names development", () => {
            expect.assertions(1);

            recordRuntimeEnvironment({ WORKER_ENV: "development" });
            recordRuntimeEnvironment({ NODE_ENV: "test", WORKER_ENV: "test" });

            const namespace = throwingNamespace();

            expect(pinToJurisdiction(namespace, "eu", label)).toBe(namespace);
        });

        it.each([undefined, null, "development", 1])("records nothing for %j, so the isolate stays strict", (value) => {
            expect.assertions(1);

            recordRuntimeEnvironment(value);

            expect(() => pinToJurisdiction(throwingNamespace(), "eu", label)).toThrow(WORKERD_ERROR);
        });
    });
});
