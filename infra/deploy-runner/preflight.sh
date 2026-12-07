#!/bin/bash
# Runs the Deploy job's build steps (install, lint, tests, cf:build) inside the
# runner image, in the ugc-deploy VM, with no Cloudflare credentials. Run it
# after changing the Dockerfile and before pointing DEPLOY_RUNNER at the mini.
#   infra/deploy-runner/preflight.sh [git ref, default main]
set -eu
export PATH=/opt/homebrew/bin:$PATH
export DOCKER_HOST=unix://$HOME/.colima/ugc-deploy/docker.sock
HERE=$(cd "$(dirname "$0")" && pwd)
REF=${1:-main}

docker build -q -t ugc-deploy-runner:latest "$HERE" >/dev/null
docker run --rm --cpus 6 --memory 7g -e REF="$REF" ugc-deploy-runner:latest bash -euo pipefail -c '
  cd ~ && git clone -q --depth 1 --branch "$REF" https://github.com/CodyBontecou/ugc-community.git app && cd app
  # Same Node major as deploy.yml (setup-node node-version: 26) and pnpm from packageManager.
  major=$(grep -oE "node-version: [0-9]+" .github/workflows/deploy.yml | grep -oE "[0-9]+$")
  ver=$(curl -fsSL https://nodejs.org/dist/index.json | jq -r "[.[] | select(.version | startswith(\"v$major.\"))][0].version")
  curl -fsSL "https://nodejs.org/dist/$ver/node-$ver-linux-arm64.tar.xz" | tar xJ -C ~
  export PATH=~/node-$ver-linux-arm64/bin:$PATH
  pm=$(jq -r .packageManager package.json); npm install -g --silent "${pm%%+*}" >/dev/null
  echo "node $(node -v), pnpm $(pnpm -v), $(uname -m)"
  t() { s=$(date +%s); if ! "$@" > /tmp/step.log 2>&1; then tail -40 /tmp/step.log; echo "FAILED: $*"; exit 1; fi; echo "$(( $(date +%s) - s ))s  $*"; }
  t pnpm install --frozen-lockfile
  t pnpm lint
  t pnpm test
  t pnpm cf:build
  echo "preflight passed"
'
