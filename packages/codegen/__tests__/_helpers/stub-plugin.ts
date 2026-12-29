import type { Plugin } from "esbuild";

/** Serves `modules` (import specifier to source) in place of the generated app's real imports. */
const stubPlugin = (modules: Record<string, string>, resolveDirectory?: string): Plugin => {
    return {
        name: "generated-app-stubs",
        setup(pluginBuild) {
            pluginBuild.onResolve({ filter: /.*/ }, (arguments_) => (arguments_.path in modules ? { namespace: "stub", path: arguments_.path } : undefined));
            pluginBuild.onLoad({ filter: /.*/, namespace: "stub" }, (arguments_) => {
                return { contents: modules[arguments_.path], loader: "js", resolveDir: resolveDirectory };
            });
        },
    };
};

export default stubPlugin;
