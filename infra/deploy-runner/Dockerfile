# Image for the ugc-deploy self-hosted runner (see README.md): GitHub's runner
# image plus the tools the Deploy workflow's actions expect on ubuntu-latest.
FROM ghcr.io/actions/actions-runner:latest
USER root
# zstd: actions/cache compression. xz-utils: toolchain archives. libatomic1:
# Node's linux-arm64 build links it (setup-node's Node failed without it).
RUN apt-get update \
 && apt-get install -y --no-install-recommends zstd xz-utils ca-certificates libatomic1 \
 && rm -rf /var/lib/apt/lists/*
USER runner
