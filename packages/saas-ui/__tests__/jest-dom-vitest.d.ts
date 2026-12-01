import type { TestingLibraryMatchers } from "@testing-library/jest-dom/matchers";

// `@testing-library/jest-dom/vitest` (imported by the setup files) types the matchers on the vitest
// copy jest-dom resolves, and pnpm links that to the Vite 8 variant of vitest while this package
// runs the Vite 7 one. Vitest 5 declares `Assertion` inside each copy (vitest 4 re-exported one
// shared `@vitest/expect`), so the matchers are declared again on the copy this package imports.
declare module "vitest" {
    interface Assertion<R extends Promise<void> | void = void, T = unknown> extends TestingLibraryMatchers<T, R> {}
    interface AsymmetricMatchersContaining extends TestingLibraryMatchers<unknown, unknown> {}
}
