#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Ошибка: не найден Node.js (нужна версия 20+)." >&2
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Устанавливаем зависимости npm install..."
  npm install
fi

if [ "${1:-}" = "--https" ]; then
  npm run dev:local:https
else
  npm run dev:local
fi
