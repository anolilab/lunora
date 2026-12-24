/**
 * `registry.json` parsing + validation. Pure (no I/O), so it's the easy unit to
 * test directly. Rejects path traversal in `from`, a `to` outside `lunora/`, and
 * newlines in env-var values (which would corrupt the line-oriented `.dev.vars`).
 */
import { LunoraError } from "@lunora/errors";

import type { EntrypointReexport, RegistryBinding, RegistryFile, RegistryManifest } from "./types";

/** A CR or LF — illegal in a `.dev.vars` value (it would inject a spurious line). */
const NEWLINE_PRESENT = /[\r\n]/u;

/**
 * A valid environment-variable key: a leading letter/underscore followed by
 * letters/digits/underscores. Anything else (a `=`, a newline, spaces, shell
 * metacharacters) would corrupt the line-oriented `.dev.vars` file — e.g.
 * `name: "FOO\nINJECTED=evil"` or `name: "FOO=bar"` would write extra/overlong
 * keys. Reject at parse time, before any value is written.
 */
const VALID_ENV_NAME = /^[A-Za-z_]\w*$/u;

/**
 * A valid registry item `name`. It is used as a path segment, as the lock key,
 * and — for schema-extension items — spliced into `lunora/schema.ts` as both an
 * import specifier (`./${name}/schema`) and an identifier (`.extend(${name}.extension)`).
 * Restricting it to a single safe identifier segment stops a hostile manifest
 * from injecting a path separator or breaking out of the import to smuggle code.
 */
const VALID_ITEM_NAME: RegExp = /^[A-Za-z0-9][\w-]*$/u;

/**
 * A valid registry item `entrypointReexports[].module` path. Restricting it to
 * relative module paths consisting of safe alphanumeric, `_`, `.`, `-` segments
 * separated by `/` stops path traversals and breakout character injections.
 */
const VALID_MODULE_PATH = /^[\w.-]+(?:\/[\w.-]+)*$/u;

/** An npm package name, optionally scoped: lowercase letters, digits and `._~-`. */
const NPM_PACKAGE_NAME = /^(?:@[a-z0-9][\w.~-]*\/)?[a-z0-9][\w.~-]*$/u;

/** The one directory an item's files may be written under. Every shipped item installs there. */
const INSTALL_ROOT = "lunora";

/**
 * Is `to` a file path under {@link INSTALL_ROOT}, checked segment by segment?
 *
 * Staying inside the project is not enough. A manifest from a custom
 * `--source`/`--from` that may write anywhere in it can create
 * `lunora.config.ts` (evaluated on the host by the Vite plugin),
 * `.husky/pre-commit` or `.github/workflows/*` — code that runs on the next dev
 * start, commit or CI run, the outcome `apply.ts` refuses non-resource bindings
 * for. So the destination must be `lunora/` plus at least one plain segment.
 *
 * A backslash is refused outright rather than normalized: `@visulima/path`, which
 * `reconcile.ts` joins the destination with, reads it as a separator on every
 * platform (`lunora\..\.husky\x` lands in `.husky/`), and no shipped item uses
 * one. Empty and `.` segments are refused too, so the rule is a plain string
 * check with nothing left for a path normalizer to reinterpret.
 */
const isInstallDestination = (to: string): boolean => {
    if (to.includes("\\")) {
        return false;
    }

    const segments = to.split("/");

    return segments.length >= 2 && segments[0] === INSTALL_ROOT && segments.slice(1).every((segment) => segment !== "" && segment !== "." && segment !== "..");
};

/** Validate + narrow a parsed JSON value into a {@link RegistryManifest}. */
const parseManifest = (raw: unknown, itemName: string): RegistryManifest => {
    if (typeof raw !== "object" || raw === null) {
        throw new LunoraError("INTERNAL", `registry.json for "${itemName}" is not an object`);
    }

    const record = raw as Record<string, unknown>;
    const { name } = record;

    if (typeof name !== "string" || name.length === 0) {
        throw new LunoraError("INTERNAL", `registry.json for "${itemName}" is missing a string "name"`);
    }

    if (!VALID_ITEM_NAME.test(name)) {
        throw new LunoraError(
            "INTERNAL",
            `registry.json for "${itemName}": name "${name}" must match ${VALID_ITEM_NAME.source} (letters, digits, "-", "_"; no path separators, "..", or code)`,
        );
    }

    const filesRaw = record.files;

    if (!Array.isArray(filesRaw)) {
        throw new TypeError(`registry.json for "${itemName}" is missing a "files" array`);
    }

    const files: RegistryFile[] = filesRaw.map((entry, index) => {
        if (typeof entry !== "object" || entry === null) {
            throw new LunoraError("INTERNAL", `registry.json "${itemName}": files[${String(index)}] is not an object`);
        }

        const fileRecord = entry as Record<string, unknown>;
        const { from } = fileRecord;
        const { to } = fileRecord;
        const { merge } = fileRecord;

        if (typeof from !== "string" || typeof to !== "string") {
            throw new TypeError(`registry.json "${itemName}": files[${String(index)}] needs string "from" and "to"`);
        }

        if (merge !== "create-or-skip" && merge !== "schema-extension") {
            throw new LunoraError("INTERNAL", `registry.json "${itemName}": files[${String(index)}].merge must be "create-or-skip" or "schema-extension"`);
        }

        // `from` must stay inside the (possibly untrusted, giget-fetched) item dir —
        // otherwise a malicious manifest could read an arbitrary host file
        // (`from: "../../../../etc/passwd"`) and copy/print it.
        if (from.includes("..") || from.startsWith("/")) {
            throw new LunoraError("INTERNAL", `registry.json "${itemName}": files[${String(index)}].from "${from}" must be a relative path without ".."`);
        }

        if (!isInstallDestination(to)) {
            throw new LunoraError(
                "INTERNAL",
                String.raw`registry.json "${itemName}": files[${String(index)}].to "${to}" must be a relative path under "${INSTALL_ROOT}/" (plain "/"-separated segments, no ".", ".." or "\")`,
            );
        }

        return { from, merge, to };
    });

    const asStringMap = (value: unknown): Record<string, string> | undefined =>
        typeof value === "object" && value !== null ? (value as Record<string, string>) : undefined;

    const deps = asStringMap(record.deps);
    const devDependencies = asStringMap(record.devDependencies);
    const requires = Array.isArray(record.requires) ? record.requires.filter((value): value is string => typeof value === "string") : undefined;
    const bindings = Array.isArray(record.bindings)
        ? (record.bindings as unknown[]).filter((value): value is RegistryBinding => {
              if (typeof value !== "object" || value === null) {
                  return false;
              }

              const bindingRecord = value as Record<string, unknown>;

              return Array.isArray(bindingRecord.path) && bindingRecord.path.every((segment) => typeof segment === "string");
          })
        : undefined;

    const entrypointReexports = Array.isArray(record.entrypointReexports)
        ? (record.entrypointReexports as unknown[])
              .filter(
                  (value): value is Record<string, unknown> & { module: string } =>
                      typeof value === "object" && value !== null && typeof (value as { module?: unknown }).module === "string",
              )
              .map((entry) => {
                  if (entry.module.includes("..") || entry.module.startsWith("/") || !VALID_MODULE_PATH.test(entry.module)) {
                      throw new LunoraError(
                          "INTERNAL",
                          `registry.json "${itemName}": entrypointReexports[].module "${entry.module}" must be a safe relative module path without path traversal or unsafe characters`,
                      );
                  }

                  const reexport: EntrypointReexport = { module: entry.module };

                  if (typeof entry.comment === "string") {
                      if (NEWLINE_PRESENT.test(entry.comment)) {
                          throw new LunoraError("INTERNAL", `registry.json "${itemName}": entrypointReexports[].comment must not contain a newline`);
                      }
                      reexport.comment = entry.comment;
                  }

                  return reexport;
              })
        : undefined;

    const envVariables = Array.isArray(record.envVars)
        ? (record.envVars as unknown[])
              .filter(
                  (value): value is Record<string, unknown> & { name: string } =>
                      typeof value === "object" && value !== null && typeof (value as { name?: unknown }).name === "string",
              )
              .map((entry) => {
                  const hasValue = typeof entry.value === "string";

                  // The key is written verbatim as `${name}=...` into `.dev.vars`; a
                  // newline or `=` (or any non-identifier char) would inject/overwrite
                  // an unrelated key. Enforce a strict env-var identifier shape.
                  if (!VALID_ENV_NAME.test(entry.name)) {
                      throw new LunoraError(
                          "INTERNAL",
                          `registry.json "${itemName}": envVars["${entry.name}"].name must match ${VALID_ENV_NAME.source} (letters, digits, underscore; no "=" or newline)`,
                      );
                  }

                  // `.dev.vars` is line-oriented; a newline in a value would inject a
                  // spurious key. Reject at parse time, before anything is written.
                  if (hasValue && NEWLINE_PRESENT.test(entry.value as string)) {
                      throw new LunoraError("INTERNAL", `registry.json "${itemName}": envVars["${entry.name}"].value must not contain a newline`);
                  }

                  // The description is written verbatim as a `# ...` comment line into
                  // `.dev.vars` (see `applyEnvVariables`); a newline would break out of
                  // the comment and inject a real `KEY=value` line. Reject it too.
                  if (typeof entry.description === "string" && NEWLINE_PRESENT.test(entry.description)) {
                      throw new LunoraError("INTERNAL", `registry.json "${itemName}": envVars["${entry.name}"].description must not contain a newline`);
                  }

                  return {
                      ...(typeof entry.description === "string" ? { description: entry.description } : {}),
                      name: entry.name,
                      // Default to secret unless a concrete value is provided.
                      secret: typeof entry.secret === "boolean" ? entry.secret : !hasValue,
                      ...(hasValue ? { value: entry.value as string } : {}),
                  };
              })
        : undefined;

    // Each name is written into pnpm-workspace.yaml as a quoted key, so only a
    // plain npm package name gets through: nothing that could close the quote or
    // start a new line.
    const pnpmDeniedBuilds = Array.isArray(record.pnpmDeniedBuilds)
        ? (record.pnpmDeniedBuilds as unknown[]).map((value) => {
              if (typeof value !== "string" || !NPM_PACKAGE_NAME.test(value)) {
                  throw new LunoraError(
                      "INTERNAL",
                      `registry.json "${itemName}": pnpmDeniedBuilds entries must be npm package names (got ${JSON.stringify(value)})`,
                  );
              }

              return value;
          })
        : undefined;

    return {
        bindings,
        deps,
        description: typeof record.description === "string" ? record.description : undefined,
        devDependencies,
        docs: typeof record.docs === "string" ? record.docs : undefined,
        entrypointReexports,
        envVars: envVariables,
        files,
        name,
        pnpmDeniedBuilds,
        requires,
        title: typeof record.title === "string" ? record.title : undefined,
    };
};

export { isInstallDestination, parseManifest, VALID_ITEM_NAME };
