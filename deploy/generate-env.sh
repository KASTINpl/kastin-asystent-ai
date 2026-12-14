#!/bin/sh
set -eu
umask 077
file=${1:?Pass a new absolute file path outside the checkout}
case "$file" in
  /*) ;;
  *) exit 1 ;;
esac
set -C
{
  for key in DB_ADMIN_PASSWORD DB_PASSWORD; do
    value=$(openssl rand -hex 32)
    printf '%s=%s\n' "$key" "$value"
  done
} > "$file"
