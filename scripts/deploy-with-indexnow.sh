#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

# Remember the live version of both Workers, so a failed upload or a failed
# live check rolls production back to it (scripts/deploy-guard.mjs). D1
# migrations stay: they must work with the previous code anyway.
can_roll_back=1
node scripts/deploy-guard.mjs record || { can_roll_back=0; printf '%s\n' 'warning: could not record the live versions; this deploy cannot roll back' >&2; }

roll_back() {
  printf 'Deploy failed: %s\n' "$1" >&2
  if [ "$can_roll_back" = 1 ]; then
    node scripts/deploy-guard.mjs rollback "$1" || printf '%s\n' 'Automatic rollback FAILED: production may be on the new version; roll back by hand (wrangler rollback).' >&2
  fi
  exit 1
}

# DEPLOY_PREBUILT=1 uploads the existing .open-next build (the Deploy workflow
# builds it before migrating); otherwise build first.
if [ "${DEPLOY_PREBUILT:-}" = 1 ]; then
  [ -f .open-next/worker.js ] || { echo 'DEPLOY_PREBUILT=1 but .open-next/worker.js is missing; run pnpm cf:build first' >&2; exit 1; }
  pnpm deploy:upload || roll_back "uploading the Workers failed"
else
  pnpm deploy:worker || roll_back "building or uploading the Workers failed"
fi
for check in verify-job-posting-auth verify-analytics-auth verify-tutorial-publication verify-sitemap; do
  node "scripts/$check.mjs" || roll_back "live check $check failed"
done

if command -v indexnow >/dev/null 2>&1; then
  indexnow submit-sitemap ugc.community --key-dir public --recent-days 7 --confirm
else
  printf '%s\n' 'warning: indexnow CLI not found; production deployed without URL notification' >&2
fi
