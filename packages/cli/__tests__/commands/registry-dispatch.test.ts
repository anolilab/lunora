/**
 * The `lunora registry` cerebro adapter: which parsed options each subcommand
 * forwards to its orchestrator. Asserted here rather than through a real run
 * because the only branch that exercises the source gate is the remote fetch,
 * and a unit test must not reach the network.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { runAddCommand as RunAdd, runBuildIndexCommand as RunBuildIndex, runRegistryViewCommand as RunView } from "../../src/commands/registry/commands";
import type { runRegistryRemoveCommand as RunRemove } from "../../src/commands/registry/installed";

const runAddCommand = vi.fn<typeof RunAdd>(async () => {
    return { bindings: [], code: 0, deps: [], skipped: [], written: [] };
});
const runBuildIndexCommand = vi.fn<typeof RunBuildIndex>(async () => {
    return { bindings: [], code: 0, deps: [], skipped: [], written: [] };
});
const runRegistryViewCommand = vi.fn<typeof RunView>(async () => {
    return { bindings: [], code: 0, deps: [], skipped: [], written: [] };
});

// The module the handler imports, not the barrel it used to go through — a
// mock aimed at the barrel no longer intercepts anything.
vi.mock(import("../../src/commands/registry/commands"), async (importOriginal) => {
    return { ...(await importOriginal()), runAddCommand, runBuildIndexCommand, runRegistryViewCommand };
});

const runRegistryRemoveCommand = vi.fn<typeof RunRemove>(async () => {
    return { code: 0 };
});

vi.mock(import("../../src/commands/registry/installed"), async (importOriginal) => {
    return { ...(await importOriginal()), runRegistryRemoveCommand };
});

const { execute } = await import("../../src/commands/registry/handler");

type RegistryOptionsLike = Record<string, unknown>;

const workdir = mkdtempSync(join(tmpdir(), "lunora-registry-dispatch-"));

const run = async (argument: ReadonlyArray<string>, options: RegistryOptionsLike): Promise<void> => {
    await execute({
        argument: [...argument],
        options,
        process: { cwd: workdir, exit: () => {} },
    } as unknown as Parameters<typeof execute>[0]);
};

describe("lunora registry dispatch", () => {
    beforeEach(() => {
        runAddCommand.mockClear();
        runRegistryViewCommand.mockClear();
    });

    afterAll(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("forwards --allow-unsafe-source on every subcommand that gates on --source", async () => {
        expect.assertions(3);

        // `sourceGateError` is deliberately one message and one rule across
        // `add`/`list`/`view`, but only two of the three forwarded the override —
        // so `registry list --source <custom> --allow-unsafe-source` refused with a
        // message naming a flag it had just been given.
        await run(["add", "auth"], { allowUnsafeSource: true, source: "file:../local-registry" });
        await run(["list"], { allowUnsafeSource: true, source: "file:../local-registry" });
        await run(["view", "auth"], { allowUnsafeSource: true, source: "file:../local-registry" });

        expect(runAddCommand.mock.calls[0]?.[0]).toMatchObject({ allowUnsafeSource: true });
        expect(runAddCommand.mock.calls[1]?.[0]).toMatchObject({ allowUnsafeSource: true, list: true });
        expect(runRegistryViewCommand.mock.calls[0]?.[0]).toMatchObject({ allowUnsafeSource: true });
    });

    it("never deletes from `remove` under either preview flag", async () => {
        expect.assertions(3);

        await run(["remove", "auth"], { dryRun: true });
        await run(["remove", "auth"], { diff: true });
        await run(["remove", "auth"], { force: true });

        expect(runRegistryRemoveCommand.mock.calls[0]?.[0]).toMatchObject({ dryRun: true, force: false });
        expect(runRegistryRemoveCommand.mock.calls[1]?.[0]).toMatchObject({ dryRun: true });
        expect(runRegistryRemoveCommand.mock.calls[2]?.[0]).toMatchObject({ dryRun: false, force: true, names: ["auth"] });
    });

    it("says why `status` with item names is refused", async () => {
        expect.assertions(1);

        const errors: string[] = [];
        const spy = vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
            errors.push(String(chunk));

            return true;
        });

        await run(["status", "auth"], {});
        spy.mockRestore();

        expect(errors.join("")).toContain("takes no item names");
    });

    it("leaves the override off when the flag is absent", async () => {
        expect.assertions(1);

        await run(["list"], { source: "file:../local-registry" });

        expect(runAddCommand.mock.calls[0]?.[0]).toMatchObject({ allowUnsafeSource: false });
    });
});
