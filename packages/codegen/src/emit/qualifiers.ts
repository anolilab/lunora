import declaredOutputWins from "../declared-output";
import type { FunctionIR } from "../ir";
import { validatorToType } from "./shared";

const GENERATED_IMPORT_RE = /import\("(?<spec>(?:\.\.?\/)*_generated\/[^"]+)"\)/gu;
const GENERATED_PREFIX_RE = /^(?:\.\.?\/)*_generated\//u;

/**
 * A rendered qualifier's final segment already carries a file extension. A user
 * file may import a generated module either way (`"./_generated/dataModel"` or
 * `"./_generated/dataModel.js"`), and the extensionless form would be a TS2835 in
 * the emitted `_generated/*` — those files are consumed under NodeNext, where the
 * extension is mandatory — so it is added back when absent.
 */
const QUALIFIER_HAS_EXTENSION_RE = /\.[A-Za-z]\w*$/u;

/**
 * Rebase the `_generated/*` qualifiers ts-morph printed relative to the source file (`../_generated/dataModel`, any number of
 * leading `./`/`../`), one level too deep once inlined into `_generated/*`, so strip through `_generated/`.
 * Absolute specifiers are left alone.
 */
const relocateGeneratedImports = (returnType: string): string =>
    returnType.replaceAll(GENERATED_IMPORT_RE, (_match, spec: string) => {
        const stripped = spec.replace(GENERATED_PREFIX_RE, "./");
        const withExtension = QUALIFIER_HAS_EXTENSION_RE.test(stripped) ? stripped : `${stripped}.js`;

        return `import("${withExtension}")`;
    });

const IMPORT_QUALIFIER_RE = /import\("(?<spec>[^"]+)"\)/gu;

/** The path segment whose LAST occurrence separates the store layout from the specifier. */
const NODE_MODULES_SEGMENT = "node_modules/";

/**
 * A `@types/*` tail is never a specifier: the declarations for `foo` live in
 * `@types/foo`, but the name anything imports is `foo`. Recovering the directory
 * name would emit a package that does not exist, replacing a path that at least
 * resolved locally — so leave the qualifier alone and let the relative rebasers
 * have it.
 */
const TYPES_PACKAGE_SPEC_RE = /^@types\//u;

/**
 * Recover the specifier from a qualifier the checker printed as a store path
 * (`.pnpm/…/node_modules/@lunora/server/data-model`): everything after the FINAL
 * `node_modules/`. Must run before the relative rebasers, which would claim a
 * `../../node_modules/…` form as a user module. Located with `lastIndexOf`, not a
 * pattern: `(?:…/)?node_modules/` backtracks polynomially on user-controlled input (ReDoS).
 */
const unresolveStoreQualifiers = (rendered: string): string =>
    rendered.replaceAll(IMPORT_QUALIFIER_RE, (match, spec: string) => {
        const segmentStart = spec.lastIndexOf(NODE_MODULES_SEGMENT);

        // Anchored on a path boundary, never a word boundary: `vendor-node_modules/`
        // ends with the segment's text but is an ordinary directory, and rewriting
        // through it would turn a working relative path into a bare specifier.
        if (segmentStart === -1 || (segmentStart > 0 && spec[segmentStart - 1] !== "/")) {
            return match;
        }

        const recovered = spec.slice(segmentStart + NODE_MODULES_SEGMENT.length);

        return recovered === "" || TYPES_PACKAGE_SPEC_RE.test(recovered) ? match : `import("${recovered}")`;
    });

/** Any relative `import("…")` qualifier — the user's own modules as well as `_generated/*`. */
const RELATIVE_IMPORT_RE = /import\("(?<spec>\.\.?\/[^"]+)"\)/gu;

/** The leading `./` / `../` run of a relative specifier, stripped before testing for the `_generated/` prefix. */
const LEADING_RELATIVE_RUN_RE = /^(?:\.\.?\/)+/u;

/** Collapse `a/./b` and `a/b/../c` without touching a leading `../` run. */
const normalizeRelativePath = (path: string): string => {
    const segments: string[] = [];

    for (const segment of path.split("/")) {
        if (segment === "" || segment === ".") {
            continue;
        }

        if (segment === ".." && segments.length > 0 && segments.at(-1) !== "..") {
            segments.pop();
            continue;
        }

        segments.push(segment);
    }

    return segments.join("/");
};

/**
 * Rebase a relative `import("…")` qualifier that points at one of the USER's own
 * modules so it resolves from `_generated/` instead of from the source file.
 *
 * The type checker prints a type relative to the module it was read in, so a
 * handler in `lunora/auth/functions.ts` returning a type from its own
 * `./lib/types` renders as `import("./lib/types").BetterAuthUser`. Inlined
 * verbatim into `lunora/_generated/api.ts` that means
 * `lunora/_generated/lib/types`, which does not exist — TS2307, inside a
 * generated file, while `lunora codegen` exits 0.
 *
 * That combination is why it hides: a build script that filters `_generated`
 * out of its error report — reasonable, since nobody edits generated files —
 * sees a clean run while `api.ts` does not compile. It surfaces only when a
 * SIBLING package builds the same file and has nowhere to hide the errors.
 *
 * `_generated/*` qualifiers are handled by {@link relocateGeneratedImports} and
 * left alone here; absolute specifiers are already correct from any directory.
 */
const relocateUserRelativeImports = (returnType: string, filePath: string): string =>
    returnType.replaceAll(RELATIVE_IMPORT_RE, (match, spec: string) => {
        if (GENERATED_PREFIX_RE.test(spec.replace(LEADING_RELATIVE_RUN_RE, ""))) {
            return match;
        }

        // `filePath` is relative to `lunora/` without an extension, so its
        // directory is where the checker resolved this specifier from.
        const sourceDirectory = filePath.includes("/") ? filePath.slice(0, filePath.lastIndexOf("/")) : "";
        const fromLunoraRoot = normalizeRelativePath(`${sourceDirectory}/${spec}`);

        // `_generated/` sits one level under `lunora/`, so climbing out of it
        // lands on the root the resolved path is expressed from.
        const rebased = `../${fromLunoraRoot}`;

        return `import("${QUALIFIER_HAS_EXTENSION_RE.test(rebased) ? rebased : `${rebased}.js`}")`;
    });

/**
 * Make every `import("…")` qualifier in a rendered type resolve from inside
 * `_generated/`: a `node_modules` path recovered back to a specifier by
 * {@link unresolveStoreQualifiers}, `_generated/*` targets rebased by
 * {@link relocateGeneratedImports}, the user's own modules by
 * {@link relocateUserRelativeImports}. Order is load-bearing throughout (the
 * store-path recovery must precede the relative rebasers, which would otherwise
 * claim a `../../node_modules/…` form as a user module; the user rebase skips
 * `_generated/` prefixes and hands them on), which is why the three live behind
 * one name instead of being spelled out at each site.
 *
 * Applies to ARGUMENT types as well as return types (a `v.from(…)` argument can carry a
 * relative qualifier too). A missed one is a TS2307 in a generated file while codegen exits 0.
 */
const rebaseRelativeQualifiers = (rendered: string, filePath: string): string =>
    relocateGeneratedImports(relocateUserRelativeImports(unresolveStoreQualifiers(rendered), filePath));

/**
 * Every base package the `lunorash` umbrella re-exports (its top-level,
 * non-`.`/non-`./package.json` export segments — see
 * `packages/lunora/package.json`). Drives both {@link UMBRELLA_QUALIFIER_RE}
 * below and the codegen test asserting this list stays in sync with the
 * umbrella's manifest (`run-codegen.test.ts`) — the anti-drift lock that
 * catches the next omission before it ships, the way `flags` was omitted
 * here once already.
 */
const UMBRELLA_BASE_PACKAGES = ["client", "do", "errors", "flags", "observability", "platform", "ratelimit", "runtime", "server", "values"] as const;

/**
 * An `import("@lunora/<base>")` qualifier the checker rendered into a args/return type. An umbrella-only app
 * does not depend on `@lunora/<base>` (TS2307), so it is rewritten to `lunorash/<base>`. Add-ons are
 * installed separately and left alone.
 */
const UMBRELLA_QUALIFIER_RE = new RegExp(String.raw`import\("@lunora/(?<pkg>${UMBRELLA_BASE_PACKAGES.join("|")})(?<subpath>/[^"]*)?"\)`, "gu");

/**
 * Subpaths are forwarded verbatim, which is only safe where the umbrella mirrors a package's subpath exports
 * 1:1. These two do not, so only a listed subpath (or none) is rewritten:
 *
 * - `flags`: the umbrella renames `/providers/{env,flagship,memory}` to `/env`, `/flagship`, `/memory` and mirrors only `/web`.
 * - `platform`: the umbrella re-exports no subpaths.
 */
const UMBRELLA_MIRRORED_SUBPATHS: Partial<Record<string, ReadonlySet<string>>> = {
    flags: new Set(["/web"]),
    platform: new Set(),
};

/** Rewrite base-package type qualifiers in a rendered generated file to the project's import form. */
const relocateBaseQualifiers = (rendered: string, useUmbrella: boolean): string =>
    useUmbrella
        ? rendered.replaceAll(UMBRELLA_QUALIFIER_RE, (match: string, packageName: string, subpath: string | undefined) => {
              const mirroredSubpaths = UMBRELLA_MIRRORED_SUBPATHS[packageName];

              // A subpath outside the mirrored set (only reachable for `flags`/
              // `platform` today) has no matching umbrella export — leave the
              // qualifier as-is rather than rewrite it into a specifier that
              // would not resolve.
              if (subpath && mirroredSubpaths && !mirroredSubpaths.has(subpath)) {
                  return match;
              }

              return `import("lunorash/${packageName}${subpath ?? ""}")`;
          })
        : rendered;

/**
 * Which of `Doc`/`Id` a rendered body actually references. We import only those
 * — an unused dataModel import trips `noUnusedLocals`. Shared by `emitApi` and
 * `emitFunctions` so the selection rule stays in one place.
 */
const referencedDataModelImports = (body: string): ReadonlyArray<"Doc" | "Id"> =>
    // A QUALIFIED occurrence does not count. A handler may import its own
    // `Doc`/`Id` from its own module, which renders as
    // `import("../lib/mydoc.js").Doc<"posts">` — that names its own module and
    // needs no import here, so counting it would emit an unused
    // `import type { Doc }` and fail the generated file under `noUnusedLocals`.
    (["Doc", "Id"] as const).filter((name) => new RegExp(String.raw`(?<![.$\w])${name}<`, "u").test(body));

/**
 * The `Return` a `FunctionReference` should carry.
 *
 * Prefers the declared `.output(validator)` over the handler's inferred return
 * type. `.output()` is what validates at runtime and what a reader takes as the
 * contract, so a caller must be able to handle every branch it permits.
 *
 * The handler's type would leave a declared `v.union` arm it does not yet return
 * unreachable to callers, and one `as any` in it would erase the signature to `unknown`.
 *
 * Falls back to the handler when no `.output()` is declared.
 *
 * A `stream` is the exception and keeps the handler's type. `.output()` is inert
 * on that terminal — `makeStreamHandler` is never given `state.output`, and the
 * terminal is generic over its own yield type, so the builder does not even
 * type-check the declaration (`packages/server/src/builder/types.ts` says so on
 * the `stream` member). Preferring an unenforced, untyped declaration there
 * would describe chunks the handler does not yield.
 */
const referenceReturnType = (definition: FunctionIR): string =>
    // A hoisted `.output(sharedValidator)` parses as `{ kind: "any" }`, and
    // preferring THAT would replace a precise inferred type with `unknown` —
    // `declaredOutputWins` owns that rule, shared with discovery.
    declaredOutputWins(definition) ? validatorToType(definition.output, "output") : definition.returnType;

export {
    rebaseRelativeQualifiers,
    referencedDataModelImports,
    referenceReturnType,
    relocateBaseQualifiers,
    relocateUserRelativeImports,
    UMBRELLA_BASE_PACKAGES,
};
