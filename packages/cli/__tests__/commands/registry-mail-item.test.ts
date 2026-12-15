/**
 * The shipped `mail` item's actions, EXECUTED: `sendEmail` / `queueEmail` turn
 * their validated args into what `@lunora/mail` sends. The item sits outside this
 * package, so `@lunora/mail` and `@lunora/server` are replaced by stubs that
 * record what reaches the mailer.
 */
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { LunoraError } from "@lunora/errors";
import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn<(options: unknown) => Promise<{ id: string }>>();
const queue = vi.fn<(options: unknown) => Promise<{ queued: true }>>();

// eslint-disable-next-line vitest/prefer-import-in-mock -- the package is not a dependency of this one, so it cannot be resolved as a type
vi.mock("@lunora/mail", () => {
    const template = {
        with: (vars: unknown) => {
            return { render: vi.fn<() => void>(), vars };
        },
    };

    return {
        createAuthEmails: () => {
            return { magicLink: template, organizationInvitation: template, otp: template, resetPassword: template, verifyEmail: template };
        },
        createMailerFromEnv: () => {
            return { queue, send };
        },
    };
});
// eslint-disable-next-line vitest/prefer-import-in-mock -- the item imports it from the user's project, where it re-exports `@lunora/errors`
vi.mock("@lunora/server", () => {
    return { LunoraError };
});

type Action = (input: { args: Record<string, unknown> }) => Promise<unknown>;

const root = join(import.meta.dirname, "..", "..", "..", "..");
const item = (await import(pathToFileURL(join(root, "registry", "mail", "mail.ts")).href)) as { queueEmail: Action; sendEmail: Action };

describe.each([
    ["sendEmail", item.sendEmail, send],
    ["queueEmail", item.queueEmail, queue],
] as const)("mail item %s", (_name, action, mailerCall) => {
    beforeEach(() => {
        send.mockReset().mockResolvedValue({ id: "id" });
        queue.mockReset().mockResolvedValue({ queued: true });
    });

    it.each([{ subject: "Mine" }, { html: "<p>mine</p>" }, { text: "mine" }])("refuses a template sent with %o", async (content) => {
        expect.assertions(2);

        await expect(action({ args: { ...content, template: { name: "otp", vars: { code: "1" } }, to: "a@example.com" } })).rejects.toThrow("not both");
        expect(mailerCall).not.toHaveBeenCalled();
    });

    it("passes a template send through with its locale", async () => {
        expect.assertions(1);

        await action({ args: { locale: "de", template: { name: "otp", vars: { code: "1" } }, to: "a@example.com" } });

        expect(mailerCall).toHaveBeenCalledWith(
            expect.objectContaining({ locale: "de", template: expect.objectContaining({ vars: { code: "1" } }), to: "a@example.com" }),
        );
    });
});
