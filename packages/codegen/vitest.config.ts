import { getVitestConfig } from "../../tools/get-vitest-config";

export default getVitestConfig({
    test: {
        environment: "node",
        // Nearly every spec builds a fresh ts-morph `Project` whose first type-checker
        // query parses TypeScript's lib files. Specs cannot share a Project (they
        // overwrite the same fixture paths), so the setup file shares only those lib
        // SourceFiles. The timeout is twice the shared 30s ceiling against starvation
        // in full sweeps; do not key it on `process.env.CI`.
        hookTimeout: 60_000,
        setupFiles: ["./__tests__/share-lib-source-files.ts"],
        testTimeout: 60_000,
    },
});
