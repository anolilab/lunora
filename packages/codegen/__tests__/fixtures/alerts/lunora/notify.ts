import { defineNotify } from "@lunora/notify";

// `defineNotify` requires a push channel even for an app that only sends chat; the alert channels ride `chat`.
export default defineNotify({
    chat: () => ({ slack: { allowedHosts: ["hooks.slack.com"], to: "https://hooks.slack.com/services/T000/B000/XXXX" } }),
    webPush: { vapidPrivateKey: "private", vapidPublicKey: "public", vapidSubject: "mailto:ops@example.com" },
});
