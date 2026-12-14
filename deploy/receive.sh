#!/bin/sh
set -eu
umask 022
cd /srv/kastin/checkout
exec 9>/srv/kastin/deploy.lock
flock -n 9
sha=${SSH_ORIGINAL_COMMAND:-}
case "$sha" in
  ""|*[!0-9a-f]*) exit 1 ;;
esac
test "${#sha}" = 40
test -z "$(git status --porcelain)"
git fetch --quiet --no-tags origin refs/heads/main
test "$(git rev-parse FETCH_HEAD)" = "$sha"
git merge-base --is-ancestor HEAD "$sha"
git switch --quiet --detach "$sha"
case "${1:-}" in
  demo)
    npm ci --ignore-scripts
    npm run build -- --demo-only
    dest=/srv/kastin/releases/$sha
    test ! -e "$dest"
    cp -R dist "$dest"
    chmod -R u=rwX,go=rX "$dest"
    ln -s "$dest" /srv/kastin/next
    mv -Tf /srv/kastin/next /srv/kastin/current
    ;;
  api)
    docker compose -p kastin --env-file /srv/kastin/app.env -f deploy/compose.yaml up -d --wait --build
    ;;
  *) exit 1 ;;
esac
