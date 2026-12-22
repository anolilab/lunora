<!--
  Test harness: any prop-less card inside the provider, which must be an ancestor
  for the context to resolve.
-->
<script lang="ts">
    import type { Component } from "svelte";

    import type { AuthUIConfig } from "../../src/core";
    import AuthUIProvider from "../../src/svelte/AuthUIProvider.svelte";

    let {
        authClient,
        card: Card,
        nav,
        organization,
    }: {
        authClient: AuthUIConfig["authClient"];
        card: Component;
        nav: AuthUIConfig["nav"];
        organization?: AuthUIConfig["organization"];
    } = $props();
</script>

<AuthUIProvider {authClient} {nav} {organization}>
    <Card />
</AuthUIProvider>
