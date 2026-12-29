import { existsSync } from "node:fs";
import { join } from "node:path";

import type { Node as TsNode, Project, SourceFile } from "ts-morph";
import { SyntaxKind } from "ts-morph";

import { diagnosticAt } from "../diagnostics";
import type { IdentityIR } from "../ir";
import { isServerPackageModule } from "../module-specifiers";
import { descendantsOfKind } from "./ast";
import { exportedFactoryCalls } from "./attribution";
import { isFactoryCallee } from "./callee";

/** The only file a `defineIdentity` contract may be declared in — mirrors `lunora/shapes.ts`. */
const IDENTITY_FILENAME = "identity.ts";

/** Whether a call's callee is `@lunora/server`'s `defineIdentity`, bare or through a namespace import. */
const isDefineIdentityCallee = (callee: TsNode): boolean => isFactoryCallee(callee, "defineIdentity", isServerPackageModule);

/** Collect exported `defineIdentity` declarations from one source file. */
const identitiesFromSource = (source: SourceFile): IdentityIR[] =>
    Array.from(exportedFactoryCalls(source, "defineIdentity", isDefineIdentityCallee, "member"), ({ exportName }) => {
        return { exportName };
    });

/**
 * Discover the single identity claim contract the project declares: the
 * exported `defineIdentity()` call in `lunora/identity.ts`. Returns `undefined`
 * when the file doesn't exist or calls no `defineIdentity()` — so a project
 * without a contract emits byte-identical generated code. A call that yields no
 * readable contract is a diagnostic: skipping it would leave the claims unchecked. Only the export binding is lifted; the emitted server type
 * recovers the claim shape from the declaration itself (`InferIdentity` over the
 * contract's `typeof`), and the runtime object carries the authoritative
 * `validate`/`onInvalid` at the trust boundary.
 *
 * Exactly one contract is allowed — more than one is a diagnostic (the runtime
 * boundary and the emitted `ctx.auth` type each expect a single contract).
 */
const discoverIdentity = (project: Project, lunoraDirectory: string): IdentityIR | undefined => {
    const identityPath = join(lunoraDirectory, IDENTITY_FILENAME);

    if (!existsSync(identityPath)) {
        return undefined;
    }

    const source = project.getSourceFile(identityPath) ?? project.addSourceFileAtPath(identityPath);
    const identities = identitiesFromSource(source);

    if (identities.length === 0) {
        const unread = descendantsOfKind(source, SyntaxKind.CallExpression).find((call) => isDefineIdentityCallee(call.getExpression()));

        if (unread !== undefined) {
            throw diagnosticAt(
                unread,
                "lunora/identity.ts calls defineIdentity() but codegen cannot read the contract, so the worker would accept claims without checking them: export it as one named const, `export const identity = defineIdentity({ … })`",
            );
        }

        return undefined;
    }

    if (identities.length > 1) {
        throw diagnosticAt(
            source,
            `lunora/identity.ts declares ${identities.length.toString()} defineIdentity() contracts (${identities
                .map((identity) => identity.exportName)
                .join(", ")}); exactly one is allowed`,
        );
    }

    return identities[0];
};

export { discoverIdentity, IDENTITY_FILENAME };
