#!/usr/bin/env bash
# Dye test: proves a commit reached production. It waits until the live index.html carries
# <meta name="build-commit" content="SHA">, then checks that every script and stylesheet it
# references is served.
#
# Usage: [STAGE=dev|prod] infra/scripts/check-deployed-commit.sh [sha] [site-url]
#   sha       defaults to $GITHUB_SHA, else git HEAD
#   site-url  defaults to the stage's site (prod: https://spanish-diplomacy.nicholas-hubbard.com/,
#             dev: https://dev.spanish-diplomacy.nicholas-hubbard.com/)
# The dev site is behind a Google sign-in, so STAGE=dev sends a signed cookie minted by
# gate-cookies.mjs (needs DEV_GATE_PRIVATE_KEY and the stack outputs file).
set -euo pipefail

expected="${1:-${GITHUB_SHA:-$(git rev-parse HEAD)}}"
stage="${STAGE:-prod}"
case "$stage" in
  prod) default_site="https://spanish-diplomacy.nicholas-hubbard.com/" ;;
  dev) default_site="https://dev.spanish-diplomacy.nicholas-hubbard.com/" ;;
  *) echo "STAGE must be dev or prod" >&2; exit 1 ;;
esac
site="${2:-$default_site}"
site="${site%/}"
curl_args=(-fsS)
if [[ "$stage" == dev ]]; then
  curl_args+=(-H "Cookie: $(node "$(dirname "${BASH_SOURCE[0]}")/gate-cookies.mjs" header)")
fi
attempts=30 # 30 x 10 s = 5 minutes

for ((i = 1; i <= attempts; i++)); do
  html="$(curl "${curl_args[@]}" "$site/" || true)"
  served="$(sed -nE 's/.*<meta name="build-commit" content="([^"]*)".*/\1/p' <<<"$html" | head -1)"
  if [[ "$served" == "$expected" ]]; then
    echo "Live site serves commit $served"
    break
  fi
  echo "Attempt $i/$attempts: live site serves '${served:-nothing}', waiting for $expected"
  if ((i == attempts)); then
    echo "Live site never served commit $expected" >&2
    exit 1
  fi
  sleep 10
done

# The service worker must be this commit's (its cache name carries the first 12 characters of the
# commit) and must never be cached, or installed copies would not update.
sw_headers="$(mktemp)"
sw="$(curl "${curl_args[@]}" -D "$sw_headers" "$site/sw.js")" || { echo "/sw.js is not served" >&2; exit 1; }
grep -q "sd-${expected:0:12}" <<<"$sw" || { echo "/sw.js does not contain sd-${expected:0:12}" >&2; exit 1; }
grep -qi '^cache-control:[[:space:]]*no-cache' "$sw_headers" || { echo "/sw.js is not served with cache-control: no-cache" >&2; cat "$sw_headers" >&2; exit 1; }
echo "200 /sw.js (commit ${expected:0:12}, no-cache)"

# Every asset the new HTML points at must exist; a partial upload would fail here.
assets="$(grep -oE '(src|href)="/assets/[^"]+"' <<<"$html" | sed -E 's/^(src|href)="([^"]+)"$/\2/' | sort -u)"
[[ -n "$assets" ]] || { echo "No /assets/ references found in index.html" >&2; exit 1; }
count=0
while read -r path; do
  status="$(curl "${curl_args[@]/-fsS/-s}" -o /dev/null -w '%{http_code}' "$site$path")"
  echo "$status $path"
  [[ "$status" == "200" ]] || { echo "Asset $path returned $status" >&2; exit 1; }
  count=$((count + 1))
done <<<"$assets"
echo "Dye test passed: commit $expected is live with all $count referenced assets."
