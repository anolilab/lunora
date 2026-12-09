import type { Component } from "../src/index";
import {
    defineActionCache,
    defineComponent,
    defineDocumentHistory,
    defineLock,
    definePresence,
    defineSchema,
    defineSchemaExtension,
    defineTable,
    v,
} from "../src/index";

/**
 * Compile-time only (checked by `tsc --noEmit`): the documented install,
 * `defineSchema(...).extend(component.extension)`, type-checks for every
 * component built WITH an extension, with no non-null assertion. `extension` is
 * optional on a bare {@link Component}, so a component type that forgets to say
 * it is present makes the documented line a type error in the user's schema.
 */

// Everything sits in a function body so nothing here reaches the module's
// declaration output (`--isolatedDeclarations`).
const check = (): void => {
    const base = defineSchema({ notes: defineTable({ body: v.string() }) });

    base.extend(defineActionCache().extension);
    base.extend(defineDocumentHistory().extension);
    base.extend(defineLock().extension);
    base.extend(definePresence().extension);

    const tagging = defineComponent("tagging", {
        extension: defineSchemaExtension("tagging", { tables: { tags: defineTable({ name: v.string() }) } }),
    });

    base.extend(tagging.extension);

    // Without an extension there is nothing to install, and the type says so.
    // Not annotated: the check is on what `defineComponent` infers, not on the base interface.
    const stateless = defineComponent("stateless", {});

    // @ts-expect-error -- `extension` is optional when none was passed
    base.extend(stateless.extension);
};

export default check;
