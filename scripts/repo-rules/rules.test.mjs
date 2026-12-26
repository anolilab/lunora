/** Every rule has to report its bad examples and stay quiet on its good ones. */
import { strict as assert } from "node:assert";
import { test } from "node:test";

import { alreadyThere, compareWithBaseline, countFindings, memoryTree, mergeBaselines, runRules } from "./engine.mjs";
import rules from "./rules.mjs";

/** A repository with one gated job that runs `pnpm run check`, whose filter lists `globs`. */
const ciFiles = (globs, { comment = "", gate = "needs.files-changed.outputs.docs == 'true'" } = {}) => {
    return {
        ".github/file-filters.yml": `docs:\n${globs.map((glob) => `    - "${glob}"\n`).join("")}`,
        ".github/workflows/lint.yml": `# paths: .github/file-filters.yml\njobs:\n    "check":\n        "if": "${gate}"\n        "steps":\n            ${comment}- "run": "pnpm run check"\n`,
        "package.json": `{ "scripts": { "check": "node scripts/check-a.js" } }`,
    };
};

/** An example is the text of the file at `path`, or `[files, links]` for a rule that compares files. */
const cases = {
    "admin-fetch-without-assert-open": {
        bad: [
            `export const listKeys = async (host) => { const body = await host.adminFetch("/keys", "GET"); return body; };`,
            `export const listKeys = async (host) => { await host.adminFetch("/keys", "GET"); host.assertOpen(); };`,
            `class C { async list() { return this.adminHost.adminFetch("/keys", "GET"); } }`,
            `export const list = async (host) => { const unused = () => host.assertOpen(); return host.adminFetch("/keys", "GET"); };`,
        ],
        good: [
            `export const listKeys = async (host) => { host.assertOpen(); return host.adminFetch("/keys", "GET"); };`,
            `export const listDead = async (host) => { host.assertOpen(); return collect(async (cursor) => host.adminFetch("/dead", "GET")); };`,
            `class C { async list() { this.adminHost.assertOpen(); return this.adminHost.adminFetch("/keys", "GET"); } }`,
            `const host = { adminFetch: (...args) => this.adminFetch(...args) };`,
        ],
        path: "packages/client/src/admin/kv.ts",
    },
    "agents-md-without-claude-link": {
        bad: [[{ "apps/web/AGENTS.md": "# Web" }], [{ "apps/web/AGENTS.md": "# Web", "apps/web/CLAUDE.md": "a copy" }]],
        good: [[{ "apps/web/AGENTS.md": "# Web" }, { "apps/web/CLAUDE.md": "AGENTS.md" }], [{ ".agents/skills/x/AGENTS.md": "# Skill" }]],
    },
    "cached-rejection": {
        bad: [
            `let p; const get = (reset) => { if (reset) p = undefined; p ??= import("x"); return p.catch((error) => { throw error; }); };`,
            `let p; const get = () => { p ??= import("x").catch((error) => { throw error; }); return p; };`,
            `let p; const get = () => { p ??= import("x"); return p.catch((error) => { console.error(error); throw error; }); };`,
            `let p; const get = () => { p ??= import("x").then((m) => m.make()); return p; };`,
            `let opened; const get = async () => { opened ??= openHost(ctx); return await opened; };`,
        ],
        good: [
            `let p; const get = () => { p ??= import("x").catch(() => undefined); return p; };`,
            `let p; const get = async () => { p ??= await import("x"); return p; };`,
            `let p; const get = () => { p ??= import("x").catch((error) => { p = undefined; throw error; }); return p; };`,
            `let p; const get = async () => { p ??= import("x"); try { return await p; } catch (error) { p = undefined; throw error; } };`,
        ],
        path: "packages/a/src/b.ts",
    },
    "ci-filter-omits-checker-input": {
        bad: [
            // The checker is run by the job but the filter does not list it.
            [{ ...ciFiles(["scripts/other.js"]) }],
            // The job runs a root script, so a change to the manifest has to reach it.
            [{ ...ciFiles(["scripts/check-a.js", ".github/workflows/lint.yml", ".github/file-filters.yml"]) }],
            // The filter lists the checker but not the workflow that runs it.
            [{ ...ciFiles(["scripts/check-a.js", "package.json", ".github/file-filters.yml"]) }],
        ],
        good: [
            [{ ...ciFiles(["scripts/check-a.js", "package.json", ".github/workflows/lint.yml", ".github/file-filters.yml"]) }],
            [{ ...ciFiles(["scripts/*.js", "package.json", ".github/**"]) }],
            // A job no filter gates has no inputs to miss, and a comment names no input.
            [{ ...ciFiles([], { gate: "always()" }) }],
            [
                {
                    ...ciFiles(["scripts/check-a.js", "package.json", ".github/workflows/lint.yml", ".github/file-filters.yml"], {
                        comment: "# scripts/other.js\n",
                    }),
                },
            ],
        ],
    },
    "detached-jsdoc": {
        bad: [
            `import a from "a";\n/** What f does. */\n/** What g does. */\nconst g = 1;`,
            `import a from "a";\n/** What f does. */\nexport { a };`,
            `import a from "a";\n/**\n * What f does.\n * @returns the count\n */\nconst LIMIT = 5;`,
        ],
        good: [
            `import a from "a";\n/** What g does. */\nconst g = 1;`,
            `import a from "a";\n/** @typedef {import("b").B} B */\n/** @typedef {import("b").C} C */\n`,
            `import a from "a";\n/** A section. */\n\n/** What g does. */\nconst g = 1;`,
            `import a from "a";\n/**\n * What f does.\n * @returns the count\n */\nconst f = memoize(() => 5);`,
            `import a from "a";\n/**\n * What f does.\n * @param name what to call it\n */\ntype F = (name: string) => void;`,
        ],
        path: "packages/a/src/b.ts",
    },
    "doc-flag-not-in-command": {
        bad: [
            [
                {
                    "packages/cli/src/commands/import/index.ts": `export const importCommand = { name: "import", loader: () => 1, options: [{ name: "mode", type: String }] };`,
                    "docs/a.md": "lunora import ./a.ndjson --replace",
                },
            ],
            [
                {
                    "packages/cli/src/util/output-format.ts": `export const FORMAT: OptionDefinition = { name: "format", type: String };`,
                    "packages/cli/src/commands/doctor/index.ts": `export const doctorCommand = { name: "doctor", loader: () => 1, options: [FORMAT, { ...FORMAT, name: "fix" }] };`,
                    "docs/a.mdx": "Run \`lunora doctor --format json --env staging\` first.",
                },
            ],
        ],
        good: [
            [
                {
                    "packages/cli/src/commands/import/index.ts": `export const importCommand = { name: "import", loader: () => 1, options: [{ name: "mode", type: String }] };`,
                    "docs/a.md": "lunora import ./a.ndjson --mode replace --help",
                },
            ],
            [
                {
                    "packages/cli/src/commands/pause/index.ts": `export const pauseCommand = { name: "pause", loader: () => 1, options: [{ name: "a" }, ...TARGET_OPTIONS] };`,
                    "docs/a.md": "lunora pause --prod",
                },
            ],
            [
                {
                    "packages/cli/src/commands/pause/index.ts": `export const resumeCommand = { name: "resume", loader: () => 1, options: TARGET_OPTIONS };`,
                    "docs/a.md": "lunora resume --prod",
                },
            ],
            [
                {
                    "packages/cli/src/commands/import/index.ts": `export const importCommand = { name: "import", loader: () => 1 };`,
                    "docs/a.md": "Then lunora other --flag, or lunora import | grep --count",
                },
            ],
        ],
    },
    "eslint-disable-without-reason": {
        bad: [`// eslint-disable-next-line no-await-in-loop\nawait run();`, `run(); // eslint-disable-line no-console`],
        good: [`// eslint-disable-next-line no-await-in-loop -- one paid call at a time\nawait run();`, `const text = "// eslint-disable-next-line x";`],
        path: "packages/a/src/b.ts",
    },
    "fetch-without-deadline": {
        bad: [`await fetch(url);`, `await globalThis.fetch(url, { method: "POST" });`],
        good: [
            `await fetch(url, { signal: AbortSignal.timeout(5000) });`,
            `await fetch(url, init);`,
            `await fetch(url, { ...init });`,
            `await fetch(request);`,
        ],
        path: "packages/a/src/b.ts",
    },
    "fake-timers-not-restored": {
        bad: [
            `it("a", () => { vi.useFakeTimers(); run(); expect(a).toBe(1); vi.useRealTimers(); });`,
            `it("a", () => { vi.useFakeTimers({ toFake: ["Date"] }); run(); });`,
        ],
        good: [
            `afterEach(() => { vi.useRealTimers(); }); it("a", () => { vi.useFakeTimers(); run(); });`,
            `it("a", () => { vi.useFakeTimers(); onTestFinished(() => { vi.useRealTimers(); }); run(); });`,
            `it("a", () => { vi.useFakeTimers(); try { run(); } finally { vi.useRealTimers(); } });`,
            `const stop = () => { vi.useRealTimers(); }; afterEach(stop); it("a", () => { vi.useFakeTimers(); });`,
            `export const freeze = () => { vi.useFakeTimers(); };`,
        ],
        path: "packages/a/__tests__/b.test.ts",
    },
    "guessable-temp-file": {
        bad: [
            'writeFileSync(`${file}.tmp`, bytes, { flag: "w" });',
            "const temporary = `${file}.${String(process.pid)}.tmp`; writeFileSync(temporary, bytes);",
            `await writeFile(file + ".tmp", text, "utf8");`,
        ],
        good: [
            'writeFileSync(`${file}.${randomUUID()}.tmp`, bytes, { flag: "wx" });',
            'writeFileSync(`${file}.tmp`, bytes, { flag: "wx" });',
            `writeFileSync(file, bytes);`,
        ],
        path: "packages/a/src/b.ts",
    },
    "lockfile-splits-context-package": {
        bad: [
            `snapshots:\n\n  '@lunora/react@1.0.0-alpha.327(@tanstack/react-query@5.101.4(react@19.3.1))(react@19.3.1)':\n    dependencies:\n      a: 1\n\n  '@lunora/react@1.0.0-alpha.327(@tanstack/react-query@5.108.9(@types/react@19.3.4)(react@19.3.1))(react@19.3.1)':\n    dependencies:\n      a: 1\n`,
            `snapshots:\n\n  react-dom@19.3.1(react@19.3.1):\n    dependencies:\n      a: 1\n\n  react-dom@19.3.1(react@19.3.1)(foo@1.0.0):\n    dependencies:\n      a: 1\n`,
        ],
        good: [
            `snapshots:\n\n  '@lunora/react@1.0.0-alpha.327(react@19.3.1)':\n    dependencies:\n      a: 1\n\n  '@lunora/react@1.0.0-alpha.330(react@19.3.1)':\n    dependencies:\n      a: 1\n`,
            `snapshots:\n\n  lodash@4.0.0(a@1):\n    dependencies:\n      a: 1\n\n  lodash@4.0.0(a@2):\n    dependencies:\n      a: 1\n`,
            // The entries of the `packages:` section carry no peers and are not copies.
            `packages:\n\n  react-dom@19.3.1:\n    resolution: {}\n\nsnapshots:\n\n  react-dom@19.3.1(react@19.3.1):\n    dependencies:\n      a: 1\n`,
            `snapshots:\n\n  react-dom@19.3.1(react@19.3.1):\n    dependencies:\n      a: 1\n\n---\nsnapshots:\n\n  react-dom@19.3.1(react@19.3.1):\n    dependencies:\n      a: 1\n`,
        ],
        path: "pnpm-lock.yaml",
    },
    "live-region-mounted-with-message": {
        bad: [
            `export const A = () => <div>{error && <p role="status">{error}</p>}</div>;`,
            `export const A = () => <div>{error ? <p aria-live="polite">{error}</p> : null}</div>;`,
            `export const A = () => <div>{done === undefined ? null : <span role="status">Saved</span>}</div>;`,
            `export const A = () => <div>{show && <p aria-live="polite">Saved</p>}</div>;`,
            `export const A = () => <div>{show && <p aria-live="assertive" role="status">Saved</p>}</div>;`,
        ],
        good: [
            `export const A = () => <p role="status">{error ?? null}</p>;`,
            `export const A = () => <div>{error && <p role="alert">{error}</p>}</div>;`,
            `export const A = () => <div>{error && <p>{error}</p>}</div>;`,
            `export const A = () => <div>{error ? <p role="status">{error}</p> : <p>Nothing</p>}</div>;`,
            `export const A = () => <div>{error && <p role="alert" aria-live="assertive">{error}</p>}</div>;`,
            `export const A = () => <div>{show && <p aria-live="off">Saved</p>}</div>;`,
            `export const A = () => <div>{show && <p role="status" aria-live="off">Saved</p>}</div>;`,
            `export const A = () => <div>{ready && <p role="status" />}</div>;`,
            `export const A = () => <div>{ready && <p aria-live="polite"></p>}</div>;`,
            `export const A = () => <div>{ready && <p role="status">{/* filled in later */}</p>}</div>;`,
        ],
        path: "packages/studio/src/a.tsx",
    },
    "locale-sort-in-generated-output": {
        bad: [`names.sort((a, b) => a.localeCompare(b));`],
        good: [`names.sort((a, b) => (a < b ? -1 : 1));`],
        path: "packages/codegen/src/a.ts",
    },
    "long-agents-md-item": {
        bad: [`# Chat\n\n- ${"a long story, ".repeat(120)}\n- short`],
        good: [`# Chat\n\n- short\n\n\`\`\`\n${"x".repeat(3000)}\n\`\`\`\n\n| a |\n| ${"y".repeat(2000)} |`],
        path: "backend/lunora/chat/AGENTS.md",
    },
    "payment-without-idempotency-key": {
        bad: [
            `await client.subscriptions.update(id, { cancel: true });`,
            `await client.billing.meterEvents.create(params);`,
            `await client.subscriptions.update(id, { metadata: { idempotencyKey } });`,
        ],
        good: [`await client.subscriptions.update(id, { cancel: true }, { idempotencyKey });`, `await client.subscriptions.retrieve(id);`],
        path: "packages/payment/src/providers/stripe.ts",
    },
    "pipe-to-quiet-grep": {
        bad: [
            `run: |\n    if git diff --name-only "$BASE" | grep -qE '\\.rs$'; then echo rust; fi`,
            `run: |\n    cargo tree -p core \\\n        | grep -q keyring`,
            `run: git diff "$BASE" -- pnpm-lock.yaml | grep -q x`,
            `"run": "find . | grep -q x"`,
        ],
        good: [`run: |\n    changed=$(git diff --name-only "$BASE")\n    grep -q x <<<"$changed"`, `run: printf '%s' "$changed" | grep -q x`],
        path: ".github/workflows/a.yml",
    },
    "private-plan-path": {
        bad: ["// See team/plans/lunora/agent.md", "// It is in the plans-repo checkout"],
        good: ["// See the plan for the agent.", "// See docs/plans/lunora-agent.md"],
        path: "packages/a/src/b.ts",
    },
    "sdk-without-fixture": {
        bad: [
            [{ "protocol/fixtures/rpc.json": "{}", "sdks/go/test.go": "rpc.json", "sdks/python/test.py": "ws-frames.json" }],
            [{ "protocol/fixtures/rpc.json": "{}", "sdks/go/README.md": "rpc.json", "sdks/go/test.go": "" }],
            [{ "protocol/fixtures/rpc.json": "{}", "sdks/go/test.go": "// TODO: replay rpc.json\n/* rpc.json */\n" }],
        ],
        good: [
            [
                {
                    "protocol/fixtures/rpc.json": "{}",
                    "sdks/go/test.go": "../protocol/fixtures/rpc.json",
                    "sdks/python/test.py": "load('rpc.json')",
                    "sdks/smoke/go/a.go": "",
                },
            ],
        ],
    },
    "test-accepts-any-rejection": {
        bad: [
            `await expect(run()).rejects.toThrow();`,
            `await expect(run()).rejects.toBeDefined();`,
            `const result = await run().then(() => "ok", () => "refused");`,
        ],
        good: [
            `await expect(run()).rejects.toThrow(/not allowed/);`,
            `await expect(run()).rejects.toMatchObject({ code: "FORBIDDEN" });`,
            `await run().then(() => "ok", (error) => error.code);`,
            // A probe that asks only whether a promise has settled: the same label on both sides.
            `const state = await run().then(() => "settled", () => "settled");`,
        ],
        path: "packages/a/__tests__/b.test.ts",
    },
    "quoted-key-blind-lookup": {
        bad: [
            `const property = config.getProperty("channels");`,
            `const name = Node.isObjectLiteralExpression(options) ? options.getProperty("name") : undefined;`,
            `const member = objectLiteralOf(node.getExpression())?.getProperty(node.getName());`,
        ],
        good: [
            `const property = findObjectProperty(config, "channels");`,
            `const member = type.getProperty("handler")?.getTypeAtLocation(at);`,
            `const returned = call.getReturnType().getProperty(name);`,
            `const side = standardType.getProperty("types");`,
        ],
        path: "packages/codegen/src/discover/a.ts",
    },
    "unpinned-build-input": {
        bad: [
            [{ ".github/workflows/a.yml": "jobs:\n  x:\n    steps:\n      - run: pip install ruff\n" }],
            [{ "docker/Dockerfile": "FROM node:22-slim\nRUN true\n" }],
        ],
        good: [
            [
                {
                    ".github/workflows/a.yml":
                        "jobs:\n  x:\n    steps:\n      - run: pip install ruff==0.8.4\n      - run: python -m pip install --require-hashes -r reqs.txt\n",
                },
            ],
            [{ "docker/Dockerfile": "FROM node:22-slim@sha256:abc AS base\nFROM base AS app\nFROM scratch\n" }],
        ],
    },
    "temp-directory-not-removed": {
        bad: [
            `it("a", () => { const dir = mkdtempSync(join(tmpdir(), "x-")); run(dir); rmSync(dir, { recursive: true }); });`,
            `const dir = mkdtempSync(join(tmpdir(), "x-")); it("a", () => { run(dir); });`,
            `it("a", async () => { const dir = await mkdtemp(join(tmpdir(), "x-")); run(dir); });`,
        ],
        good: [
            `it("a", () => { const dir = mkdtempSync(join(tmpdir(), "x-")); onTestFinished(() => { rmSync(dir, { recursive: true }); }); run(dir); });`,
            `const dir = mkdtempSync(join(tmpdir(), "x-")); afterAll(() => { rmSync(dir, { recursive: true }); }); it("a", () => { run(dir); });`,
            `it("a", () => { const dir = mkdtempSync(join(tmpdir(), "x-")); try { run(dir); } finally { rmSync(dir, { recursive: true }); } });`,
            `beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "x-")); return () => { rmSync(dir, { recursive: true }); }; }); it("a", () => {});`,
            `afterAll(removeTemporaryDirectories); it("a", async () => { dirs.push(await mkdtemp(join(tmpdir(), "x-"))); });`,
            `export const makeFixture = () => mkdtempSync(join(tmpdir(), "x-"));`,
        ],
        path: "packages/a/__tests__/b.test.ts",
    },
    "unclosed-code-fence": {
        bad: [
            "# Page\n\n```ts\nconst a = 1;\n",
            "```ts\nconst a = 1;\n    ```\n",
            "# Page\n\n````ts\nconst a = 1;\n```\n\nMore text\n",
            "```ts\nconst a = 1;\n~~~\n",
        ],
        good: [
            "# Page\n\n```ts\nconst a = 1;\n```\n",
            "````md\n```ts\nconst a = 1;\n```\n````\n",
            "Use ```code``` inline.\n",
            "- item\n\n    ```ts\n    const a = 1;\n    ```\n",
            "~~~\nraw\n~~~\n",
            "- ```ts\n  const a = 1;\n  ```\n",
            "1. Run it:\n\n    ```ts\n    const a = 1;\n    ```\n",
            "Text\n\n    ```ts\n    indented code, not a fence\n",
        ],
        path: "apps/docs/src/content/docs/a.mdx",
    },
    "unwired-check-script": {
        bad: [
            [
                {
                    "package.json": "{}",
                    "scripts/check-a.js": "",
                    "scripts/check-b.js": "// like check-a.js",
                    ".github/workflows/lint.yml": "run: node scripts/check-b.js",
                },
            ],
        ],
        good: [[{ "package.json": `{ "scripts": { "a": "node scripts/check-a.js" } }`, "scripts/check-a.js": "" }]],
    },
};

const find = (id, path, example) => {
    const tree = typeof example === "string" ? memoryTree({ [path]: example }) : memoryTree(...example);

    return runRules(
        rules.filter((rule) => rule.id === id),
        tree,
    );
};

for (const { id } of rules) {
    test(id, () => {
        assert.ok(cases[id], "a rule needs examples");

        const { bad, good, path } = cases[id];

        for (const example of bad) {
            assert.notEqual(find(id, path, example).length, 0, `not reported: ${JSON.stringify(example)}`);
        }

        for (const example of good) {
            assert.deepEqual(find(id, path, example), [], `reported: ${JSON.stringify(example)}`);
        }
    });
}

test("a disable comment needs the rule and a reason", () => {
    const id = "detached-jsdoc";
    const { path } = cases[id];
    const source = (comment) => `import a from "a";\n${comment}\n/** One. */\n/** Two. */\nconst b = 1;`;

    assert.equal(find(id, path, source("// repo-rule-disable-next-line detached-jsdoc -- kept for the example")).length, 0);
    assert.equal(find(id, path, source("// repo-rule-disable-next-line detached-jsdoc")).length, 1);
    assert.equal(find(id, path, source('const help = "// repo-rule-disable-next-line detached-jsdoc -- not a comment";')).length, 1);
    assert.equal(find(id, path, source("// repo-rule-disable-next-line cached-rejection -- kept for the example")).length, 1);
});

test("the baseline allows what a file had, and no more", () => {
    const findings = [1, 2].map((line) => {
        return { line, message: "", path: "a.ts", rule: "r" };
    });

    assert.deepEqual(countFindings(findings), { r: { "a.ts": 2 } });
    assert.equal(compareWithBaseline(findings, { r: { "a.ts": 2 } }).excess.length, 0);
    assert.equal(compareWithBaseline(findings, { r: { "a.ts": 1 } }).excess.length, 2);
    assert.equal(compareWithBaseline(findings, {}).excess.length, 2);
    assert.deepEqual(compareWithBaseline([], { r: { "a.ts": 2 } }).lower, ["r a.ts"]);
});

test("a branch answers only for the findings it adds itself", () => {
    const caught = "await expect(run()).rejects.toThrow();\n";
    const path = "packages/a/src/b.test.ts";
    const other = "packages/a/src/c.test.ts";
    const target = memoryTree({ [path]: caught });
    const excessOf = (files) => {
        const findings = runRules(rules, memoryTree(files));
        const { excess } = compareWithBaseline(findings, {});

        return compareWithBaseline(findings, mergeBaselines({}, alreadyThere(rules, target, excess))).excess.map((finding) => finding.path);
    };

    assert.deepEqual(excessOf({ [path]: caught }), []);
    assert.deepEqual(excessOf({ [path]: caught + caught }), [path, path]);
    assert.deepEqual(excessOf({ [other]: caught, [path]: caught }), [other]);
});

test("a file the parser cannot read stops the check", () => {
    assert.throws(() => find("detached-jsdoc", cases["detached-jsdoc"].path, "const = ;"));
});

test("every private path in a file is reported", () => {
    assert.equal(find("private-plan-path", "docs/a.md", "team/plans/lunora/one.md\nteam/plans/lunora/two.md").length, 2);
});
