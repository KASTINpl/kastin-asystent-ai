# Private server plugins

Keep an extension in its own repository. An installation administrator selects the exact entry files. The server never scans a directory or accepts a module name from a web request.

## Try a local extension

Start from [the example](../examples/plugin.ts). It exposes one authenticated route and a local classifier for opening hours. Run the following in a built checkout on Node.js 24.

```sh
plugin_dir=$(mktemp -d)
cp examples/plugin.ts "$plugin_dir/opening-hours.ts"
export KASTIN_PLUGINS="$(node -p 'JSON.stringify([process.argv[1]])' "$plugin_dir/opening-hours.ts")"
export KASTIN_PROVIDER=plugin:opening-hours
npm start
```

Sign in with an account on your own installation. Create a project using the studio catalog. The widget asks for consent before passing a typed question to the selected classifier. The example runs locally. A private implementation may call a provider, so describe its data policy to your users.

To try the route, call `GET /extensions/opening-hours/projects/<project-id>` with your account bearer token. An authenticated user with access sees the project ID and role. A missing token returns 401. A revoked grant returns 404 on the next request. The [integration test](../test/plugins.test.mjs) covers both cases.

## Contract

The default export implements [EnginePlugin](../backend/extensions.ts). The current `apiVersion` is 1. The ID starts with a lowercase letter and may contain lowercase letters, digits and hyphens, up to 40 characters. Export at least one of the following functions.

| Function                           | Contract                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `async routes(server, context)`    | Register relative Fastify routes. The engine adds `/extensions/<id>` and checks account tokens.               |
| `async classify(question, titles)` | Return `{ title, input, output }` with one exact allowed title or null and non-negative integer token counts. |

For an account route use `context.account(request)`. For every project request call `await context.project(request, id)`. It returns only the ID, name and current access level. **Authentication alone does not grant project access.** Check the returned role before a change. For writes, enforce permissions again in the transaction that changes the data. Use a separate schema and migrations for plugin data. Avoid storing questions, raw requests, tokens and customer identifiers in logs.

The engine validates the selected classifier's output and enforces the same request budgets as other providers. Set provider timeouts and spending caps in the plugin. Only `KASTIN_PROVIDER=plugin:<id>` activates a plugin classifier. Leave the provider unset for offline matching. Removing a plugin requires removing its entry and any provider selection, then restarting the service.

## Packaging and deployment

- Use an absolute path to a trusted ESM `.mjs` or Node-compatible `.ts` entry outside the checkout. The loader checks the real path. Duplicate IDs, unknown API versions and missing providers stop startup.
- In the downstream repository, point the example's type-only import at the matching engine checkout. Type imports disappear at runtime. Ship external libraries with the plugin or bundle it as ESM. Use a pinned engine release in CI.
- Plugins run inside the server and can read its environment. Treat plugin authors as server operators. Fastify scopes provide separate route prefixes and hooks. They offer no sandbox. Configure outbound access and credentials on the server.
- For Docker Compose, keep the following override in a private file outside the engine repository. Mount reviewed code read-only and make it readable by the container user.

```yaml
services:
  api:
    volumes:
      - /srv/kastin/extensions:/opt/extensions:ro
    environment:
      KASTIN_PLUGINS: '["/opt/extensions/opening-hours.ts"]'
      KASTIN_PROVIDER: plugin:opening-hours
```

Pass the override after the base file with `-f deploy/compose.yaml -f /srv/kastin/extensions.yaml`. The [VPS example](vps.md) uses no plugins by default. Keep the same override during updates. Test login, access revocation, provider failure and shutdown before deploying a new extension.
