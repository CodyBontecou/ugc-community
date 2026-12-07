# Image for the ugc-deploy self-hosted runner (see README.md): GitHub's runner
# image plus the tools the Deploy workflow's actions expect on ubuntu-latest.
FROM ghcr.io/actions/actions-runner:latest
USER root
# zstd: actions/cache compression. xz-utils: toolchain archives.
RUN apt-get update \
 && apt-get install -y --no-install-recommends zstd xz-utils ca-certificates \
 && rm -rf /var/lib/apt/lists/*
USER runner
