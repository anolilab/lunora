/** Rules for what a build takes in: the lockfile, container base images and CI installs. */

// Libraries that keep module-level state or a React context: two copies in one app split that state.
const CONTEXT_PACKAGES = new Set([
    "@effect/platform-node-shared",
    "@lingui/core",
    "@lingui/react",
    "@lunora/client",
    "@lunora/react",
    "@lunora/runtime",
    "@lunora/server",
    "@tanstack/react-query",
    "effect",
    "react",
    "react-dom",
]);

const SNAPSHOT = /^ {2}'?((?:@[^/@\s]+\/)?[^@\s'(]+)@([^(\s':]+)(\([^\n]*)?'?:\s*$/gmu;

export const lockfileSplitsContextPackage = {
    check: (file) => {
        // The lockfile can open with a document of its own (the pinned package manager); the project's snapshots come last.
        const start = [...file.text.matchAll(/^snapshots:/gmu)].at(-1)?.index;

        if (start === undefined) {
            return;
        }

        const copies = new Map();

        for (const match of file.text.slice(start).matchAll(SNAPSHOT)) {
            const [, name, version] = match;

            if (CONTEXT_PACKAGES.has(name)) {
                const key = `${name}@${version}`;

                copies.set(key, [...(copies.get(key) ?? []), start + match.index]);
            }
        }

        for (const [key, offsets] of copies) {
            if (offsets.length > 1) {
                file.report(
                    offsets[0],
                    `${key} is installed as ${String(offsets.length)} copies that differ only in a peer, so state or React context is split between the packages that use them. Declare the same peer everywhere so one copy is left.`,
                );
            }
        }
    },
    files: (path) => path === "pnpm-lock.yaml",
    id: "lockfile-splits-context-package",
    message: "",
};

const PIP_INSTALL = /\bpip3?\s+install\s+([^\n"|&;]*)/gu;

export const unpinnedBuildInput = {
    check: (file) => {
        if (/(?:^|\/)Dockerfile[^/]*$/u.test(file.path)) {
            const stages = new Set([...file.text.matchAll(/^FROM\s+\S+\s+AS\s+(\S+)/gimu)].map((match) => match[1]));

            for (const match of file.text.matchAll(/^FROM\s+(?:--platform=\S+\s+)?(\S+)/gmu)) {
                const [, image] = match;

                if (!stages.has(image) && image !== "scratch" && !image.startsWith("$") && !image.includes("@sha256:")) {
                    file.report(match.index, `The base image ${image} is not pinned by digest, so a moved tag changes the build. Add @sha256:… to it.`);
                }
            }

            return;
        }

        for (const match of file.text.matchAll(PIP_INSTALL)) {
            const [, command] = match;

            // A requirements file or a local path is pinned where it is written; hashes pin every download.
            if (/(?:^|\s)(?:-r|--requirement|-e|--editable|--require-hashes)\b/u.test(command)) {
                continue;
            }

            const loose = command
                .trim()
                .split(/\s+/u)
                .filter((argument) => !argument.startsWith("-") && !/==|@|^\.|^\/|^\$/u.test(argument));

            if (loose.length > 0) {
                file.report(
                    match.index,
                    `pip install ${loose.join(" ")} takes whatever version is newest. Pin it: name==version, with hashes where it can be.`,
                );
            }
        }
    },
    files: (path) => /^\.github\/.*\.ya?ml$/u.test(path) || /(?:^|\/)Dockerfile[^/]*$/u.test(path),
    id: "unpinned-build-input",
    message: "",
};
