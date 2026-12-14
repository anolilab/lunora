import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import { stubByName } from "../src/sibling-channel";

const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";

const stub = { fetch: async () => new Response("ok") };

const localRuntimeNamespace = () => {
    return {
        get: () => stub,
        idFromName: (name: string) => name,
        jurisdiction: () => {
            throw new Error(WORKERD_ERROR);
        },
    };
};

describe("stubByName with a jurisdiction the local runtime cannot pin", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    it("resolves the un-pinned sibling in development, warning once", () => {
        expect.assertions(2);

        expect(stubByName(localRuntimeNamespace(), "registry", "eu", { WORKER_ENV: "development" })).toBe(stub);
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("propagates the error when the worker is deployed", () => {
        expect.assertions(1);

        expect(() => stubByName(localRuntimeNamespace(), "registry", "eu", { WORKER_ENV: "production" })).toThrow(WORKERD_ERROR);
    });

    it("still answers `undefined`, never the unrestricted binding, when the namespace has no `.jurisdiction()`", () => {
        expect.assertions(1);

        const legacy = { get: () => stub, idFromName: (name: string) => name };

        expect(stubByName(legacy, "registry", "eu", { WORKER_ENV: "development" })).toBeUndefined();
    });
});
