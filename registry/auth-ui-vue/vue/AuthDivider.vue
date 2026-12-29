<script setup lang="ts">
import { computed } from "vue";
import { useAuthUI } from "./provider";

// A labelled visual separator ("or"). The label is repeated as `aria-label`
// because a `separator` role makes its children presentational — the visible
// "or" is dropped from the accessibility tree, and naming the separator is the
// only way to get it back.
const props = defineProps<{
    label?: string;
}>();

const { localization: t } = useAuthUI();
const text = computed(() => props.label ?? t.or);
</script>

<template>
    <div class="lunora-auth-divider" role="separator" :aria-label="text">
        <span class="lunora-auth-divider__label">{{ text }}</span>
    </div>
</template>
