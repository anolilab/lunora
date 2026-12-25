/** Rules for the client's admin calls. */
import { calleeName, chain, contains, isCall, isFunction } from "./ast.mjs";

const isAdminFetch = (node) => isCall(node) && calleeName(node) === "adminFetch" && /(?:^|\.)(?:adminHost|host)\.adminFetch$/u.test(chain(node.callee) ?? "");
const isAssertOpen = (node) => isCall(node) && calleeName(node) === "assertOpen";

export const adminFetchWithoutAssertOpen = {
    enter: (node, parents, file) => {
        if (!isAdminFetch(node)) {
            return;
        }

        // The check may sit in an outer function when the request runs in a callback (a paged read).
        const checked = parents.some((parent) => isFunction(parent) && contains(parent, (inner) => isAssertOpen(inner) && inner.start < node.start));

        if (!checked) {
            file.report(node);
        }
    },
    files: (path) => /^packages\/client\/src\/admin\/[^/]+\.ts$/u.test(path),
    id: "admin-fetch-without-assert-open",
    message: "After close() this call still reaches the server with the stored credential. Call host.assertOpen() before the first adminFetch.",
    needs: "adminFetch",
};
