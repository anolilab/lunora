import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// The page is Kyber's, unchanged. Its `/api` calls go to the adapter, which keeps the same routes.
export default {
    root: here,
    server: {
        port: 5182,
        strictPort: true,
        proxy: {
            "/api": { target: "http://127.0.0.1:3415", ws: true },
        },
    },
};
