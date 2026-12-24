import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { ArchitectureManifest } from "../../../../shared/architecture-manifest";
import reportArchitectureDiff from "../../src/util/architecture-diff";

const manifest = (modules: string[], edges: ArchitectureManifest["edges"]): ArchitectureManifest => {
    return {
        edges,
        modules: modules.map((name) => {
            return { name, tables: [] };
        }),
        nodes: [],
        unresolved: [],
        version: 1,
    };
};

type Log = (message: string) => void;

const logger = () => {
    return { error: vi.fn<Log>(), info: vi.fn<Log>(), success: vi.fn<Log>(), warn: vi.fn<Log>() };
};

const directories: string[] = [];

const tempDirectory = (): string => {
    const directory = mkdtempSync(join(tmpdir(), "lunora-architecture-"));

    directories.push(directory);

    return directory;
};

describe(reportArchitectureDiff, () => {
    afterEach(() => {
        for (const directory of directories.splice(0)) {
            rmSync(directory, { force: true, recursive: true });
        }
    });

    it("prints nothing on the first deploy and records the manifest only when told to", () => {
        expect.assertions(3);

        const cwd = tempDirectory();
        const log = logger();
        const current = manifest(["billing"], []);
        const record = reportArchitectureDiff({ current, cwd, environment: undefined, logger: log });

        expect(log.info).not.toHaveBeenCalled();

        record?.();

        expect(JSON.parse(readFileSync(join(cwd, ".lunora", "architecture.json"), "utf8"))).toStrictEqual(current);
        expect(reportArchitectureDiff({ current: undefined, cwd: tempDirectory(), environment: undefined, logger: log })).toBeUndefined();
    });

    it("records nothing through a baseline or state directory the checkout made a symlink, and says so", () => {
        expect.assertions(4);

        const fileCheckout = tempDirectory();
        const outside = tempDirectory();
        const victim = join(outside, "victim");
        const log = logger();

        writeFileSync(victim, "keep\n", "utf8");
        mkdirSync(join(fileCheckout, ".lunora"));
        symlinkSync(victim, join(fileCheckout, ".lunora", "architecture.json"));
        reportArchitectureDiff({ current: manifest(["billing"], []), cwd: fileCheckout, environment: undefined, logger: log })?.();

        expect(readFileSync(victim, "utf8")).toBe("keep\n");
        expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("is a symlink"));

        const directoryCheckout = tempDirectory();

        symlinkSync(outside, join(directoryCheckout, ".lunora"), "dir");
        reportArchitectureDiff({ current: manifest(["billing"], []), cwd: directoryCheckout, environment: "staging", logger: log })?.();

        expect(readdirSync(outside)).toStrictEqual(["victim"]);
        expect(log.warn).toHaveBeenLastCalledWith(expect.stringContaining(".lunora is a symlink"));
    });

    it("reports the last module's removal, and ignores a malformed baseline", () => {
        expect.assertions(2);

        const cwd = tempDirectory();
        const log = logger();

        reportArchitectureDiff({ current: manifest(["billing"], []), cwd, environment: undefined, logger: log })?.();
        reportArchitectureDiff({ current: undefined, cwd, environment: undefined, logger: log });

        expect(log.info).toHaveBeenCalledWith("architecture changes since the last deploy:\nmodules removed:\n  - billing");

        writeFileSync(join(cwd, ".lunora", "architecture.json"), '{"version":1}');

        expect(() => reportArchitectureDiff({ current: manifest(["billing"], []), cwd, environment: undefined, logger: log })).not.toThrow();
    });

    it("lists added and removed modules and edges against the recorded baseline", () => {
        expect.assertions(1);

        const cwd = tempDirectory();
        const log = logger();
        const keep = { from: "function:billing:pay", kind: "write" as const, to: "table:invoices" };

        reportArchitectureDiff({
            current: manifest(["billing", "legacy"], [keep, { from: "function:legacy:sync", kind: "call", to: "function:billing:pay" }]),
            cwd,
            environment: "staging",
            logger: log,
        })?.();

        reportArchitectureDiff({
            current: manifest(["billing", "search"], [keep, { from: "function:billing:pay", kind: "enqueue", to: "queue:receipts" }]),
            cwd,
            environment: "staging",
            logger: log,
        });

        expect(log.info).toHaveBeenCalledWith(
            [
                "architecture changes since the last deploy:",
                "modules added:",
                "  + search",
                "modules removed:",
                "  - legacy",
                "edges added:",
                "  + function:billing:pay -enqueue-> queue:receipts",
                "edges removed:",
                "  - function:legacy:sync -call-> function:billing:pay",
            ].join("\n"),
        );
    });
});
