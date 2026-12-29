import { existsSync } from "node:fs";
import { join } from "node:path";

import type { Node as TsNode, Project, SourceFile } from "ts-morph";
import { SyntaxKind } from "ts-morph";

import { diagnosticAt } from "../diagnostics";
import type { EnvIR } from "../ir";
import { isServerPackageModule } from "../module-specifiers";
import { descendantsOfKind } from "./ast";
import { exportedFactoryCalls } from "./attribution";
import { isFactoryCallee } from "./callee";

/** The only file a `defineEnv` contract may be declared in — mirrors `lunora/identity.ts`. */
const ENV_FILENAME = "env.ts";

/** Whether a call's callee is `@lunora/server`'s `defineEnv`, bare or through a namespace import. */
const isDefineEnvCallee = (callee: TsNode): boolean => isFactoryCallee(callee, "defineEnv", isServerPackageModule);

/** Collect exported `defineEnv` declarations from one source file. */
const environmentsFromSource = (source: SourceFile): EnvIR[] =>
    Array.from(exportedFactoryCalls(source, "defineEnv", isDefineEnvCallee, "member"), ({ exportName }) => {
        return { exportName };
    });

/**
 * Discover the single env contract the project declares: the exported
 * `defineEnv()` call in `lunora/env.ts`. Returns `undefined` when the file
 * doesn't exist or calls no `defineEnv()` — so a project without a contract emits
 * byte-identical generated code. A call that yields no readable contract is a
 * diagnostic.
 * Only the export binding is lifted; the emitted server type recovers the
 * validated shape from the declaration itself (`ReturnType` over the accessor's
 * `typeof`), and the generated ShardDO applies the same accessor to the worker
 * `env` to populate `ctx.env`.
 *
 * Exactly one contract is allowed — more than one is a diagnostic (the emitted
 * `ctx.env` type and the ctx-build wiring each expect a single accessor).
 */
const discoverEnv = (project: Project, lunoraDirectory: string): EnvIR | undefined => {
    const envPath = join(lunoraDirectory, ENV_FILENAME);

    if (!existsSync(envPath)) {
        return undefined;
    }

    const source = project.getSourceFile(envPath) ?? project.addSourceFileAtPath(envPath);
    const environments = environmentsFromSource(source);

    if (environments.length === 0) {
        const unread = descendantsOfKind(source, SyntaxKind.CallExpression).find((call) => isDefineEnvCallee(call.getExpression()));

        if (unread !== undefined) {
            throw diagnosticAt(
                unread,
                "lunora/env.ts calls defineEnv() but codegen cannot read the contract, so `ctx.env` would never be validated: export it as one named const, `export const env = defineEnv({ … })`",
            );
        }

        return undefined;
    }

    if (environments.length > 1) {
        throw diagnosticAt(
            source,
            `lunora/env.ts declares ${environments.length.toString()} defineEnv() contracts (${environments.map((env) => env.exportName).join(", ")}); exactly one is allowed`,
        );
    }

    return environments[0];
};

export { discoverEnv, ENV_FILENAME };
