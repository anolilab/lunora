/** Rules for the client's admin calls. */
import { calleeName, chain, isCall, isFunction } from "./ast.mjs";
import { walk } from "./engine.mjs";

const isAdminFetch = (node) => isCall(node) && calleeName(node) === "adminFetch" && /(?:^|\.)(?:adminHost|host)\.adminFetch$/u.test(chain(node.callee) ?? "");
const isAssertOpen = (node) => isCall(node) && calleeName(node) === "assertOpen";

/** Whether `fn` itself calls assertOpen before `offset`. A call inside a function nested in it may never run, so it does not count. */
const guardsBefore = (fn, offset) => {
    let found = false;

    walk(fn, (node, parents) => {
        const nested = parents.slice(parents.indexOf(fn) + 1).some((parent) => isFunction(parent));

        found ||= !nested && isAssertOpen(node) && node.start < offset;
    });

    return found;
};

export const adminFetchWithoutAssertOpen = {
    enter: (node, parents, file) => {
        if (!isAdminFetch(node)) {
            return;
        }

        // The check may sit in an outer function when the request runs in a callback (a paged read).
        const checked = parents.some((parent) => isFunction(parent) && guardsBefore(parent, node.start));

        if (!checked) {
            file.report(node);
        }
    },
    files: (path) => /^packages\/client\/src\/admin\/[^/]+\.ts$/u.test(path),
    id: "admin-fetch-without-assert-open",
    message: "After close() this call still reaches the server with the stored credential. Call host.assertOpen() before the first adminFetch.",
    needs: "adminFetch",
};
