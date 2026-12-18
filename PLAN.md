# ReCheck — delivery plan

**Stage** — design and planning. The application, tests and setup commands are still to be built.
See [contributor rules](AGENTS.md) and [interface design](DESIGN.md).

## The problem

A developer marks a bug fixed. A tester opens the report and finds a vague description,
no tested build and no record of the previous failure. ReCheck gives the tester an ordered
procedure to run and keeps evidence of every result, even after the procedure changes.

### Release demonstration from a fresh account

1. Create Storefront with key SHOP. Report “Cart quantity resets after refresh” and use its
   generated key (normally SHOP-1). Define four steps — add an item, set quantity to 3,
   refresh the cart and check the total for three items at checkout.
2. Start work and request verification. On build 1.8.2 pass the first two steps, fail refresh
   with “Quantity returned to 1 instead of 3” and mark checkout blocked. Submit. Expect Reopened.
3. Start work again, clarify the refresh instructions, request verification and pass all
   four steps on 1.8.3. Expect Verified.
4. Open a regression in two tabs on 1.9.0. Record the recurring failure in one. Submit
   the other tab's older draft. Expect Reopened, a conflict in the second tab and exactly
   three runs. Expand the first run to show its original wording and observation.

## Scope

One account owns private projects. A person can act as reporter, developer and tester.
The default view is a project's issue list. A Ready filter doubles as the verification queue.
Each bug has a permanent detail URL, an ordered procedure and a run history.

Ship registration, sign-in and sign-out, project creation and switching, report and edit,
search by key or title, status filtering, pagination, lifecycle changes, verification and
history. Keep severity. Defer priority, dashboards, team invitations, comments, uploads,
exports, theme switching, notifications, password recovery and project deletion.
Consider deployment after a reproducible local run. A public GitHub repository is required.

## Behavior the client and API must agree on

| Current state | Allowed action | Result |
| --- | --- | --- |
| New report | Save title, severity, environment and ordered action/expectation pairs | Open |
| Open or Reopened | Start work | In progress |
| In progress | Request verification | Ready |
| Ready or Verified | Revise procedure | In progress, retaining past runs |
| Ready or Verified | Submit a complete run with every step passing | Verified |
| Ready or Verified | Submit a complete run with at least one failure | Reopened |

Report edits are allowed in Open, In progress and Reopened. In Ready or Verified, make
the transition back to In progress explicit before editing. A regression is a new run on
a Verified bug. Starting a run has no server side effect. Cancel discards only the draft.

- A report requires 1–30 steps. Each has an action, an expected result and a server-assigned
  ID. New steps omit IDs. Retained steps keep theirs through reordering. Reject duplicate
  IDs and IDs outside the current procedure. Allow an initial observation on the report.
- A run supplies the bug revision, tested build and exactly one answer per step ID. No defaults.
  **Fail** requires a nonblank observation. **Blocked** means a previous step failed and
  prevented this action. Only allow it after a Fail in procedure order. A later independent
  step may still pass. If the earlier failure changes, flag invalid answers for correction.
- Reject missing, repeated, unknown or invalid answers. Use the stored order and wording,
  even when the request is shuffled. Compute the verdict on the server. No partial runs.
- A run records the original bug key, title, environment, ordered actions, expectations,
  outcomes, notes, build, tester, timestamp and verdict. No run edit or deletion endpoint.
  The detail page separates the current report from these historical snapshots.

## Implementation choices

- **Client** — React, Vite, React Router, strict TypeScript, native form controls and CSS
  Modules using [theme.css](client/src/styles/theme.css). Start with browser fetch.
  Introduce a data library only if repeated cache or invalidation work warrants it.
- **Server** — Node.js, Express, TypeScript, Zod for request validation, Mongoose for
  MongoDB. Use npm workspaces for `client` and `server`. Add modules with their first use.
  Serve client and API on the same origin, with Vite proxying `/api` in development.
- **Identity** — Hash passwords, issue expiring server-side sessions stored in MongoDB,
  rotate on login, invalidate on logout. Use HttpOnly, SameSite cookies with Secure in
  production. Restrict mutations to the app origin with CSRF protection. Limit login attempts.
- **Persistence** — Four domain collections plus expiring sessions. Use a replica set
  (Atlas or local) for transactions. Prove commit and rollback in the first slice.
  Use an isolated replica set for integration tests. No production or personal data in tests.

| Collection | Owns | Constraint or index |
| --- | --- | --- |
| Users | Login identity and password hash | Unique normalized email |
| Projects | Owner, display name, fixed uppercase key, counter | Unique owner and key |
| Bugs | Project, sequence number, report, embedded steps, state, revision | Unique project and number, project/status/update time for list |
| Runs | Bug reference and immutable evidence | Bug and descending creation time |

Use an atomic project counter to issue keys like SHOP-1. Gaps are acceptable. Store steps
with the report because they're read together. Keep runs separate because history grows.
Paginate issues and history with deterministic tie-breaking. Escape search input and bound
its length. A full-text index can wait until observed query costs justify it.

### API boundaries

All paths below are relative to `/api`. Set the owner from the session. Verify ownership
before resolving child IDs. Exclude password hashes and session details from responses.

| Route | Purpose |
| --- | --- |
| `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Manage identity |
| `GET /projects`, `POST /projects` | List and create owned projects |
| `GET /projects/:projectId/bugs`, `POST /projects/:projectId/bugs` | Search, filter, page and report |
| `GET` or `PATCH` on `/projects/:projectId/bugs/:bugId` | Read or edit a report |
| `POST …/bugs/:bugId/transitions` | Apply a named manual action |
| `GET` or `POST` on `…/bugs/:bugId/runs` | Read history or submit a run |

Use 201 for creation, 400 for malformed fields, 401 for missing identity, 404 for absent
or inaccessible projects and bugs, and 409 for stale revisions or disallowed transitions.
Keep machine-readable error codes distinct so the client can offer the right recovery.

**Critical write path** — Require `expectedRevision` on edits, transitions and runs.
Every bug mutation must match the bug ID, owned project ID, allowed state and submitted
revision in the same atomic update that increments the revision exactly once. A conflict
on an owned bug returns 409. A retry must compare the original submitted revision.

For a run, use one MongoDB transaction and session to load the owned bug, check revision
and state, validate answers, build the snapshot, apply the conditional update and insert
the run. Abort on a failed match or insert. Even a repeat pass increments the revision.
Return the committed run and new bug state. After an ambiguous network error, inspect
history before retrying.

## Build order and evidence

Plan for about 28 focused hours. The 72-hour deadline starts at email receipt. Confirm
that timestamp before scheduling and aim to finish 12 elapsed hours early. If time shrinks,
cut optional deployment and visual extras first. Protect the complete demo and the README.

| Order | Budget | Deliver through the UI | Exit check |
| --- | ---: | --- | --- |
| 1 | 4 h | Initialize Git and npm workspaces, configure lint, type checks and build, connect MongoDB, show a signed-in session | Register, reload, log out, reject a private request. Prove transaction rollback against the test database. |
| 2 | 6 h | Create and switch projects, report a bug, open it from the searchable list | Verify persistence after reload, independent project numbering, invalid reports, long titles, empty results and two-owner isolation. |
| 3 | 4 h | Edit steps and move a bug to Ready | Unit-test every transition and reject direct verification. Two tabs editing one revision produce one success and one conflict. |
| 4 | 7 h | Submit runs, reopen, verify, run again and inspect history | Test blocked steps, reordered payloads, conflicting submissions, duplicate or missing answers, rollback and immutable snapshots. |
| 5 | 4 h | Refine feedback, responsive layout and recovery | Complete the demo by keyboard, check narrow screens, refresh and network interruption. Recheck ownership on history and writes. |
| 6 | 3 h | Package the public repository and walkthrough | Follow the README in a fresh clone, run all checks, capture real screens, review the public diff and verify the repository link. |

Use Vitest for domain rules and Supertest against Express and isolated MongoDB for HTTP
and persistence. For two simultaneous run submissions expect one 201, one 409, one new
run and one revision increment. Force a failed insert and confirm neither record changes.
Open a draft at Ready, revise the procedure and return to Ready. The old draft must still
receive 409, even if the same step IDs remain.
Run targeted reviews per [AGENTS.md](AGENTS.md) at the end of each slice.

## Frigga submission

Set up the **[Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0)**
before the first implementation slice. Confirm it works on this workspace. Use it early
enough to resolve access problems. The following activities are proposed opportunities.

1. Trace a report from the React form to its MongoDB document. Check the actual request,
   server path and saved fields.
2. Ask Code0 to challenge the lifecycle or validation logic. Write a counterexample test
   and compare its result with the suggestion.
3. Investigate two competing run submissions. Compare the advice with observed HTTP responses,
   database counts and the revision after the race.
4. Review the runner's failure recovery. Interrupt a request and test the proposed fix,
   or explain why the suggestion was rejected.

Record **3–5 real activities** in the README as they happen. For each include the question,
what Code0 actually suggested, the independent check, the decision and the outcome. Link
relevant code, tests or redacted evidence. Keep prompts free of credentials and private data.

Link the contributor rules from the README so tools without automatic discovery can find them.
The README should also include the problem, shipped features, stack, architecture, exact
prerequisites, environment, setup, run and test commands, screenshots or a short demo,
and known limitations. Use real application screenshots. Verify a fresh account can finish
the demo. Be ready to trace one request and explain why the server owns the verdict,
why history is separate and what happens when two tabs submit together.
