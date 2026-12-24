import { ts } from "ts-morph";

/**
 * Lift one emitted flags override (`protected override <marker>(…) { … }`) out of
 * the generated ShardDO, together with the flag-key constants, and instantiate it on a
 * bare host with `createFlags`, `flagsConfig` and `config` injected. The test then
 * observes what the generated code does rather than what its text looks like.
 */
const loadEmittedFlagsHost = (output: string, marker: string, createFlags: () => unknown, flagsConfig: Record<string, unknown> = {}): unknown => {
    const start = output.indexOf(`protected override ${marker}`);
    const end = output.indexOf("\n        }\n", start);
    const method = output.slice(start, end + "\n        }".length).replace("protected override ", "");
    const keysStart = output.indexOf("const LUNORA_FLAG_KEYS = ");
    const clientKeysStart = output.indexOf("const lunoraClientFlagKeys = ");
    const keys = output.slice(keysStart, output.indexOf(";\n", keysStart) + 1);
    const clientKeys = output.slice(clientKeysStart, output.indexOf(";\n", clientKeysStart) + 1);
    // `flagsConfig` is bound after the lifted constants, as an import still in a cycle
    // would be: a constant that reads it at load time throws here instead of passing.
    const source = `${keys}\n${clientKeys}\nlet flagsConfig = injectedFlagsConfig;\nclass Host { env = {}; ${method} }\nreturn new Host();`;
    const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022 });

    // eslint-disable-next-line @typescript-eslint/no-implied-eval, sonarjs/code-eval -- executes the emitted method body under test; the source is the calling test's own codegen output
    return new Function("createFlags", "injectedFlagsConfig", "config", js)(createFlags, flagsConfig, {});
};

export default loadEmittedFlagsHost;
