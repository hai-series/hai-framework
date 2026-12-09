FROM node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=true
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@12.11.2 --activate && pnpm config set store-dir /pnpm/store
COPY . .
RUN --mount=type=cache,id=hai-agent-compose-pnpm,target=/pnpm/store \
    --mount=type=cache,id=hai-agent-compose-pnpm-metadata,target=/root/.cache/pnpm \
    pnpm --filter hai-framework --filter agent... install --prefer-offline --frozen-lockfile --ignore-scripts
RUN pnpm --filter agent... build
RUN --mount=type=cache,id=hai-agent-compose-pnpm,target=/pnpm/store \
    --mount=type=cache,id=hai-agent-compose-pnpm-metadata,target=/root/.cache/pnpm \
    pnpm pm deploy --filter agent --prod /prod/app

FROM node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c AS runtime
# 使用 Node 的公开 CA 引导 Debian HTTPS 下载。
RUN mkdir -p /etc/ssl/certs \
 && node -e "require('node:fs').writeFileSync('/etc/ssl/certs/ca-certificates.crt', require('node:tls').rootCertificates.join('\\n'))" \
 && sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
 && apt-get -o Acquire::Retries=2 update \
 && apt-get install -y --no-install-recommends ca-certificates git openssh-client \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 BODY_SIZE_LIMIT=12M
WORKDIR /app
EXPOSE 3000
CMD ["node", "deploy/serve.mjs"]

FROM runtime AS app
COPY --from=build --chown=node:node /prod/app ./
COPY apps/agent/deploy/serve.mjs ./deploy/serve.mjs
USER node

FROM runtime AS worker
RUN apt-get -o Acquire::Retries=2 update \
 && apt-get install -y --no-install-recommends podman uidmap crun iproute2 iptables slirp4netns netavark aardvark-dns util-linux mount e2fsprogs \
 && rm -rf /var/lib/apt/lists/*
COPY --from=build --chown=node:node /prod/app ./
COPY --chmod=0755 apps/agent/deploy/worker-entry.sh /opt/hai-agent/worker-entry.sh
COPY apps/agent/deploy/model-relay.mjs /opt/hai-agent/model-relay.mjs
COPY apps/agent/deploy/serve.mjs ./deploy/serve.mjs
ENTRYPOINT ["/opt/hai-agent/worker-entry.sh"]
CMD ["node", "deploy/serve.mjs"]
