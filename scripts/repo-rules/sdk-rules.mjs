/** Rules for the non-JS client SDKs. */

// Not a port: `smoke` holds one throwaway project per language.
const NOT_A_PORT = new Set(["smoke"]);

export const sdkWithoutFixture = {
    id: "sdk-without-fixture",
    message: "",
    tree: (tree, report) => {
        const ports = new Set(tree.files.flatMap((path) => /^sdks\/([^/]+)\/(?!README\.md$)/u.exec(path)?.[1] ?? []).filter((port) => !NOT_A_PORT.has(port)));

        for (const fixture of tree.files.filter((path) => /^protocol\/fixtures\/[^/]+\.json$/u.test(path))) {
            const name = fixture.slice(fixture.lastIndexOf("/") + 1);

            for (const port of ports) {
                const reads = tree.files.some((path) => path.startsWith(`sdks/${port}/`) && !path.endsWith("README.md") && tree.read(path).includes(name));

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
