# Kastin · Virtual AI Assistant

Kastin is a self-hosted assistant for websites. It answers questions from selected public API fields and HTML paragraphs. Each answer links to its source. An optional model can select a topic. It never writes to the source API.

[Try the public demo](https://kastin-asystent-ai.vercel.app/) · [Demo dashboard](https://kastin-asystent-ai.vercel.app/panel.html) · [VPS setup](docs/vps.md) · [API and adapters](docs/architecture.md) · [MIT](LICENSE)

## Choose a runtime

| Runtime                               | Entry point                                        | Data                                                       |
| ------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------- |
| VPS example                           | [Docker Compose](deploy/compose.yaml) with Fastify | PostgreSQL 17 in a persistent volume                       |
| Local server or existing installation | `npm start`                                        | SQLite at `~/.kastin-assistant/settings.sqlite` by default |
| Static demo                           | Serve only `dist/`                                 | Three fictional catalogs and in-memory accounts            |

One Fastify 5 server runs on Node.js 24 with SQLite or PostgreSQL. The TypeScript API, account permissions and database layer share one lockfile. The dashboard opens at `/` or `/manage.html`. [Private plugins](docs/plugins.md) can add authenticated routes or supply an installation-wide model without changing the engine.

## Start locally

Use Node.js 24 and run these commands from the repository root.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run user:add -- alex
npm start
```

Save the printed token privately. Open [the dashboard](http://127.0.0.1:8080/manage.html), enter the token and create a project called `my-studio` with the `studio` catalog. Select **Project settings** for the preview and embed code. **Public sources** shows which fields the assistant can read.

```html
<script
  defer
  src="https://assistant.example.org/embed.js"
  data-site="my-studio"
></script>
```

Use the origin of your installation. The script opens the widget in an iframe. Only enable display capture for origins you trust. A visitor can attach an annotated screenshot locally without sending it to the server.

For a new VPS, follow [the Compose and GitHub Actions guide](docs/vps.md). It covers secret generation, first login, updates, backups and a manual deploy example. Existing SQLite users can keep the same file. Switching database drivers does not move data.

## Source layout

| Directory                | Responsibility                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------ |
| [backend/](backend/)     | Fastify API, typed plugin contract, SQL, model providers, CLI worker and mail        |
| [core/](core/)           | OpenAPI compiler, public field selection, answer formatting, profiles and role rules |
| [dashboard/](dashboard/) | Project picker, settings, sharing, usage, sources and authenticated HTTP adapter     |
| [web-chat/](web-chat/)   | Embed script, chat UI, local drawing and opt-in model adapter                        |
| [demo/](demo/)           | Landing page, example website, fictional records and browser adapters                |
| [scripts/](scripts/)     | Static build, account commands and mail checks                                       |
| [deploy/](deploy/)       | Container build, local database setup and an inactive deployment example             |

Read [the developer guide](docs/architecture.md) to add an adapter or extend the engine in a separate application. [Source configuration, providers and mail](docs/self-host.md) and [project access](docs/project-access.md) cover installation settings.

## Explore the demo without credentials

```sh
npm run build -- --demo-only
python3 -m http.server 8081 --bind 127.0.0.1 --directory dist
```

Open [the demo](http://127.0.0.1:8081/). The demo previews the operator panel and chat interface without an AI model. Click a listed question or type it as shown, for example “Can I get my money back?”. Each question has a preset answer with a source link. Other questions get a reminder to use the list. To use AI, [connect your own model on your server](docs/self-host.md). Use the paperclip beside the question field to draw or mark up a screenshot.

Sign in at [the demo panel](http://127.0.0.1:8081/panel.html) with **demo / demo**. Switch accounts, edit a project and try its widget. Costs, conversations and cases are synthetic. Reloading or signing out clears edits.

The demo never sends questions, sign-in input, drawings or screenshots to a server. It uses no cookies or browser storage. The host still receives normal page and source requests. Treat every file in `dist/` as public.

On a self-hosted server, explicit model selection sends the typed question and approved topic titles to the installation provider. The API stores daily usage totals. There is no transcript store or live case inbox. Mail has its own [retention rules](docs/self-host.md#dedicated-bot-mailbox).

## Development checks

```sh
npm run --silent openapi
npm run catalog -- examples/workshop.json --read-only
npm run demo
npx playwright-core install chromium
npm run test:ui
npm run test:access-ui
```

The browser tests use the last build. Run `npm run build` first. The [CI jobs](.github/workflows/check.yml) also run PostgreSQL and an IMAP/SMTP round trip with disposable services. See [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md).

## Reading and retrying in chat

Open the [studio example](https://kastin-asystent-ai.vercel.app/studio.html) and choose **Open chat**. On a tablet or desktop, choose **Full screen**, scroll to a reply and choose **Restore chat**. The chat keeps your place. On phones the chat fills the screen. The question field and send button adjust to the space above the keyboard.

If the connection fails, choose **Try again**. You can keep typing while you wait. A retry leaves your newer draft in place and shows the original question once. Closing and reopening the chat keeps the conversation in the current page. Reloading clears it.

## Project history

[Version 1.6.0](docs/releases/v1.6.0.md) adds full screen, keyboard support on small screens and retries for failed questions.

Version 1.5.0 adds Fastify, the TypeScript plugin API, PostgreSQL and Docker Compose. The dashboard and widget use separate adapters for the static demo and live service. The table covers earlier releases.

| Release                                                                     | Available features                                                                                                              |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| [1.0.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.0.0) | Local API catalog and email threading helpers                                                                                   |
| [1.1.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.1.0) | Read-only catalog filtering and field selection                                                                                 |
| [1.2.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.2.0) | Self-hosted widget, two fictional public API sources and read-only demo panel                                                   |
| [1.3.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.3.0) | Configurable API and page sources, local image annotations, project workspace and optional self-hosted model and email services |
| [1.4.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.4.0) | Administrator workspace, account directory, project sharing and a role-switching demo                                           |
