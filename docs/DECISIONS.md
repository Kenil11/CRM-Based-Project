# Product and Architecture Decisions

These decisions resolve non-blocking ambiguity in the Phase 1 brief. A change requires updating this file, `SPEC.md`, and `API.md` together.

| ID | Decision | Reason |
|---|---|---|
| D-001 | Product working name is **Northstar Workspace**; the UI uses no Microsoft product names, logos, or copied trade dress. | A neutral placeholder allows complete UI/metadata while remaining rebrandable through theme constants. |
| D-002 | Phase 1 is single-tenant per deployment; no `tenantId` is exposed. | The brief specifies one company. Repository/service boundaries leave room to add tenancy later. |
| D-003 | JWT session lasts 8 hours in an httpOnly, SameSite=Lax cookie. No refresh token is shipped in Phase 1. | Reduces credential exposure and implementation surface while meeting normal workday continuity. |
| D-004 | Cookie-authenticated mutations require an allow-listed `Origin` and an `X-CSRF-Token` acquired from the API. | SameSite is useful but not the sole CSRF protection, particularly with future CRM embedding. |
| D-005 | Passwords require 12+ characters with four character classes; bcrypt cost is configurable and defaults to 12. | Enterprise-oriented safe default without requiring an external identity provider in Phase 1. |
| D-006 | Admin company-wide authority supersedes resource sharing. Editors see only owned/shared items; Viewers see shared items and remain read/comment-only even if a bad `editor` share exists. | Gives deterministic least-privilege behavior. |
| D-007 | Deletion is soft deletion only in the Phase 1 product UI/API. | Supports Trash/restore and makes the 10-second note undo reliable. Retention/purge policy needs an organization decision and is deferred. |
| D-008 | Lists use opaque cursor pagination, default 25, maximum 100. | Stable under concurrent inserts and consistent across modules. |
| D-009 | Automatic versions are at most every 15 minutes while changed plus after 2 minutes of inactivity; identical hashes are skipped. | Produces meaningful time-based recovery without snapshotting keystrokes or growing storage unnecessarily. |
| D-010 | Version preview HTML is generated and sanitized when snapshotting; the source of truth remains the stored Yjs state. | Fast, read-only history browsing without executing editor content. |
| D-011 | Comment anchors use base64-encoded Yjs relative positions plus a quote fallback. | Anchors survive concurrent edits better than numeric offsets; fallback makes orphaned threads understandable. |
| D-012 | Sticky Notes use a constrained Tiptap JSON schema and REST autosave, with `BroadcastChannel` for immediate same-browser tab sync and periodic TanStack Query reconciliation. | The requirement is open-tab sync, not simultaneous character-level co-editing; Yjs would add avoidable complexity to notes. |
| D-013 | Notes use seven fixed semantic color keys rather than arbitrary colors. | Satisfies 6–8 presets and guarantees light/dark contrast. |
| D-014 | Images are limited to JPEG/PNG/WebP/GIF, 10 MiB each, and are uploaded directly to Cloudinary using a short-lived backend signature constrained to a deployment folder. | Protects the API secret and server memory while covering expected document images. |
| D-015 | DOCX/PDF exports are generated synchronously for Phase 1 with a 30-second server timeout and clear failure response. | Avoids introducing a job queue not requested by the brief. A future large-file threshold can move exports to jobs without changing editor storage. |
| D-016 | Real-time collaboration uses the standard Hocuspocus/Yjs sync and awareness protocols at one authenticated endpoint; application-specific errors use documented WebSocket close codes. | Maximizes library interoperability and keeps a single source of truth. |
| D-017 | HTTP API versions are explicit (`/api/v1`); the collaboration endpoint lives at `/api/v1/collaboration` even though its transport is WebSocket. | One discoverable version boundary for CRM integration. |
| D-018 | “Recent documents” is per-user and updated when a document is opened, not whenever any collaborator edits it. | Matches user intent and prevents noisy recents. |
| D-019 | Sharing is supported for both documents and notes; note commenting is out of scope. | The access section says a document or note can be shared; comments were specified only for documents. |
| D-020 | Tablet support begins at 768 CSS px. Phones may show a polite unsupported-layout message for the editor, though sign-in and navigation should not crash. | The brief explicitly requires responsive behavior down to tablet, not phone authoring. |
| D-021 | Root `npm test` runs client/server unit and integration suites. Playwright is available as `npm run test:e2e` because it needs running services/test infrastructure. | Keeps the required general test command fast and repeatable while preserving full QA coverage. |
| D-022 | Seed accounts use deterministic documented development-only credentials and refuse to run when `NODE_ENV=production`. | Makes acceptance testing reproducible and prevents production credential accidents. |
| D-023 | Global search returns documents and notes only in Phase 1, with server-enforced access filtering. | Users and comments are not described as global-search targets, and excluding them avoids privacy surprises. |
| D-024 | The server owns authorization, sanitization, content-derived plain text, and notification creation; the client may predict UI state but cannot assert these fields. | Prevents client tampering and keeps CRM/API clients consistent. |
| D-025 | Conflict control uses a document metadata revision/ETag and a note integer revision. Yjs handles document body convergence. | Applies the right concurrency model to each kind of state. |
| D-026 | The public introduction leads to sign-in and invitation-based registration. An administrator chooses Editor or Viewer and privately shares a single-use code for a specific work email. | The workspace serves one company. Members set their own password while admins retain control over admission and roles. |
| D-027 | Calendar events are visible only to their owner and invited people, including from company Admins. An attached file never widens access to that file. | A daily plan is personal, unlike shared team files. |
| D-028 | Repeats are placed in the reader's local time. Ticked and removed days are stored as calendar days, so people in distant time zones may see a removed day of a late-night repeat on the neighboring date. | Keeps a 9 am habit at 9 am when clocks change, without a time zone setting. |
| D-029 | Reminders appear inside Northstar while a tab is open. | Email and system notifications need a delivery service or browser permission, and are deferred. |

## Deferred beyond Phase 1

- Multi-company tenancy, SSO/SAML/SCIM, public/anonymous links, mobile-phone editing, offline-first operation, permanent-deletion/retention UI, antivirus/DLP scanning, audit-log UI, email notifications, templates, track changes, mail merge, and native spreadsheet/presentation/notebook apps.
- These are extension points, not hidden acceptance criteria. CRM integration in Phase 1 means authenticated API/route integration and modular deployment; a vendor-specific CRM plugin is not included.

## Blocking questions

None. The brief supplies enough product direction, and the unresolved details have safe, reversible defaults above.
