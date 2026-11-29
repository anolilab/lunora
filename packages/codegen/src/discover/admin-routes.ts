import type { Node as TsNode, Project, SourceFile, VariableDeclaration } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import type { AdminRouteIR } from "../ir";
import { declarationLineOf, descendantsOfKind, listLunoraSourceFiles, lunoraRelativePath } from "./ast";
import { exportedNameOf, exportedVariableDeclarationsOf } from "./attribution";
import { httpRouteChainOf } from "./http-route-grammar";

/** A path is admin/privileged-looking when a segment names an administrative surface. */
const ADMIN_PATH_RE = /\/(?:_|admin|internal|superuser|sudo|root|debug)/iu;

/**
 * Guard names whose reference inside the handler *body* counts as an auth/admin
 * check. Matched against real AST references — a property-access member name
 * (`ctx.auth`, `ctx.identity`, `session.isAdmin`) or a call callee
 * (`getSession(...)`, `requireAdmin(...)`) — never a substring over the route's
 * source text, so the path literal and comments can't false-clear a route.
 */
const GUARD_NAMES = new Set([
    "ADMIN_TOKEN",
    "adminToken",
    "assertAdmin",
    "assertAuth",
    "auth",
    "Authorization",
    "getSession",
    "identity",
    "isAdmin",
    "requireAdmin",
    "requireAuth",
    "requireRole",
    "verifyAdmin",
]);

/**
 * True when a guard reference is unambiguously present in `handlerBody` — a
 * property-access member name (`ctx.auth`, `session.isAdmin`) or a call callee
 * (`getSession(...)`, `requireAdmin(...)`) whose name is in {@link GUARD_NAMES}.
 * Walks the real AST of the handler body only, so neither the route path literal
 * nor comments can spuriously clear the route.
 */
const handlerReferencesGuard = (handlerBody: TsNode): boolean => {
    for (const access of descendantsOfKind(handlerBody, SyntaxKind.PropertyAccessExpression)) {
        if (GUARD_NAMES.has(access.getName())) {
            return true;
        }
    }

    for (const call of descendantsOfKind(handlerBody, SyntaxKind.CallExpression)) {
        const callee = call.getExpression();

        if (Node.isIdentifier(callee) && GUARD_NAMES.has(callee.getText())) {
            return true;
        }
    }

    return false;
};

/** Build the {@link AdminRouteIR} for one exported `httpRoute` declaration on an admin path, or `undefined`. */
const adminRouteFromDeclaration = (declaration: VariableDeclaration, relativePath: string): AdminRouteIR | undefined => {
    const initializer = declaration.getInitializer();

    if (!initializer || !Node.isCallExpression(initializer)) {
        return undefined;
    }

    const chain = httpRouteChainOf(initializer);

    if (chain?.path === undefined || !ADMIN_PATH_RE.test(chain.path)) {
        return undefined;
    }

    // Guard detection is scoped to the terminal `.handler(...)` / `.stream(...)`
    // callback and matched via the AST — never a substring over the whole
    // declaration. A non-callback (or absent) handler argument is treated as
    // unguarded so the security lint fails closed rather than auto-clearing on a
    // token in the path or a comment.
    const handlerArgument = initializer.getArguments()[0];
    const usesGuard =
        handlerArgument !== undefined &&
        (Node.isArrowFunction(handlerArgument) || Node.isFunctionExpression(handlerArgument)) &&
        handlerReferencesGuard(handlerArgument);

    return {
        exportName: exportedNameOf(declaration) ?? declaration.getName(),
        file: relativePath,
        line: declarationLineOf(declaration),
        method: chain.method,
        path: chain.path,
        usesGuard,
    };
};

/** Admin-path routes in one source file. */
const adminRoutesInSourceFile = (sourceFile: SourceFile, relativePath: string): AdminRouteIR[] => {
    const found: AdminRouteIR[] = [];

    for (const declaration of exportedVariableDeclarationsOf(sourceFile)) {
        const ir = adminRouteFromDeclaration(declaration, relativePath);

        if (ir) {
            found.push(ir);
        }
    }

    return found;
};

/**
 * Discover `httpRoute.<verb>("/admin/…")` REST routes on admin/privileged-looking
 * paths and whether each references an auth/admin guard in its handler — the
 * `admin_route_without_guard` lint input. A privileged route with no visible
 * session/admin check is an authorization gap, so only the path + guard-presence
 * fact is recorded; the lint decides severity.
 */
const discoverAdminRoutes = (project: Project, lunoraDirectory: string): AdminRouteIR[] => {
    const routes: AdminRouteIR[] = [];

    for (const filePath of listLunoraSourceFiles(lunoraDirectory)) {
        const sourceFile = project.getSourceFile(filePath) ?? project.addSourceFileAtPath(filePath);

        routes.push(...adminRoutesInSourceFile(sourceFile, lunoraRelativePath(lunoraDirectory, filePath)));
    }

    return routes;
};

export default discoverAdminRoutes;
