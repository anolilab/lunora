<script setup lang="ts">
// Says whose session an admin is in, with the way back.
//
// Mount it in the app shell, on every page: the admin screen refuses the
// impersonated user, so it is the one place the admin cannot reach. It renders
// nothing outside an impersonation.
import { computed } from "vue";

import { isFlowEnabled } from "../core/flow-gate";
import { createImpersonationController, impersonationLabel } from "../core/impersonation";
import FormBanner from "./FormBanner.vue";
import { useAuthUIContextRef } from "./provider";
import { useController } from "./use-controller";

const context = useAuthUIContextRef();
const t = context.value.localization;
const { themeVariables } = context.value;
const themeStyle = Object.keys(themeVariables).length === 0 ? undefined : themeVariables;
// Computed, not read at setup: `setup()` never re-runs, so a gate resolved here
// would stay frozen on the pre-discovery answer. See `provider.ts`.
const enabled = computed(() => isFlowEnabled(context.value, "admin", "ImpersonationBanner"));
const { actions, state } = useController((context_) => createImpersonationController(context_, { autoLoad: enabled.value }));
</script>

<template>
    <div v-if="state.user !== undefined" class="lunora-auth-impersonation" :style="themeStyle">
        <p class="lunora-auth-impersonation__label" role="status">{{ impersonationLabel(state.user, t) }}</p>
        <button class="lunora-auth-button lunora-auth-button--secondary" type="button" :disabled="state.status === 'submitting'" @click="actions.stop()">
            {{ t.adminStopImpersonating }}
        </button>
        <FormBanner :error="state.error" />
    </div>
</template>
