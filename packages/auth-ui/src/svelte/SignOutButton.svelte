<script lang="ts">
    import type { Snippet } from "svelte";

    import { signOut } from "../core/session-actions";
    import { themeStyleString, useAuthUI } from "./context";

    let { children }: { children?: Snippet } = $props();

    const context = useAuthUI();
    const themeStyle = themeStyleString(context.themeVariables);
</script>

<button
    class="lunora-auth-button lunora-auth-button--secondary"
    onclick={() => {
        void signOut(context);
    }}
    style={themeStyle}
    type="button"
>
    {#if children}{@render children()}{:else}{context.localization.signOut}{/if}
</button>
