<!--
    Says whose session an admin is in, with the way back.

    Mount it in the app shell, on every page: the admin screen refuses the
    impersonated user, so it is the one place the admin cannot reach. It renders
    nothing outside an impersonation.
-->
<script lang="ts">
    import { isFlowEnabled } from "../core/flow-gate";
    import { createImpersonationController, impersonationLabel } from "../core/impersonation";
    import { themeStyleString, useAuthUI } from "./context";
    import { controllerStore } from "./controller-store";
    import FormBanner from "./FormBanner.svelte";

    const context = useAuthUI();
    const t = context.localization;
    const enabled = isFlowEnabled(context, "admin", "ImpersonationBanner");
    const { actions, state: flow } = controllerStore((context_) => createImpersonationController(context_, { autoLoad: enabled }));
    const themeStyle = themeStyleString(context.themeVariables);
</script>

{#if $flow.user !== undefined}
    <div class="lunora-auth-impersonation" style={themeStyle}>
        <p class="lunora-auth-impersonation__label" role="status">{impersonationLabel($flow.user, t)}</p>
        <button
            class="lunora-auth-button lunora-auth-button--secondary"
            disabled={$flow.status === "submitting"}
            onclick={() => {
                void actions.stop();
            }}
            type="button"
        >
            {t.adminStopImpersonating}
        </button>
        <FormBanner error={$flow.error} />
    </div>
{/if}
