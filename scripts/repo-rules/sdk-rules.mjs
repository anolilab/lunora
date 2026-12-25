/** Rules for the non-JS client SDKs. */

// Not a port: `smoke` holds one throwaway project per language.
const NOT_A_PORT = new Set(["smoke"]);

// A line that is only a comment in one of the eight languages names a file without reading it.
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*|#|--)/u;

const mentionsInCode = (text, name) => text.split("\n").some((line) => !COMMENT_LINE.test(line) && line.includes(name));

export const sdkWithoutFixture = {
    id: "sdk-without-fixture",
    message: "",
    tree: (tree, report) => {
        const ports = new Set(tree.files.flatMap((path) => /^sdks\/([^/]+)\/(?!README\.md$)/u.exec(path)?.[1] ?? []).filter((port) => !NOT_A_PORT.has(port)));

        for (const fixture of tree.files.filter((path) => /^protocol\/fixtures\/[^/]+\.json$/u.test(path))) {
            const name = fixture.slice(fixture.lastIndexOf("/") + 1);

            for (const port of ports) {
                const reads = tree.files.some(
                    (path) => path.startsWith(`sdks/${port}/`) && !path.endsWith("README.md") && mentionsInCode(tree.read(path), name),
                );

                if (!reads) {
                    report(
                        fixture,
                        1,
                        `The ${port} SDK never reads ${name}, so it can drift from the reference client unnoticed. Replay it in that SDK's conformance suite.`,
                    );
                }
            }
        }
    },
};
