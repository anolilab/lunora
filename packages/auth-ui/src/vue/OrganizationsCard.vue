<script setup lang="ts">
import { computed, ref, useId } from "vue";

import { isFlowEnabled } from "../core/flow-gate";
import { firstLabel, rowActionLabel, slugify } from "../core/labels";
import { createOrganizationsController, organizationCreateBlock } from "../core/organization-list";
import AuthCard from "./AuthCard.vue";
import FormBanner from "./FormBanner.vue";
import { useAuthUIContextRef } from "./provider";
import SubmitButton from "./SubmitButton.vue";
import { useController } from "./use-controller";

// Generated, not hard-coded: two cards on one page must not collide.
const uid = useId();
const context = useAuthUIContextRef();
const t = context.value.localization;
// Computed, not read at setup: `setup()` never re-runs, so a gate resolved here
// would stay frozen on the pre-discovery answer. See `provider.ts`.
const enabled = computed(() => isFlowEnabled(context.value, "organization", "OrganizationsCard"));
// Read inside the factory rather than captured: `useController` re-runs it when
// the discovered context lands, and a gated-off card must not fire the resource
// auto-load just to render nothing.
const { actions, state } = useController((context_) => createOrganizationsController(context_, { autoLoad: enabled.value }));

const name = ref("");
const slug = ref("");
const slugPlaceholder = computed(() => slugify(name.value));

const createBlock = computed(() => organizationCreateBlock(context.value, state.value.items.length));

const create = async (): Promise<void> => {
    if (name.value.trim() === "") {
        return;
    }

    if (await actions.create(name.value.trim(), slug.value.trim() === "" ? slugify(name.value) : slug.value.trim())) {
        name.value = "";
        slug.value = "";
    }
};

// Takes the optional id straight from the row: the template can't narrow,
// so the guard lives here rather than as a cast at the call site.
const onSetActive = (id?: string): void => {
    if (id !== undefined) {
        void actions.setActive(id);
    }
};

// Takes the optional id straight from the row: the template can't narrow,
// so the guard lives here rather than as a cast at the call site.
const onLeave = (id?: string): void => {
    if (id !== undefined) {
        void actions.leave(id);
    }
};

// Takes the optional id straight from the row: the template can't narrow,
// so the guard lives here rather than as a cast at the call site.
const onRemove = (id?: string): void => {
    if (id !== undefined) {
        void actions.remove(id);
    }
};
</script>

<template>
    <AuthCard v-if="enabled" :headingLevel="2" :title="t.organizations">
        <FormBanner :error="state.error" />
        <p v-if="state.loading" class="lunora-auth-card__description" role="status">{{ t.loading }}</p>
        <p v-else-if="state.items.length === 0" class="lunora-auth-card__description">{{ t.noOrganizations }}</p>
        <ul v-else class="lunora-auth-list">
            <li v-for="organization in state.items" :key="organization.id ?? organization.slug ?? organization.name" class="lunora-auth-list__item">
                <span class="lunora-auth-list__label">{{ firstLabel(organization.name, organization.slug) }}</span>
                <span v-if="organization.id !== undefined" class="lunora-auth-list__actions">
                    <button
                        class="lunora-auth-link"
                        type="button"
                        :disabled="state.busy"
                        :aria-label="rowActionLabel(t.switchOrganization, firstLabel(organization.name, organization.slug))"
                        @click="onSetActive(organization.id)"
                    >
                        {{ t.switchOrganization }}
                    </button>
                    <button
                        class="lunora-auth-link"
                        type="button"
                        :disabled="state.busy"
                        :aria-label="rowActionLabel(t.leaveOrganization, firstLabel(organization.name, organization.slug))"
                        @click="onLeave(organization.id)"
                    >
                        {{ t.leaveOrganization }}
                    </button>
                    <button
                        class="lunora-auth-link"
                        type="button"
                        :disabled="state.busy"
                        :aria-label="rowActionLabel(t.remove, firstLabel(organization.name, organization.slug))"
                        @click="onRemove(organization.id)"
                    >
                        {{ t.remove }}
                    </button>
                </span>
            </li>
        </ul>
        <p v-if="createBlock !== undefined" class="lunora-auth-note">{{ createBlock }}</p>
        <form v-else class="lunora-auth-form" novalidate @submit.prevent="create">
            <div class="lunora-auth-field">
                <label class="lunora-auth-field__label" :for="`${uid}-org-name`">{{ t.organizationName }}</label>
                <input :id="`${uid}-org-name`" v-model="name" class="lunora-auth-field__input" />
            </div>
            <div v-if="context.organization.showSlug" class="lunora-auth-field">
                <label class="lunora-auth-field__label" :for="`${uid}-org-slug`">{{ t.organizationSlug }}</label>
                <input :id="`${uid}-org-slug`" v-model="slug" class="lunora-auth-field__input" :placeholder="slugPlaceholder" />
            </div>
            <SubmitButton :pending="state.busy">{{ t.createOrganization }}</SubmitButton>
        </form>
    </AuthCard>
</template>
