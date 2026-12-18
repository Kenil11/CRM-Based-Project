# Northstar Workspace

[CRM-Based-Project](https://github.com/Kenil11/CRM-Based-Project) contains the frontend and backend for Northstar, a shared workspace for teams. Members can co-edit documents, pin sticky notes, build spreadsheets, draw on whiteboards, and practice typing or race teammates.

Signed-out visitors can explore a Three.js tour at `/`. Signed-in members see their dashboard at the same address.

## Repository structure

| Directory | Contents |
|---|---|
| [client/](client/) | React, TypeScript, Vite, Tailwind CSS, Framer Motion, and Three.js |
| [client/src/apps/](client/src/apps/) | Tool modules, each registered through its own manifest |
| [client/e2e/](client/e2e/) | Playwright browser tests |
| [server/](server/) | Node.js, TypeScript, Hono, and MongoDB through Mongoose |
| [server/src/collaboration/](server/src/collaboration/) | Hocuspocus and Yjs document collaboration, plus WebSocket typing races |
| [docs/](docs/) | API contracts, product requirements, and test results |
| [scripts/](scripts/) | Local startup and shutdown helpers |

## Prerequisites

- Node.js 20.19 or later and npm 10 or later
- MongoDB 7 or later, locally or through MongoDB Atlas
- Cloudinary for image uploads and production deployment
- Chromium for browser tests (`npx playwright install chromium`)

## Local setup

Run these commands from the repository root. One npm install covers both workspaces. The copy commands preserve any existing local configuration.

```bash
npm ci
cp -n client/.env.example client/.env
cp -n server/.env.example server/.env
```

Set `MONGODB_URI` in `server/.env` to a dedicated development database such as `mongodb://127.0.0.1:27017/northstar`. Generate a random signing key with `openssl rand -hex 32` and set `JWT_SECRET` to the result. The default client URLs work with the default server port.

For a fresh development database, run `npm run seed` once to create the sample accounts below. Rerunning the seed replaces records associated with those accounts. Start both services with `npm run dev`.

| Service | Default address |
|---|---|
| Frontend | [http://localhost:5173](http://localhost:5173) |
| REST API | `http://localhost:8787/api/v1` |
| Health check | [http://localhost:8787/health](http://localhost:8787/health) |

### Joining a workspace

After signing in or registering, members who followed a protected link return to the requested tool.

1. In **Administration**, select **Invite member**, enter the work email, and choose Viewer or Editor.
2. Select **Generate invite code** and share the code privately with that person. Northstar does not send an email. Each code works once and expires after 48 hours.
3. The recipient selects **Get started** or visits `/register` to enter their name, work email, code and password. Existing members can use `/login`.

For production deployments with automatic indexing disabled, create a TTL index on `invitations.expiresAt` with `expireAfterSeconds: 0` to clear expired invitations. The API checks expiration independently of cleanup.

### Development accounts

The seed refuses to run with `NODE_ENV=production`.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@northstar.test` | `AdminWorkspace!1` |
| Editor | `editor@northstar.test` | `EditorWorkspace!1` |
| Viewer | `viewer@northstar.test` | `ViewerWorkspace!1` |

Change or disable seeded credentials before using a persistent shared environment.

## Environment variables

Git ignores local environment files. The templates are [client/.env.example](client/.env.example) and [server/.env.example](server/.env.example). Keep credentials out of both templates.

### `client/.env`

| Variable | Example | Purpose |
|---|---|---|
| `VITE_API_URL` | `http://localhost:8787/api/v1` | Browser REST base URL |
| `VITE_WS_URL` | `ws://localhost:8787/api/v1/collaboration` | Hocuspocus WebSocket URL |

Only public configuration belongs in `VITE_*` values. Vite embeds them in browser assets.

### `server/.env`

| Variable | Required | Purpose |
|---|---:|---|
| `NODE_ENV` | No | `development`, `test`, or `production` |
| `PORT` | No | HTTP and WebSocket port, default `8787` |
| `MONGODB_URI` | Yes | MongoDB connection string and database |
| `JWT_SECRET` | Yes | Random signing key, at least 32 characters |
| `CORS_ORIGINS` | No | Comma-separated browser origins, default `http://localhost:5173`. Production rejects wildcards. |
| `CLOUDINARY_CLOUD_NAME` | Uploads and production | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Uploads and production | Public Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Uploads and production | Server-only signing secret |
| `BCRYPT_ROUNDS` | No | Password work factor, 10–15, default `12` |
| `LOG_LEVEL` | No | `debug`, `info`, `warn`, or `error` |

Environment values are validated at startup. Production startup fails closed when database, JWT, or Cloudinary configuration is missing.

## MongoDB and Cloudinary

For MongoDB Atlas, create a database user, allow the application host in Network Access, and paste the driver URI into `MONGODB_URI`. For local MongoDB, a URI such as `mongodb://127.0.0.1:27017/northstar` is sufficient.

For Cloudinary, copy the cloud name, API key, and API secret from the Cloudinary console into `server/.env`. The API validates each upload and returns a short-lived signature. The browser uploads directly to Cloudinary. The server keeps `CLOUDINARY_API_SECRET` private.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Run client and server together in the foreground |
| `npm run start:bg` | Run both in the background and write logs to `logs/` and PIDs to `.run/` |
| `npm run stop` | Stop only the recorded Northstar background processes |
| `npm run seed` | Create the three development users and sample resources |
| `npm run typecheck` | Typecheck all workspaces |
| `npm test` | Run client and server unit/integration suites |
| `npm run test:e2e` | Run Playwright acceptance tests against seeded services |
| `npm run build` | Build production client and server artifacts |

## Architecture and security

- The REST API uses `/api/v1`. Document collaboration uses `/api/v1/collaboration` and typing races use `/api/v1/typing`.
- MongoDB stores metadata, comments, notes, notifications, Yjs state, and separate version snapshots.
- Cookie JWT sessions are httpOnly, SameSite=Lax, Secure in production, and checked against the current user/token version.
- State-changing requests require an allow-listed Origin and CSRF token.
- Server-side authorization combines company role, ownership, and per-resource shares on every route and collaboration connection.
- The server rate-limits login attempts, hashes passwords with bcrypt, and returns errors in a consistent `{ error: { code, message } }` envelope.
- Upload signatures are short lived and constrained by resource permission, media type, size, folder, and public id.
- The server applies secure headers, request limits, structured logging, health checks, and graceful shutdown.

The normative product behavior is in [SPEC.md](docs/SPEC.md), the integration contract is in [API.md](docs/API.md), and deliberate defaults are recorded in [DECISIONS.md](docs/DECISIONS.md).

## Testing

Run the checks from the repository root.

```bash
npm run typecheck
npm test
npm run build
npm audit
```

Playwright additionally requires a reachable seeded MongoDB, the API/client ports, and Chromium. Cloudinary upload tests intercept the external service. Test actual uploads separately with a configured account.

See the [test report](docs/TEST-REPORT.md) for the latest recorded checks and limitations.
