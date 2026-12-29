/** `lunora doctor`'s checks of the runtime the CLI itself is on. */
// eslint-disable-next-line e18e/ban-dependencies, import/no-extraneous-dependencies -- semver orders a prerelease before its release, as the `engines` range of the generated server does; the CLI bundles it, like features.ts and tunnel.ts do.
import { lt } from "semver";

import { MINIMUM_BUN_VERSION } from "../../util/runtime-support";
import { missingNodeForWorkerd, NODE_FOR_WORKERD_REMEDY } from "../../util/workerd-node";
import type { Finding } from "./handler";

/**
 * The Bun release the CLI runs on, against the oldest one Lunora supports. Says nothing on Node, whose range npm checks from
 * `engines`: Bun does not enforce that field.
 */
const checkBunVersion = (version: string | undefined, findings: Finding[]): void => {
    if (version === undefined) {
        return;
    }

    if (lt(version, MINIMUM_BUN_VERSION)) {
        findings.push({
            code: "runtime-bun-unsupported",
            fix: "Run `bun upgrade`, or run the CLI on Node.",
            level: "fail",
            message: `this CLI runs on Bun ${version}; Lunora supports Bun ${MINIMUM_BUN_VERSION} and later.`,
        });

        return;
    }

    findings.push({ code: "runtime-bun-ok", level: "pass", message: `this CLI runs on Bun ${version} (${MINIMUM_BUN_VERSION} or later is supported).` });
};

/** A Cloudflare app on a machine with Bun and no Node → WARN: it builds and deploys, and `lunora dev` cannot serve it. */
const checkNodeForWorkerd = (bunVersion: string | undefined, hasNode: (() => boolean) | undefined, findings: Finding[]): void => {
    const message = missingNodeForWorkerd(bunVersion, hasNode);

    if (message !== undefined) {
        findings.push({
            code: "runtime-node-missing",
            fix: `${NODE_FOR_WORKERD_REMEDY}. Everything but local dev and the pre-deploy module check works without it.`,
            level: "warn",
            message: `${message}.`,
        });
    }
};

export { checkBunVersion, checkNodeForWorkerd };
