#!/usr/bin/env bash
# Ensayo real, en un repositorio temporal, de que gitleaks encuentra una clave
# nueva y otra escrita al fusionar. Las claves son falsas y se crean al vuelo.
set -euo pipefail
RAIZ=$(cd "$(dirname "$0")/.." && pwd)
DIR=$(mktemp -d); trap 'rm -rf "$DIR"' EXIT
cd "$DIR"; git init -q -b principal
git config user.name Prueba; git config user.email prueba@example.test
falsa() { printf 'token = "ghp_%s"\n' "$(node -p 'require("crypto").randomBytes(64).toString("base64").replace(/[^a-zA-Z0-9]/g,"").slice(0,36)')"; }
guarda() { git add -A; git commit -q -m "$1"; git rev-parse HEAD; }
busca() { # evento base cabeza → 0 si está limpio, 42 si hay claves; otra cosa es un error
  local opciones; opciones=$(EVENTO=$1 BASE_SHA=$2 HEAD_SHA=$3 node "$RAIZ/scripts/rango-secretos.mjs") || return 1
  gitleaks detect --source . --redact --no-banner --log-level error --exit-code 42 --log-opts="$opciones"
}
espera() { # resultado descripción evento base cabeza
  local quiere=$1 texto=$2 sale=0; shift 2
  busca "$@" >/dev/null || sale=$?
  if [ "$sale" != "$quiere" ]; then echo "::error::Ensayo de gitleaks: $texto (salida $sale, se esperaba $quiere)"; exit 1; fi
  echo "bien: $texto"
}
falsa > antigua.txt; guarda antigua >/dev/null
echo a > a.txt; BASE=$(guarda base)
echo b > b.txt; LIMPIO=$(guarda limpio)
espera 42 'la revisión completa encuentra una clave antigua' schedule '' ''
falsa > nueva.txt; NUEVA=$(guarda nueva)
espera 0 'un cambio limpio pasa' pull_request "$BASE" "$LIMPIO"
espera 42 'una clave nueva en un PR se detecta' pull_request "$BASE" "$NUEVA"
espera 42 'una clave nueva en un push se detecta' push "$LIMPIO" "$NUEVA"
git checkout -q -b rama "$BASE"; echo c > c.txt; guarda rama >/dev/null
git merge -q --no-commit --no-ff "$LIMPIO"; falsa > fusion.txt; FUSION=$(guarda fusion)
espera 42 'una clave escrita al fusionar se detecta' pull_request "$BASE" "$FUSION"
