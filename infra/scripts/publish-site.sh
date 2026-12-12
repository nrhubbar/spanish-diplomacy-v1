#!/usr/bin/env bash
# Upload build/dist to the site bucket and refresh the HTML at the edge.
#
# Usage: [STAGE=dev|prod] infra/scripts/publish-site.sh [outputs-file] [dist-dir]
#   STAGE         which stage's site stack to publish to; defaults to prod
#   outputs-file  defaults to infra/cdk-outputs.json (written by `npm run deploy` in infra/)
#   dist-dir      defaults to build/dist
#
# Order matters: hashed files, then HTML, then /sw.js and /manifest.webmanifest LAST, so a visitor
# mid-deploy never gets a new worker with old HTML.
# Hashed files are immutable, so they go first with a one-year cache; HTML goes last with
# no-cache (as are /sw.js and /manifest.webmanifest, whose names never change) so a visitor never gets HTML that points at chunks not uploaded yet. Nothing is
# deleted: a player mid-session can still lazy-load the previous release's chunks.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
outputs="${1:-$repo_root/infra/cdk-outputs.json}"
dist="${2:-$repo_root/build/dist}"

[[ -f "$outputs" ]] || { echo "Missing $outputs; run the CDK deploy first." >&2; exit 1; }
[[ -f "$dist/index.html" ]] || { echo "Missing $dist/index.html; run npm run build first." >&2; exit 1; }

# Guard against shipping Git LFS pointer files instead of images and audio (a checkout without LFS).
if grep -rlq --include='*.webp' --include='*.png' --include='*.ico' --include='*.ogg' --include='*.m4a' --include='*.mp3' '^version https://git-lfs' "$dist"; then
  echo "build output contains Git LFS pointer files; run git lfs pull and rebuild." >&2
  exit 1
fi

case "${STAGE:-prod}" in
  prod) stack=SpanishDiplomacySite ;;
  dev) stack=SpanishDiplomacyDevSite ;;
  *) echo "STAGE must be dev or prod" >&2; exit 1 ;;
esac
read_output() { node -e 'const o=require(process.argv[1])[process.argv[2]]; process.stdout.write(o[process.argv[3]])' "$outputs" "$stack" "$1"; }
bucket="$(read_output BucketName)"
distribution="$(read_output DistributionId)"

echo "Publishing $dist to s3://$bucket (distribution $distribution)"
immutable='public, max-age=31536000, immutable'
# Audio types are named, not guessed: Python's table calls .m4a audio/mp4a-latm, which browsers may
# refuse. Audio goes up as it is: it is compressed already, and CloudFront's list leaves it alone, so
# byte ranges (seeking and streaming) work end to end.
for audio in ogg:audio/ogg m4a:audio/mp4 mp3:audio/mpeg; do
  aws s3 sync "$dist" "s3://$bucket" --exclude '*' --include "*.${audio%%:*}" \
    --content-type "${audio#*:}" --cache-control "$immutable" --no-progress
done
# The service worker and manifest keep their names across releases, so they must not be immutable.
# Source maps are built but never published: they stay in the CI artifact (the build references none).
aws s3 sync "$dist" "s3://$bucket" --exclude '*.map' --exclude '*.html' --exclude '*.ogg' --exclude '*.m4a' --exclude '*.mp3' \
  --exclude 'sw.js' --exclude 'manifest.webmanifest' --exclude 'icons/*' --cache-control "$immutable" --no-progress
# Icons keep their names across releases, so they get a short cache, not immutable.
aws s3 sync "$dist" "s3://$bucket" --exclude '*' --include 'icons/*' \
  --cache-control 'public, max-age=3600' --no-progress
aws s3 sync "$dist" "s3://$bucket" --exclude '*' --include '*.html' \
  --cache-control 'no-cache' --content-type 'text/html; charset=utf-8' --no-progress
for root_file in sw.js:application/javascript manifest.webmanifest:application/manifest+json; do
  if [[ -f "$dist/${root_file%%:*}" ]]; then
    aws s3 cp "$dist/${root_file%%:*}" "s3://$bucket/${root_file%%:*}" \
      --cache-control 'no-cache' --content-type "${root_file#*:}" --no-progress
  fi
done

invalidation="$(aws cloudfront create-invalidation --distribution-id "$distribution" \
  --paths '/' '/index.html' '/assets/' '/assets/index.html' '/sw.js' '/manifest.webmanifest' '/icons/*' --query 'Invalidation.Id' --output text)"
echo "Waiting for invalidation $invalidation"
aws cloudfront wait invalidation-completed --distribution-id "$distribution" --id "$invalidation"
echo "Published $(read_output SiteUrl)"
