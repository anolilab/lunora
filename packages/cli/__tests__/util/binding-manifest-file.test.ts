import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { writeBindingManifestFile } from "../../src/util/binding-manifest-file";
import type { Logger } from "../../src/util/logger";

describe(writeBindingManifestFile, () => {
    let projectRoot: string;

    beforeEach(() => {
        projectRoot = mkdtempSync(join(tmpdir(), "lunora-binding-manifest-"));
    });

    afterEach(() => {
        rmSync(projectRoot, { force: true, recursive: true });
    });

    it("warns about a binding name that is not a string on an unasked (quiet) write", async () => {
        expect.assertions(2);

        // The dev manifest is written unasked, and `quiet` mutes the `unknown`
        // warning. A wrong-typed name must land in `malformed`, which stays loud.
        writeFileSync(join(projectRoot, "wrangler.jsonc"), JSON.stringify({ name: "app", r2_buckets: [{ binding: 7, bucket_name: "files" }] }), "utf8");

        const logger: Logger = {
            error: vi.fn<Logger["error"]>(),
            info: vi.fn<Logger["info"]>(),
            success: vi.fn<Logger["success"]>(),
            warn: vi.fn<Logger["warn"]>(),
        };
        const result = await writeBindingManifestFile({ destination: "manifest.json", logger, projectRoot, quiet: true });

        expect(result).toStrictEqual({});
        expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("r2_buckets.binding"));
    });

    // The secrets a deployer provisions are the ones of the environment it deploys, which the top level's do not cover.
    it("lists the secrets of the environment it is written for, and not the top level's", async () => {
        expect.assertions(2);

        writeFileSync(
            join(projectRoot, "wrangler.jsonc"),
            JSON.stringify({ name: "app", secrets: { required: ["TOP_LEVEL_KEY"] }, env: { staging: { secrets: { required: ["STAGING_KEY"] } } } }),
            "utf8",
        );

        const logger: Logger = {
            error: vi.fn<Logger["error"]>(),
            info: vi.fn<Logger["info"]>(),
            success: vi.fn<Logger["success"]>(),
            warn: vi.fn<Logger["warn"]>(),
        };
        await writeBindingManifestFile({ destination: "manifest.json", environment: "staging", logger, projectRoot, quiet: true });

        const { secrets } = JSON.parse(readFileSync(join(projectRoot, "manifest.json"), "utf8")) as { secrets: string[] };

        expect(secrets).toContain("STAGING_KEY");
        expect(secrets).not.toContain("TOP_LEVEL_KEY");
    });

    // `send_email` bindings exist only on Cloudflare: a mailer deployed anywhere else falls back to Resend.
    it("lists the secrets of the target it is written for, and not the project's own", async () => {
        expect.assertions(2);

        mkdirSync(join(projectRoot, "lunora"));
        writeFileSync(
            join(projectRoot, "lunora", "mail.ts"),
            'import { createMailerFromEnv } from "@lunora/mail";\nexport const mailer = (env) => createMailerFromEnv(env, { cloudflareSend: () => {} });\n',
            "utf8",
        );
        writeFileSync(join(projectRoot, "wrangler.jsonc"), JSON.stringify({ name: "app", send_email: [{ name: "SEND_EMAIL" }] }), "utf8");

        const logger: Logger = {
            error: vi.fn<Logger["error"]>(),
            info: vi.fn<Logger["info"]>(),
            success: vi.fn<Logger["success"]>(),
            warn: vi.fn<Logger["warn"]>(),
        };
        const secretsFor = async (target?: string): Promise<string[]> => {
            await writeBindingManifestFile({ destination: "manifest.json", logger, projectRoot, quiet: true, target });

            return (JSON.parse(readFileSync(join(projectRoot, "manifest.json"), "utf8")) as { secrets: string[] }).secrets;
        };

        await expect(secretsFor()).resolves.not.toContain("RESEND_API_KEY");
        await expect(secretsFor("node")).resolves.toContain("RESEND_API_KEY");
    });
});
