# Engine and adapters

The public release has two browser entry points and one application API. All paths below are relative to the origin root. The static demo works without an API process.

## Where a question goes

1. [The widget](../web-chat/widget.js) asks `connectChat(id)` for a project, an optional list of questions and a classifier. It loads the approved JSON sources and keeps a per-frame cache. On the server version, topic buttons bypass classification.
2. [The demo adapter](../demo/chat-adapter.js) checks typed and clicked questions against the same fixed list for each catalog. It ignores case and rejects unlisted questions. [The server adapter](../web-chat/chat-adapter.js) uses local term matching until the visitor opts into an enabled model.
3. The classifier returns a topic from the approved list. [The formatter](../core/answers.js) selects fields or the approved paragraph. The widget applies the profile and renders text with a source link. The server model receives only a question and topic titles. Images stay in the frame.
4. [The mailbox](../backend/mail.mjs) uses local topic matching, the same source reader and project templates. The mail worker claims a receipt before delivery. A pending receipt requires operator review.

## Build boundaries

[The build script](../scripts/build-site.mjs) selects explicit files and compiles the three sample catalogs. It copies one implementation of each adapter under a shared filename. The browser never selects a server adapter from a URL parameter.

| Browser import    | Static demo in `dist/`                                               | Server in `build/self-host/`                                            |
| ----------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `workspace.js`    | [In-memory records](../demo/workspace.js)                            | [Bearer API](../dashboard/workspace.js)                                 |
| `chat-adapter.js` | [Local examples](../demo/chat-adapter.js)                            | [Public project and opt-in classification](../web-chat/chat-adapter.js) |
| `panel.js`        | [Shared dashboard](../dashboard/panel.js) with fictional extra views | Same dashboard with usage and installation accounts                     |
| `widget.js`       | [Shared widget](../web-chat/widget.js)                               | Same widget                                                             |

The dashboard asks the workspace for `list()`, `accounts()`, `create(data)`, `save(id, profile)` and `team(id)`. The team adapter supplies `load()` and `change(user, role)`. A null role revokes access. Demo account switching and case changes are in memory. Server accounts use a token held in the tab until sign-out. The server checks authorization independently of visible buttons.

## HTTP contract

[Fastify](../backend/server.ts) runs the same [API routes](../backend/api.ts) on both database drivers. A scoped authentication hook checks bearer tokens before parsing private requests. JSON schemas reject unknown settings, invalid types and extra fields. The repository checks project access again for each operation.

Run `npm run --silent openapi > build/openapi.json` after the build to export the HTTP contract. The exporter uses an empty in-memory database and never loads external plugins or deployment settings. Source paths and private plugin routes stay outside this contract.

| Method and path                                | Access                 | Purpose                                                                                    |
| ---------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------ |
| `GET /health`, `GET /runtime.json`             | Public                 | Listener health and model availability                                                     |
| `GET /projects.json`                           | Public                 | Compiled source catalogs                                                                   |
| `GET /service/widget/:id`                      | Public                 | Visible profile and approved topics                                                        |
| `POST /service/classify`                       | Public if enabled      | JSON with `project` and `question`, up to 400 characters. Returns `title` or a null title. |
| `GET /service/projects`                        | Bearer                 | Account, visible projects, source IDs and up to 100 recent usage rows                      |
| `POST /service/projects`                       | Bearer                 | Create with `id`, `name`, `source`                                                         |
| `PUT /service/projects/:id`                    | Editor, owner or admin | Replace profile. Missing settings take default values.                                     |
| `GET /service/projects/:id/members`            | Owner or admin         | List grants                                                                                |
| `PUT /service/projects/:id/members/:target`    | Owner or admin         | Set `role` to `viewer` or `editor`                                                         |
| `DELETE /service/projects/:id/members/:target` | Owner or admin         | Remove a grant                                                                             |
| `GET /service/accounts`                        | Admin                  | Account IDs, admin flags and project counts                                                |

Use `Authorization: Bearer <account-token>` and `Content-Type: application/json` for JSON writes. Requests are limited to 8 KiB. Invalid tokens return 401. Unknown or inaccessible projects return 404. Insufficient permissions return 403. Model limits return 429. Credentials belong to the installation and are never project properties.

## Extending the engine

Start with [the plugin guide](plugins.md) and [the typed example](../examples/plugin.ts). The server runs TypeScript directly on Node.js 24. Use `npm run typecheck` to check the API, database code and plugin contract. Browser modules and the mail and CLI adapters use JavaScript.

- For another site, first try an [external catalog](self-host.md#add-a-public-source). Keep customer rules, hostnames, operational logs and credentials in the downstream deployment.
- For another provider, implement an async function accepting `(question, titles)` and returning `{ title, input, output }`. Return an approved title or null and non-negative token counts. Pass it as `model` to [app](../backend/server.ts). For an installation-specific source, inject `sources` with a route map and `load(path)`. Keep the projection in [core/sources.mjs](../core/sources.mjs).
- For storage, [the repository](../backend/store.ts) uses parameterized SQL with [SQLite or PostgreSQL](../backend/database.ts). SQLite serializes operations on its connection. PostgreSQL uses short transactions and an advisory lock for writes across processes. Remote calls run outside those transactions. Run one API process per installation for the in-memory minute and concurrency limits.
- For a new browser adapter, implement the existing interface and add a build target. Keep the sample adapter free of model calls and persistence. Cover each target with synthetic [browser tests](../e2e/) and [boundary tests](../test/boundaries.test.mjs).

Run `npm run test:postgres` only against a fresh disposable PostgreSQL database with `DATABASE_URL`, `KASTIN_TEST_POSTGRES=1` and a private database connection. The test creates tables, accounts and grants. See the [CI job](../.github/workflows/check.yml) for the full setup.
