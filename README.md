# Kastin - Virtual AI Assistant

**Kastin - Wirtualny asystent AI** lets website visitors ask about the public facts a site operator chooses to share. Try the opening hours, services or location of a fictional bicycle workshop. Each supported answer links to the JSON that supplied it.

[Try the widget](https://kastin-asystent-ai.vercel.app/) · [Open the demo panel](https://kastin-asystent-ai.vercel.app/panel.html) · [Report a bug](https://github.com/KASTINpl/kastin-asystent-ai/issues/new/choose) · [MIT license](LICENSE)

## Try the public demo

1. Ask the workshop “When are you open?” and follow its source link.
2. Visit the [pottery studio](https://kastin-asystent-ai.vercel.app/studio.html) and open its embedded chat. The same widget reads a separate fictional API response.
3. Enter **demo** as both login and password in the operator panel. Browse three synthetic conversations. The sign-in is a public walkthrough, not an access control for private data.

The widget matches topics locally. No model or API key is required. Each site has a fixed public JSON endpoint. The widget reads approved fields using the same projection helper as the CLI example. Unsupported questions get an explicit fallback.

## Privacy

The widget keeps the conversation in the page DOM. It sends no question, transcript or login input to a server and uses no cookies or browser storage. Reloading clears the conversation. The panel always shows built-in fictional examples. Your host still receives normal HTTP requests for the page, assets and public data and may keep access logs. Publish only public data at the source endpoint. Browser-side field selection cannot protect private fields in a public response.

## Self-host and embed

Use Node.js 24 and npm to build the static application:

```sh
npm ci
npm test
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open `http://localhost:8080`. For deployment on your dedicated server, copy the **contents of dist/** to the root of an HTTPS static site served by Nginx, Caddy or another web server. Serve JavaScript modules with a JavaScript MIME type. No application server or database is required. Configure your frame embedding policy for the websites you allow.

Add the launcher to a host page, replacing the sample origin with your own:

```html
<script
  defer
  src="https://assistant.example.org/embed.js"
  data-site="workshop"
></script>
```

The host page must permit the script and iframe origin in its content security policy. The script creates an accessible dialog. Use `data-site="studio"` for the second fixture. To adapt the sources, change the public records in `site/api/` and the approved schema, topics and site selection in `site/widget.js`, then rebuild. Never include secrets in those files.

## Developer toolkit

```sh
npm run catalog -- examples/workshop.json --read-only
npm run demo
```

The CLI reads a trusted local OpenAPI schema in JSON or YAML. The email threading helpers build reply subjects and bounded References headers. They do not connect to a mailbox.

Browser tests exercise the widget, privacy behavior, script embed and demo panel. After building, run `npx playwright-core install chromium` and `npm run test:ui`. Set `DEMO_URL` to test an existing deployment. CI runs the unit and browser tests and a dependency audit. Dependabot checks npm and GitHub Actions weekly.

## Project history

Development started privately in September 2026. The original widget, API integration and email worker followed in October. Selected source changes retain their original author dates. Public tags mark actual releases of the extracted project.

| Release                                                                     | Available features                                                            |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [1.0.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.0.0) | Local API catalog and email threading helpers                                 |
| [1.1.0](https://github.com/KASTINpl/kastin-asystent-ai/releases/tag/v1.1.0) | Read-only catalog filtering and field selection                               |
| 1.2.0                                                                       | Self-hosted widget, two fictional public API sources and read-only demo panel |

## Roadmap

Future work includes optional model and bot-mailbox adapters, storefront catalog integrations, a React wrapper for the widget, and a backend integration for website contact forms. These features are planned. The current public application can be used without connecting accounts or processing real correspondence.

See [contribution guidance](CONTRIBUTING.md) and [security reporting](SECURITY.md). Original code and documentation are MIT licensed. Third-party dependencies retain their own licenses.
