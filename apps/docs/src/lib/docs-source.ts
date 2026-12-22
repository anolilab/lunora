import { loader } from "fumadocs-core/source";
import * as icons from "lucide-static";

import { docs } from "./docs-collections";

export const source = loader({
    baseUrl: "/docs",
    icon(icon) {
        if (icon && icon in icons) {
            return icons[icon as keyof typeof icons];
        }

        return undefined;
    },
    source: docs.toFumadocsSource(),
});
