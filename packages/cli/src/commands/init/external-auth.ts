/**
 * `lunora init`'s auth choice: Lunora's own `@lunora/auth` (better-auth), an
 * external identity provider whose JWT the Worker verifies with
 * `@lunora/jwt-auth` (Clerk, WorkOS, Auth0), or none.
 *
 * The external providers install through their registry item (`auth-<p>-jwt`:
 * the `@lunora/jwt-auth` dependency, `lunora/identity/<p>.ts` and the
 * `.dev.vars` entries); {@link wireExternalAuth} then connects the scaffolded
 * resolver to the Worker as `resolveIdentity` and lets the client's sockets
 * carry the bearer.
 */
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

import { DEV_VARS_EXAMPLE_FILE, DEV_VARS_FILE } from "@lunora/config/cli";
import { findWranglerFile, readWranglerJsonc } from "@lunora/config/cloudflare";
import { dirname, join, relative } from "@visulima/path";
import { ts } from "ts-morph";

import type { Logger } from "../../util/logger";

type ExternalAuthProvider = "auth0" | "clerk" | "workos";

/** The `--auth` values: Lunora's own auth, an external provider, or none. */
type AuthChoice = ExternalAuthProvider | "lunora" | "none";

const AUTH_CHOICE_OPTIONS: ReadonlyArray<{ description: string; label: string; value: AuthChoice }> = [
    { description: "No sign-in yet; add it later with `lunora add auth`", label: "None", value: "none" },
    { description: "Users and sessions in your own D1, via better-auth (@lunora/auth)", label: "Lunora auth", value: "lunora" },
    { description: "Clerk owns the session; the Worker verifies its session token", label: "Clerk", value: "clerk" },
    { description: "WorkOS AuthKit owns the session; the Worker verifies its access token", label: "WorkOS AuthKit", value: "workos" },
    { description: "Auth0 owns the session; the Worker verifies its access token", label: "Auth0", value: "auth0" },
];

const AUTH_CHOICES: ReadonlyArray<AuthChoice> = AUTH_CHOICE_OPTIONS.map((option) => option.value);

interface ExternalAuthSpec {
    /** The client-side token wiring, printed as the next step (the provider SDK and its framework binding are the app's choice). */
    clientSnippet: string;
    /** The env vars the registry item writes to `.dev.vars`, recorded in the committed `.dev.vars.example` too. */
    envVars: ReadonlyArray<string>;
    /** The resolver the registry item's `lunora/identity/<file>.ts` exports. */
    identity: string;
    /** `lunora/identity/<file>.ts`. */
    identityFile: string;
    /** The registry item that installs it. */
    item: string;
}

const EXTERNAL_AUTH: Readonly<Record<ExternalAuthProvider, ExternalAuthSpec>> = {
    auth0: {
        clientSnippet: [
            "// @auth0/auth0-react: <Auth0Provider authorizationParams={{ audience: AUTH0_AUDIENCE }} useRefreshTokens>",
            "// const { getAccessTokenSilently, isLoading, user } = useAuth0();",
            "// In a useEffect over [client, getAccessTokenSilently, isLoading, user?.sub]:",
            "if (isLoading) return;",
            "if (!user) return client.setAuthToken(null, null);",
            "const fetchToken = () => getAccessTokenSilently().catch((error) => {",
            '    if (["login_required", "missing_refresh_token"].includes(error?.error)) return null; // signed out',
            "    throw error;",
            "});",
            "return setAuthTokenProvider(client, fetchToken, { subject: user.sub });",
        ].join("\n"),
        envVars: ["AUTH0_DOMAIN", "AUTH0_AUDIENCE"],
        identity: "auth0Identity",
        identityFile: "auth0",
        item: "auth-auth0-jwt",
    },
    clerk: {
        clientSnippet: [
            "// @clerk/react: const { getToken, isLoaded, isSignedIn, userId } = useAuth();",
            "// In a useEffect over [client, getToken, isLoaded, isSignedIn, userId]:",
            "if (!isLoaded) return;",
            "if (!isSignedIn) return client.setAuthToken(null, null);",
            "return setAuthTokenProvider(client, getToken, { subject: userId });",
        ].join("\n"),
        envVars: ["CLERK_PUBLISHABLE_KEY", "CLERK_AUTHORIZED_PARTIES"],
        identity: "clerkIdentity",
        identityFile: "clerk",
        item: "auth-clerk-jwt",
    },
    workos: {
        clientSnippet: [
            "// @workos-inc/authkit-react: const { getAccessToken, isLoading, user } = useAuth();",
            "// In a useEffect over [client, getAccessToken, isLoading, user?.id]:",
            "if (isLoading) return;",
            "if (!user) return client.setAuthToken(null, null);",
            "const fetchToken = () => getAccessToken().catch((error) => {",
            "    if (error instanceof LoginRequiredError) return null; // signed out",
            "    throw error;",
            "});",
            "return setAuthTokenProvider(client, fetchToken, { subject: user.id });",
        ].join("\n"),
        envVars: ["WORKOS_CLIENT_ID"],
        identity: "workosIdentity",
        identityFile: "workos",
        item: "auth-workos-jwt",
    },
};

const isExternalAuthProvider = (choice: AuthChoice): choice is ExternalAuthProvider => Object.hasOwn(EXTERNAL_AUTH, choice);

/** Parse `--auth`; an unknown value warns and resolves `none`, so the interactive auth question is skipped as the warning says. */
const parseAuthChoice = (raw: string, warn: (message: string) => void): AuthChoice => {
    const value = raw.trim().toLowerCase();

    if ((AUTH_CHOICES as ReadonlyArray<string>).includes(value)) {
        return value as AuthChoice;
    }

    warn(`init: unknown --auth "${raw}" — expected ${AUTH_CHOICES.join(" | ")}; skipping auth.`);

    return "none";
};

/**
 * Where the templates build their app with `defineApp()`. The shared builders
 * (`lunora/app.ts`, `src/app.ts`) come first: two Worker entries finish them, so
 * auth wired there reaches both dev and deploy.
 */
const ENTRY_CANDIDATES = [
    "lunora/app.ts",
    "src/app.ts",
    "lunora/server.ts",
    "src/server.ts",
    "src/server/index.ts",
    "src/server/index.tsx",
    "src/index.ts",
    "src/worker.ts",
];

/** A Vite-first app's wrangler `main`: `@lunora/vite` composes the worker and applies `lunora.config.ts`'s `app` hook. */
const COMPOSED_WORKER = "virtual:lunora/worker";

const CONFIG_FILES = ["lunora.config.ts", "lunora.config.mts", "lunora.config.js", "lunora.config.mjs"];

/** Where `new LunoraClient(` lives across the templates (React/Vue/Svelte/Solid roots, Nuxt plugins, Next providers). */
const CLIENT_DIRECTORIES = ["src", "app", "pages", "plugins"];

const CLIENT_FILE = /\.(?:[jt]sx?|svelte|vue)$/u;

/** A terminal call on its own line: `.build()` / `.buildFrameworkWorker(host)` return a `ComposedApp`, which has no `.extend`. */
const TERMINAL_CALL = /\n([\t ]*)\.build(?:FrameworkWorker)?\(/uy;

const OPENERS = new Set(["(", "[", "{"]);
const CLOSERS = new Set([")", "]", "}"]);

/** The index just past what starts at `index` when it is a string, template or comment; `index` otherwise. */
const skipLiteral = (source: string, index: number): number => {
    const char = source[index];

    if (char === "/" && source[index + 1] === "/") {
        const lineEnd = source.indexOf("\n", index);

        return lineEnd === -1 ? source.length : lineEnd;
    }

    if (char === "/" && source[index + 1] === "*") {
        const close = source.indexOf("*/", index + 2);

        return close === -1 ? source.length : close + 2;
    }

    if (char !== '"' && char !== "'" && char !== "`") {
        return index;
    }

    let cursor = index + 1;

    while (cursor < source.length && source[cursor] !== char) {
        cursor += source[cursor] === "\\" ? 2 : 1;
    }

    return cursor + 1;
};

/**
 * Where the `defineApp()` chain starting at `start` ends, at bracket depth 0 so a `;` inside a callback body does
 * not count: before its terminal call's line, or at the `;` closing a shared builder finished elsewhere.
 */
// ponytail: a lexical scan, not a parse; regex literals and `${}` holding a backtick are not tracked.
const chainEnd = (source: string, start: number): { at: number; indent: string } | undefined => {
    let depth = 0;
    let index = start;

    while (index < source.length) {
        const skipped = skipLiteral(source, index);

        if (skipped !== index) {
            index = skipped;

            continue;
        }

        const char = source[index] ?? "";

        TERMINAL_CALL.lastIndex = index;

        const terminal = depth === 0 ? (TERMINAL_CALL.exec(source) ?? undefined) : undefined;

        if (terminal !== undefined) {
            return { at: index, indent: terminal[1] ?? "    " };
        }

        if (depth === 0 && char === ";") {
            return { at: index, indent: "    " };
        }

        depth += OPENERS.has(char) ? 1 : 0;
        depth -= CLOSERS.has(char) ? 1 : 0;
        index += 1;
    }

    return undefined;
};

/** The relative `import` specifier from `fromFile` to `lunora/identity/<file>`, in the `.js` spelling the templates use. */
const identitySpecifier = (projectDirectory: string, fromFile: string, spec: ExternalAuthSpec): string => {
    const target = relative(dirname(join(projectDirectory, fromFile)), join(projectDirectory, "lunora", "identity", spec.identityFile));

    return `${target.startsWith(".") ? target : `./${target}`}.js`;
};

/** What wiring did to the file it chose: wrote the resolver, found it already there, or found another `resolveIdentity` it must not replace. */
interface ServerWiring {
    file: string;
    outcome: "already-wired" | "has-resolver" | "wired";
}

const RESOLVE_IDENTITY = /\bresolveIdentity\b/u;

/** An `import` statement through its module string and the rest of that line (a `;`, a trailing comment, or neither). */
const IMPORT_STATEMENT = /^import[^"']*["'][^"'\n]*["'][^\n]*\n/u;

/** The patched `candidate` source, or what stopped the patch; `undefined` when it builds no `defineApp()` chain. */
const wireSource = (
    projectDirectory: string,
    candidate: string,
    source: string,
    spec: ExternalAuthSpec,
): { outcome: "already-wired" | "has-resolver" } | { outcome: "wired"; patched: string } | undefined => {
    const start = source.indexOf("defineApp<");
    const end = start === -1 ? undefined : chainEnd(source, start);

    if (end === undefined) {
        return undefined;
    }

    if (source.includes(`${spec.identity}(env)`)) {
        return { outcome: "already-wired" };
    }

    // `.extend` results merge in order, so a second `resolveIdentity` would silently replace the app's own.
    if (RESOLVE_IDENTITY.test(source)) {
        return { outcome: "has-resolver" };
    }

    const { at, indent } = end;
    const extend = `\n${indent}// Verify the provider's token on every request and feed it into ctx.auth (memoized for 5 s).\n${indent}.extend((env) => ({ resolveIdentity: ${spec.identity}(env) }))`;
    const imports = `import { ${spec.identity} } from "${identitySpecifier(projectDirectory, candidate, spec)}";\n`;

    // After the last import statement, so the file's own header comment stays first; at the top when none is found.
    const lastImport = source.lastIndexOf("\nimport ", start);
    const statement = lastImport === -1 ? undefined : IMPORT_STATEMENT.exec(source.slice(lastImport + 1));
    const afterImports = statement === undefined || statement === null ? 0 : lastImport + 1 + statement[0].length;

    return { outcome: "wired", patched: source.slice(0, afterImports) + imports + source.slice(afterImports, at) + extend + source.slice(at) };
};

/**
 * Chain `.extend((env) => ({ resolveIdentity }))` onto the app's `defineApp()`
 * builder, at the end of the chain, and import what it uses. Returns the file
 * and what happened to it, or `undefined` when no candidate calls `defineApp()`.
 */
const wireEntry = (projectDirectory: string, spec: ExternalAuthSpec): ServerWiring | undefined => {
    for (const candidate of ENTRY_CANDIDATES) {
        const path = join(projectDirectory, candidate);
        const result = existsSync(path) ? wireSource(projectDirectory, candidate, readFileSync(path, "utf8"), spec) : undefined;

        if (result?.outcome === "wired") {
            writeFileSync(path, result.patched);
        }

        if (result !== undefined) {
            return { file: candidate, outcome: result.outcome };
        }
    }

    return undefined;
};

const composesWorker = (projectDirectory: string): boolean => {
    const wranglerPath = findWranglerFile(projectDirectory);

    return wranglerPath !== undefined && readWranglerJsonc<{ main?: string }>(wranglerPath).parsed?.main === COMPOSED_WORKER;
};

/**
 * A Vite-first app has no entry: its builder calls go in `lunora.config.ts`'s
 * `app` hook, which only the composed worker reads. Only such a project without
 * a config file gets one written.
 */
const wireConfig = (projectDirectory: string, spec: ExternalAuthSpec): string | undefined => {
    if (!composesWorker(projectDirectory) || CONFIG_FILES.some((file) => existsSync(join(projectDirectory, file)))) {
        return undefined;
    }

    writeFileSync(
        join(projectDirectory, "lunora.config.ts"),
        `import type { AppBuilder, LunoraConfig } from "./lunora/_generated/app";
import { ${spec.identity} } from "./lunora/identity/${spec.identityFile}";

export default {
    // Verify the provider's token on every request and feed it into ctx.auth (memoized for 5 s).
    app: (app: AppBuilder<object>): AppBuilder<object> => app.extend((env) => ({ resolveIdentity: ${spec.identity}(env) })),
} satisfies LunoraConfig<object>;
`,
    );

    return "lunora.config.ts";
};

const findClientFiles = (directory: string, depth = 0): string[] => {
    if (depth > 3 || !existsSync(directory)) {
        return [];
    }

    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const path = join(directory, entry.name);

        if (entry.isDirectory()) {
            return entry.name === "node_modules" ? [] : findClientFiles(path, depth + 1);
        }

        return CLIENT_FILE.test(entry.name) ? [path] : [];
    });
};

/** The `<script>` blocks of a Svelte or Vue component, as the opening tag, the code, and the closing tag. */
const SCRIPT_BLOCK = /(<script\b[^>]*>)([\s\S]*?)<\/script\b[^>]*>/giu;

/** Svelte and Vue components, whose client sits in a `<script>` block rather than in the file. */
const SFC_FILE = /\.(?:svelte|vue)$/u;

/** Whether `object` already sets the option, so a call the app configured itself is left as written. */
const setsUpgradeBearer = (object: ts.ObjectLiteralExpression, file: ts.SourceFile): boolean =>
    object.properties.some(
        (property) => (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) && property.name.getText(file) === "authTokenOnUpgrade",
    );

/**
 * Add `authTokenOnUpgrade: true` to each client construction in `source` that does not set it: `new LunoraClient({ … })`, and
 * Analog's `provideLunora(…)` call, with options or without. The setting goes after the last property or spread, so a spread
 * before it cannot overwrite it. The call sites come from the parsed syntax tree, so a comment or string that names one is left
 * alone. Returns the patched text, or `undefined` when no call needed the setting.
 */
const patchClientSource = (source: string): string | undefined => {
    const file = ts.createSourceFile("client.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const insertions: { at: number; text: string }[] = [];

    const withBearer = (options: ts.ObjectLiteralExpression): void => {
        if (setsUpgradeBearer(options, file)) {
            return;
        }

        const last = options.properties.at(-1);

        insertions.push(
            last === undefined
                ? { at: options.getStart(file) + 1, text: " authTokenOnUpgrade: true " }
                : { at: last.getEnd(), text: ", authTokenOnUpgrade: true" },
        );
    };

    const visit = (node: ts.Node): void => {
        if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "LunoraClient") {
            const [options] = node.arguments ?? [];

            if (options !== undefined && ts.isObjectLiteralExpression(options)) {
                withBearer(options);
            }
        } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "provideLunora") {
            const [options] = node.arguments;

            if (options === undefined) {
                insertions.push({ at: node.getEnd() - 1, text: "{ authTokenOnUpgrade: true }" });
            } else if (ts.isObjectLiteralExpression(options)) {
                withBearer(options);
            }
        }

        ts.forEachChild(node, visit);
    };

    visit(file);

    if (insertions.length === 0) {
        return undefined;
    }

    // Applied last-first, so each earlier insertion point is still valid.
    let patched = source;

    for (const { at, text } of insertions.toSorted((left, right) => right.at - left.at)) {
        patched = `${patched.slice(0, at)}${text}${patched.slice(at)}`;
    }

    return patched;
};

/**
 * The patched text of a client file, or `undefined` when nothing in it needed the setting. A Svelte or Vue component keeps its
 * client in a `<script>` block, which is not TypeScript as a whole, so each block is patched on its own.
 */
const patchClientFile = (path: string, source: string): string | undefined => {
    if (!SFC_FILE.test(path)) {
        return patchClientSource(source);
    }

    let out = "";
    let cursor = 0;

    for (const match of source.matchAll(SCRIPT_BLOCK)) {
        const [, opening = "", code = ""] = match;
        const codeStart = match.index + opening.length;
        const patched = patchClientSource(code);

        if (patched !== undefined) {
            out += `${source.slice(cursor, codeStart)}${patched}`;
            cursor = codeStart + code.length;
        }
    }

    if (cursor === 0) {
        return undefined;
    }

    return `${out}${source.slice(cursor)}`;
};

/**
 * Turn on `authTokenOnUpgrade` where the app builds its client (`new LunoraClient`, or Analog's `provideLunora()`), so the
 * live-query sockets carry the bearer too (a browser cannot set `Authorization` on a WebSocket). Returns the patched files.
 */
const enableUpgradeBearer = (projectDirectory: string): string[] =>
    CLIENT_DIRECTORIES.flatMap((directory) => findClientFiles(join(projectDirectory, directory))).filter((path) => {
        const patched = patchClientFile(path, readFileSync(path, "utf8"));

        if (patched === undefined) {
            return false;
        }

        writeFileSync(path, patched);

        return true;
    });

/**
 * Record the provider's env vars in `.dev.vars.example`, the committed list of
 * what to fill in (`.dev.vars` itself is gitignored), with the placeholder the
 * registry item wrote to `.dev.vars`. Keys already listed are left alone.
 */
const recordEnvExample = (projectDirectory: string, spec: ExternalAuthSpec): boolean => {
    const examplePath = join(projectDirectory, DEV_VARS_EXAMPLE_FILE);
    const devVariablesPath = join(projectDirectory, DEV_VARS_FILE);
    const example = existsSync(examplePath) ? readFileSync(examplePath, "utf8") : "";
    const devVariables = existsSync(devVariablesPath) ? readFileSync(devVariablesPath, "utf8").split("\n") : [];
    const missing = spec.envVars.filter((key) => !example.split("\n").some((line) => line.startsWith(`${key}=`)));

    if (missing.length === 0) {
        return false;
    }

    const lines = missing.map((key) => devVariables.find((line) => line.startsWith(`${key}=`)) ?? `${key}=`);
    const separator = example.length === 0 || example.endsWith("\n") ? "" : "\n";

    appendFileSync(examplePath, `${separator}# ${spec.item}: the identity provider the Worker verifies tokens from.\n${lines.join("\n")}\n`);

    return true;
};

/**
 * Connect an installed `auth-<p>-jwt` item: `resolveIdentity` on the Worker
 * (the entry's `defineApp()` chain, else a new `lunora.config.ts`), and
 * `authTokenOnUpgrade` on the client. What it cannot place is printed, with
 * the client's token wiring, as the next step.
 */
const wireExternalAuth = (projectDirectory: string, provider: ExternalAuthProvider, logger: Logger): void => {
    const spec = EXTERNAL_AUTH[provider];
    const configWiring = (): ServerWiring | undefined => {
        const file = wireConfig(projectDirectory, spec);

        return file === undefined ? undefined : { file, outcome: "wired" };
    };
    const server = wireEntry(projectDirectory, spec) ?? configWiring();

    if (server === undefined) {
        logger.warn(
            `auth: add \`.extend((env) => ({ resolveIdentity: ${spec.identity}(env) }))\` to your app builder (lunora.config.ts \`app\` hook or the Worker entry) — ${spec.identity} is in lunora/identity/${spec.identityFile}.ts.`,
        );
    } else if (server.outcome === "already-wired") {
        logger.info(`auth: ${server.file} already wires ${spec.identity}; left as is.`);
    } else if (server.outcome === "has-resolver") {
        logger.warn(
            `auth: ${server.file} already sets resolveIdentity, so it was left as is. Compose the two: \`resolveIdentity: composeIdentityResolvers([${spec.identity}(env), <your resolver>])\` — ${spec.identity} is in lunora/identity/${spec.identityFile}.ts.`,
        );
    } else {
        logger.success(`auth: wired ${spec.identity} as resolveIdentity in ${server.file}`);
    }

    if (recordEnvExample(projectDirectory, spec)) {
        logger.success(`auth: listed ${spec.envVars.join(", ")} in ${DEV_VARS_EXAMPLE_FILE}`);
    }

    const bearerFiles = enableUpgradeBearer(projectDirectory);

    for (const file of bearerFiles) {
        logger.success(`auth: turned on authTokenOnUpgrade in ${relative(projectDirectory, file)}`);
    }

    if (bearerFiles.length === 0) {
        logger.warn("auth: no client construction found to turn on authTokenOnUpgrade; set it on your client by hand");
    }

    logger.info(
        `auth: hand the provider's token to Lunora once signed in (setAuthTokenProvider from lunorash/client or @lunora/client):\n${spec.clientSnippet}\nFill in the env vars the item wrote to .dev.vars.`,
    );
};

export type { AuthChoice, ExternalAuthProvider };
export { AUTH_CHOICE_OPTIONS, EXTERNAL_AUTH, isExternalAuthProvider, parseAuthChoice, wireExternalAuth };
