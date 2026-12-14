# VPS installation

Use a dedicated Linux host with Docker Compose v2 and OpenSSL. Run commands from a reviewed checkout. Only the API listens on loopback. Put an HTTPS proxy in front of it. Read [the security policy](../SECURITY.md) before exposing the API.

## Start the stack

```sh
install -d -m 700 "$HOME/.config/kastin"
./deploy/generate-env.sh "$HOME/.config/kastin/app.env"
export KASTIN_ENV="$HOME/.config/kastin/app.env"
kastin_compose() {
  docker compose -p kastin --env-file "$KASTIN_ENV" -f deploy/compose.yaml "$@"
}
kastin_compose up -d --build --wait
curl -fsS http://127.0.0.1:8080/health
kastin_compose exec api node scripts/add-user.mjs alex
kastin_compose exec api node scripts/user-role.mjs alex admin
```

Save the token from the account command in a password manager. Skip promotion for regular users. The dashboard opens at `/`. Create a project against a sample catalog or [mount your own public sources](self-host.md#add-a-public-source). Keep the environment file for subsequent starts. The generator refuses to overwrite an existing file.

The Compose file starts a dedicated PostgreSQL database and creates an application role on first initialization. Only the database container gets the database administrator password. Application data lives in the `kastin` schema. The database has no published host port. Use the same Compose project name on every update.

The API runs as the Node user with the model disabled. See [the plugin guide](plugins.md) to mount trusted extensions. Provide optional settings through a local Compose override outside the checkout. The Compose environment file supplies substitutions for the variables named in the YAML. Other variables need explicit mapping to a service. Keep the mailbox and CLI workers separate from the web process.

For an existing PostgreSQL server, use a dedicated empty database owned by the application role. Run `npm ci`, `npm run typecheck` and `npm run build` on Node.js 24. Inject these variables through the service manager and run `npm start`.

| Variable          | Meaning                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `KASTIN_DATABASE` | `postgres` for Fastify, CLI commands and mail                                                                    |
| `DATABASE_URL`    | PostgreSQL URL with user, password, host and database name. Encode reserved characters. Leave out query options. |
| `DATABASE_TLS`    | Certificate verification by default. The example uses `off` only on its private Compose network.                 |
| `HOST`, `PORT`    | Defaults are `127.0.0.1` and `8080`. In Compose, `KASTIN_PORT` changes the host port.                            |

Use the same database settings for the CLI and mail worker. Do not mix SQLite and PostgreSQL on one installation. There is no automatic conversion from SQLite.

## Network and operations

Forward the full origin to `127.0.0.1:8080` including `/service/`, `/api/`, `/extensions/` and `/widget.html`. Set request size, connection and rate limits at the proxy, especially for sign-in and model calls. Avoid logging tokens, query strings, bodies and full request URLs. Restrict dashboard access at the proxy where possible. If you set a frame policy, allow your customer sites to frame only the widget. Never publish the checkout or the database. The health endpoint confirms the HTTP listener is ready. Test an authenticated project listing after upgrades.

Back up the environment file, mounted catalog and PostgreSQL data separately. Use private storage outside the checkout. For example, with the function above in the same shell, run the following before an upgrade.

```sh
umask 077
kastin_compose exec -T database pg_dump -U postgres -Fc kastin > "$HOME/kastin-$(date +%Y%m%d-%H%M%S).dump"
```

Test restores on a separate database with the application role present. Deploy the reviewed version with `kastin_compose up -d --build --wait`. Check login and the widget. If an upgrade fails, return to the previous version and restore a matching backup if the schema changed. Keep the named volume. Removing it destroys database contents. Editing the environment file alone does not rotate existing PostgreSQL passwords.

## Optional manual GitHub deployment

The [workflow example](../deploy/github-actions.yml.example) is inactive. Use a private deployment repository or fork with a protected `main` branch and a protected `vps` environment. Review changes before approving a deployment. The example assumes a dedicated Linux account, a clean disposable checkout and a single target per key.

1. Clone the approved repository into `/srv/kastin/checkout` on the VPS. Give the deploy account read access to that remote and write access to the checkout, lock file and release directories. Install [receive.sh](../deploy/receive.sh) outside the checkout as a root-owned executable at `/usr/local/bin/kastin-receive`. It accepts only the current main commit and checks ancestry.
2. Choose **demo** or **api**. For the demo, install Node.js 24, create `/srv/kastin/releases` and point the HTTPS server at `/srv/kastin/current`. Allow it to traverse the parent directories. The script switches this link after building the static files. For the API, use a dedicated host or rootless Docker, place the generated environment file at `/srv/kastin/app.env` with mode 0600 and complete the initial installation there. Docker access is privileged. Back up before updates.
3. Create a dedicated SSH key for this one target. Restrict its public key in the deploy account's `authorized_keys` with the following prefix. For the API replace `demo` with `api`. Never use an interactive administrator key.

   ```text
   restrict,command="/usr/local/bin/kastin-receive demo" ssh-ed25519 PUBLIC_KEY_PLACEHOLDER
   ```

4. Configure environment secrets `DEPLOY_KEY` (private deployment key), `DEPLOY_TARGET` (such as `deploy@vps.example.org`) and `DEPLOY_KNOWN_HOSTS` (the complete host key line checked through a trusted channel). Database, provider and mailbox secrets stay on the VPS.
5. Copy the example to `.github/workflows/deploy.yml` in that repository. Run it manually on `main` after CI passes. The check job has no deploy secrets. The deployment job sends only the commit SHA. A newer main commit causes the receiver to stop. After a successful demo deployment, check the page and a sample answer. For the API, check `/health`, project access and a public widget.

For a demo rollback, repoint `current` to an earlier release directory on the VPS. Keep server-specific changes outside the clean checkout.
