# Self-hosting

For Fastify with PostgreSQL, start with [the VPS guide](vps.md). For local development or an existing SQLite installation, use Node.js 24 and npm. Run as a dedicated OS user. Keep secrets, databases, backups, logs and deployment configuration outside the checkout and the web root.

## Static demo

Run `npm ci && npm run build` and serve only `dist/` over HTTPS. Demo sign-in uses `demo` for both fields. The example workspace is public and all edits live in the tab. No database or model is needed. Vercel serves this mode.

## SQLite service and accounts

1. Run `npm ci && npm run build` from the root. Run `npm run user:add -- alex` on the server for each user. Give the printed access token to that user through a private channel. The database stores its hash. To revoke access, stop the service and replace that user's digest with a new random value in the database.
2. Run `npm start`. It listens on loopback, port 8080 by default. Put an HTTPS reverse proxy in front of it. Do not log request bodies, authorization headers or query strings. Apply request and connection limits at the proxy.
3. Open `/manage.html` on your installation and enter the token. Create a project with a unique ID, a name and a catalog. Edit its avatar, reply style and email template. Use its ID in the embed script. Separate users can create projects against the same source. The owner or an installation administrator can share a project with an existing user for viewing or editing. See [roles, administrator setup and sharing](project-access.md). The public widget endpoint returns only the selected project's visible profile and sources.
4. By default the service stores settings, hashed tokens, project memberships and daily usage totals in `~/.kastin-assistant/settings.sqlite`. Set `KASTIN_DB` to choose another private path. It does not store transcripts or screenshots. Demo cases and conversations remain fixtures. There is no live inbox in this edition.

Project IDs use lowercase letters, digits and hyphens and must start with a letter. Keep accounts, the database and backups under the administrator's control.

## Add a public source

The default installation uses the three public examples. To replace them, set `KASTIN_CATALOG_DIR` to an absolute directory outside the checkout on both the server and mail worker. Restart after changes. A minimal file layout is shown below.

```text
/srv/kastin/catalog/
  projects/
    studio.json
    studio.openapi.json
  public/
    api/
      saturday.json
      studio.json
    studio.html
```

1. Start with [the sample configuration](../demo/projects/studio.json) and [OpenAPI document](../demo/projects/studio.openapi.json). Each project file selects schema GET paths, scalar fields and search terms. The compiler also supports marked paragraphs in a local HTML file. The first matching topic wins. Keep catalog IDs separate from project IDs and stable across upgrades.
2. Use only public inputs. The server serves the selected fields and text from direct paragraphs inside `<section data-public-answer id="…">`. For external catalogs it generates a plain source page with just those paragraphs. It never mounts the catalog directory as a static file server. Names, titles, terms, source paths and selected values are public. Topics sharing one path expose the union of selected fields.
3. For live JSON, set a server-side map such as `KASTIN_SOURCE_ORIGINS='{"studio":"https://studio.example.org"}'`. This replaces local JSON reads for that catalog. Use an approved public HTTPS origin on port 443. DNS checks run at connection time. There are no redirects, writes or upstream credentials. The server limits live reads to six seconds, 256 KiB and 20 records.
4. In Compose, add a local override outside the checkout. Mount the directory read-only into `api`, set `KASTIN_CATALOG_DIR` to the container path and give the container user read access. Include the override with a second `-f` on each Compose command. The static demo build ignores these variables.

## One provider per installation

The installation administrator selects **one** provider using server configuration. See [server plugins](plugins.md) for a custom classifier. There is no project key field and no provider settings endpoint. Default mode is `offline`. On a model-enabled installation visitors can explicitly choose to send a question to the provider. Suggested questions, screenshots and drawings stay local. The model selects an approved topic. Source records, transcripts and images are never included in the classification request.

| Mode             | Installation settings                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI Responses | Set `KASTIN_PROVIDER=openai`, `OPENAI_API_KEY` and `KASTIN_MODEL` on the service. It sends a request with `store: false`. Provider data policies still apply. |
| Codex CLI        | Set `KASTIN_PROVIDER=codex` and `KASTIN_WORKER_SOCKET` on both processes.                                                                                     |
| Claude Code CLI  | Use the same socket setup with `KASTIN_PROVIDER=claude`.                                                                                                      |

For a CLI, provision a dedicated worker account or isolated container. Authenticate the CLI once using credentials that permit this use. Do not mount personal home directories, source repositories, production credentials or a Docker socket. Give only the service access to the private socket. A simple setup runs the service and the isolated worker with the same numeric UID and shares only the socket directory. In that private directory start `npm run worker` with an absolute socket path. Stop the worker before removing a stale socket.

The worker launches a fixed executable without a shell in an empty temporary directory. Claude Code runs with an empty tool list and no session persistence. Codex requires a CLI supporting ephemeral sessions, a read-only sandbox and disabling shell tools. Check your installed CLI's help. Production isolation must also be enforced by the host. Restrict outbound access to the chosen provider. The worker has a 20-second deadline. There is no automatic switch to another provider. CI tests both worker protocols with fixture executables. It does not use a paid account.

The service limits requests to two simultaneous calls, twelve starts per minute and 100 starts per UTC day across the installation. Set `KASTIN_DAILY_LIMIT` to change the daily limit. Set a spending limit with your provider. Unsuccessful attempts count towards the daily limit. Only daily call and token counts are stored. CLI workers return call counts without token totals. The cost chart on Vercel uses fictional rates and counts.

## Dedicated bot mailbox

Use an empty mailbox dedicated to the bot and approved senders. Use implicit TLS for both IMAP and SMTP. Keep all credentials on the server. Set these variables for the mail process only.

| Setting                                                                                                         | Meaning                                                        |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `KASTIN_MAIL_PROJECT`                                                                                           | Project ID for its sources, assistant style and email template |
| `KASTIN_MAIL_ADDRESS`, `KASTIN_MAIL_USER`, `KASTIN_MAIL_PASSWORD`                                               | Dedicated mailbox, optional separate login and secret          |
| `KASTIN_MAIL_SENDERS`                                                                                           | Comma-separated list of allowed sender addresses               |
| `KASTIN_IMAP_HOST`, `KASTIN_SMTP_HOST`                                                                          | Mail hosts with valid TLS certificates                         |
| `KASTIN_IMAP_PORT`, `KASTIN_SMTP_PORT`                                                                          | Optional ports, default 993 and 465                            |
| `KASTIN_DATABASE`, `KASTIN_DB` or `DATABASE_URL`, `DATABASE_TLS`, `KASTIN_CATALOG_DIR`, `KASTIN_SOURCE_ORIGINS` | Same settings store and approved origins as the web service    |

Run `npm run mail:poll` once or on a schedule. It handles up to twenty unread messages per run. It uses local topic matching. It skips automated mail, attachments, unknown topics and messages larger than 64 KiB. Configure sender authentication at the mail provider. A From address alone is not proof of identity. The worker replies only to allowed addresses, never to an arbitrary Reply-To. A dedicated mailbox matters because processed or skipped messages are marked as seen.

The mail host stores mail under its own retention policy. The application database stores opaque delivery receipts without message text. A pending receipt means the worker stopped before it could confirm delivery. Check the mailbox and provider records before changing its state. This prevents a second send after an uncertain SMTP result. Review receipt retention for your deployment.

For an offline transport test, start the pinned GreenMail service from the `mailbox` job in `.github/workflows/check.yml`, with both ports bound to loopback. Run `npm run build && node scripts/check-mail.mjs`. Its sample passwords work only on the fictional test server. No production host is used.
