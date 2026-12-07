#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

# DEPLOY_PREBUILT=1 uploads the existing .open-next build (the Deploy workflow
# builds it before migrating); otherwise build first.
if [ "${DEPLOY_PREBUILT:-}" = 1 ]; then
  [ -f .open-next/worker.js ] || { echo 'DEPLOY_PREBUILT=1 but .open-next/worker.js is missing; run pnpm cf:build first' >&2; exit 1; }
  pnpm deploy:upload
else
  pnpm deploy:worker
fi
node scripts/verify-job-posting-auth.mjs
node scripts/verify-analytics-auth.mjs
node scripts/verify-tutorial-publication.mjs
node scripts/verify-sitemap.mjs

if command -v indexnow >/dev/null 2>&1; then
  indexnow submit-sitemap ugc.community --key-dir public --recent-days 7 --confirm
else
  printf '%s\n' 'warning: indexnow CLI not found; production deployed without URL notification' >&2
fi
