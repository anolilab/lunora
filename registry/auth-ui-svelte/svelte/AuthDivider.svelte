<!--
    A labelled visual separator ("or"). The label is repeated as `aria-label`
    because a `separator` role makes its children presentational — the visible
    "or" is dropped from the accessibility tree, and naming the separator is the
    only way to get it back.
-->
<script lang="ts">
    import { useAuthUI } from "./context";

    let { label }: { label?: string } = $props();

    const t = useAuthUI().localization;
    const text = $derived(label ?? t.or);
</script>

<div aria-label={text} class="lunora-auth-divider" role="separator">
    <span class="lunora-auth-divider__label">{text}</span>
</div>
