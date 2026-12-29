import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CATEGORY_TITLES, categorySlugForPackageDir, categoryTitleForSlug, orderPackagesInCategory, slugFromNpmName } from "./package-categories.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = path.resolve(__dirname, "..", "..", "..");
const PACKAGES_DIR = path.join(ROOT_DIR, "packages");
const DEST_DIR = path.join(__dirname, "..", "src", "content", "docs", "packages");
const PUBLIC_ASSETS_DIR = path.join(__dirname, "..", "public", "assets");

/** Known app routes that should not be rewritten or stripped by the docs link processor. */
const KNOWN_ROUTES = new Set(["changelog", "code-of-conduct", "docs", "imprint", "packages", "privacy"]);
const KNOWN_ROUTES_PATTERN = [...KNOWN_ROUTES].join("|");

/**
 * Reads a package's npm name from its package.json and returns the docs slug.
 * Falls back to the directory name if the manifest is missing or unreadable.
 * @param dirName
 */
async function slugForPackageDir(dirName) {
    try {
        const pkgJson = JSON.parse(await fs.readFile(path.join(PACKAGES_DIR, dirName, "package.json"), "utf8"));

        if (pkgJson.name) {
            return slugFromNpmName(pkgJson.name);
        }
    } catch {
        // ignore — fall back to the directory name below
    }

    return dirName;
}

/**
 * Ensures MDX files have valid frontmatter with a title
 * and performs compatibility fixes for fumadocs.
 * @param filePath
 */
async function sanitizeMdx(filePath) {
    let content = await fs.readFile(filePath, "utf8");

    // 1. Escape ALL angle brackets outside code blocks that aren't standard HTML tags.
    // This prevents MDX from interpreting TypeScript generics, comparison operators,
    // and other non-HTML angle brackets as JSX.
    const codeBlockRegex = /(```[\s\S]*?```|`[^`]+`)/g;
    const parts = content.split(codeBlockRegex);

    const fumadocsComponents =
        "Callout|Tab|Tabs|Cards|Card|Steps|Step|Files|Folder|File|DocsCategory|CodeBlockTabs|CodeBlockTabsList|CodeBlockTabsTrigger|CodeBlockTab|Accordions|Accordion|TypeTable|AutoTypeTable|ImageZoom";
    const safeHtmlTags = `div|span|a|p|ul|ol|li|h[1-6]|br|hr|img|code|pre|em|strong|b|i|u|table|thead|tbody|tfoot|tr|td|th|details|summary|blockquote|section|nav|footer|header|main|aside|figure|figcaption|dl|dt|dd|sup|sub|del|ins|mark|small|abbr|cite|dfn|kbd|samp|var|wbr|!--|${fumadocsComponents}`;
    const safeTagRegex = new RegExp(String.raw`<(?!\/?(?:${safeHtmlTags})[\s>/])`, "g");

    content = parts
        .map((part, i) => {
            if (i % 2 === 1) {
                return part;
            } // code block - don't modify
            // Escape non-HTML angle brackets
            let result = part.replaceAll(safeTagRegex, String.raw`\<`);
            // Strip .mdx/.md extensions from markdown links (they break URL routing)
            result = result.replaceAll(/(\[[^\]]*\]\([^)]*?)\.mdx(\))/g, "$1$2");
            result = result.replaceAll(/(\[[^\]]*\]\([^)]*?)\.md(\))/g, "$1$2");
            return result;
        })
        .join("");

    // 2. Quote frontmatter values containing YAML special characters (@, :, #, etc.)
    if (content.startsWith("---")) {
        const fmEnd = content.indexOf("---", 3);

        if (fmEnd !== -1) {
            const frontmatter = content.substring(3, fmEnd);
            // `[ \t]+`, not `\s+`: `\s` matches the newline, so a key whose value
            // is a block below it — `related:` and its list of links — captured
            // the *next* line as its value, found a colon in it, and quoted the
            // whole thing. That flattens the list into a string and the page then
            // fails to parse its own frontmatter.
            const fixedFm = frontmatter.replaceAll(/^(\w[\w-]*):[ \t]+(?!["'|>])(.+)$/gm, (match, key, value) => {
                if (/[@:#{}[\],&*?|><!%`]/.test(value)) {
                    const escapedValue = value.replaceAll("\\", "\\\\").replaceAll('"', String.raw`\"`);

                    return `${key}: "${escapedValue}"`;
                }
                return match;
            });
            content = `---${fixedFm}---${content.slice(Math.max(0, fmEnd + 3))}`;
        }
    }

    // 3. Add frontmatter if missing
    if (!content.startsWith("---")) {
        const basename = path.basename(filePath, path.extname(filePath));
        const title = basename.replaceAll(/[-_]/g, " ").replaceAll(/\b\w/g, (c) => c.toUpperCase());

        content = `---\ntitle: "${title}"\n---\n\n${content}`;
    }

    await fs.writeFile(filePath, content);
}

/**
 * Recursively copies a directory.
 * @param src
 * @param dest
 */
async function copyDirectory(src, dest) {
    await fs.mkdir(dest, { recursive: true });

    const entries = await fs.readdir(src, { withFileTypes: true });

    for (const entry of entries) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);

        if (entry.isDirectory()) {
            await copyDirectory(srcPath, destPath);
        } else {
            await fs.copyFile(srcPath, destPath);

            if (entry.name.endsWith(".mdx") || entry.name.endsWith(".md")) {
                await sanitizeMdx(destPath);
            }
        }
    }
}

/**
 * Whether a docs link target resolves under `root` as a page or a folder index.
 * @param root
 * @param docPath link target, may carry a hash fragment or trailing slash
 */
function docPageExists(root, docPath) {
    const resolved = path.join(root, docPath.replace(/#.*$/, "").replace(/\/$/, ""));

    return (
        existsSync(`${resolved}.mdx`) ||
        existsSync(`${resolved}.md`) ||
        existsSync(path.join(resolved, "index.mdx")) ||
        existsSync(path.join(resolved, "index.md"))
    );
}

/**
 * After all docs are copied, validate internal /docs/ links and convert
 * broken links to plain text (keeping the label, removing the link).
 * @param dir
 * @param contentRoot
 */
async function fixBrokenDocsLinks(dir, contentRoot) {
    contentRoot = contentRoot || path.join(dir, "..");
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            await fixBrokenDocsLinks(fullPath, contentRoot);
        } else if (entry.name.endsWith(".mdx") || entry.name.endsWith(".md")) {
            const content = await fs.readFile(fullPath, "utf8");
            let changed = false;

            // Fix broken markdown-style /docs/ links
            const updated = content.replaceAll(/\[([^\]]*)\]\(\/docs\/(.*?)\)/g, (match, label, docPath) => {
                if (!docPageExists(contentRoot, docPath)) {
                    changed = true;
                    return label; // Convert to plain text
                }
                return match;
            });

            // Strip absolute markdown links to non-existent non-docs routes (e.g. /examples, /usage)
            let final = updated.replaceAll(
                new RegExp(String.raw`\[([^\]]*)\]\(\/(?!(?:${KNOWN_ROUTES_PATTERN}|assets)\/|https?:)([^)]*)\)`, "g"),
                (match, label, linkPath) => {
                    const firstSegment = linkPath.split(/[/#]/)[0];
                    if (KNOWN_ROUTES.has(firstSegment)) {
                        return match;
                    }
                    changed = true;
                    return label;
                },
            );

            // Fix broken JSX href="/docs/..." links — remove the href to make it a plain element
            final = final.replaceAll(/href="\/docs\/(.*?)"/g, (match, docPath) => {
                if (!docPageExists(contentRoot, docPath)) {
                    changed = true;
                    return ""; // Remove broken href
                }
                return match;
            });

            // Fix broken JSX root-relative href links (e.g. href="/installation")
            final = final.replaceAll(new RegExp(String.raw`href="\/((?!(?:${KNOWN_ROUTES_PATTERN}|assets|docs)\/|https?:)[^"]*)"`, "g"), (match, linkPath) => {
                const firstSegment = linkPath.split(/[/#]/)[0];
                if (KNOWN_ROUTES.has(firstSegment)) {
                    return match;
                }
                changed = true;
                return ""; // Remove broken href
            });

            if (changed) {
                await fs.writeFile(fullPath, final);
            }
        }
    }
}

/**
 * Rewrites absolute /docs/ links and root-relative links in MDX files.
 * - /docs/guide/foo → /docs/packages/{pkgName}/guide/foo
 * - /usage/foo → /docs/packages/{pkgName}/usage/foo (if target exists in package docs)
 * @param destPath
 * @param pkgName
 * @param pkgRoot
 */
async function rewriteDocsLinks(destPath, pkgName, pkgRoot) {
    pkgRoot = pkgRoot || destPath;
    const entries = await fs.readdir(destPath, { withFileTypes: true });

    for (const entry of entries) {
        const fullPath = path.join(destPath, entry.name);

        if (entry.isDirectory()) {
            await rewriteDocsLinks(fullPath, pkgName, pkgRoot);
        } else if (entry.name.endsWith(".mdx") || entry.name.endsWith(".md")) {
            const original = await fs.readFile(fullPath, "utf8");
            let content = original;

            // Rewrite /docs/ links (markdown syntax). Only re-home a /docs/<x> link under
            // this package when <x> is actually a page inside the package; otherwise it's a
            // cross-section link to a top-level doc route (/docs/concepts, /docs/architecture,
            // …) and must be left intact — rewriting it would create a dead path that the
            // broken-link pass then strips to plain text.
            content = content.replaceAll(/(\[.*?\]\()\/docs\/(?!packages\/)(.*?)(\))/g, (match, prefix, restPath, close) => {
                if (restPath.startsWith(`${pkgName}/`) || restPath === pkgName) {
                    return `${prefix}/docs/packages/${restPath}${close}`;
                }
                if (docPageExists(pkgRoot, restPath)) {
                    return `${prefix}/docs/packages/${pkgName}/${restPath}${close}`;
                }
                return match;
            });

            // Rewrite /docs/ links (JSX href syntax) — same package-vs-cross-section guard.
            content = content.replaceAll(/href="\/docs\/(?!packages\/)(.*?)"/g, (match, restPath) => {
                if (restPath.startsWith(`${pkgName}/`) || restPath === pkgName) {
                    return `href="/docs/packages/${restPath}"`;
                }
                if (docPageExists(pkgRoot, restPath)) {
                    return `href="/docs/packages/${pkgName}/${restPath}"`;
                }
                return match;
            });

            // Rewrite root-relative links (e.g. /usage/foo, /usage#anchor) that match existing package docs (markdown syntax)
            content = content.replaceAll(
                new RegExp(String.raw`(\[.*?\]\()\/((?!(?:${KNOWN_ROUTES_PATTERN}|assets|api)\/)[\w-]+(?:[/#][^)]*)?)\)`, "g"),
                (match, prefix, linkPath) => {
                    if (docPageExists(pkgRoot, linkPath)) {
                        return `${prefix}/docs/packages/${pkgName}/${linkPath})`;
                    }
                    return match;
                },
            );

            // Rewrite root-relative links (JSX href syntax)
            content = content.replaceAll(
                new RegExp(String.raw`href="\/((?!(?:${KNOWN_ROUTES_PATTERN}|assets|api|docs)\/|https?:)[\w-]+(?:[/#][^"]*)?)"`, "g"),
                (match, linkPath) => {
                    if (docPageExists(pkgRoot, linkPath)) {
                        return `href="/docs/packages/${pkgName}/${linkPath}"`;
                    }
                    return match;
                },
            );

            // Convert relative ./path links to absolute /docs/packages/{pkgName}/... paths
            const fileDir = path.dirname(fullPath);
            content = content.replaceAll(/(\[.*?\]\()\.\/([^)]+)\)/g, (match, prefix, relPath) => {
                // Compute the absolute docs path from the file's directory
                const relToRoot = path.relative(pkgRoot, fileDir);
                const absPath = relToRoot ? `${relToRoot}/${relPath}` : relPath;
                return `${prefix}/docs/packages/${pkgName}/${absPath})`;
            });

            if (content !== original) {
                await fs.writeFile(fullPath, content);
            }
        }
    }
}

/**
 * Generates a basic meta.json from the directory contents when none exists.
 * @param destPath
 */
async function generateMetaJson(destPath) {
    const entries = await fs.readdir(destPath, { withFileTypes: true });
    const pages = ["index"];

    for (const entry of entries) {
        if (entry.name === "meta.json" || entry.name === "index.mdx" || entry.name === "index.md") {
            continue;
        }

        if (entry.isDirectory()) {
            pages.push(entry.name);
        } else if (entry.name.endsWith(".mdx") || entry.name.endsWith(".md")) {
            pages.push(path.basename(entry.name, path.extname(entry.name)));
        }
    }

    const title = path
        .basename(destPath)
        .replaceAll(/[-_]/g, " ")
        .replaceAll(/\b\w/g, (c) => c.toUpperCase());

    const meta = { title, pages };
    await fs.writeFile(path.join(destPath, "meta.json"), `${JSON.stringify(meta, null, 2)}\n`);
    console.log(`    Generated meta.json for ${path.basename(destPath)}`);
}

/**
 * Finds all packages with a docs/ directory and copies them
 * into apps/web/src/content/docs/packages/{package-name}/.
 */
async function main() {
    // Clean destination
    await fs.rm(DEST_DIR, { recursive: true, force: true });
    await fs.mkdir(DEST_DIR, { recursive: true });

    // Clean public assets from packages
    await fs.rm(PUBLIC_ASSETS_DIR, { recursive: true, force: true });

    // Scan flat packages/{package}/docs (Lunora has no category sub-folders)
    const packages = await fs.readdir(PACKAGES_DIR, { withFileTypes: true });

    // Docs slug → category slug (from the package's project.json `category:*`
    // tag), collected while copying so the sidebar below is derived from the
    // filesystem instead of a hard-coded package list.
    const categoryBySlug = new Map();

    let copied = 0;

    for (const pkg of packages) {
        if (!pkg.isDirectory()) {
            continue;
        }

        const docsPath = path.join(PACKAGES_DIR, pkg.name, "docs");

        try {
            const stat = await fs.stat(docsPath);

            if (!stat.isDirectory()) {
                continue;
            }
        } catch (error) {
            if (error.code === "ENOENT") {
                continue;
            }
            throw error;
        }

        // The docs folder + every internal link uses the npm-name slug
        // (e.g. `lunorash` for the `packages/lunora/` umbrella), matching the
        // slug generate-packages.js emits and the packages index links to.
        const slug = await slugForPackageDir(pkg.name);
        const destPath = path.join(DEST_DIR, slug);

        categoryBySlug.set(slug, categorySlugForPackageDir(path.join(PACKAGES_DIR, pkg.name)));

        await copyDirectory(docsPath, destPath);
        console.log(`  ${pkg.name}/docs → packages/${slug}`);
        copied++;

        // Rewrite absolute /docs/ links to include the package prefix
        await rewriteDocsLinks(destPath, slug);

        // Ensure meta.json exists (generate if missing)
        const metaPath = path.join(destPath, "meta.json");
        try {
            await fs.stat(metaPath);
        } catch {
            await generateMetaJson(destPath);
        }

        // Copy __assets__ to public/assets/{package-name}/ if present
        const assetsPath = path.join(PACKAGES_DIR, pkg.name, "__assets__");

        try {
            const assetsStat = await fs.stat(assetsPath);

            if (assetsStat.isDirectory()) {
                const assetsDestPath = path.join(PUBLIC_ASSETS_DIR, slug);
                await fs.mkdir(assetsDestPath, { recursive: true });

                const assetFiles = await fs.readdir(assetsPath, { withFileTypes: true });

                for (const asset of assetFiles) {
                    if (asset.isFile()) {
                        await fs.copyFile(path.join(assetsPath, asset.name), path.join(assetsDestPath, asset.name));
                    }
                }

                console.log(`  ${pkg.name}/__assets__ → public/assets/${slug}`);
            }
        } catch (error) {
            if (error.code !== "ENOENT") {
                throw error;
            }
        }
    }

    console.log(`\nCopied docs from ${copied} packages into src/content/docs/packages/`);

    // Validate and fix broken internal doc links
    await fixBrokenDocsLinks(DEST_DIR);
    console.log("Validated internal doc links (broken links converted to plain text)");

    // Generate root packages/meta.json with categorized sidebar navigation.
    // Membership comes from each package's project.json `category:*` tag
    // (collected above), so every copied docs folder surfaces — packages with
    // an unknown category get a humanized section after the known ones, and
    // anything without a tag lands under "Other".
    const copiedPackages = await fs.readdir(DEST_DIR, { withFileTypes: true });
    const availablePackages = new Set(copiedPackages.filter((d) => d.isDirectory()).map((d) => d.name));

    const slugsByCategory = new Map();

    for (const slug of availablePackages) {
        const categorySlug = categoryBySlug.get(slug) ?? null;
        const bucket = slugsByCategory.get(categorySlug) ?? [];

        bucket.push(slug);
        slugsByCategory.set(categorySlug, bucket);
    }

    // Known categories in declared order, then any unknown category slugs.
    const orderedCategorySlugs = [
        ...Object.keys(CATEGORY_TITLES).filter((slug) => slugsByCategory.has(slug)),
        ...[...slugsByCategory.keys()].filter((slug) => slug !== null && !(slug in CATEGORY_TITLES)).sort((a, b) => a.localeCompare(b)),
    ];

    const pages = [];

    for (const categorySlug of orderedCategorySlugs) {
        pages.push(`---${categoryTitleForSlug(categorySlug)}---`, ...orderPackagesInCategory(categorySlug, slugsByCategory.get(categorySlug)));
    }

    // Packages without a category tag at the end
    const uncategorized = slugsByCategory.get(null);

    if (uncategorized && uncategorized.length > 0) {
        pages.push("---Other---");
        pages.push(...uncategorized.sort((a, b) => a.localeCompare(b)));
    }

    const rootMeta = {
        title: "Packages",
        pages: ["index", ...pages],
    };

    await fs.writeFile(path.join(DEST_DIR, "meta.json"), `${JSON.stringify(rootMeta, null, 4)}\n`);
    console.log("Generated packages/meta.json with categorized navigation");

    // Copy the static packages index page
    const indexSrc = path.join(__dirname, "..", "src", "content", "docs-static", "packages-index.mdx");

    try {
        await fs.stat(indexSrc);
        await fs.copyFile(indexSrc, path.join(DEST_DIR, "index.mdx"));
        console.log("Copied packages/index.mdx from static source");
    } catch {
        console.log("Warning: docs-static/packages-index.mdx not found, skipping index generation");
    }
}

/**
 * Copies root-level markdown files (e.g. CODE_OF_CONDUCT.md) into
 * apps/web/src/content/ so they can be compiled as MDX at build time.
 */
async function copyRootMarkdown() {
    const contentDir = path.join(__dirname, "..", "src", "content");
    await fs.mkdir(contentDir, { recursive: true });

    const files = [{ src: path.join(ROOT_DIR, ".github", "CODE_OF_CONDUCT.md"), dest: path.join(contentDir, "code-of-conduct.md") }];

    for (const { src, dest } of files) {
        try {
            await fs.copyFile(src, dest);
            console.log(`Copied ${path.relative(ROOT_DIR, src)} → ${path.relative(path.join(__dirname, ".."), dest)}`);
        } catch {
            console.warn(`Warning: ${path.relative(ROOT_DIR, src)} not found, skipping`);
        }
    }
}

/**
 * Copies each package's generated CHANGELOG.md into
 * src/content/changelogs/<slug>.md (with a `title` frontmatter naming the
 * package) so the changelog route can bundle and render every package's
 * release notes. Packages without a CHANGELOG.md (not yet released) are
 * skipped. The destination dir is gitignored — these are build artifacts.
 */
async function copyChangelogs() {
    const destDir = path.join(__dirname, "..", "src", "content", "changelogs");
    await fs.mkdir(destDir, { recursive: true });

    const entries = await fs.readdir(PACKAGES_DIR, { withFileTypes: true });
    let copied = 0;

    for (const entry of entries) {
        if (!entry.isDirectory()) {
            continue;
        }

        const changelogPath = path.join(PACKAGES_DIR, entry.name, "CHANGELOG.md");

        if (!existsSync(changelogPath)) {
            continue;
        }

        const slug = await slugForPackageDir(entry.name);

        let npmName = slug;

        try {
            const pkgJson = JSON.parse(await fs.readFile(path.join(PACKAGES_DIR, entry.name, "package.json"), "utf8"));
            npmName = pkgJson.name ?? slug;
        } catch {
            // ignore — fall back to the slug as the display title
        }

        const body = await fs.readFile(changelogPath, "utf8");

        // The page already renders the package name as a section title, so drop
        // the redundant "## @scope/name " prefix from each version heading,
        // leaving just "## 1.2.3 (date)".
        const trimmed = body.replaceAll(`# ${npmName} `, "# ");
        const frontmatter = `---\ntitle: "${npmName}"\n---\n\n`;

        await fs.writeFile(path.join(destDir, `${slug}.md`), frontmatter + trimmed);
        copied += 1;
    }

    console.log(`Copied ${copied} package changelog(s) → src/content/changelogs`);
}

Promise.all([main(), copyRootMarkdown(), copyChangelogs()]).catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
});
