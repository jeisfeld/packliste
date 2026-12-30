#!/usr/bin/env bash
set -euo pipefail

: "${PACKLISTE_CONFIG:?PACKLISTE_CONFIG muss auf die private Entwicklungskonfiguration zeigen}"
project=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
sandbox=$(mktemp -d)
trap 'rm -rf -- "$sandbox"' EXIT
mkdir -p "$sandbox/root" "$sandbox/sessions"
ln -s "$project/web" "$sandbox/root/packliste"

echo "Lokaler Entwicklungsserver: http://127.0.0.1:${1:-8765}/packliste/"
echo "Temporärer DocumentRoot und Sitzungen: $sandbox"
php -d "session.save_path=$sandbox/sessions" -S "127.0.0.1:${1:-8765}" -t "$sandbox/root" "$project/bin/local-router.php"
