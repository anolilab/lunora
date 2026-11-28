/**
 * Guards against new file-level `/* eslint-disable` blocks.
 *
 * AGENTS.md only accepts line-scoped disables with a reason. Existing
 * file-level disables are recorded in file-level-eslint-disable.baseline.json;
 * a file outside the baseline fails the check, and so does a baseline entry
 * that no longer violates, so the baseline can only shrink.
 *
 * A file violates when a block-comment `/* eslint-disable` directive (not
 * `-line` / `-next-line`) leaves a rule disabled at the end of the file: a bare
 * enable re-enables every rule, a named one only the rules it lists. Directives
 * are read from real comments, so one quoted in a string or template is ignored.
 * A disable/enable pair that encloses every statement counts as file-level too.
 * In a Vue or Svelte component each `<script>` block is read the same way, and
 * an `<!-- eslint-disable -->` template comment left open, or paired with an
 * enable around the whole template, counts as file-level.
 * Stylesheets are read from their real comments too, and a pair around every
 * rule counts as file-level.
 *
 * With GITHUB_BASE_REF set (a pull request), a baseline entry the base
 * branch's baseline lacks fails the check as well.
 */

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import ts from "typescript";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const baselinePath = join(rootDir, "scripts", "file-level-eslint-disable.baseline.json");

// Build output and codegen's emitted files, which carry their own generated headers.
const SKIPPED_DIRS = new Set(["_generated", "coverage", "dist", "node_modules"]);

// CSS too: a project whose config enables `@eslint/css` (apps/docs) honours directives in its stylesheets.
const SCANNED = /\.(?:[cm]?[jt]s|[jt]sx|vue|svelte|css)$/;
// Generator output (route trees, generated components) whatever its extension; a hand-written fix would be overwritten.
const GENERATED = /\.gen\.[^.]+$/;

/**
 * @param {string} name
 * @returns {boolean}
 */
const isScanned = (name) => SCANNED.test(name) && !GENERATED.test(name);

/**
 * @param {string} dir
 * @param {string[]} out
 */
const walk = (dir, out) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
            if (!SKIPPED_DIRS.has(entry.name)) {
                walk(join(dir, entry.name), out);
            }
        } else if (isScanned(entry.name)) {
            out.push(join(dir, entry.name));
        }
    }
};

const MAYBE_DIRECTIVE = /eslint-(?:disable|enable)(?!-line|-next-line)/;
// Matched against a comment's text without its delimiters.
const DIRECTIVE = /^\s*eslint-(disable|enable)(?:\s+([\s\S]*?))?\s*(?:--[\s\S]*)?$/;

/**
 * The block directive a comment holds, if any, as `leavesRuleDisabled` reads it.
 *
 * @param {string} body
 * @param {number} pos
 * @returns {Directive[]}
 */
const directiveIn = (body, pos) => {
    const match = DIRECTIVE.exec(body);

    return match === null ? [] : [{ list: match[2] ?? "", pos, verb: String(match[1]) }];
};

/**
 * The parsed file, and every comment in it in order: the leading and trailing trivia of each token.
 *
 * @param {string} fileName
 * @param {string} text
 */
const parse = (fileName, text) => {
    const kind = fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind);
    const seen = new Map();

    /** @param {ts.Node} node */
    const visit = (node) => {
        for (const range of [...(ts.getLeadingCommentRanges(text, node.pos) ?? []), ...(ts.getTrailingCommentRanges(text, node.end) ?? [])]) {
            seen.set(range.pos, range);
        }

        for (const child of node.getChildren(source)) {
            visit(child);
        }
    };

    visit(source);

    return { comments: [...seen.values()].sort((left, right) => left.pos - right.pos), source };
};

const ALL_RULES = "*";

/** @typedef {{ list: string, pos: number, verb: string }} Directive */
/** @typedef {{ comments: { body: string, pos: number }[], first: number | undefined, last: number | undefined }} Scan */

/**
 * Whether a block directive disables a rule for the whole file: one still disabled at the end of it,
 * or a disable/enable pair that encloses every statement (an enable after the last line excuses
 * nothing). Each disabled rule remembers where its disable sits; a bare enable closes them all.
 *
 * @param {Directive[]} directives
 * @param {(disabledAt: number, enabledAt: number) => boolean} enclosesFile
 * @returns {boolean}
 */
const leavesRuleDisabled = (directives, enclosesFile) => {
    const open = new Map();

    for (const { list, pos, verb } of directives) {
        const named = list
            .split(",")
            .map((rule) => rule.trim())
            .filter(Boolean);
        const rules = named.length === 0 ? [ALL_RULES] : named;

        if (verb === "disable") {
            for (const rule of rules) {
                if (!open.has(rule)) {
                    open.set(rule, pos);
                }
            }

            continue;
        }

        const closing = named.length === 0 ? [...open.keys()] : rules.filter((rule) => open.has(rule));

        for (const rule of closing) {
            if (enclosesFile(open.get(rule), pos)) {
                return true;
            }

            open.delete(rule);
        }
    }

    return open.size > 0;
};

/**
 * @param {string} fileName
 * @param {string} text
 * @returns {boolean}
 */
const isFileLevel = (fileName, text) => {
    const { comments, source } = parse(fileName, text);
    const { statements } = source;
    const [firstStatement] = statements;
    const lastStatement = statements.at(-1);
    // Line comments never carry a block directive.
    const directives = comments.flatMap((range) =>
        range.kind === ts.SyntaxKind.MultiLineCommentTrivia ? directiveIn(text.slice(range.pos + 2, range.end - 2), range.pos) : [],
    );

    return leavesRuleDisabled(
        directives,
        (disabledAt, enabledAt) =>
            firstStatement !== undefined && lastStatement !== undefined && disabledAt <= firstStatement.getStart(source) && enabledAt >= lastStatement.end,
    );
};

/**
 * @param {string} text
 * @param {number} start
 * @returns {number}
 */
const stringEnd = (text, start) => {
    for (let index = start + 1; index < text.length; index += 1) {
        if (text[index] === "\\") {
            index += 1;
        } else if (text[index] === text[start] || text[index] === "\n") {
            return index + 1;
        }
    }

    return text.length;
};

// An unquoted `url(` runs to its `)` as one token: a `/*` inside it opens no comment.
// An unquoted `url(` runs to its `)` as one token, so a `/*` inside it opens no comment; only as a whole
// function name, though: in `noturl(` the comments are real.
const CSS_URL = /(?<![-\w\u0080-\uFFFF])url\(\s*(?!["'])[^)]*\)?/iy;

/**
 * A stylesheet's comments, and where its first and last non-comment token sit. A `/*` inside a
 * string or an unquoted `url()` is text, not a comment.
 *
 * @param {string} text
 * @returns {Scan}
 */
const scanCss = (text) => {
    const comments = [];
    let first;
    let last;
    let index = 0;

    while (index < text.length) {
        if (text.startsWith("/*", index)) {
            const close = text.indexOf("*/", index + 2);

            comments.push({ body: text.slice(index + 2, close === -1 ? text.length : close), pos: index });
            index = close === -1 ? text.length : close + 2;
        } else if (/\s/.test(text.charAt(index))) {
            index += 1;
        } else {
            first ??= index;
            CSS_URL.lastIndex = index;

            if (text[index] === '"' || text[index] === "'") {
                index = stringEnd(text, index);
            } else {
                index = CSS_URL.test(text) ? CSS_URL.lastIndex : index + 1;
            }

            last = index;
        }
    }

    return { comments, first, last };
};

/**
 * @param {string} text
 * @returns {boolean}
 */
const isStylesheetFileLevel = (text) => {
    const { comments, first, last } = scanCss(text);

    return leavesRuleDisabled(
        comments.flatMap(({ body, pos }) => directiveIn(body, pos)),
        (disabledAt, enabledAt) => first !== undefined && last !== undefined && disabledAt <= first && enabledAt >= last,
    );
};

/**
 * The end of a `{ }` expression starting at `start`: braces inside strings, template literals and comments do not count.
 *
 * @param {string} text
 * @param {number} start
 * @returns {number}
 */
const braceEnd = (text, start) => {
    let depth = 0;
    let index = start;

    while (index < text.length) {
        const char = text[index];

        if (char === "{") {
            depth += 1;
            index += 1;
        } else if (char === "}") {
            depth -= 1;
            index += 1;

            if (depth === 0) {
                return index;
            }
        } else if (char === '"' || char === "'") {
            index = stringEnd(text, index);
        } else if (char === "`") {
            index += 1;

            while (index < text.length && text[index] !== "`") {
                if (text[index] === "\\") {
                    index += 2;
                } else if (text.startsWith("${", index)) {
                    index = braceEnd(text, index + 1);
                } else {
                    index += 1;
                }
            }

            index += 1;
        } else if (text.startsWith("//", index)) {
            const newline = text.indexOf("\n", index);

            index = newline === -1 ? text.length : newline;
        } else if (text.startsWith("/*", index)) {
            const close = text.indexOf("*/", index + 2);

            index = close === -1 ? text.length : close + 2;
        } else {
            index += 1;
        }
    }

    return text.length;
};

/**
 * The end of the tag at `start`: a `>` inside a quoted attribute value or a Svelte `{ }` expression does not close it.
 *
 * @param {string} text
 * @param {number} start
 * @param {boolean} svelte
 * @returns {number}
 */
const tagEnd = (text, start, svelte) => {
    let index = start + 1;

    while (index < text.length && text[index] !== ">") {
        const char = text[index];

        if (svelte && char === "{") {
            index = braceEnd(text, index);
        } else if (char === '"' || char === "'") {
            index += 1;

            while (index < text.length && text[index] !== char) {
                index = svelte && text[index] === "{" ? braceEnd(text, index) : index + 1;
            }

            index += 1;
        } else {
            index += 1;
        }
    }

    return Math.min(index + 1, text.length);
};

const TAG = /<(\/?)([a-z][^\s/>]*)/iy;
// Raw text and RCDATA: nothing inside them is a tag or a comment.
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);
// `--!>` closes a comment too.
const COMMENT_CLOSE = /--!?>/g;

/**
 * A component's HTML comments, and where the first and last piece of its template content sit: the
 * children of a Vue SFC's top-level `<template>`, or a Svelte component's markup; and the body of
 * each top-level `<script>`. Script, style, textarea and title contents are raw text, and attribute
 * values and `{{ }}` / `{ }` expressions are code, so a comment or tag quoted in any of them is not
 * read. Tag names match in any case, and a raw element with no closing tag runs to the end of the file.
 *
 * @param {string} text
 * @param {boolean} svelte
 * @returns {Scan & { scripts: string[] }}
 */
const scanMarkup = (text, svelte) => {
    const comments = [];
    /** @type {string[]} */
    const scripts = [];
    let first;
    let last;
    // Vue only: how many `<template>` elements enclose the current position.
    let depth = 0;
    let index = 0;

    /** @param {number} end */
    const content = (end) => {
        if (svelte || depth > 0) {
            first ??= index;
            last = end;
        }

        index = end;
    };

    while (index < text.length) {
        TAG.lastIndex = index;

        const tag = TAG.exec(text);

        if (text.startsWith("<!--", index)) {
            COMMENT_CLOSE.lastIndex = index + 4;

            const close = COMMENT_CLOSE.exec(text);

            comments.push({ body: text.slice(index + 4, close === null ? text.length : close.index), pos: index });
            index = close === null ? text.length : COMMENT_CLOSE.lastIndex;
        } else if (tag !== null) {
            const [, closing, name] = tag;
            const end = tagEnd(text, index, svelte);
            const lowerName = String(name).toLowerCase();

            if (closing === "" && RAW_TEXT.has(lowerName)) {
                const rawClose = new RegExp(`</${lowerName}\\b[^>]*>`, "gi");

                rawClose.lastIndex = end;

                const close = rawClose.exec(text);
                const rawEnd = close === null ? text.length : rawClose.lastIndex;

                if (lowerName === "script" && depth === 0) {
                    scripts.push(text.slice(end, close === null ? text.length : close.index));
                }

                if (lowerName === "textarea" || lowerName === "title") {
                    content(rawEnd);
                } else {
                    index = rawEnd;
                }
            } else if (!svelte && lowerName === "template" && (closing === "" ? depth === 0 : depth === 1)) {
                // The top-level `<template>` tags bound the content; they are not part of it.
                depth = closing === "" ? 1 : 0;
                index = end;
            } else {
                if (!svelte && lowerName === "template" && !text.slice(index, end).endsWith("/>")) {
                    depth += closing === "" ? 1 : -1;
                }

                content(end);
            }
        } else if (svelte && text[index] === "{") {
            content(braceEnd(text, index));
        } else if (!svelte && depth > 0 && text.startsWith("{{", index)) {
            const close = text.indexOf("}}", index + 2);

            content(close === -1 ? text.length : close + 2);
        } else if (/\s/.test(text.charAt(index))) {
            index += 1;
        } else {
            content(index + 1);
        }
    }

    return { comments, first, last, scripts };
};

/**
 * A Vue or Svelte component: each `<script>` block is read like a module, and an
 * `<!-- eslint-disable -->` covers the rest of the template when left open, or all of it when its
 * enable comes after the last of the template's content.
 *
 * @param {string} fileName
 * @param {string} text
 * @returns {boolean}
 */
const isComponentFileLevel = (fileName, text) => {
    const { comments, first, last, scripts = [] } = scanMarkup(text, fileName.endsWith(".svelte"));

    return (
        scripts.some((body) => isFileLevel(`${fileName}.ts`, body)) ||
        leavesRuleDisabled(
            comments.flatMap(({ body, pos }) => directiveIn(body, pos)),
            (disabledAt, enabledAt) => first !== undefined && last !== undefined && disabledAt <= first && enabledAt >= last,
        )
    );
};

/**
 * Whether a scanned file disables a rule for the whole of it.
 *
 * @param {string} fileName
 * @param {string} text
 * @returns {boolean}
 */
const hasFileLevelDisable = (fileName, text) => {
    // Parsing is the expensive part, and almost no file mentions a block directive at all.
    if (!MAYBE_DIRECTIVE.test(text)) {
        return false;
    }

    if (fileName.endsWith(".css")) {
        return isStylesheetFileLevel(text);
    }

    return /\.(?:vue|svelte)$/.test(fileName) ? isComponentFileLevel(fileName, text) : isFileLevel(fileName, text);
};

// Imported by its tests, which must not walk the repository or exit.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
    // Every linted tree: a package's tests and smoke apps are linted as well as its `src/`.
    const roots = [join(rootDir, "shared")];

    for (const parent of ["apps", "examples", "packages"]) {
        for (const entry of readdirSync(join(rootDir, parent), { withFileTypes: true })) {
            if (entry.isDirectory()) {
                roots.push(join(rootDir, parent, entry.name));
            }
        }
    }

    /** @type {string[]} */
    const files = [];

    for (const root of roots) {
        try {
            walk(root, files);
        } catch (error) {
            if (/** @type {NodeJS.ErrnoException} */ (error).code !== "ENOENT") {
                throw error;
            }
        }
    }

    const violating = [];

    for (const file of files) {
        const text = readFileSync(file, "utf8");

        if (hasFileLevelDisable(file, text)) {
            violating.push(relative(rootDir, file).split("\\").join("/"));
        }
    }

    violating.sort();

    const baseline = new Set(JSON.parse(readFileSync(baselinePath, "utf8")));
    const found = new Set(violating);
    const added = violating.filter((file) => !baseline.has(file));
    const stale = [...baseline].filter((file) => !found.has(file)).sort();

    if (added.length > 0) {
        console.error("File-level eslint-disable is not accepted (use a line-scoped disable with a reason after `--`):");

        for (const file of added) {
            console.error(`  ${file}`);
        }
    }

    if (stale.length > 0) {
        console.error("Baseline entries that no longer violate (remove them from scripts/file-level-eslint-disable.baseline.json):");

        for (const file of stale) {
            console.error(`  ${file}`);
        }
    }

    // In a pull request the baseline may only shrink against the base branch's: a PR that adds a file-level
    // disable and its own baseline entry together would otherwise pass. Skipped when the base ref or its
    // baseline is not available (a first run, or a base that predates this guard).
    const baseRef = process.env.GITHUB_BASE_REF;
    let approvedHere = [];

    if (baseRef) {
        let baseBaseline;

        try {
            const baselineInRepo = relative(rootDir, baselinePath).split("\\").join("/");

            baseBaseline = new Set(
                JSON.parse(
                    execFileSync("git", ["show", `origin/${baseRef}:${baselineInRepo}`], {
                        cwd: rootDir,
                        encoding: "utf8",
                        stdio: ["ignore", "pipe", "ignore"],
                    }),
                ),
            );
        } catch {
            baseBaseline = undefined;
        }

        if (baseBaseline !== undefined) {
            approvedHere = [...baseline].filter((file) => !baseBaseline.has(file)).sort();
        }
    }

    if (approvedHere.length > 0) {
        console.error(`Baseline entries this change adds that origin/${String(baseRef)}'s baseline does not have (fix the disable instead):`);

        for (const file of approvedHere) {
            console.error(`  ${file}`);
        }
    }

    process.exit(added.length > 0 || stale.length > 0 || approvedHere.length > 0 ? 1 : 0);
}

export { hasFileLevelDisable, isScanned };
