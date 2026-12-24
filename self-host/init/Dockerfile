# syntax=docker/dockerfile:1
#
# One image for three jobs: secrets.sh and provision.py, which run before every
# start, and flagPig, Macro's local feature flag switchboard. It also holds the
# sign-in server's first-start instructions (the `fusionauth` target).
#
# The build context is the repository root; Dockerfile.dockerignore lists what
# reaches it.
FROM rust:1.94.0-trixie AS sqlx
RUN --mount=type=cache,id=seance-cargo-registry,target=/usr/local/cargo/registry \
  cargo install sqlx-cli --version 0.8.6 --locked --no-default-features \
    --features postgres,rustls --root /out

FROM fusionauth/fusionauth-app:1.62.1 AS fusionauth
COPY self-host/init/kickstart.json /usr/local/fusionauth/kickstart/kickstart.json

FROM oven/bun:1.3.5 AS bun

FROM debian:trixie-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates openssl openssh-client \
    python3-boto3 python3-confluent-kafka python3-psycopg2 \
  && rm -rf /var/lib/apt/lists/*
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --from=sqlx /out/bin/sqlx /usr/local/bin/sqlx
WORKDIR /app

COPY infra/stacks/opensearch/helpers opensearch-helpers
RUN cd opensearch-helpers && bun install --frozen-lockfile --production

# Kept at their repository paths, which the scripts find each other by.
COPY infra/local/openbao/bootstrap.py infra/local/openbao/
COPY infra/openbao/openbao_provisioning.py infra/openbao/
COPY feature-flags.json ./
COPY tooling/flagpig tooling/flagpig
COPY packages/sdk/scripts/experimental-flags* packages/sdk/scripts/
COPY packages/sdk/src packages/sdk/src

COPY crates/macro_db/macro_db_client/migrations migrations
COPY .github/kafka-cluster-topics.json kafka-topics.json
COPY self-host/init/secrets.sh self-host/init/provision.py self-host/init/resources.json ./
