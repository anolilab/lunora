import { coverageConfigDefaults, defineConfig } from "vitest/config";

const coverage = {
    ...coverageConfigDefaults,
    provider: "v8" as const,
    reporter: ["clover", "cobertura", "lcov", "text", "html"],
    include: ["src"],
    exclude: [...(coverageConfigDefaults.exclude ?? []), "src/**/types.ts", "**/node_modules/**", "**/dist/**"],
};

export default defineConfig({
    test: {
        coverage,
        environment: "node",
        include: ["__tests__/**/*.test.ts"],
    },
});
