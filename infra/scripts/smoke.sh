#!/usr/bin/env bash
# Smoke test: play one turn against the live site of a stage in Chromium.
# Usage: [STAGE=dev|prod] infra/scripts/smoke.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

case "${STAGE:-prod}" in
  prod)
    PROD_URL="https://spanish-diplomacy.nicholas-hubbard.com/" exec npx playwright test e2e/production.spec.ts --project=chromium ;;
  dev)
    # Behind the dev gate: sign a cookie with the private key and hand it to Playwright.
    storage="$(mktemp -d)/gate-storage.json"
    node infra/scripts/gate-cookies.mjs storage "$storage"
    GATE_STORAGE_STATE="$storage" PROD_URL="https://dev.spanish-diplomacy.nicholas-hubbard.com/" \
      exec npx playwright test -c infra/scripts/playwright.gated.config.ts e2e/production.spec.ts --project=chromium ;;
  *) echo "STAGE must be dev or prod" >&2; exit 1 ;;
esac
