/** The control plane's one timing-safe string comparison, for webhook signatures, shared secrets and tokens. Never fork it. */
export { constantTimeEqual } from "../../../../shared/constant-time-equal";
