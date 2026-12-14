# Security policy

Security fixes target the latest public release. Report a suspected vulnerability through [private vulnerability reporting](https://github.com/KASTINpl/kastin-asystent-ai/security/advisories/new). If the form is unavailable, contact the maintainer at kastin@kastin.pl. Use synthetic examples and keep credentials and personal information out of reports.

Self-hosted installations check project access on the server for each request. Use the role command only on the server. Keep account tokens outside the repository. The public demo role switcher uses fictional records and provides no account authentication.

## Server extensions

Only installation administrators should configure [server plugins](docs/plugins.md). A plugin runs with the same process, file and network access as the server. Review and pin its code. Fastify scopes isolate routes, not untrusted code. Keep plugin files and dependencies outside the checkout, browser builds and Docker build context.

Run `npm audit` and `npm run typecheck` before an upgrade. Test access revocation with each extension. Run `npm test` with synthetic fixtures only.

Keep server configuration, tokens, database dumps and logs outside the repository. Never attach a production catalog or a real conversation to an issue. The example workflow is inactive until copied into a deployment repository.
