import { existsSync } from "node:fs";
import { join } from "node:path";

import type { CallExpression, Identifier, Node as TsNode, ObjectLiteralExpression, Project } from "ts-morph";
import { Node } from "ts-morph";

import type { FlagsIR } from "../ir";
import { defaultExportExpression, findObjectProperty, propertyInitializer } from "./ast";
import { isImportedFrom } from "./callee";

/** The only file a feature-flag provider may be declared in — mirrors `lunora/queues.ts`. */
const FLAGS_FILENAME = "flags.ts";

/**
 * Every specifier that exports the first-class Flagship provider factory: the
 * granular `@lunora/flags` subpath and the umbrella's re-export of it.
 *
 * Both are required: templates depend on `lunorash`, never `@lunora/flags`.
 */
const FLAGSHIP_PROVIDER_MODULES = new Set(["@lunora/flags/providers/flagship", "lunorash/flags/flagship"]);

/** Whether `identifier` is `flagshipProvider` imported from one of {@link FLAGSHIP_PROVIDER_MODULES}. */
const isFlagshipProvider = (identifier: Identifier): boolean =>
    isImportedFrom(identifier, "flagshipProvider", (specifier) => FLAGSHIP_PROVIDER_MODULES.has(specifier));

/** Read a static string-literal property off an object literal, or `undefined` when absent / non-literal. */
const stringPropertyOrUndefined = (argument: ObjectLiteralExpression, property: string): string | undefined => {
    const node = findObjectProperty(argument, property);

    if (!node || !Node.isPropertyAssignment(node)) {
        return undefined;
    }

    const initializer = node.getInitializerOrThrow();

    if (Node.isStringLiteral(initializer) || Node.isNoSubstitutionTemplateLiteral(initializer)) {
        return initializer.getLiteralValue();
    }

    return undefined;
};

/**
 * Lift a `flagshipProvider({...})` call into its {@link FlagsIR} provider facts.
 * A static `binding: "FLAGS"` literal means binding mode (a wrangler `flagship`
 * binding is needed); anything else (an `appId`/`endpoint` config, or a binding
 * name that isn't a static literal) is treated as HTTP mode — no binding to
 * reconcile.
 */
const flagshipIrFromCall = (call: CallExpression): FlagsIR => {
    const argument = call.getArguments()[0];

    if (argument && Node.isObjectLiteralExpression(argument)) {
        const bindingName = stringPropertyOrUndefined(argument, "binding");

        if (bindingName !== undefined && bindingName.length > 0) {
            return { bindingName, mode: "binding", provider: "flagship" };
        }
    }

    return { mode: "http", provider: "flagship" };
};

/** Unwrap the `provider:` initializer from a `defineFlags({...})` call's argument. */
const providerInitializer = (defineFlagsCall: CallExpression): TsNode | undefined => propertyInitializer(defineFlagsCall.getArguments()[0], "provider");

/**
 * Discover the feature-flag provider a project declares in `lunora/flags.ts`.
 * Returns `undefined` when the file doesn't exist (the app has no flags). The
 * read is metadata-only and lenient: codegen wires `ctx.flags` purely from the
 * file's *existence* (`run-codegen.ts`) and imports the real module for the
 * provider value — this IR exists solely so the config layer can reconcile the
 * wrangler `flagship` binding for the Flagship binding-mode provider. Anything
 * it can't read statically degrades to a `custom` provider (no binding), never
 * a thrown error.
 */
const discoverFlags = (project: Project, lunoraDirectory: string): FlagsIR | undefined => {
    const flagsPath = join(lunoraDirectory, FLAGS_FILENAME);

    if (!existsSync(flagsPath)) {
        return undefined;
    }

    const source = project.getSourceFile(flagsPath) ?? project.addSourceFileAtPath(flagsPath);
    const exported = defaultExportExpression(source);

    if (!exported || !Node.isCallExpression(exported)) {
        return { provider: "custom" };
    }

    const provider = providerInitializer(exported);

    if (provider && Node.isCallExpression(provider)) {
        const callee = provider.getExpression();

        if (Node.isIdentifier(callee) && isFlagshipProvider(callee)) {
            return flagshipIrFromCall(provider);
        }
    }

    return { provider: "custom" };
};

export { discoverFlags, FLAGS_FILENAME };
