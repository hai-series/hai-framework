FROM docker.io/library/node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c AS base
ARG DEBIAN_MIRROR=https://deb.debian.org/debian
ARG DEBIAN_SECURITY_MIRROR=https://deb.debian.org/debian-security
ARG HAI_AGENT_PACKAGES=
# 基础运行环境与构建阶段选定的变体依赖。
# 使用 Node 自带的公开 CA 引导 HTTPS，随后安装系统 CA；不关闭证书校验。
RUN mkdir -p /etc/ssl/certs && node -e "require('node:fs').writeFileSync('/etc/ssl/certs/ca-certificates.crt', require('node:tls').rootCertificates.join('\\n'))"
RUN set -efu; packages="git ca-certificates"; \
    sed -i -e "s|http://deb.debian.org/debian-security|${DEBIAN_SECURITY_MIRROR}|g" -e "s|http://deb.debian.org/debian|${DEBIAN_MIRROR}|g" /etc/apt/sources.list.d/debian.sources; \
    apt-get -o Acquire::Retries=2 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30 update; apt-get install -y --no-install-recommends $packages $HAI_AGENT_PACKAGES; \
    rm -rf /var/lib/apt/lists/*; git --version; node --version
RUN mkdir -p /workspace /state && chown node:node /workspace /state
# Codex 的版本检查也会在 HOME 写入沙箱辅助目录，各变体以运行用户执行检查。
ENV HOME=/state
WORKDIR /workspace
ENTRYPOINT ["codex-acp"]
CMD []

FROM base AS standard
# 两个变体都使用固定版本的 Codex 自带的 bwrap，避免发行版升级改变 /proc 挂载错误的格式。
# 安装在 /usr/bin/bwrap，沿用宿主 AppArmor profile 匹配的路径。
# 构建缓存单独清理，避免 Podman 把缓存复制到运行时容量受限的 /state。
RUN npm install --global --cache /tmp/hai-codex-npm-cache @agentclientprotocol/codex-acp@2.18.0 @openai/codex@0.180.0 \
    && install -m 0755 /usr/local/lib/node_modules/@openai/codex/node_modules/@openai/codex-linux-*/vendor/*/codex-resources/bwrap /usr/bin/bwrap \
    && rm -rf /tmp/hai-codex-npm-cache
USER node
RUN bwrap --version && codex --version && codex-acp --version && rm -rf /state/.codex

FROM base AS podman
COPY --from=docker.io/library/docker:29.10.0-cli@sha256:34507eb5069d8be82c95dd3b6987d4250fd5fee49b82e2509b7d7a7030740d6d /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker.io/library/docker:29.10.0-cli@sha256:34507eb5069d8be82c95dd3b6987d4250fd5fee49b82e2509b7d7a7030740d6d /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
RUN set -eu; \
    apt-get -o Acquire::Retries=2 update; \
    apt-get install -y --no-install-recommends podman uidmap crun slirp4netns netavark aardvark-dns iptables iproute2 libcap2-bin util-linux busybox-static; \
    rm -rf /var/lib/apt/lists/*; \
    sed -i 's/^node:.*/node:20000:32768/' /etc/subuid /etc/subgid; \
    chmod u-s /usr/bin/newuidmap /usr/bin/newgidmap; \
    setcap cap_setuid=ep /usr/bin/newuidmap; \
    setcap cap_setgid=ep /usr/bin/newgidmap
# Podman 变体支持从 ACP 会话选择 Codex 命名权限配置。
RUN npm install --global --cache /tmp/hai-codex-npm-cache @agentclientprotocol/codex-acp@2.18.0 @openai/codex@0.180.0 \
    && install -m 0755 /usr/local/lib/node_modules/@openai/codex/node_modules/@openai/codex-linux-*/vendor/*/codex-resources/bwrap /usr/bin/bwrap \
    && rm -rf /tmp/hai-codex-npm-cache
COPY --chmod=0755 hai-podman /usr/local/libexec/hai-podman
COPY podman-containers.conf /usr/local/share/hai-podman/containers.conf
USER node
RUN bwrap --version && codex --version && codex-acp --version && docker compose version && rm -rf /state/.codex
