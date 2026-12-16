import type { CallExpression, Node as TsNode } from "ts-morph";
import { Node } from "ts-morph";

import { walkBuilderChain, wrappedCallsInChain } from "../../builder-chain";
import { resolvesToImportedName } from "../../callee";

/**
 * True when `node` is a `CallExpression` whose callee resolves to the name
 * `"rls"` — a bare identifier (`rls(policies)`), a property access
 * (`rlsModule.rls(policies)`), or an import alias (`import { rls as rowLevel }`
 * called as `rowLevel(policies)`). Matched by name rather than import origin so
 * the check is robust even when ts-morph has degraded type info; see
 * `resolvesToImportedName` for why the alias hop is additive to that.
 */
const isRlsCall = (node: TsNode): boolean => Node.isCallExpression(node) && resolvesToImportedName(node.getExpression(), "rls");

/**
 * Every `rls(...)` call carried through a `.use(rls(...))` step of the builder
 * chain rooted at `receiver`, terminal-first. Shares the chain walk with the
 * mask twin and with `chainUsesWrappedCall`, so all three agree on aliases and
 * on seeing through a `(…)` / `as T` wrapper mid-chain.
 */
const rlsCallsInChain = (receiver: TsNode): CallExpression[] => wrappedCallsInChain(receiver, "use", "rls");

/** Modules whose builders carry no middleware of their own: the generated server module and Lunora's server entries. */
const BARE_BUILDER_MODULE = /(?:^|\/)_generated\/server(?:\.js)?$|^(?:@lunora\/server|lunorash\/server)$/u;

/**
 * True when the chain rooted at `receiver` starts at a builder imported from another app module
 * (`import { authMutation } from "./builders"`, or `builders.authMutation` through `import * as builders`). Discovery follows a builder only within its own
 * file, so whatever middleware that module installed, an `rls()` behind a wrapper included, is
 * unknown here; the absence of `rls()` in the visible chain proves nothing.
 */
const startsAtImportedBuilder = (receiver: TsNode): boolean => {
    let { root } = walkBuilderChain(receiver);

    // `builders.authQuery` (a namespace import, or an imported object of builders) is as unknown as `authQuery`.
    while (root && Node.isPropertyAccessExpression(root)) {
        root = root.getExpression();
    }

    if (!root || !Node.isIdentifier(root)) {
        return false;
    }

    return (root.getSymbol()?.getDeclarations() ?? []).some((declaration) => {
        const importDeclaration = declaration.getFirstAncestor((ancestor) => Node.isImportDeclaration(ancestor));

        return (
            importDeclaration !== undefined &&
            Node.isImportDeclaration(importDeclaration) &&
            !BARE_BUILDER_MODULE.test(importDeclaration.getModuleSpecifierValue())
        );
    });
};

export { isRlsCall, rlsCallsInChain, startsAtImportedBuilder };
