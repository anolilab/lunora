import { defineConfig } from "vitest/config";

// The example's own tests: the room's functions on the in-memory harness, and the Kyber draw adapter's pure parts
// and routes.
export default defineConfig({
    test: {
        environment: "node",
        include: ["__tests__/**/*.test.{ts,mjs}"],
    },
});
