/**
 * The engine behind `scripts/repo-rules`: it reads the tracked files, parses each source file once, and hands every node to
 * the rules that apply to that file.
 *
 * A rule is `{ id, message, files, enter?, check?, tree? }`:
 * - `files(path)` says which files it reads.
 * - `enter(node, parents, file)` runs for every syntax node, `check(file)` once per file (`file.program` is parsed on first use).
 * - `tree(tree)` runs once over the whole repository, for rules that compare files with each other.
 */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";

import { parseSync } from "oxc-parser";

const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/u;
// Only a line that is itself a comment counts, not a string that holds the same words.
const DISABLE = /^\s*(?:\/\/|\/\*|\{\s*\/\*|#|<!--)\s*repo-rule-disable-next-line\s+([\w-]+)\s+--\s+\S/u;
const NOT_CHILDREN = new Set(["end", "parent", "range", "start", "type"]);

/** The tracked files of a checkout. Files deleted from disk but still in the index read as empty. */
export const gitTree = (root) => {
    const files = execFileSync("git", ["-C", root, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 28 })
        .split("\0")
        .filter(Boolean);
    const cache = new Map();

    return {
        files,
        linkTarget: (path) => (lstatSync(join(root, path), { throwIfNoEntry: false })?.isSymbolicLink() ? readlinkSync(join(root, path)) : undefined),
        read: (path) => {
            if (!cache.has(path)) {
                const stats = lstatSync(join(root, path), { throwIfNoEntry: false });

                cache.set(path, stats?.isFile() ? readFileSync(join(root, path), "utf8") : "");
            }

            return cache.get(path);
        },
    };
};

/** The tree of a commit. Each file is read on first use, so only what a rule asks for is loaded. */
export const commitTree = (root, commit) => {
    const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
    const modes = new Map(
        git("ls-tree", "-r", "-z", commit)
            .split("\0")
            .filter(Boolean)
            .map((entry) => [entry.slice(entry.indexOf("\t") + 1), entry.slice(0, 6)]),
    );
    const cache = new Map();
    const content = (path) => {
        if (!cache.has(path)) {
            cache.set(path, git("show", `${commit}:${path}`));
        }

        return cache.get(path);
    };

    return {
        files: [...modes.keys()],
        linkTarget: (path) => (modes.get(path) === "120000" ? content(path) : undefined),
        read: (path) => (modes.get(path)?.startsWith("100") ? content(path) : ""),
    };
};

/** A tree held in memory, for the tests: `files` maps a path to its text, `links` a path to its target. */
export const memoryTree = (files, links = {}) => {
    return {
        files: [...Object.keys(files), ...Object.keys(links)],
        linkTarget: (path) => links[path],
        read: (path) => files[path] ?? "",
    };
};

/** The 1-based line of an offset. */
export const lineAt = (text, offset) => {
    let line = 1;

    for (let index = text.indexOf("\n"); index !== -1 && index < offset; index = text.indexOf("\n", index + 1)) {
        line += 1;
    }

    return line;
};

/** Depth-first walk; the last entry of `parents` is the direct parent. */
export const walk = (root, enter) => {
    const parents = [];
    const visit = (node) => {
        enter(node, parents);
        parents.push(node);

        for (const key in node) {
            if (NOT_CHILDREN.has(key)) {
                continue;
            }

            const value = node[key];

            if (Array.isArray(value)) {
                for (const item of value) {
                    if (typeof item?.type === "string") {
                        visit(item);
                    }
                }
            } else if (typeof value?.type === "string") {
                visit(value);
            }
        }

        parents.pop();
    };

    visit(root);
};

/** The syntax tree and the comments of one file. A file the parser cannot read would pass every rule, so that is an error. */
export const parseProgram = (path, text) => {
    const { comments, errors, program } = parseSync(path, text, { preserveParens: false });

    if (errors.length > 0 && program.body.length === 0) {
        throw new Error(`${path}: ${errors[0].message}`);
    }

    return { comments, program };
};

const openFile = (tree, path) => {
    const text = tree.read(path);
    let parsed;
    const parse = () => {
        parsed ??= parseProgram(path, text);

        return parsed;
    };

    return {
        get comments() {
            return parse().comments;
        },
        path,
        get program() {
            return parse().program;
        },
        text,
        textOf: (node) => text.slice(node.start, node.end),
    };
};

/** Runs the rules and returns their findings, without the ones a `repo-rule-disable-next-line <id> -- <reason>` comment excuses. */
export const runRules = (rules, tree) => {
    const findings = [];
    const add = (rule, path, line, message) => findings.push({ line, message: message ?? rule.message, path, rule: rule.id });

    for (const path of tree.files) {
        const active = rules.filter((rule) => (rule.enter || rule.check) && rule.files(path));

        if (active.length === 0) {
            continue;
        }

        const file = openFile(tree, path);
        const contexts = new Map(
            active.map((rule) => [
                rule,
                Object.create(file, {
                    report: { value: (at, message) => add(rule, path, lineAt(file.text, typeof at === "number" ? at : at.start), message) },
                }),
            ]),
        );

        for (const rule of active) {
            rule.check?.(contexts.get(rule));
        }

        const walkers = SOURCE.test(path) ? active.filter((rule) => rule.enter && (!rule.needs || file.text.includes(rule.needs))) : [];

        if (walkers.length > 0) {
            walk(file.program, (node, parents) => {
                for (const rule of walkers) {
                    rule.enter(node, parents, contexts.get(rule));
                }
            });
        }
    }

    for (const rule of rules) {
        rule.tree?.(tree, (path, line, message) => add(rule, path, line, message));
    }

    return findings.filter((finding) => {
        const above = tree.read(finding.path).split("\n")[finding.line - 2] ?? "";

        return DISABLE.exec(above)?.[1] !== finding.rule;
    });
};

/** `{ rule: { path: count } }`, sorted, so the baseline file is stable. */
export const countFindings = (findings) => {
    const counts = {};

    for (const { path, rule } of findings) {
        counts[rule] ??= {};
        counts[rule][path] = (counts[rule][path] ?? 0) + 1;
    }

    const sorted = (object, map = (value) => value) =>
        Object.fromEntries(
            Object.keys(object)
                .sort()
                .map((key) => [key, map(object[key])]),
        );

    return sorted(counts, sorted);
};

/**
 * How many findings the files of `excess` already have in `tree`, as a baseline. A branch does not answer for what its target
 * branch brought in: a pull request merged after the baseline was written can hold findings the baseline does not know.
 */
export const alreadyThere = (rules, tree, excess) => {
    const ids = new Set(excess.map(({ rule }) => rule));
    const paths = new Set(excess.map(({ path }) => path));
    const active = rules
        .filter((rule) => ids.has(rule.id))
        .map((rule) => (rule.files ? { ...rule, files: (path) => paths.has(path) && rule.files(path) } : rule));

    return countFindings(runRules(active, tree));
};

/** The higher number of the two for every entry. */
export const mergeBaselines = (first, second) =>
    Object.fromEntries(
        [...new Set([...Object.keys(first), ...Object.keys(second)])].map((rule) => {
            const paths = new Set([...Object.keys(first[rule] ?? {}), ...Object.keys(second[rule] ?? {})]);

            return [rule, Object.fromEntries([...paths].map((path) => [path, Math.max(first[rule]?.[path] ?? 0, second[rule]?.[path] ?? 0)]))];
        }),
    );

/** The findings of every file that has more of them than the baseline allows, and the entries that could now be lowered. */
export const compareWithBaseline = (findings, baseline) => {
    const counts = countFindings(findings);
    const allowed = (rule, path) => baseline[rule]?.[path] ?? 0;
    const excess = findings.filter(({ path, rule }) => counts[rule][path] > allowed(rule, path));
    const lower = Object.entries(baseline).flatMap(([rule, paths]) =>
        Object.keys(paths)
            .filter((path) => (counts[rule]?.[path] ?? 0) < paths[path])
            .map((path) => `${rule} ${path}`),
    );

    return { allowed, excess, lower };
};
