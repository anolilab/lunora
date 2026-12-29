<script setup lang="ts">
import type { AuthUIProviderProps } from "./provider";
import { provideAuthUI } from "./provider";

// Provides the resolved auth-UI context to the default slot. One base component
// set serves every meta-framework: pass your router into `nav`/`Link` (Nuxt,
// vue-router, Astro islands) and the cards navigate through it.
/*
 * `discover` is declared with an explicit `undefined` default to opt out of Vue's
 * boolean casting, which turns an *absent* `Boolean`-typed prop into `false`
 * rather than leaving it undefined. Discovery is opt-out (`discover === false`),
 * so without this the feature would be off for everyone who never mentions it.
 */
const props = withDefaults(defineProps<AuthUIProviderProps>(), {
    discover: undefined,
});

// Only the provide: discovery reaches cards and controllers through the context ref (see
// `provider.ts`), so nothing is remounted when it lands.
provideAuthUI(props);
</script>

<template>
    <!--
        Keyed on the locale: cards read their strings once in `setup()`, so a
        language switch re-creates the subtree instead of leaving them on the old
        table. Discovery does not need this (see above); a locale change is rare
        and deliberate, so losing a half-typed form there is acceptable.
    -->
    <slot :key="props.locale ?? ''" />
</template>
