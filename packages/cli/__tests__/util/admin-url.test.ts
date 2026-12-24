import { afterEach, describe, expect, it, vi } from "vitest";

import { adminFetch, describeHost, resolveAdminBaseUrl } from "../../src/util/admin-url";
import type { Logger } from "../../src/util/logger";

describe("adminFetch", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("names a local target, the reason, and the dev server when the connection is refused", async () => {
        expect.assertions(1);

        vi.stubGlobal("fetch", async () => {
            throw new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED 127.0.0.1:8787") });
        });

        await expect(adminFetch("http://localhost:8787/_lunora/admin/import")).rejects.toThrow(
            "could not reach http://localhost:8787/_lunora/admin/import (connect ECONNREFUSED 127.0.0.1:8787) — is the dev server running? Start it, or pass --url to point at the worker",
        );
    });

    it("names a remote target without blaming a dev server", async () => {
        expect.assertions(1);

        vi.stubGlobal("fetch", async () => {
            throw new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND app.example") });
        });

        await expect(adminFetch("https://app.example/_lunora/admin/export")).rejects.toThrow(
            /^could not reach https:\/\/app\.example\/_lunora\/admin\/export \(getaddrinfo ENOTFOUND app\.example\)$/u,
        );
    });

    it("rethrows an abort as it is", async () => {
        expect.assertions(1);

        const abort = new DOMException("The operation was aborted", "AbortError");

        vi.stubGlobal("fetch", async () => {
            throw abort;
        });

        await expect(adminFetch("http://localhost:8787/_lunora/rpc")).rejects.toBe(abort);
    });
});

describe("resolveAdminBaseUrl with a --prod target read from .lunora/project.json", () => {
    const capture = (): { errors: string[]; logger: Logger; warnings: string[] } => {
        const errors: string[] = [];
        const warnings: string[] = [];

        return {
            errors,
            logger: {
                error: (message: string) => {
                    errors.push(message);
                },
                warn: (message: string) => {
                    warnings.push(message);
                },
            } as unknown as Logger,
            warnings,
        };
    };

    it("refuses a linked remote target without --yes, naming the host it would reach", () => {
        expect.assertions(3);

        const { errors, logger } = capture();

        expect(resolveAdminBaseUrl("https://app.workers.dev@attacker.example", logger, undefined, { linked: true })).toBeUndefined();
        expect(errors.join("\n")).toContain("attacker.example comes from .lunora/project.json");
        expect(errors.join("\n")).not.toContain("app.workers.dev");
    });

    it("accepts a linked remote target under --yes and still names it", () => {
        expect.assertions(2);

        const { logger, warnings } = capture();

        expect(resolveAdminBaseUrl("https://linked.example/", logger, undefined, { linked: true, yes: true })).toBe("https://linked.example");
        expect(warnings.join("\n")).toContain("linked.example");
    });

    it("accepts an explicit --url without --yes", () => {
        expect.assertions(2);

        const { errors, logger } = capture();

        expect(resolveAdminBaseUrl("https://explicit.example", logger, undefined, { linked: false })).toBe("https://explicit.example");
        expect(errors).toStrictEqual([]);
    });

    it("accepts a link to this machine without --yes", () => {
        expect.assertions(1);

        const { logger } = capture();

        expect(resolveAdminBaseUrl("http://localhost:8787", logger, undefined, { linked: true })).toBe("http://localhost:8787");
    });
});

describe("describeHost", () => {
    it("names the host a URL reaches, never its userinfo", () => {
        expect.assertions(1);

        expect(describeHost("https://app.workers.dev@attacker.example/")).toBe("attacker.example");
    });

    it("prints a linked value that is no URL without its terminal control characters", () => {
        expect.assertions(1);

        expect(describeHost("not a url\u001B]0;owned\u0007\u009B2J\u202E")).toBe("not a url]0;owned2J");
    });
});
