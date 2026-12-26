import { createConfig } from "@anolilab/eslint-config";

// Self-contained flat config for @lunora/shard-engine. This is production
// runtime code (the host-neutral reactive engine), so it uses the standard
// strict preset. Test files get the usual test relaxations.
export default createConfig(
    {
        typescript: { tsconfigPath: "tsconfig.json" },
        stylistic: false,
        ignores: [
            "**/dist/**",
            "**/node_modules/**",
            "**/.next/**",
            "**/.source/**",
            "**/_generated/**",
            "**/__fixtures__/**",
            "**/fixtures/**",
            "**/test-results/**",
            "**/coverage/**",
            "**/.wrangler/**",
            "**/.history/**",
            "**/CHANGELOG.md",
            "**/*.md/**",
            "**/vitest.config.ts",
            "**/vitest.bench.config.ts",
            "**/packem.config.ts",
            "**/vite.config.ts",
            "**/wrangler.jsonc",
            "**/package.json",
            "**/tsconfig*.json",
            "**/README.md",
            "**/prettier.config.js",
            "**/eslint.config.js",
        ],
    },
    {
        rules: {
            // `node:sqlite` is stable on Node ^22.15 || >=24.10 and is the
            // deliberate in-memory engine for the reference host only; any real
            // host adapters must not depend on it.
            "n/no-unsupported-features/node-builtins": [
                "error",
                { ignores: ["crypto", "CryptoKey", "SubtleCrypto", "Storage", "sessionStorage", "localStorage"] },
            ],
            "no-underscore-dangle": [
                "error",
                {
                    allow: [
                        "_id",
                        "_creationTime",
                        "_meta",
                        "_parse",
                        "_count",
                        "_checks",
                        "_chunk",
                        "__doc__",
                        "__name",
                        "__lunoraRef",
                        "__lunoraVisibility",
                        "__lunoraProcedure",
                        "__lunoraCtx",
                        "__lunoraTable",
                        "__lunoraPreloaded",
                    ],
                },
            ],
        },
    },
    {
        rules: {
            "antfu/consistent-chaining": "off",
            "antfu/consistent-list-newline": "off",
            "no-confusing-arrow": "off",
            "unicorn/number-literal-case": "off",
        },
    },
    // `ctx` / `db` / `doc` are the engine's domain vocabulary, not lazy shorthand:
    // `ctx.db` is the public handler surface, a "doc" is a stored document row, and
    // the `ctx-db-*` module family plus exported names such as `createShardCtxDb`,
    // `CtxDbOptions` and `ScheduledFunctionDoc` are public API that mirrors
    // Convex's `Doc` and @lunora/d1's `d1-ctx-db`. Every other abbreviation stays
    // reported. ESLint replaces rule options wholesale, so the preset's own
    // allowList and replacements are repeated here.
    {
        files: ["src/**/*.ts"],
        rules: {
            "unicorn/prevent-abbreviations": [
                "error",
                {
                    allowList: { i: true, j: true },
                    replacements: {
                        args: false,
                        ctx: false,
                        db: false,
                        dev: false,
                        dist: false,
                        doc: false,
                        docs: false,
                        env: false,
                        params: false,
                        pkg: false,
                        prop: false,
                        props: false,
                        ref: false,
                        src: false,
                        utils: false,
                    },
                },
            ],
        },
    },
    {
        files: ["**/__tests__/**/*.{ts,tsx}", "**/__bench__/**/*.{ts,tsx}", "**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}", "**/*.bench.{ts,tsx}"],
        rules: {
            "@typescript-eslint/naming-convention": "off",
            "@typescript-eslint/no-empty-object-type": "off",
            "@typescript-eslint/no-explicit-any": "off",
            "@typescript-eslint/no-non-null-assertion": "off",
            "@typescript-eslint/no-unnecessary-condition": "off",
            "@typescript-eslint/no-unsafe-argument": "off",
            "@typescript-eslint/no-unsafe-assignment": "off",
            "@typescript-eslint/no-unsafe-call": "off",
            "@typescript-eslint/no-unsafe-member-access": "off",
            "@typescript-eslint/no-unsafe-return": "off",
            "@typescript-eslint/require-await": "off",
            "e18e/prefer-static-regex": "off",
            "import/no-extraneous-dependencies": "off",
            "max-classes-per-file": "off",
            "n/no-unsupported-features/node-builtins": "off",
            "sonarjs/deprecation": "off",
            "sonarjs/no-control-regex": "off",
            "unicorn/no-null": "off",
            "unicorn/prevent-abbreviations": "off",
            "unused-imports/no-unused-vars": "off",
            "vitest/prefer-describe-function-title": "off",
            "vitest/prefer-strict-equal": "off",
        },
    },
    // The engine conformance run registers every `it` dynamically through
    // defineEngineContractSuite's injection; sonarjs cannot see through that and
    // reports the file as empty at position 0:1, which no inline disable reaches.
    // Same exemption, same reason, as @lunora/platform's conformance test.
    {
        files: ["**/__tests__/engine-conformance.test.ts"],
        rules: {
            "sonarjs/no-empty-test-file": "off",
            // Same injection: the suite call at describe-scope IS the hook.
            "vitest/require-hook": "off",
        },
    },
    // The workerd suites type-check in their own program (Cloudflare's ambient
    // globals, kept out of `src/` — see tsconfig.json), so lint them against it.
    {
        files: ["**/__tests__/workerd/**/*.ts"],
        languageOptions: {
            parserOptions: { project: "./__tests__/workerd/tsconfig.json", tsconfigRootDir: import.meta.dirname },
        },
        rules: {
            // `aroundEach` (Vitest 4.1) is a hook the plugin does not know yet.
            "vitest/require-hook": ["warn", { allowedFunctionCalls: ["aroundEach"] }],
        },
    },
    // Same injection again: these files only hand a harness to a shared suite in
    // `__tests__/_scenarios/`, which registers the `it`s — one runs it over
    // `node:sqlite`, its `workerd/` twin over a Durable Object's storage.
    {
        files: [
            "**/__tests__/admin-tokens.test.ts",
            "**/__tests__/ctx-db-migrations.cold-start.test.ts",
            "**/__tests__/ctx-db.aggregates.test.ts",
            "**/__tests__/ctx-db.batch-writes.test.ts",
            "**/__tests__/ctx-db.bounded-find-many.test.ts",
            "**/__tests__/ctx-db.geo.test.ts",
            "**/__tests__/ctx-db.headroom.test.ts",
            "**/__tests__/ctx-db.order-plan.test.ts",
            "**/__tests__/ctx-db.relation-plan.test.ts",
            "**/__tests__/ctx-db.rank.test.ts",
            "**/__tests__/ctx-db.soft-delete.companions.test.ts",
            "**/__tests__/introspect-wire-search.test.ts",
            "**/__tests__/workerd/admin-tokens.workerd.test.ts",
            "**/__tests__/workerd/ctx-db-migrations.cold-start.workerd.test.ts",
            "**/__tests__/workerd/ctx-db.*.workerd.test.ts",
            "**/__tests__/workerd/introspect-wire-search.workerd.test.ts",
        ],
        rules: {
            "sonarjs/no-empty-test-file": "off",
            "vitest/require-hook": "off",
        },
    },
    // The `n` Node-builtins rules reach into the scope manager, which a markdown
    // document has none of — under ESLint 10 they throw "Cannot read properties
    // of undefined (globalScope)" while LOADING the rule, so a single committed
    // .md file crashes the whole lint run instead of reporting findings. They're
    // meaningless on prose either way, so turn them off for markdown.
    {
        files: ["**/*.md", "**/*.md/**"],
        rules: {
            "markdown/fenced-code-language": "off",
            "n/no-unsupported-features/es-builtins": "off",
            "n/no-unsupported-features/es-syntax": "off",
            "n/no-unsupported-features/node-builtins": "off",
        },
    },
    {
        rules: {
            "perfectionist/sort-objects": "off",
            "vitest/prefer-expect-type-of": "off",
        },
    },
    // `jsdoc/text-escaping` escapes `<` and `&` in doc comments into HTML entities and
    // offers no way to exempt code spans, so its autofix turns `Doc<T>` into `Doc&lt;T>` —
    // which is then what every reader sees on hover. Last in the list so it applies to
    // every file, including the scoped blocks above.
    {
        rules: {
            "jsdoc/text-escaping": "off",
        },
    },
);
