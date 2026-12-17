# The Rust front door (preview). Build context is api/:  docker build -f rust/Dockerfile ./api
# Stage 1 builds a static musl `mg-api`; stage 2 is api/Dockerfile's default image (same files,
# users, labels, healthcheck) with mg-api as the entrypoint. mg-api spawns `node server.js` from
# the working directory (/app) on loopback and proxies to it; with `--core` (or MG_CORE=1) it
# answers by itself and starts no Node. Same env contract as the node image.
FROM rust:alpine AS build
RUN apk add --no-cache musl-dev
# The tree keeps its shape (/src/rust/app, /src/rust/jsjson, ...), because the app has path
# dependencies on the crates beside it and embeds api/openapi.yaml (include_str!, routes/mod.rs).
WORKDIR /src/rust/app
COPY openapi.yaml /src/openapi.yaml
COPY rust/jsjson /src/rust/jsjson
COPY rust/sync-stamps-rs /src/rust/sync-stamps-rs
COPY rust/queue-rs /src/rust/queue-rs
COPY rust/nudge-rs /src/rust/nudge-rs
# Dependencies first, so source edits do not recompile them.
COPY rust/app/Cargo.toml rust/app/Cargo.lock ./
RUN mkdir src && echo 'fn main() {}' > src/main.rs && cargo build --release --locked; rm -rf src target/release/mg-api target/release/deps/mg_api*
COPY rust/app/src ./src
# COPY keeps the sources' old mtimes, which cargo (1.100 keeps its outputs under target/release/build/)
# would judge older than the stub build above and so ship the stub: touch them first.
RUN find src -type f -exec touch {} + && cargo build --release --locked

FROM node:26-alpine AS base

# Declared on the base stage so both targets inherit the labels and the healthcheck.
ARG VERSION=dev
ARG VCS_REF=dev
ARG BUILD_DATE=unknown

LABEL maintainer="Duarte Santos https://github.com/DuarteSantos8" \
    org.opencontainers.image.title="opengym-api-rs" \
    org.opencontainers.image.description="Backend for Self-hosted gym & body-weight tracker — plan routines, log workouts (supersets & cardio too), track your weight and progress, passkey login. Your data, your server." \
    org.opencontainers.image.source="https://github.com/alecspw/ModernGym" \
    org.opencontainers.image.ref.name="ghcr.io/alecspw/moderngym-api-rs" \
    org.opencontainers.image.url="https://opengym.ch" \
    org.opencontainers.image.documentation="https://github.com/DuarteSantos8/openGym#readme" \
    org.opencontainers.image.licenses="AGPL-3.0-or-later" \
    org.opencontainers.image.version=$VERSION \
    org.opencontainers.image.revision=$VCS_REF \
    org.opencontainers.image.created=$BUILD_DATE

WORKDIR /app

# The base image is rebuilt on node's schedule, not alpine's: between two node releases the
# alpine packages it ships (openssl above all) fall behind their fixes. Taking the upgrades at
# build time keeps the published image at alpine's current state without waiting for node.
RUN apk upgrade --no-cache

# The unprivileged user Coach jobs drop to. Its uid cannot read /data, which is the control that
# keeps a provider runtime away from users, passkeys and the session secret.
#
# Not optional, and not only for the real providers: canDropPrivileges() fails closed on Linux,
# so in an image without this user *every* job is refused with "no `coach` user exists in this
# image" — including the fixture provider that exists precisely so the loop can be walked before
# an account is connected. It costs one line and no bytes worth measuring.
RUN adduser -D -H -s /sbin/nologin coach

COPY package.json package-lock.json* ./
# `npm ci` rather than `npm install`: the lockfile is the point of committing one, and the SDK's
# per-platform runtime is resolved from it (musl on this base) rather than from whatever the
# build host happened to be.
RUN npm ci --omit=dev --omit=optional && npm cache clean --force

# Every module server.js imports from the api root has to be named here: the image carries nothing
# else, and one that is missing only shows at boot, as ERR_MODULE_NOT_FOUND.
COPY server.js push-messages.js nudge.js nudge-copy.js wrapped.js wrapped-copy.js checkin-reminder.js checkin-copy.js verify-error.js password.js rate-limit.js passkeys-store.js device-link.js watch-relay.js media.js queue.js sync-stamps.js durable.js admin-socket.js recover.js net-guard.js permissions.js consent.js share-log.js tokens.js oauth.js budgets.js role-claims.js origin.js shutdown.js ./
COPY coach ./coach
COPY library ./library
COPY oidc ./oidc
COPY integrations ./integrations
COPY trainers ./trainers
COPY sources ./sources
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
CMD ["mg-api"]

# Every 30 s, so a fresh container reads "healthy" half a minute after it starts instead of after
# five (TrueNAS and Portainer wait for it before they call the app running, #844).
# wget is BusyBox's, already in the Alpine image, so nothing is added for it.
HEALTHCHECK --interval=30s \
            --timeout=5s \
            --start-period=20s \
            --retries=3 \
            CMD wget --spider -q "http://127.0.0.1:${PORT}/api/health" || exit 1


COPY --from=build /src/rust/app/target/release/mg-api /usr/local/bin/mg-api
# npm itself is only a build-time tool here: the server is started with `node server.js` and
# nothing in it spawns npm. Its bundled dependency tree (tar, brace-expansion, ...) is where
# every vulnerability the image scan ever reported lived — none of them was in a package the
# app uses. Gone from the published image; the coach target keeps npm for the Codex CLI.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
