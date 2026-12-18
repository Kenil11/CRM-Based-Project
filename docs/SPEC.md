# Enterprise Document Workspace — Phase 1 Specification

Status: implementation baseline  
Scope: one-company deployment; Word-like Documents and Sticky Notes  
Normative language: **must** is required for Phase 1; **should** is desirable but not release-blocking.

## 1. Product outcome

Deliver a standalone, brand-neutral document workspace that an established organization can run beside or embed into its CRM. The product has a shared shell and independently routed application modules. Phase 1 includes Documents and Sticky Notes; future spreadsheet, presentation, and notebook modules must be addable without rewriting the shell, authentication, authorization, or design system.

## 2. Personas and permissions

| Capability | Admin | Editor | Viewer |
|---|---:|---:|---:|
| Manage company users and roles | Yes | No | No |
| View any non-deleted resource | Yes | Only owned/shared resources | Only shared resources |
| Create documents and notes | Yes | Yes | No |
| Edit own or shared resources | Yes | Yes, when owner/editor | No |
| Comment/reply/mention | Yes | Yes on accessible documents | Yes on accessible documents |
| Share/change resource members | Yes | Owner only | No |
| Trash/restore resources | Yes | Owner only | No |
| Permanently remove users/resources | Yes | No | No |
| View version history | Yes | Accessible documents | Accessible documents |
| Restore a version | Yes | Owner/editor | No |

An Admin has company-wide access. An Editor owns resources they create. A Viewer has no implicit resource access; a document or note must be shared with them. A resource share grants `editor` or `viewer`; the effective permission is the strongest of company role, ownership, and explicit share, except company Viewer never receives authoring rights from a nominal `editor` share (it is treated as viewer).

## 3. User stories and acceptance criteria

### AUTH — Identity and administration

**AUTH-01 Sign in/out.** As a user, I can authenticate with email and password and end my session.

- A valid active account produces an httpOnly JWT session cookie and returns the safe user profile.
- Invalid credentials return the same generic message for unknown email and wrong password.
- Login is limited to 5 failed attempts per 15 minutes per IP/email pair; further attempts return HTTP 429 with `Retry-After`.
- Disabled users cannot sign in, and an already-issued token for a disabled user is rejected on the next authenticated request.
- Logout clears the cookie. Password hashes and JWTs never appear in API bodies or logs.

**AUTH-02 Session continuity.** As a signed-in user, I remain signed in across refreshes.

- The client resolves the current user before rendering protected routes.
- Unauthenticated requests receive `AUTH_REQUIRED`; the UI returns to sign-in without losing the intended route.
- The cookie is `httpOnly`, `sameSite=lax`, `secure` in production, scoped to `/`, and expires after 8 hours.

**AUTH-03 User administration.** As an Admin, I can create, list, edit, disable, and reset passwords for users.

- Email addresses are normalized to lowercase and unique company-wide.
- Admin can change display name, role, avatar URL, and active state.
- Admin cannot disable or demote the last active Admin.
- New/reset passwords require at least 12 characters, including uppercase, lowercase, number, and symbol.
- Non-Admins receive HTTP 403 for all user-management mutations.

**AUTH-04 Introduction and registration.** Signed-out visitors can explore the public home page and join by invitation.

- The home page offers a Three.js tour of the five workspace tools. A still illustration supports reduced motion and browsers without WebGL. Signed-in users keep their dashboard.
- A guest opening a protected link can switch between sign-in and registration without losing the destination or work email. Passwords are cleared on each switch.
- Admins can issue one-time codes for a specific work email and Editor or Viewer role. Each code expires after 48 hours. Reissuing a code for that email replaces its predecessor.
- Registration requires a name, matching work email, valid code and a password meeting AUTH-03. On success the app opens an authenticated session.

### SHELL — Shared workspace

**SHELL-01 Navigation.** As a user, I can move between Home, Documents, Sticky Notes, and app modules.

- The persistent shell contains an app launcher, collapsible left sidebar, top bar, global search, notifications, theme toggle, and user menu.
- Each app is registered through a module manifest containing id, label, icon, routes, and permissions; shell code does not import app internals beyond the manifest.
- Active route, focus state, landmarks, and page title are exposed accessibly.

**SHELL-02 Home dashboard.** As a user, I can resume work quickly.

- Home shows up to 8 recently opened accessible documents, up to 8 pinned accessible notes, and permitted quick-create actions.
- Viewer quick-create actions are absent, not merely disabled.
- Skeleton, empty, error, and retry states are present.

**SHELL-03 Global search and command palette.** As a user, I can find accessible content and commands.

- Global search matches document titles/content excerpts and note text without leaking inaccessible results.
- `Ctrl/Cmd+K` opens an accessible command palette; Escape closes it and restores focus.
- Results are grouped by app, keyboard navigable, paginated, and debounce input by 250–400 ms.

**SHELL-04 Notifications.** As a user, I can see mentions and sharing events.

- Notifications show unread state and link to the target resource/comment.
- A user can mark one or all notifications read.
- The badge reflects the unread count after mutations without a full refresh.

### DOC — Document library

**DOC-01 Library operations.** As an Admin or Editor, I can create and organize documents.

- Create, rename, duplicate, star/unstar, trash, and restore conform to the permission table.
- Trash is soft deletion; trashed documents disappear from normal lists and remain in Trash until restored.
- Duplicate copies the latest content into a new document owned by the requester, excludes comments/shares/versions, and uses “Copy of {title}”.
- Rename accepts 1–150 trimmed characters. Conflicting titles are allowed.
- Every mutation gives success/error feedback and invalidates only relevant cached queries.

**DOC-02 Browse.** As a user, I can find and sort accessible documents.

- List supports cursor pagination, search, normal/trash filters, starred-only filter, sort by title/created/updated/last-opened, ascending/descending, and grid/list presentation.
- View preference persists locally per user.
- Recent ordering uses the current user’s last-opened timestamp and is not changed by other users opening the file.
- Search is case-insensitive and returns title plus a safe text excerpt.

**DOC-03 Sharing.** As an owner/Admin, I can share a document with specific users.

- A share may be added, changed between editor/viewer, or removed.
- Owners cannot be removed from their own document; duplicates have no inherited shares.
- The UI communicates effective permissions. Server-side checks protect every read and mutation.
- Sharing generates a notification for the target user.

### EDIT — Rich document editor

**EDIT-01 Formatting.** As an author, I can create rich content.

- Home/Insert/Layout/Review ribbon tabs expose: paragraph and H1–H6 headings; bold, italic, underline, strike; text color; highlight; font family; font size; left/center/right/justify; bullet, ordered, and task lists; links; blockquotes; fenced code blocks; horizontal rules; undo and redo.
- Toolbar states reflect the current selection and disabled commands have accessible explanations.
- Keyboard shortcuts use platform conventions and do not override essential browser/assistive-technology commands.
- Viewers can select/copy/comment but cannot modify document content.

**EDIT-02 Tables.** As an author, I can edit tables.

- Insert a table and add/delete rows or columns, toggle a header row, merge/unmerge valid cells, and delete the table.
- Commands are enabled only for valid selections and remain safe with concurrent changes.

**EDIT-03 Images.** As an author, I can add and configure images.

- The client accepts JPEG, PNG, WebP, or GIF up to 10 MiB, requests a server signature, and uploads directly to Cloudinary.
- The resulting secure Cloudinary URL/public id is inserted only after upload succeeds.
- Users can resize within the content width and edit required alt text; decorative images use an explicit empty-alt choice.
- Invalid type/size and upload errors are shown without corrupting editor content.

**EDIT-04 Page and status.** As an author, I can work in a familiar page view.

- Layout supports A4 and Letter, persisted per document, with a visible printable page canvas.
- Footer shows live word count and an autosave state of `Saving`, `Saved`, `Offline`, or `Error`.
- `Ctrl/Cmd+S` flushes pending metadata/content persistence and prevents the browser Save dialog.
- Content changes are locally recoverable during a temporary network interruption and sync after reconnect.

**EDIT-05 Live co-editing.** As a collaborator, I can edit with others in real time.

- Two or more authorized authors see remote changes without refresh and converge to the same Yjs state.
- Remote selections/cursors show stable per-session name/color; presence avatars list currently connected authorized users.
- Viewers may connect read-only and publish awareness, but content updates from them are rejected.
- Unauthorized or trashed-document WebSocket connections are rejected without document data.
- Reconnect performs Yjs state reconciliation without duplicate content or data loss.

**EDIT-06 Autosave.** As an author, I do not lose work.

- Yjs updates are persisted to MongoDB and acknowledged through the collaboration protocol.
- Metadata writes use optimistic concurrency; conflicts refresh/merge instead of silently overwriting newer values.
- After all clients disconnect, reopening reconstructs exactly the latest persisted state.

### VER — Versions

**VER-01 Automatic and named versions.** As an author, I can recover earlier content.

- When content changed, an automatic snapshot is made no more than once every 15 minutes, plus a final snapshot after 2 minutes of inactivity; identical states are not duplicated.
- An author can create a named version (1–100 characters) immediately.
- Snapshot state is stored separately from the live Yjs state and records actor, timestamp, reason, name, and content hash.

**VER-02 Preview and restore.** As an authorized user, I can inspect history; authors can restore it.

- History is newest first and paginated; all accessible users can preview a sanitized, read-only version.
- Restore first snapshots the current live state, then replaces the live state with the selected version as a new Yjs state/update and records the restoring user.
- Connected clients converge to restored content. Restore never deletes older versions.

### COM — Comments

**COM-01 Anchored comments.** As a collaborator, I can discuss selected text.

- A comment requires a non-empty text selection and a 1–5,000 character body.
- The anchor uses Yjs relative positions and retains a quoted fallback; the selected range is visually marked while resolvable.
- Comment threads show author, timestamps, edit state, replies, resolved state, and an orphaned-anchor state when content is deleted.

**COM-02 Thread actions.** As a collaborator, I can reply, mention, resolve, and reopen.

- Any user with document access can create/reply and mention active accessible users via `@` selection.
- Comment/reply author or Admin can edit/delete their message; thread creator, document owner/editor, or Admin can resolve/reopen.
- Mentions create notifications; arbitrary `@text` that does not resolve to a user does not.
- Comment-only actions do not mutate the rich-text document state.

### EXP — Export

**EXP-01 DOCX/PDF export.** As a user with document access, I can export the latest saved content.

- Export supports DOCX and PDF and preserves headings, inline styles, lists, tables, links, quotes, code blocks, rules, and images to the extent supported by the format.
- PDF honors A4/Letter. Exported files include image alt text where the format supports it and exclude comments, presence, and unresolved UI markers.
- The download uses a sanitized title, correct MIME type, and content-disposition.
- A failed export returns a structured error and does not download a partial file.

### NOTE — Sticky Notes

**NOTE-01 Create/edit/autosave.** As an Admin or Editor, I can create and edit notes.

- A note contains light rich text: paragraphs, bold, italic, underline, strike, links, bullet/check lists, and images.
- Edits autosave after 500–1,000 ms idle and show saving/error state.
- A monotonically increasing revision prevents silent lost updates. A stale update returns conflict data; the client reloads and offers to preserve its local text.
- Changes propagate across same-user open tabs using `BroadcastChannel` plus query invalidation/poll reconciliation.

**NOTE-02 Board organization.** As a user, I can organize notes visually.

- Notes have 7 color presets, can be pinned/unpinned, and can be reordered by pointer or keyboard.
- Pinned notes sort ahead of unpinned notes; ordering within each group persists server-side.
- Reorder uses layout animation and completes in 150–300 ms unless reduced motion is requested.
- Search matches plain note text; color filter supports one or more presets and combines with search.

**NOTE-03 Images.** As an author, I can attach images to notes.

- Upload constraints and signed-Cloudinary flow match document images.
- Image records retain secure URL, public id, width/height, and alt text.

**NOTE-04 Delete and undo.** As an owner/Admin, I can delete a note and undo.

- Delete soft-deletes and shows an Undo toast for 10 seconds.
- Undo restores the note at its prior pin/order position.
- A failed undo clearly reports the note remains deleted.

**NOTE-05 Sharing.** Note ownership/sharing follows DOC-03 and the permission table; viewers can view but cannot comment on notes in Phase 1.

### UX — Quality attributes

**UX-01 Themes and design system.** Light/dark/system modes use semantic tokens for color, spacing, typography, radius, elevation, and motion. Choice persists per user/device; no branded Microsoft assets, names, or iconography are used.

**UX-02 Motion.** Page transitions, staggered list entry, button feedback, and note layout changes last 150–300 ms. `prefers-reduced-motion: reduce` removes nonessential animation and never hides state changes.

**UX-03 Responsive behavior.** All core flows work from 768 px viewport width upward; sidebars/ribbons collapse without horizontal page scrolling. The editor canvas may scroll within its own controlled viewport.

**UX-04 Accessibility.** Interactive UI targets WCAG 2.2 AA: semantic landmarks/headings, visible focus rings, meaningful names/descriptions, keyboard access, logical focus order, non-color-only status, 4.5:1 normal-text contrast (3:1 large text/UI), announced toasts/errors, and focus restoration after dialogs.

**UX-05 Resilience.** Lists and editors show loading skeletons; all empty states explain the next permitted action; recoverable failures have retry controls; mutations produce toasts. An application error boundary prevents a single module crash from taking down the shell.

## 4. Data model

All MongoDB documents use `_id`, `createdAt`, and `updatedAt`. APIs expose `_id` as `id`. Dates are ISO-8601 UTC strings. Soft deletion uses `deletedAt` and `deletedBy`.

### User

- `email` (unique normalized string), `passwordHash`, `displayName`, `role` (`admin|editor|viewer`), `avatarUrl?`, `isActive`, `tokenVersion`, `lastLoginAt?`.
- Indexes: unique `email`; `{isActive, role}`.

### Document

- `title`, `ownerId`, `pageSize` (`a4|letter`), `starredBy: userId[]`, `shares: [{userId, permission: editor|viewer}]`, `deletedAt?`, `deletedBy?`, `contentText` (search excerpt/index source), `contentRevision`, `lastSnapshotAt?`.
- Per-user recent state is held in `DocumentActivity {documentId,userId,lastOpenedAt}`.
- Indexes: owner/deleted/updated; share user/deleted; text index on title/contentText; activity user/lastOpened.

### YDocumentState

- `documentId` (unique), `state` (BSON Binary encoded Yjs state/update), `stateVector` (Binary), `contentHash`, `byteLength`, `persistedAt`.
- Kept separate from document metadata to avoid large-document rewrites.

### DocumentVersion

- `documentId`, `sequence`, `kind` (`automatic|named|pre_restore`), `name?`, `createdBy?`, `yState` (Binary), `previewHtml` (sanitized), `contentHash`, `wordCount`, `restoredFromVersionId?`.
- Indexes: unique document/sequence; document/createdAt descending.

### CommentThread and CommentMessage

- Thread: `documentId`, `anchor: {startRelativePosition,endRelativePosition,quote}`, `createdBy`, `resolvedAt?`, `resolvedBy?`.
- Message: `threadId`, `authorId`, `body`, `mentionUserIds[]`, `editedAt?`, `deletedAt?`.
- Indexes: document/resolved/created; thread/created.

### Note

- `ownerId`, `content` (sanitized Tiptap JSON subset), `plainText`, `color` (`yellow|blue|green|pink|purple|orange|gray`), `isPinned`, `rank` (fractional ordering string), `revision`, `shares`, `images[]`, `deletedAt?`, `deletedBy?`.
- Indexes: owner/deleted/pin/rank; share user/deleted; text index on plainText.

### Notification

- `userId`, `type` (`mention|share`), `actorId`, `resourceType`, `resourceId`, `commentThreadId?`, `readAt?`, `payload` (small display-safe object).
- Index: user/read/created descending.

## 5. Architecture and module boundaries

- Root npm workspace owns orchestration only. `/client` and `/server` each own a validated `.env`, dependencies, build, lint, and test config. `/docs` owns contracts and decision/bug records.
- Client app modules live under `client/src/apps/<module>` and export only a manifest/routes boundary. Shared shell, auth, API client, permissions, design system, and test utilities live under `client/src/core` or `client/src/components`.
- Server layers are route → input validation/authz → service → repository/model. Routes never call Mongoose directly. Shared errors, config, logger, security middleware, and tests live under server core modules.
- TanStack Query owns server state. Local UI state stays local; editor content/presence is owned by Yjs/Hocuspocus.
- Cloudinary originals are never proxied through the API. Only the backend signs constrained uploads; the frontend uploads directly over TLS.

## 6. Backend, security, and operations

- All HTTP endpoints are below `/api/v1` except `/health`. Every body, path, and query input is validated with Zod and unknown object keys are rejected on mutations.
- API errors use `{ "error": { "code": string, "message": string, "details"?: object, "requestId"?: string } }`; stack traces are never returned in production.
- List endpoints use cursor pagination and never return more than 100 records (default 25).
- Authorization is object-level and evaluated on every request plus every Hocuspocus connection/update. A hidden UI is not an access control.
- CORS accepts an environment allow-list and credentials; production startup fails for wildcard origins. `Origin`/CSRF checks protect cookie-authenticated mutations.
- Secure headers, JSON/body limits, Mongo query sanitization, output sanitization, upload MIME/size constraints, and rate limiting are enabled. Rich HTML/JSON is sanitized with explicit allow-lists.
- Structured JSON logs include time, level, request id, method, route, status, duration, and user id when known; they redact cookies, authorization, passwords, tokens, and secret values.
- `GET /health` reports process health without secrets. On SIGTERM/SIGINT, the server stops accepting work, drains HTTP/WebSocket connections, flushes pending Yjs state/logs, closes MongoDB, and exits within 10 seconds.
- MongoDB and Cloudinary configuration is validated at process startup. Missing required production values fail with actionable, secret-free messages.

## 7. Performance and compatibility budgets

- Target current and previous major versions of Chrome, Edge, Firefox, and Safari.
- At 25 Mbps/50 ms RTT, authenticated shell should show useful dashboard content within 2.5 seconds on a typical business laptop after a cold load.
- Debounced autosave and typing must not visibly block the main thread; a 50-page ordinary-text document should remain editable.
- Common list API p95 target is under 500 ms and mutation p95 under 750 ms in a local-region deployment excluding direct Cloudinary upload/export generation.
- Initial client JavaScript is route-split; application modules and editor dependencies are lazy-loaded.

## 8. Testing and traceability

- Every REST route has unit tests for validation/service authorization and integration tests for success, validation failure, unauthenticated, forbidden, and meaningful conflict/not-found cases.
- Playwright covers sign-in, role gates, user admin, shell/search/theme, document CRUD/trash/restore/duplicate/share, editor formatting/tables/images, two-browser-context co-editing and presence, viewer update rejection, versions and restore, comments/mentions, exports, note autosave/reorder/filter/delete-undo, and responsive keyboard/a11y smoke checks.
- API tests use isolated test data. Cloudinary is mocked for signing and direct upload. Export contents are structurally inspected, not only checked for HTTP 200.
- QA records failures in `/docs/BUGS.md` with ID, title, acceptance-criterion link, steps, expected/actual, severity, classification, owner, status, and verification evidence.

## 9. Definition of Done

Phase 1 is complete only when:

1. From a fresh clone, `npm install`, filling both env files, `npm run seed`, and `npm run dev` starts the working client, REST API, and collaboration server.
2. Root `npm run start:bg` starts client/server in the background with logs under `/logs`; `npm run stop` stops only those recorded processes; `npm test` runs all non-E2E automated tests, and a documented command runs Playwright.
3. Seed creates exactly one sample Admin, Editor, Viewer plus representative documents, shares, comments, versions, notes, and notifications, and prints non-production credentials without logging password hashes.
4. Every must-level acceptance criterion above passes automated or recorded manual verification.
5. All tests pass and `/docs/BUGS.md` has no open critical or major bugs.
6. Both `.env.example` files are committed, real `.env` files are ignored, Cloudinary keys and `MONGODB_URI` are left empty for the operator, and repository scanning finds no secrets.
7. `README.md` explains prerequisites, setup, env variables, scripts, architecture/module extension, security model, MongoDB/Cloudinary setup, seed credentials, testing, and production considerations.
8. Production builds succeed with TypeScript type-checking and no high-severity dependency audit finding in direct production dependencies (or a documented mitigation accepted in Decisions).
9. The final report lists built scope, test evidence, decisions, known minor issues, and suggested next modules.
