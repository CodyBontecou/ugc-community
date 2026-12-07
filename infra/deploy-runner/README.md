# Deploy runner on the Mac mini

The Deploy workflow (`.github/workflows/deploy.yml`) can run on the Mac mini instead of
GitHub's `ubuntu-latest`. Tests and the cached build are several times faster there, and
a public repository pays nothing for self-hosted runners.

**Only Deploy uses it.** Deploy runs on pushes to `main` and manual dispatch, so only
merged code reaches the mini. PR CI stays on GitHub's runners: in a public repository a
pull request from a fork could otherwise run arbitrary code on this machine. The
repository also requires approval before workflows from any outside contributor run
(`all_external_contributors`).

## How it works

- `supervisor.sh` runs as the launchd agent `com.codybontecou.ugc-deploy-runner` in the
  owner's account and keeps one runner waiting.
- Each runner is a fresh container (`Dockerfile`: GitHub's `actions-runner` image plus
  zstd/xz) in the Colima VM `ugc-deploy` (6 CPUs, 8 GiB, started with `--mount none`, so
  no macOS folder is visible to jobs).
- The supervisor asks GitHub for a single-use JIT config with the owner's `gh` login and
  passes only that to the container. The runner takes one job, then the container is
  removed and a new one starts. Offline leftovers are deleted from the repository.
- Labels: `self-hosted, Linux, ARM64, ugc-deploy`.

## Switching

| | |
| --- | --- |
| Use the mini | `gh variable set DEPLOY_RUNNER --body ugc-deploy` |
| Back to GitHub's runner (mini down, asleep, busy) | `gh variable delete DEPLOY_RUNNER`, then re-run the queued deploy |

A deploy queued for a runner that never comes online waits up to 24 hours, so switch back
rather than wait if the mini is unavailable.

## Operating it

- Install or update after changing these files: `infra/deploy-runner/install.sh`
- Remove: `infra/deploy-runner/install.sh --remove` (then `colima delete -p ugc-deploy`)
- Log: `~/Library/Logs/ugc-deploy-runner.log`
- Status: `gh api repos/CodyBontecou/ugc-community/actions/runners`
- Containers: `DOCKER_HOST=unix://$HOME/.colima/ugc-deploy/docker.sock docker ps`

The Next build cache key includes the CPU architecture, so arm64 deploys on the mini and
x64 PR CI keep separate caches.
