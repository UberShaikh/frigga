# ReCheck

[Live demo](https://recheck-u5ch.onrender.com/) · [Walkthrough](#try-a-regression) · [Architecture](#how-it-works) · [Tests](#checks) · [AI development experience](#ai-development-experience)

ReCheck helps a developer reproduce a bug and verify the fix across builds. An issue holds
the current instructions. Each completed run keeps a separate copy of what was actually
tested, including the build, environment, outcomes and failure notes.

**Try it online.** Choose **Create account** to start a private workspace. Use sample data
and a unique password. The free Render service may take about a minute to wake up.

![Testing a cart regression on build 1.8.2](docs/screenshots/verification.png)

[Inspect the run history](docs/screenshots/history.png) · [Mobile verification](docs/screenshots/mobile.png)

## Run locally

Use Node.js 24.12 or newer, npm 11 and a modern browser. From the repository root run

```sh
npm ci
npm run dev
```

Wait for both Vite and the **ReCheck ready** message. Open [localhost:5173](http://localhost:5173)
and choose **Create account**. Use an email and a password of 10–128 characters. You can
create a private project immediately. No seed account or API key is required.

By default the development server starts a real single-node MongoDB replica set via
`mongodb-memory-server-core`. The first run needs internet access to download MongoDB
(about 782 MB on the Windows machine used for testing). Later runs reuse the cached binary.
Development data persists in `.local/mongodb`, which Git ignores. Keep ports 5173, 4000
and 27147 available. Stop both processes with Ctrl+C.

To use your own replica set or Atlas, copy [.env.example](.env.example) to `.env` at the root
and set `MONGODB_URI` to a dedicated database. A standalone MongoDB instance cannot commit
multi-document transactions. Never put credentials in the client or commit your `.env`.

For a built single-origin app, configure `MONGODB_URI`, set `APP_ORIGIN` to the exact browser
origin and run `npm run build` followed by `npm start`. Express serves the compiled client
and API together at [localhost:4000](http://localhost:4000) by default. Use HTTPS for a
hosted deployment. The session cookie is marked Secure when the configured origin is HTTPS.

## Deploy on Render with MongoDB Atlas

The [Render Blueprint](render.yaml) runs the API and built React client as one free web
service in Singapore. It installs build dependencies and starts the compiled server directly.

1. Create an [Atlas cluster](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/)
   and a database user with read/write access to the `recheck` database. Copy the Node.js
   driver URI, set the database path to `/recheck` before the query string and percent-encode
   special characters in the password.
2. In Render create a [Blueprint](https://render.com/docs/blueprint-spec) from the repository
   and supply `MONGODB_URI` in the secret prompt. Render provides the port and public URL.
   Leave `APP_ORIGIN` unset unless using a custom HTTPS domain.
3. In the web service's **Connect → Outbound** panel, copy the
   [outbound IP ranges](https://render.com/docs/outbound-ip-addresses) into the Atlas
   project's IP access list. If the first deployment timed out, redeploy after access is active.
   These outbound ranges are unrelated to inbound proxy trust. Only set `TRUSTED_PROXY_IPS`
   for known inbound proxy addresses. Otherwise sign-in limits may be shared behind a proxy.
4. Check `/api/health` for `{"status":"ok"}`, then register, create a project and run the
   walkthrough below. The [free instance](https://render.com/docs/free) can take about a
   minute to wake after inactivity.

## Try a regression

1. Create **Storefront** with key **SHOP**. Report “Cart quantity resets after refresh”.
   Add ordered steps for adding an item, choosing three units, refreshing and checking out.
   Record what should happen at each step.
2. Select **Start work**, then **Request verification**. Find the report again using its
   assigned key or filter the project to **Ready**.
3. Choose **Start verification** and enter build `1.8.2`. Pass the first two steps. Fail
   refresh with the observation “Quantity returned to 1 instead of 3”. Mark checkout
   **Blocked**. Submitting reopens the bug.
4. Start work again. Edit the refresh instructions, request verification and pass all steps
   on build `1.8.3`. The issue is now **Verified**. Expand the first run to compare its
   original instructions with the current procedure.
5. Open **Run regression** in two tabs and complete both drafts. Submit the first, then
   submit the second. The second tab shows a conflict and preserves your answers for comparison.

## How it works

```mermaid
flowchart LR
  A[React verification form] -->|Build, revision, answers| B[Express API]
  B --> C[Session and ownership checks]
  C --> D[Validate steps and compute verdict]
  D --> E[MongoDB transaction]
  E --> F[Update bug revision and status]
  E --> G[Insert run snapshot]
```

- **Browser** — React, TypeScript, React Router, CSS Modules and Vite. The list keeps
  filters in the URL. The [runner](client/src/Run.tsx) keeps unfinished answers in memory.
  One [HTTP client](client/src/api.ts) handles credentials, cancellation and errors.
- **API** — Node.js and Express enforce [session identity](server/src/auth.ts), project
  ownership and allowed operations. Credentials are hashed with scrypt. Cookies hold random
  tokens and MongoDB stores their digests. Mutations require the configured origin.
- **Data** — Mongoose models users, expiring sessions, projects, bugs and runs. Steps are
  embedded in a bug. Runs live separately so the history can grow and stay independently
  readable. A project counter allocates unique issue keys. Numbers can have gaps.
- **Decision rules** — [workflow.ts](server/src/workflow.ts) checks every answer against
  stored step IDs and order. Only a preceding failure can justify Blocked. A failed step
  requires a note. The server computes the verdict without trusting a client-supplied status.
- **Concurrency** — Each successful edit, transition or run increments a revision.
  [submitRun.ts](server/src/submitRun.ts) checks the submitted revision and writes the
  new status and historical snapshot in one transaction. A stale request returns HTTP 409.
  A failed insert rolls back the status update.

See the [API and lifecycle plan](PLAN.md), [design guide](DESIGN.md) and
[contributor rules](AGENTS.md) for the detailed contracts.

## Checks

| Command | What it checks |
| --- | --- |
| `npm run lint` | ESLint and React hook usage |
| `npm run typecheck` | Strict TypeScript in both workspaces |
| `npm test` | Vitest domain tests and Supertest against a disposable MongoDB replica set |
| `npm run build` | Vite production bundle and compiled Express server |

The [integration tests](server/src/app.test.ts) start their own database and ignore
`MONGODB_URI`. They exercise ownership, expired sessions, stale edits, literal search,
pagination, competing submissions and a database-enforced insert failure. The browser
walkthrough above is a separate manual acceptance check.

## AI development experience

I installed the Code0 VS Code extension and requested a review of how the report editor
preserves step IDs during reordering. The configured model provider returned HTTP 401
before producing a review. I couldn't complete the requested Code0 activities.

I used Codex to help implement and review the application. The following checks document
what was verified independently of the generated suggestions.

| Task | What was checked | Outcome |
| --- | --- | --- |
| Editing a report | A regression test sent a reordered procedure without the optional observation. The original API cleared that field. | The update now preserves the omitted observation. |
| Concurrent verification | Two submissions used the same revision. The test checked both HTTP responses, the stored revision and the run count. | One run committed. The stale submission returned 409. |
| Recovering from a failed write | A temporary MongoDB validator rejected a run insert after the status update. The test reread the bug and counted runs. | The transaction rolled back both changes. |

These cases are reproducible in [app.test.ts](server/src/app.test.ts) with `npm test`.

## Known limits

- Each project has a single owner. There are no invitations, password recovery or email verification.
- Drafts can survive reauthentication in an open tab. Refreshing or closing the tab discards
  unsaved edits. If a submission response is lost, check history before trying again.
- This is a manual verification tool. It records a tester's observations and does not run
  the application under test. The local development database is intended for sample data.
- Login throttling is local to one server process. There is no shared rate-limit store for
  a multi-instance deployment.
