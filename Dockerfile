# syntax=docker/dockerfile:1

# The static bundle is arch-independent: build it once on the runner's native platform, not under QEMU.
FROM --platform=$BUILDPLATFORM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG VITE_TEKTON_DATA_SOURCE=kube
ARG VITE_TEKTON_API_BASE=/k8s
ARG VITE_TEKTON_NAMESPACES=
ARG VITE_TEKTON_LIVE_MODE=polling

ENV VITE_TEKTON_DATA_SOURCE=${VITE_TEKTON_DATA_SOURCE} \
    VITE_TEKTON_API_BASE=${VITE_TEKTON_API_BASE} \
    VITE_TEKTON_NAMESPACES=${VITE_TEKTON_NAMESPACES} \
    VITE_TEKTON_LIVE_MODE=${VITE_TEKTON_LIVE_MODE}

RUN npm run build

FROM nginx:1.30.9-alpine-slim AS runtime

RUN adduser -D -H -u 10001 -G root appuser \
    && rm -f /etc/nginx/conf.d/default.conf \
    && mkdir -p /etc/nginx/templates /usr/share/nginx/html/config \
    && chown -R 10001:0 /etc/nginx/conf.d /etc/nginx/templates /var/cache/nginx /var/log/nginx /usr/share/nginx/html \
    && chmod -R g=u /etc/nginx/conf.d /etc/nginx/templates /var/cache/nginx /var/log/nginx /usr/share/nginx/html

COPY --chown=10001:0 nginx.conf /etc/nginx/nginx.conf
COPY --chown=10001:0 default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder --chown=10001:0 /app/dist /usr/share/nginx/html

EXPOSE 8080
USER 10001:0

# Inline entrypoint avoids Kaniko script exec/CRLF issues and reloads Nginx when projected SA tokens rotate.
ENTRYPOINT ["/bin/sh", "-c"]
CMD ["set -eu; TOKEN_FILE=/var/run/secrets/kubernetes.io/serviceaccount/token; render() { if [ -r \"$TOKEN_FILE\" ]; then K8S_TOKEN=$(cat \"$TOKEN_FILE\"); else K8S_TOKEN=''; fi; export K8S_TOKEN; envsubst '${K8S_TOKEN}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf.tmp && mv /etc/nginx/conf.d/default.conf.tmp /etc/nginx/conf.d/default.conf; }; render; if [ -r \"$TOKEN_FILE\" ]; then LAST_TOKEN=$(cat \"$TOKEN_FILE\"); ( while sleep 300; do CUR_TOKEN=$(cat \"$TOKEN_FILE\" 2>/dev/null || true); if [ -n \"$CUR_TOKEN\" ] && [ \"$CUR_TOKEN\" != \"$LAST_TOKEN\" ]; then LAST_TOKEN=\"$CUR_TOKEN\"; render && nginx -s reload || true; fi; done ) & fi; exec nginx -g 'daemon off;'"]
