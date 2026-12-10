# Kastin - Virtual AI Assistant

**Kastin - Wirtualny asystent AI** lets website visitors ask about the public facts a site operator chooses to share. Explore Saturday classes at a fictional pottery school. Each supported answer links to a published record or a paragraph in the school handbook.

[Try the widget](https://kastin-asystent-ai.vercel.app/) · [Open the demo panel](https://kastin-asystent-ai.vercel.app/panel.html) · [Report a bug](https://github.com/KASTINpl/kastin-asystent-ai/issues/new/choose) · [MIT license](LICENSE)

## Try the pottery school

Open [Clay House Studio](https://kastin-asystent-ai.vercel.app/studio.html) and choose **Open chat**. Ask about Saturday classes. Compare the times and prices, then follow the cancellation policy to its paragraph on the studio page. Choose **Screenshot or drawing** to mark a sample screenshot or a window you select. Attach the image locally and reload to clear it.

In the [demo workspace](https://kastin-asystent-ai.vercel.app/panel.html), sign in with **demo / demo**. Explore a seven-day cost dashboard, conversations and cases. Switch projects, generate an illustrated avatar and reply opening, and preview an email template. The public sources view runs the same reads as the widget. The costs, people, cases and inbox are fictional. Project edits disappear on sign-out or reload.

### Try project sharing

Choose **Alex** in the demo account switcher and open **Project access** for Clay House Studio. Give Tara **Read and write**, then switch to Tara and edit the assistant. Return to Alex and remove the grant. The studio disappears from Tara's workspace, while the administrator still sees all projects. The [permissions guide](docs/project-access.md) covers the roles and setup on your own server.

## What runs where

|                 | Hosted demo                                                                            | Dedicated server                                                                                |
| --------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Public answers  | Three configured projects, OpenAPI reads, lists, source links and marked HTML sections | Same widget with optional live reads from approved HTTPS origins                                |
| Projects        | Temporary settings and fictional users                                                 | Individual accounts, multiple assistants, read-only or editable shares and administrator access |
| Model           | Local topic matching, no account                                                       | Administrator selects one installation-wide provider: OpenAI, Codex CLI or Claude Code CLI      |
| Mail            | Plain-text template preview                                                            | Optional IMAP/SMTP bot with approved senders and threaded replies                               |
| Inbox and cases | Interactive fictional examples                                                         | Demo examples only, no transcript store                                                         |

## Privacy

The public demo never sends questions, sign-in input, screenshots or drawings to a server. It uses no cookies or browser storage. The host still receives normal requests for pages and public sources. Any file published with the static site can be read by visitors.

On a self-hosted installation a visitor can opt in to model-based topic selection. This sends their question to the installation provider. The mailbox is a separate channel with its own retention policy. See the [deployment and privacy guide](docs/self-host.md) before enabling either option.

## Self-host and embed

Use Node.js 24. Build and serve the demo locally:

```sh
npm ci
npm test
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Serve the contents of `dist/` over HTTPS on your own server. To enable the optional service, follow the [self-hosting guide](docs/self-host.md). The demo login is public. Self-hosted users and administrators use a separate workspace at `/manage.html`.

```html
<script
  defer
  src="https://assistant.example.org/embed.js"
  data-site="studio"
></script>
```

Set your host's embedding and display capture policies for the origins you trust. Capture needs browser support, HTTPS and the visitor's permission. A sample screenshot and a blank canvas are available without screen access. Images are never sent to a model.

## Source catalog and tests

Add a project and schema under [projects/](projects/), choose approved GET fields or a public HTML section, and rebuild. The widget and panel use the compiled catalog. Try the third example at [the garden widget](https://kastin-asystent-ai.vercel.app/widget.html?site=garden). A self-hosted administrator can also configure a live public API origin. The operator never puts a model key in the widget or in an individual project.

```sh
npm run catalog -- examples/workshop.json --read-only
npm run demo
npx playwright-core install chromium
npm run test:ui
npm run test:access-ui
```

CI covers field selection, role changes, revocation, project isolation, model and worker contracts, the widget, screenshots, panel settings, and a local IMAP/SMTP round trip. Dependabot checks npm and GitHub Actions weekly.

## Project history

Development started privately in September 2026. The original widget, API integration and email worker followed in October. Selected source changes retain their original author dates. Public tags mark actual releases of the extracted project.

| Release                                                                     | Available features                                                                                                              |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| [1.0.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.0.0) | Local API catalog and email threading helpers                                                                                   |
| [1.1.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.1.0) | Read-only catalog filtering and field selection                                                                                 |
| [1.2.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.2.0) | Self-hosted widget, two fictional public API sources and read-only demo panel                                                   |
| [1.3.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.3.0) | Configurable API and page sources, local image annotations, project workspace and optional self-hosted model and email services |
| [1.4.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.4.0) | Administrator workspace, account directory, project sharing and a role-switching demo                                           |

## Roadmap

Future work includes storefront catalog integrations, a React wrapper for the widget and a backend integration for website contact forms. These features are planned. The current public application can be used without connecting accounts or processing real correspondence.

See [contribution guidance](CONTRIBUTING.md) and [security reporting](SECURITY.md). Original code and documentation are MIT licensed. Third-party dependencies retain their own licenses.
