<div align="center">

# Northstar Workspace

**A calendar, documents, sticky notes, spreadsheets, whiteboards and typing races for your team, in one place.**

![React](https://img.shields.io/badge/React_18-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-0B1120?logo=tailwindcss&logoColor=38BDF8)
![Three.js](https://img.shields.io/badge/Three.js-000000?logo=threedotjs&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-E36002?logo=hono&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)

<img src="docs/images/welcome.png" alt="Northstar welcome page with a 3D folder full of documents, notes and charts" width="100%">

[Tools](#tools) · [Quick start](#quick-start) · [Configuration](#configuration) · [Commands](#commands) · [Architecture](#architecture) · [Testing](#testing)

</div>

Northstar is a full-stack workspace app. Teammates write in the same document at the same time, sketch on shared whiteboards, and find everything again from one home page. An administrator invites people and decides who can edit and who can only view.

## Home

Start something new, tick off today's plan, open recent work, or check your pinned notes. The home page follows your light or dark theme.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png">
  <img src="docs/images/home.png" alt="Home page with create tiles, recent work, today's plan and pinned notes" width="100%">
</picture>

## Calendar

Plan your day by the hour, then tick things off as you go.

<img src="docs/images/calendar.png" alt="Week view of the calendar with a daily planner beside it" width="100%">

- **See your time** by day, week or month, with today's checklist beside it.
- **Drag to plan.** Drag across empty hours to add an event, drag it to move it, or pull its lower edge to change the length.
- **Type to plan.** Write `3pm Call Maya` in the planner and it lands at 3 pm.
- **Repeat** events daily, on weekdays, weekly or monthly, and set a reminder.
- **Bring your files.** Attach a document, whiteboard, spreadsheet or note, or press **Plan time for this** inside any of them.
- **Invite teammates.** They get a notification and see the event on their own calendar.

## Tools

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/document.png" alt="Document editor showing a teammate's live cursor">
      <h3>Documents</h3>
      <p>Write together with live cursors. Add comments, tables and images, go back to an earlier version, and export your work.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/whiteboard.png" alt="Whiteboard with a hand-drawn signup flow">
      <h3>Whiteboards</h3>
      <p>Draw with a mouse or stylus on lined, grid, dotted or blank paper. Boards can have many pages and update live.</p>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <img src="docs/images/spreadsheet.png" alt="Spreadsheet with a launch budget and totals">
      <h3>Spreadsheets</h3>
      <p>Plan budgets with formulas such as <code>SUM</code>, <code>AVERAGE</code> and <code>IF</code>. Format cells, share the sheet and export it to CSV.</p>
    </td>
    <td valign="top">
      <img src="docs/images/notes.png" alt="Board of colored sticky notes">
      <h3>Sticky Notes</h3>
      <p>Capture a thought, give it a color, and drag it where you want it. Pinned notes also appear on the home page.</p>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <img src="docs/images/typing.png" alt="Typing test in progress with a 3D keyboard">
      <h3>Typing Test</h3>
      <p>Practice alone with timed tests, word counts or your own text, or race teammates live. See your history and the team leaderboard.</p>
    </td>
    <td valign="top">
      <h3>Across the workspace</h3>
      <ul>
        <li>Search everything with <kbd>⌘ K</kbd> or <kbd>Ctrl K</kbd></li>
        <li>Share a file as an editor or viewer</li>
        <li>Get notified when someone shares a file, mentions you or invites you to an event</li>
        <li>Star files, and restore them from the trash</li>
        <li>Invite people with single-use codes</li>
        <li>Use a light, dark or system theme</li>
      </ul>
    </td>
  </tr>
</table>

## Quick start

You need [Node.js](https://nodejs.org) (an LTS release, 24 or later), [pnpm](https://pnpm.io/installation), and [MongoDB](https://www.mongodb.com/docs/manual/installation/) 7 or later running locally or on Atlas.

**1. Get the code and install both packages**

```bash
git clone https://github.com/Kenil11/CRM-Based-Project.git
cd CRM-Based-Project
(cd server && pnpm install --allow-build=esbuild)
(cd client && pnpm install --allow-build=esbuild)
```

**2. Create the settings files**

```bash
cp -n client/.env.example client/.env
cp -n server/.env.example server/.env
```

Open `server/.env` and set these two values:

```ini
MONGODB_URI=mongodb://127.0.0.1:27017/northstar
JWT_SECRET=paste the output of: openssl rand -hex 32
```

**3. Add the sample accounts**

```bash
(cd server && pnpm run seed)
```

Run this once on a new database. Running it again replaces the sample accounts and everything they own.

**4. Start the app in two terminals, both from the project root**

```bash
# Terminal 1
cd server && pnpm run dev

# Terminal 2
cd client && pnpm run dev
```

Open [http://localhost:5173](http://localhost:5173) and sign in:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@northstar.test` | `AdminWorkspace!1` |
| Editor | `editor@northstar.test` | `EditorWorkspace!1` |
| Viewer | `viewer@northstar.test` | `ViewerWorkspace!1` |

These accounts are for local development only. The seed refuses to run with `NODE_ENV=production`. Change or disable them before anyone else can reach your server.

The API runs at `http://localhost:8787/api/v1`, with a [health check](http://localhost:8787/health).

<details>
<summary><strong>Invite a teammate</strong></summary>

After signing in or registering, members who followed a protected link return to the requested tool.

1. In **Administration**, select **Invite member**, enter the work email, and choose Viewer or Editor.
2. Select **Generate invite code** and share the code privately with that person. Northstar does not send an email. Each code works once and expires after 48 hours.
3. The recipient selects **Get started** or visits `/register` to enter their name, work email, code and password. Existing members can use `/login`.

For production deployments with automatic indexing disabled, create a TTL index on `invitations.expiresAt` with `expireAfterSeconds: 0` to clear expired invitations. The API checks expiration independently of cleanup.

</details>

## Configuration

<details>
<summary><strong>Environment variables</strong></summary>

Git ignores local environment files. The templates are [client/.env.example](client/.env.example) and [server/.env.example](server/.env.example). Keep credentials out of both templates.

#### `client/.env`

| Variable | Example | Purpose |
|---|---|---|
| `VITE_API_URL` | `http://localhost:8787/api/v1` | Browser REST base URL |
| `VITE_WS_URL` | `ws://localhost:8787/api/v1/collaboration` | Hocuspocus WebSocket URL |

Only public configuration belongs in `VITE_*` values. Vite embeds them in browser assets.

#### `server/.env`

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

</details>

<details>
<summary><strong>MongoDB Atlas and Cloudinary</strong></summary>

For MongoDB Atlas, create a database user, allow the application host in Network Access, and paste the driver URI into `MONGODB_URI`. For local MongoDB, a URI such as `mongodb://127.0.0.1:27017/northstar` is sufficient.

For Cloudinary, copy the cloud name, API key, and API secret from the Cloudinary console into `server/.env`. The API validates each upload and returns a short-lived signature. The browser uploads directly to Cloudinary. The server keeps `CLOUDINARY_API_SECRET` private.

</details>

## Commands

Run these in `client/` or `server/`:

| Command | What it does |
|---|---|
| `pnpm run dev` | Start that package in development |
| `pnpm run typecheck` | Check types |
| `pnpm test` | Run unit and integration tests |
| `pnpm run build` | Build for production |
| `pnpm run seed` | Create the sample accounts and files (`server/` only) |
| `pnpm run test:e2e` | Run the browser tests (`client/` only) |

From the project root, `sh scripts/start-bg.sh` runs both in the background and writes to `logs/`. Stop them with `sh scripts/stop.sh`.

## Architecture

```mermaid
flowchart LR
  Browser["React client"] -->|REST| API["Hono API"]
  Browser <-->|"WebSocket: documents and whiteboards"| Collab["Hocuspocus + Yjs"]
  Browser <-->|"WebSocket: typing races"| Race["Race rooms"]
  API --> DB[("MongoDB")]
  Collab --> DB
  Race --> DB
  API -.->|"signs uploads"| Browser
  Browser -->|"image uploads"| Cloud["Cloudinary"]
```

| Folder | Contents |
|---|---|
| [client/src/apps/](client/src/apps/) | The six tools, each registered through its own manifest |
| [client/src/shell/](client/src/shell/) | Navigation, search, notifications and account menu |
| [client/src/components/](client/src/components/) | Shared interface components |
| [client/e2e/](client/e2e/) | Playwright browser tests |
| [server/src/routes/](server/src/routes/) | REST endpoints |
| [server/src/collaboration/](server/src/collaboration/) | Live editing and typing races |
| [docs/](docs/) | [API contract](docs/API.md), [product spec](docs/SPEC.md), [decisions](docs/DECISIONS.md) and [test report](docs/TEST-REPORT.md) |

<details>
<summary><strong>How data and access are protected</strong></summary>

- The REST API uses `/api/v1`. Document collaboration uses `/api/v1/collaboration` and typing races use `/api/v1/typing`.
- MongoDB stores metadata, comments, notes, notifications, Yjs state, and separate version snapshots.
- Cookie JWT sessions are httpOnly, SameSite=Lax, Secure in production, and checked against the current user/token version.
- State-changing requests require an allow-listed Origin and CSRF token.
- Server-side authorization combines company role, ownership, and per-resource shares on every route and collaboration connection.
- The server rate-limits login attempts, hashes passwords with bcrypt, and returns errors in a consistent `{ error: { code, message } }` envelope.
- Upload signatures are short lived and constrained by resource permission, media type, size, folder, and public id.
- The server applies secure headers, request limits, structured logging, health checks, and graceful shutdown.

</details>

## Testing

Run the unit and integration tests with `pnpm test` in each package. They don't need a database.

The browser tests need a seeded MongoDB and the server running on port 8787. They create files as they go, so use a separate database.

```bash
cd client
pnpm exec playwright install chromium
pnpm run test:e2e
```

Image upload tests use a stand-in for Cloudinary, so check real uploads separately with your own account.
