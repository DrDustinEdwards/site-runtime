/** The passkey opt-in, and the Permissions-Policy of a site whose check-in desk also scans codes with the camera (./sites). */

import { permissionsAllowingSelf } from "./headers.mjs";

export const passkey = { value: true, reason: "The family sign-in offers a passkey (./sign-in)." };

// Every page, not the desk's path: a client-side navigation keeps the header of the document it started on.
export const deskCamera = {
  value: /* @__PURE__ */ permissionsAllowingSelf("publickey-credentials-get", "camera"),
  reason:
    "The check-in desk scans a ticket's code with the camera (app/components/code-scanner.tsx); passkey sign-in calls navigator.credentials.get.",
};
