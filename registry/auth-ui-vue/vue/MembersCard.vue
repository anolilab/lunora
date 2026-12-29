<script setup lang="ts">
import { computed, ref, useId } from "vue";

import { isFlowEnabled } from "../core/flow-gate";
import { firstLabel, rowActionLabel, ROLE_OPTIONS } from "../core/labels";
import { createMembersController } from "../core/members";
import AuthCard from "./AuthCard.vue";
import FormBanner from "./FormBanner.vue";
import { useAuthUIContextRef } from "./provider";
import SubmitButton from "./SubmitButton.vue";
import { useController } from "./use-controller";

const context = useAuthUIContextRef();
const t = context.value.localization;
// Computed, not read at setup: `setup()` never re-runs, so a gate resolved here
// would stay frozen on the pre-discovery answer. See `provider.ts`.
const enabled = computed(() => isFlowEnabled(context.value, "organization", "MembersCard"));
// Generated, not hard-coded: two cards on one page must not collide.
const uid = useId();
const roleId = `${uid}-role`;
// Read inside the factory rather than captured: `useController` re-runs it when
// the discovered context lands, and a gated-off card must not fire the resource
// auto-load just to render nothing.
const { actions, state } = useController((context_) => createMembersController(context_, { autoLoad: enabled.value }));

const email = ref("");
const role = ref<string>("member");

const invite = (): void => {
    if (email.value.trim() === "") {
        return;
    }

    void actions.invite(email.value.trim(), role.value).then((ok) => {
        if (ok) {
            email.value = "";
        }
    });
};

// Takes the optional id straight from the row: the template can't narrow,
// so the guard lives here rather than as a cast at the call site.
const onRemoveMember = (id?: string): void => {
    if (id !== undefined) {
        void actions.removeMember(id);
    }
};

const onCancelInvitation = (id: string): void => {
    void actions.cancelInvitation(id);
};
</script>

<template>
    <AuthCard v-if="enabled" :headingLevel="2" :title="t.members">
        <FormBanner :error="state.error" />

        <p v-if="state.loading" class="lunora-auth-card__description" role="status">{{ t.loading }}</p>
        <ul v-else class="lunora-auth-list">
            <li v-for="member in state.members" :key="member.id ?? member.userId ?? member.user?.email" class="lunora-auth-list__item">
                <span class="lunora-auth-list__label">{{ firstLabel(member.user?.email, member.user?.name, member.userId) }} · {{ member.role }}</span>
                <button
                    v-if="member.id !== undefined"
                    class="lunora-auth-link"
                    type="button"
                    :disabled="state.busy"
                    :aria-label="rowActionLabel(t.remove, firstLabel(member.user?.email, member.user?.name, member.userId))"
                    @click="onRemoveMember(member.id)"
                >
                    {{ t.remove }}
                </button>
            </li>
        </ul>

        <template v-if="state.invitations.length > 0">
            <p class="lunora-auth-card__description">{{ t.invitations }}</p>
            <ul class="lunora-auth-list">
                <li v-for="invitation in state.invitations" :key="invitation.id ?? invitation.email" class="lunora-auth-list__item">
                    <span class="lunora-auth-list__label">{{ invitation.email }} · {{ invitation.role }}</span>
                    <button
                        v-if="invitation.id !== undefined"
                        class="lunora-auth-link"
                        type="button"
                        :disabled="state.busy"
                        :aria-label="rowActionLabel(t.cancel, invitation.email)"
                        @click="onCancelInvitation(invitation.id)"
                    >
                        {{ t.cancel }}
                    </button>
                </li>
            </ul>
        </template>

        <form class="lunora-auth-form" novalidate @submit.prevent="invite">
            <div class="lunora-auth-field">
                <label class="lunora-auth-field__label" :for="`${uid}-email`">{{ t.inviteEmailLabel }}</label>
                <input :id="`${uid}-email`" v-model="email" class="lunora-auth-field__input" type="email" />
            </div>
            <div class="lunora-auth-field">
                <label class="lunora-auth-field__label" :for="roleId">{{ t.roleLabel }}</label>
                <select :id="roleId" v-model="role" class="lunora-auth-field__input">
                    <option v-for="option in ROLE_OPTIONS" :key="option" :value="option">{{ option }}</option>
                </select>
            </div>
            <SubmitButton :pending="state.busy">{{ t.inviteMember }}</SubmitButton>
        </form>
    </AuthCard>
</template>
