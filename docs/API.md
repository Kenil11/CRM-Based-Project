# Northstar Workspace API and Collaboration Contract

Version: 1.0 baseline  
HTTP base: `/api/v1`  
WebSocket endpoint: `/api/v1/collaboration`

This contract is normative for the Phase 1 client and server. Breaking changes require Requirements ownership and coordinated document updates.

## 1. Conventions

### Transport and representation

- JSON request/response uses `application/json; charset=utf-8`; binary export responses are documented separately.
- JSON fields are camelCase. Identifiers are 24-character Mongo ObjectId strings. Timestamps are ISO-8601 UTC strings.
- Mutations reject unknown JSON keys. Omitted optional fields mean “unchanged”; explicit `null` clears a nullable value.
- Successful create returns 201, ordinary read/update/action returns 200, delete/logout with no body returns 204.
- The API may include `ETag` on resource responses. Document metadata mutations accept `If-Match`; notes require the `revision` field.

### Authentication and CSRF

- The session cookie name is `northstar_session`. It is httpOnly, SameSite=Lax, path `/`, Secure in production, and contains a signed JWT with `sub`, `role`, `tokenVersion`, `iat`, `exp`.
- Browsers send credentials on every call. Authenticated state-changing HTTP methods (`POST`, `PATCH`, `PUT`, `DELETE`) require `X-CSRF-Token` equal to the token returned by `GET /auth/csrf`, plus an allow-listed `Origin`.
- Login accepts a CSRF token but does not require an existing session. WebSocket upgrade uses the cookie and allow-listed `Origin`.

### Error envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "One or more fields are invalid.",
    "details": { "fieldErrors": { "title": ["Title is required."] } },
    "requestId": "01H..."
  }
}
```

Stable codes: `VALIDATION_ERROR` (400), `AUTH_REQUIRED` (401), `INVALID_CREDENTIALS` (401), `ACCOUNT_DISABLED` (403), `CSRF_INVALID` (403), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `LAST_ADMIN` (409), `RATE_LIMITED` (429), `PAYLOAD_TOO_LARGE` (413), `UNSUPPORTED_MEDIA_TYPE` (415), `EXPORT_FAILED` (500), `INTERNAL_ERROR` (500), `SERVICE_UNAVAILABLE` (503). Error messages are safe for display. A 429 includes `Retry-After` seconds.

### Cursor pagination

Request query: `limit` integer 1–100 (default 25), `cursor` opaque string. Response:

```json
{
  "items": [],
  "pageInfo": { "nextCursor": "opaque-or-null", "hasNextPage": false }
}
```

Cursors are filter/sort-specific. Invalid or mismatched cursors return `VALIDATION_ERROR`.

### Common shapes

```ts
type Role = 'admin' | 'editor' | 'viewer'
type SharePermission = 'editor' | 'viewer'
type PageSize = 'a4' | 'letter'
type ISODate = string

type UserSummary = {
  id: string; email: string; displayName: string; role: Role;
  avatarUrl: string | null; isActive: boolean;
}

type Share = {
  user: UserSummary; permission: SharePermission; createdAt: ISODate;
}

type EffectivePermission = 'owner' | 'editor' | 'viewer' | 'admin'
```

## 2. Health

### `GET /health`

No authentication. Returns 200 when process and MongoDB are ready:

```json
{ "status": "ok", "version": "1.0.0", "uptimeSeconds": 42, "checks": { "database": "ok" } }
```

Returns 503 with `status: "degraded"` when not ready. Never exposes configuration or secrets.

## 3. Authentication

### `GET /auth/csrf`

Public. Returns 200 `{ "csrfToken": "opaque" }` and any non-httpOnly CSRF seed cookie needed by the implementation. No caching.

### `POST /auth/login`

Body `{ "email": string(email,max 254), "password": string(1..200) }`. Returns 200 and sets session cookie:

```json
{ "user": { "id": "...", "email": "admin@example.test", "displayName": "Admin", "role": "admin", "avatarUrl": null, "isActive": true } }
```

Generic `INVALID_CREDENTIALS` for unknown email/wrong password. Rate limited as SPEC AUTH-01.

### `POST /auth/register`

Public. Supply `{ "email": "person@example.com", "displayName": "Person", "password": "StrongPassword!1", "inviteCode": "…" }`. The password follows AUTH-03. The server claims a matching, unexpired code once and assigns the role from the invitation. Success returns 201 with the same safe user and session cookie as login. Invalid, expired, previously used or mismatched codes return 403. Client-supplied roles and other unexpected fields return 400.

### `POST /auth/logout`

Authenticated. Clears session cookie; 204. Idempotent for an expired/missing cookie when valid CSRF is supplied.

### `GET /auth/me`

Authenticated. Returns 200 `{ "user": UserSummary }`; otherwise `AUTH_REQUIRED`.

## 4. User administration and mention directory

### `GET /users`

Admin only. Query: pagination, `search?` (email/display name, max 100), `role?`, `status=active|disabled|all` (default all), `sort=displayName|email|createdAt`, `order=asc|desc`. Returns paginated `UserSummary & {createdAt,lastLoginAt}`.

### `POST /users/invitations`

Admin only. Supply `{ "email": "person@example.com", "role": "viewer" }` with either `editor` or `viewer`. Returns 201 and `{ "inviteCode": "…", "expiresAt": "…" }` with no caching. A code lasts 48 hours and replaces any previous code for the same normalized email. Only its digest is stored. An existing account returns 409.

### `POST /users`

Admin only. Body:

```json
{ "email": "person@example.com", "displayName": "Person", "role": "editor", "password": "StrongPassword!1", "avatarUrl": null }
```

`displayName` 1–100 trimmed; password policy per SPEC. Returns 201 `{ "user": UserSummary }`. Duplicate email: `CONFLICT`.

### `GET /users/:userId`

Admin only. Returns safe profile or 404.

### `PATCH /users/:userId`

Admin only. Body contains at least one of `displayName`, `role`, `avatarUrl` (HTTPS URL or null), `isActive`. Returns `{ "user": UserSummary }`. Last-active-Admin rule returns `LAST_ADMIN`.

### `POST /users/:userId/reset-password`

Admin only. Body `{ "password": string }`. Increments `tokenVersion`, invalidating existing sessions. Returns 204.

### `GET /directory/users`

Authenticated. Query: `search` (required 1–100), `limit` (1–20, default 10), `resourceType?=document|note`, `resourceId?`. Returns `{ "items": UserSummary[] }`, limited to active users eligible for mentions/sharing. If resource parameters are provided, mention results are limited to users who can access it. Does not return password or login metadata.

## 5. Dashboard, search, notifications

### `GET /dashboard`

Authenticated. Returns:

```json
{
  "recentDocuments": [DocumentSummary],
  "pinnedNotes": [NoteSummary],
  "permissions": { "canCreate": true }
}
```

Each array has at most 8 accessible, non-deleted resources.

### `GET /search`

Authenticated. Query: `q` required 1–200, `types?=document,note` (also `spreadsheet`, `whiteboard`, `event`), pagination. Returns paginated discriminated results:

```ts
type SearchResult =
  | { type:'document'; id:string; title:string; excerpt:string; updatedAt:ISODate }
  | { type:'note'; id:string; excerpt:string; color:NoteColor; updatedAt:ISODate }
  | { type:'spreadsheet'|'whiteboard'; id:string; title:string; excerpt:string; updatedAt:ISODate }
  | { type:'event'; id:string; title:string; excerpt:string; startsAt:ISODate; allDay:boolean; updatedAt:ISODate }
```

Excerpts are escaped plain text, max 240 characters, and contain no inaccessible data.

### `GET /notifications`

Authenticated. Query: pagination, `unreadOnly?=true|false`. Returns paginated:

```ts
type Notification = {
  id:string; type:'mention'|'share'; actor:UserSummary;
  resource:{type:'document'|'note'|'spreadsheet'|'whiteboard'|'event';id:string;title:string|null};
  commentThreadId:string|null; readAt:ISODate|null; createdAt:ISODate;
}
```

Also returns top-level `unreadCount`.

### `PATCH /notifications/:id`

Owner only. Body `{ "read": boolean }`. Returns `{ "notification": Notification, "unreadCount": number }`.

### `POST /notifications/read-all`

Authenticated. Empty body. Returns `{ "unreadCount": 0 }`.

## 6. Documents

### Document representations

```ts
type DocumentSummary = {
  id:string; title:string; pageSize:PageSize; owner:UserSummary;
  effectivePermission:EffectivePermission; isStarred:boolean;
  isDeleted:boolean; createdAt:ISODate; updatedAt:ISODate; lastOpenedAt:ISODate|null;
  excerpt:string; activeCollaboratorCount:number;
}
type DocumentDetail = DocumentSummary & {
  shares:Share[]; contentRevision:number; deletedAt:ISODate|null;
}
```

Shares are included only for owner/Admin; other users receive an empty array. `activeCollaboratorCount` may be eventually consistent.

### `GET /documents`

Authenticated. Query:

- pagination; `search?` max 200; `view=active|trash` default active; `starred?=true|false`;
- `sort=title|createdAt|updatedAt|lastOpenedAt` default updatedAt; `order=asc|desc` default desc.

Returns paginated `DocumentSummary`. Authorization/filtering occurs before pagination.

### `POST /documents`

Admin/Editor. Body `{ "title": string(1..150), "pageSize"?: "a4"|"letter" }`. Default title `Untitled document` is allowed only when `title` is omitted; default pageSize `a4`. Creates empty Yjs state. Returns 201 `{ "document": DocumentDetail }` and ETag.

### `GET /documents/:documentId`

Accessible users. Records/updates caller activity. Returns `{ "document": DocumentDetail }` and ETag. Trashed resources are accessible only to owner/Admin and only for metadata/history until restored.

### `PATCH /documents/:documentId`

Owner/editor/Admin. Body contains at least one of `title` 1–150 or `pageSize`. Requires `If-Match` ETag when supplied by a previous response. Returns updated `{ "document": DocumentDetail }` and ETag. Stale revision: 409 `CONFLICT` with `details.current`.

### `POST /documents/:documentId/duplicate`

Accessible Admin/Editor (Viewer role forbidden). Empty body. Copies latest persisted body per SPEC DOC-01. Returns 201 `{ "document": DocumentDetail }`.

### `POST /documents/:documentId/star`

Accessible user. Body `{ "starred": boolean }`. Star is caller-specific. Returns `{ "isStarred": boolean }`.

### `DELETE /documents/:documentId`

Owner/Admin. Soft deletes; returns 204. Connected collaboration sessions receive permission-revoked close event. Already deleted is 204 for authorized actor.

### `POST /documents/:documentId/restore`

Owner/Admin. Empty body. Returns `{ "document": DocumentDetail }`. Non-deleted returns 409.

### Shares: `GET/POST/PATCH/DELETE /documents/:documentId/shares`

- `GET /shares`: owner/Admin; returns `{ "items": Share[] }`.
- `POST /shares`: owner/Admin; body `{ "userId": string, "permission": "editor"|"viewer" }`; returns 201 `{ "share": Share }`. Existing share returns 409.
- `PATCH /shares/:userId`: owner/Admin; body `{ "permission": ... }`; returns `{ "share": Share }`.
- `DELETE /shares/:userId`: owner/Admin; returns 204. Removing owner is forbidden.

User must be active and cannot share with self. Changes immediately affect HTTP and WebSocket authorization and create/update a share notification where applicable.

## 7. Upload signing

### `POST /uploads/sign`

Authenticated Admin/Editor; request is also checked against target resource edit permission. Body:

```json
{
  "resourceType": "document",
  "resourceId": "...",
  "fileName": "diagram.png",
  "mimeType": "image/png",
  "size": 34022
}
```

Allowed MIME: `image/jpeg`, `image/png`, `image/webp`, `image/gif`; size 1–10,485,760 bytes. Returns 200:

```json
{
  "upload": {
    "cloudName": "configured-name", "apiKey": "public-key", "timestamp": 1700000000,
    "signature": "signed-value", "folder": "northstar/dev/documents/...",
    "publicId": "server-generated", "resourceType": "image",
    "allowedFormats": ["jpg","jpeg","png","webp","gif"], "maxBytes": 10485760
  }
}
```

Signature expires after 5 minutes and binds folder/public id/type/size constraint. API secret is never returned. Client stores Cloudinary `secure_url`, `public_id`, dimensions, bytes, and format in the editor/note JSON after successful direct upload. Client-reported upload result is validated before persistence.

## 8. Versions and export

```ts
type VersionSummary = {
  id:string; sequence:number; kind:'automatic'|'named'|'pre_restore';
  name:string|null; createdBy:UserSummary|null; createdAt:ISODate;
  wordCount:number; contentHash:string; restoredFromVersionId:string|null;
}
```

### `GET /documents/:documentId/versions`

Accessible users. Query pagination. Returns paginated `VersionSummary`, newest first.

### `POST /documents/:documentId/versions`

Owner/editor/Admin. Body `{ "name": string(1..100) }`. Flushes latest persisted collaboration state and snapshots it. Returns 201 `{ "version": VersionSummary }`. Same hash as immediately prior version is allowed for a named version.

### `GET /documents/:documentId/versions/:versionId`

Accessible users. Returns `{ "version": VersionSummary, "previewHtml": string }`. HTML is sanitized and must be rendered in a sandboxed/read-only surface.

### `POST /documents/:documentId/versions/:versionId/restore`

Owner/editor/Admin. Empty body. Takes a `pre_restore` snapshot, replaces live Yjs state, increments content revision, and signals active sessions. Returns `{ "document": DocumentDetail, "restoredVersion": VersionSummary }`.

### `GET /documents/:documentId/export`

Accessible users. Query `format=docx|pdf` required. Returns binary on success:

- DOCX: `application/vnd.openxmlformats-officedocument.wordprocessingml.document`
- PDF: `application/pdf`
- `Content-Disposition: attachment; filename*=UTF-8''<sanitized-title>.<ext>`

Uses latest persisted state, times out after 30 seconds, caps generated output at 50 MiB, and returns JSON `EXPORT_FAILED` before binary headers when generation fails.

## 9. Comments

```ts
type CommentMessage = {
  id:string; author:UserSummary; body:string; mentionUserIds:string[];
  editedAt:ISODate|null; deletedAt:ISODate|null; createdAt:ISODate;
  canEdit:boolean; canDelete:boolean;
}
type CommentThread = {
  id:string; documentId:string;
  anchor:{startRelativePosition:string;endRelativePosition:string;quote:string};
  createdBy:UserSummary; messages:CommentMessage[];
  resolvedAt:ISODate|null; resolvedBy:UserSummary|null;
  canResolve:boolean; createdAt:ISODate; updatedAt:ISODate;
}
```

Relative positions are base64 encoded Yjs relative-position bytes; each max 4 KiB. Quote is 1–500 plain-text characters.

### `GET /documents/:documentId/comments`

Accessible users. Query pagination, `status=open|resolved|all` default open. Returns paginated threads ordered by document position when resolvable, otherwise creation time. Messages are chronological.

### `POST /documents/:documentId/comments`

Accessible users, including Viewers. Body:

```json
{
  "anchor": { "startRelativePosition": "base64", "endRelativePosition": "base64", "quote": "selected text" },
  "body": "Please review @Person",
  "mentionUserIds": ["..."]
}
```

Body 1–5,000; mention ids must match active accessible users. Returns 201 `{ "thread": CommentThread }`.

### `POST /documents/:documentId/comments/:threadId/replies`

Accessible users. Body `{ "body": string(1..5000), "mentionUserIds": string[] }`. Returns 201 `{ "message": CommentMessage }`.

### `PATCH /documents/:documentId/comments/:threadId/messages/:messageId`

Message author/Admin. Body `{ "body": string(1..5000), "mentionUserIds": string[] }`. Returns `{ "message": CommentMessage }` and sets editedAt.

### `DELETE /documents/:documentId/comments/:threadId/messages/:messageId`

Message author/Admin. Soft deletes body from ordinary clients while retaining audit metadata. If first/only message is deleted, the thread remains as a deleted-message shell until no replies; then it may be hidden. Returns 204.

### `POST /documents/:documentId/comments/:threadId/resolve`

Thread creator, document owner/editor, or Admin. Body `{ "resolved": boolean }`. Returns `{ "thread": CommentThread }`.

## 10. Sticky Notes

```ts
type NoteColor = 'yellow'|'blue'|'green'|'pink'|'purple'|'orange'|'gray'
type NoteImage = { secureUrl:string; publicId:string; width:number; height:number; alt:string }
type NoteSummary = {
  id:string; owner:UserSummary; plainText:string; color:NoteColor; isPinned:boolean;
  rank:string; revision:number; effectivePermission:EffectivePermission;
  imageCount:number; isDeleted:boolean; createdAt:ISODate; updatedAt:ISODate;
}
type NoteDetail = NoteSummary & {
  content:Record<string,unknown>; images:NoteImage[]; shares:Share[]; deletedAt:ISODate|null;
}
```

`content` must be a valid Tiptap JSON document containing only paragraph/text, bold/italic/underline/strike, link (HTTPS/mailto), bulletList/listItem, taskList/taskItem, hardBreak, and image nodes. Server sanitizes content and derives `plainText` and `images`; client cannot set derived fields.

### `GET /notes`

Authenticated. Query pagination, `search?` max 200, `colors?=yellow,blue`, `pinned?=true|false`, `view=active|trash` default active, `sort=board|updatedAt|createdAt` default board, `order=asc|desc`. Returns paginated NoteSummary. Board order is pinned descending then fractional rank ascending.

### `POST /notes`

Admin/Editor. Body `{ "content"?: TiptapJSON, "color"?: NoteColor, "isPinned"?: boolean }`. Defaults empty doc/yellow/false and appends to group. Returns 201 `{ "note": NoteDetail }`.

### `GET /notes/:noteId`

Accessible user; trashed only owner/Admin. Returns `{ "note": NoteDetail }`.

### `PATCH /notes/:noteId`

Owner/shared editor/Admin. Body requires `revision` and at least one of `content`, `color`, `isPinned`. Returns `{ "note": NoteDetail }`. Stale revision returns 409:

```json
{ "error": { "code":"CONFLICT", "message":"The note changed elsewhere.", "details": { "current": NoteDetail } } }
```

Successful mutation increments revision exactly once.

### `POST /notes/reorder`

Admin/Editor; each moved note must be editable. Body:

```json
{ "noteId": "...", "revision": 4, "isPinned": true, "beforeId": "...or-null", "afterId": "...or-null" }
```

At least one neighbor must be supplied unless the target group is empty; neighbors must be in the target pin group and accessible. Server generates a rank between neighbors and may rebalance atomically. Returns `{ "note": NoteDetail, "rebalanced": boolean }`.

### `DELETE /notes/:noteId`

Owner/Admin. Soft deletes and returns 204.

### `POST /notes/:noteId/restore`

Owner/Admin. Body `{ "revision"?: number }`. Restores prior pin/rank if possible and returns `{ "note": NoteDetail }`. Used by 10-second Undo but remains available later through Trash.

### Note shares

`GET/POST/PATCH/DELETE /notes/:noteId/shares[/:userId]` have the same body/status/authorization rules as document shares. An effective Viewer cannot mutate notes. No note-comment endpoints exist in Phase 1.

## 10a. Calendar

```ts
type CalendarEvent = {
  id:string; title:string; notes:string; startsAt:ISODate; endsAt:ISODate; allDay:boolean;
  color:NoteColor; repeat:'none'|'daily'|'weekdays'|'weekly'|'monthly'; repeatUntil:string|null;
  reminderMinutes:number|null; owner:UserSummary; attendees:UserSummary[];
  link:{type:'document'|'whiteboard'|'spreadsheet'|'note';id:string;title:string}|null;
  doneDays:string[]; skippedDays:string[]; canEdit:boolean;
}
```

Days are `YYYY-MM-DD`. All-day events use midnight UTC of their first and last day. Repeating events are returned once, and the client places them on each day in local time. `link` is `null` when the reader cannot open the attached file.

Only the owner and invited people can see an event; company Admins have no extra access. Only the owner can change it. Company Viewers cannot create or change events.

| Request | Result |
| --- | --- |
| `GET /calendar/events?from&to` | `{ "items": [CalendarEvent] }` for up to 62 days |
| `POST /calendar/events` | Creates an event and notifies `attendeeIds`. Requires `title`, `startsAt`, `endsAt`. Returns 201 `{ event }` |
| `GET /calendar/events/:eventId` | `{ event }` |
| `PATCH /calendar/events/:eventId` | Changes any editable field and notifies newly invited people |
| `PATCH /calendar/events/:eventId/days/:day` | Body `{ "done"?: boolean, "skipped"?: boolean }`. Ticks off or leaves out one day |
| `DELETE /calendar/events/:eventId` | Soft delete, 204 |
| `POST /calendar/events/:eventId/restore` | Restores a deleted event |
| `POST /calendar/events/:eventId/leave` | Removes the invited caller from the event, 204 |

An event lasts up to 31 days, or up to one day when it repeats.

## 11. Collaboration WebSocket contract

### Connection

URL: `wss://<host>/api/v1/collaboration?documentId=<ObjectId>` (use `ws` in local development). Browser supplies session cookie automatically. Required upgrade headers include an allow-listed `Origin`. Query keys other than `documentId` are rejected.

Before upgrade/attach, the server verifies:

1. valid active user session and tokenVersion;
2. existing non-deleted document;
3. object-level read permission;
4. derived collaboration role: `write` for Admin/owner/effective editor, otherwise `read`.

Failure closes without document payload. Standard Hocuspocus/Yjs binary sync and awareness messages are used. Document name on the server is a namespaced id such as `document:<documentId>` and is never trusted directly from the client.

### Awareness

Client awareness state:

```ts
{
  user: { id:string; name:string; color:string; avatarUrl:string|null },
  cursor: { anchor:number; head:number } | null
}
```

Server overwrites identity fields from the authenticated session and caps awareness payload at 8 KiB. Color is a stable session palette value. Awareness is ephemeral and not persisted.

### Authorization during a session

- `read` clients may send awareness and sync requests but any content update is ignored/rejected and logged as an authorization event.
- Permission, active-state, and deletion changes are re-evaluated on relevant server events and at least every 60 seconds. Revoked clients are closed.
- Incoming message max is 1 MiB. Larger legitimate updates must be chunked by protocol/provider; abuse closes the connection.

### Persistence and restore

- Yjs state is loaded from `YDocumentState`, missing state initializes an empty Tiptap-compatible document, and updates are durably merged/debounced to MongoDB within 2 seconds.
- Acknowledging protocol updates does not imply snapshot creation. Snapshot scheduler follows SPEC VER-01.
- On graceful shutdown, dirty documents flush before Mongo closes.
- Restore replaces persisted state under a per-document lock and broadcasts a server-driven document reload/sync. Clients must discard stale local undo history and resynchronize.

### Close codes

| Code | Meaning | Client behavior |
|---:|---|---|
| 4400 | Invalid request/document id | Do not retry until route changes |
| 4401 | Authentication required/expired | Refresh session state, then sign in |
| 4403 | Forbidden or permission revoked | Stop retrying; show read/access error |
| 4404 | Document not found/deleted | Stop retrying; navigate to library/trash as allowed |
| 4409 | State replaced by version restore | Clear provider undo state and reconnect immediately |
| 4429 | Connection/message rate limit | Retry with exponential backoff |
| 4500 | Temporary server/persistence failure | Retry with jittered exponential backoff |

Normal transient network closures retry at 1s, 2s, 4s, then cap at 30s with jitter. UI moves through Saving → Offline/Error and Saved only after provider synchronization and no dirty metadata.

## 12. Client synchronization rules

- TanStack Query keys include resource id plus all list filters/sort/cursor. Mutations update the exact resource and invalidate affected aggregates (dashboard/search/list) without clearing unrelated caches.
- Document body never travels through ordinary REST. REST owns metadata, versions, comments, shares, and export; Yjs owns editor content.
- A `BroadcastChannel('northstar-workspace')` message `{type:'note-updated'|'note-deleted'|'note-restored', noteId, revision, sourceTabId}` prompts other tabs to invalidate/refetch. Each tab ignores its own `sourceTabId`. A 30-second background refetch provides reconciliation.
- Client permission checks improve UX only; every server route and collaboration update independently enforces authorization.

## 13. Route-level authorization summary

| Resource action | Admin | Owner | Shared editor | Shared viewer |
|---|---:|---:|---:|---:|
| Read active document/note | ✓ | ✓ | ✓ | ✓ |
| Edit document body/metadata or note | ✓ | ✓ | ✓* | — |
| Comment on document | ✓ | ✓ | ✓ | ✓ |
| Version preview/export | ✓ | ✓ | ✓ | ✓ |
| Create/restore version | ✓ | ✓ | ✓* | — |
| Change shares | ✓ | ✓ | — | — |
| Trash/restore | ✓ | ✓ | — | — |
| Read own notifications | own | own | own | own |

`*` A company-role Viewer is always read/comment-only even if an inconsistent editor share exists. Trashed resources deny body collaboration and ordinary viewing; owner/Admin can inspect metadata/history and restore.

## 14. Limits

| Input | Limit |
|---|---:|
| JSON request body | 1 MiB (note content included) |
| WebSocket message | 1 MiB |
| Image | 10 MiB; JPEG/PNG/WebP/GIF |
| Document title | 150 characters |
| User display name | 100 characters |
| Named version | 100 characters |
| Comment/reply body | 5,000 characters |
| Search query | 200 characters |
| Page size | default 25, maximum 100 |
| Export output | 50 MiB / 30 seconds |

Limits are validated before service execution and use the standard error envelope.
