# Kastin - Virtual AI Assistant

**Kastin - Wirtualny asystent AI** is a project for answering website visitors' questions from API data selected by the site operator. The first public releases contain standalone TypeScript modules from an application developed privately since September 2026.

## What you can run

This release includes a local OpenAPI catalog reader and email threading helpers. Use the catalog to inspect the operations and response fields in a trusted JSON or YAML schema. The email helpers build reply subjects and References headers. Neither component opens a network connection or stores messages.

## Try it

With Node.js 24 and npm installed, run:

```sh
npm ci
npm test
npm run catalog -- examples/workshop.json --read-only
npm run demo
```

The filtered catalog lists `GET /opening-hours`. The demo reads the workshop fixture, selects its approved opening and closing times, and prints an answer with its source operation. Both commands run offline after installation. Omit `--read-only` to inspect all operations. Catalog inspection never executes an operation.

## Releases

| Release | Scope |
| --- | --- |
| [1.0.0](../../releases/tag/v1.0.0) | Local API catalog and email threading helpers |
| [1.1.0](../../releases/tag/v1.1.0) | Read-only catalog filtering and a fictional workshop example with a field allowlist |

## History

The original application started in September 2026. Its web widget, API integration and email worker were added in October. This repository preserves the author dates of selected source changes. The public commit subjects describe the exported changes. Tags and GitHub Releases mark publication of the standalone editions.

## Planned application

- An embeddable chat widget that answers from approved GET operations and explicitly selected public response fields.
- A dedicated bot mailbox with optional IMAP input and SMTP replies under the operator's control.
- An optional model provider chosen by the operator.
- A read-only operator panel and example websites for a hosted demo using synthetic conversations.

The current release is a developer toolkit. Live chat, mailbox connections, model inference and the hosted demo are planned work. Real mail may contain personal data even when the recipient is a new bot mailbox. Use only synthetic messages in project demos and tests.

## License

The project code is available under the [MIT license](LICENSE). The YAML parser retains its [ISC license](https://github.com/eemeli/yaml/blob/main/LICENSE).
