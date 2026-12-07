#!/bin/bash
# Keeps one ephemeral GitHub Actions runner (label ugc-deploy) available for the
# Deploy workflow. Runs on the Mac mini as a launchd agent (see README.md).
#
# Each runner is a fresh container in the ugc-deploy Colima VM (no host mounts),
# registered with a single-use JIT config. The container never sees the GitHub
# token used here, takes exactly one job and is then removed.
set -u
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin

REPO=${UGC_RUNNER_REPO:-CodyBontecou/ugc-community}
PROFILE=ugc-deploy
LABEL=ugc-deploy
IMAGE=ugc-deploy-runner:latest
HERE=$(cd "$(dirname "$0")" && pwd)
export DOCKER_HOST=unix://$HOME/.colima/$PROFILE/docker.sock

log() { printf '%s %s\n' "$(date '+%Y-%m-%dT%H:%M:%S')" "$*"; }

ensure_vm() {
  colima status -p "$PROFILE" >/dev/null 2>&1 && return 0
  log "starting Colima profile $PROFILE"
  # --mount none: the VM, and so every job, sees no macOS folders.
  # --vm-type qemu (HVF-accelerated): it runs in-process and inherits this job's
  # priority. A vz VM runs in Apple's Virtualization XPC service at background
  # priority, on the efficiency cores: tests took 35s there, 9s with qemu.
  colima start -p "$PROFILE" --cpus 6 --memory 8 --disk 40 --mount none --vm-type qemu >/dev/null 2>&1
  # colima start makes its profile the default Docker context; put the owner's back.
  docker context use colima >/dev/null 2>&1 || true
  colima status -p "$PROFILE" >/dev/null 2>&1
}

# Offline runners left by a killed container (an ephemeral runner removes itself after a job).
remove_stale() {
  gh api "repos/$REPO/actions/runners" --paginate \
    -q ".runners[] | select(.status == \"offline\" and (.name | startswith(\"$LABEL-\"))) | .id" 2>/dev/null |
  while read -r id; do gh api -X DELETE "repos/$REPO/actions/runners/$id" >/dev/null 2>&1 && log "removed stale runner $id"; done
}

stopping=0
trap 'stopping=1; docker ps -q --filter "label=ugc-deploy-runner" | xargs -r docker stop -t 20 >/dev/null 2>&1' TERM INT

failures=0
while [ "$stopping" = 0 ]; do
  if ! ensure_vm; then log "Colima VM not running; retrying in 60s"; sleep 60; continue; fi
  if ! docker build -q -t "$IMAGE" "$HERE" >/dev/null 2>&1; then log "image build failed; retrying in 60s"; sleep 60; continue; fi
  remove_stale

  name="$LABEL-$(date +%Y%m%d-%H%M%S)"
  jit=$(gh api -X POST "repos/$REPO/actions/runners/generate-jitconfig" \
    -f name="$name" -F runner_group_id=1 -f work_folder=_work \
    -f 'labels[]=self-hosted' -f 'labels[]=Linux' -f 'labels[]=ARM64' -f "labels[]=$LABEL" \
    -q .encoded_jit_config 2>&1)
  if ! [[ "$jit" =~ ^[A-Za-z0-9+/=]{100,}$ ]]; then
    failures=$((failures + 1)); delay=$(( failures < 10 ? failures * 30 : 300 ))
    log "could not get a JIT config (${jit:0:120}); retrying in ${delay}s"; sleep "$delay"; continue
  fi
  failures=0

  log "runner $name waiting for a job"
  # --cpus/--memory leave room in the VM; the JIT config goes in by env, not argv.
  JIT="$jit" docker run --rm --name "$name" --label ugc-deploy-runner \
    --cpus 6 --memory 7g -e JIT \
    "$IMAGE" bash -c './run.sh --jitconfig "$JIT"' 2>&1 | grep --line-buffered -vE '^\s*$|^\[(RUNNER|WORKER) ' &
  wait $!
  log "runner $name exited ($?)"
  sleep 2
done
log "supervisor stopped"
