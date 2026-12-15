import type { MockInstance } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import type { ContainerNamespaceLike } from "../src/index";
import { createContainerContext } from "../src/index";

const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";
const specs = [{ binding: "CONTAINER_TRANSCODER", exportName: "transcoder" }];

/** A container namespace that, like the local runtime, throws when asked to pin. */
const localRuntimeNamespace = (names: string[]): ContainerNamespaceLike => {
    return {
        get: () => {
            return { fetch: async () => new Response("ok") };
        },
        idFromName: (name: string) => {
            names.push(name);

            return name;
        },
        jurisdiction: () => {
            throw new Error(WORKERD_ERROR);
        },
    };
};

describe("ctx.containers with a jurisdiction the local runtime cannot pin", () => {
    let warn: MockInstance<typeof console.warn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    it("addresses the un-pinned namespace in development, warning once", async () => {
        expect.assertions(2);

        const names: string[] = [];
        const containers = createContainerContext({ CONTAINER_TRANSCODER: localRuntimeNamespace(names), WORKER_ENV: "development" }, specs, "eu");

        await containers.transcoder!.get("video-1").fetch("/x", { method: "POST" });

        expect(names).toStrictEqual(["video-1"]);
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("propagates the error when the worker is deployed", () => {
        expect.assertions(2);

        expect(() => createContainerContext({ CONTAINER_TRANSCODER: localRuntimeNamespace([]), WORKER_ENV: "production" }, specs, "eu")).toThrow(WORKERD_ERROR);
        expect(warn).not.toHaveBeenCalled();
    });

    it("propagates the error for an env that names no environment", () => {
        expect.assertions(1);

        expect(() => createContainerContext({ CONTAINER_TRANSCODER: localRuntimeNamespace([]) }, specs, "eu")).toThrow(WORKERD_ERROR);
    });
});
