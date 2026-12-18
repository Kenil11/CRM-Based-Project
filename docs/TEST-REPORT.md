# Northstar introduction and account pages

Verification on 18 December 2026 covered the public home page, Three.js tour, sign-in, and invitation-based registration.

| Check | Result |
| --- | --- |
| Workspace type check and production build | Both passed for the client and server. |
| Client tests | 49 passed. The new tests cover the tour, fallback, model bounds, pause and cleanup, account switching, password validation, and protected destinations. |
| Server tests | 70 passed. The new tests exercise the HTTP routes, admin restrictions, invite matching and expiry filter, role assignment, password hashing, and session cookie. Database calls use test doubles. |
| Browser checks | Playwright discovered four cases across two projects in `client/e2e/welcome.spec.ts`. Live execution and visual verification remain unconfirmed. |
| Advisory lookup | The npm registry was unreachable. The installed Three.js archive matched the lockfile integrity digest. |

## Environment limits

The sandbox returned `EPERM` for a local HTTP listener and the MongoDB connection. Chromium could not start its Mach port server, and the in-app browser declined local file previews. The model was rendered separately to inspect the static fallback. Live browser animation, GPU rendering and database persistence still need end-to-end verification.

The npm audit request failed with `getaddrinfo ENOTFOUND registry.npmjs.org`.
