import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { discoverAlerts } from "../../src/discover/alerts";

describe("discoverAlerts", () => {
    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-alerts-disco-"));
        mkdirSync(join(workdir, "lunora"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    const discover = (source: string) => {
        writeFileSync(join(workdir, "lunora", "alerts.ts"), source);

        return discoverAlerts(new Project({ skipAddingFilesFromTsConfig: true }), join(workdir, "lunora"));
    };

    it("reads the channel names the config declares", () => {
        expect.assertions(1);

        const found = discover(`import { defineAlerts } from "@lunora/observability";
export default defineAlerts({ channels: { ops: {}, pager: {} }, rules: [] });`);

        expect(found?.channels).toStrictEqual(["ops", "pager"]);
    });

    it("reads the channel names of a config whose `channels` key is quoted", () => {
        expect.assertions(1);

        const found = discover(`import { defineAlerts } from "@lunora/observability";
export default defineAlerts({ "channels": { ops: {}, pager: {} }, rules: [] });`);

        expect(found?.channels).toStrictEqual(["ops", "pager"]);
    });
});
