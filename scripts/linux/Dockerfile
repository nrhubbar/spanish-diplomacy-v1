# The one Linux environment the checks run in, on a laptop and in GitHub Actions alike: Playwright's
# image (the browser and fonts of the locked Playwright version), the Node version that mise.toml
# pins, and the locked npm packages. Built and run by run.sh, which passes both versions in.
ARG PLAYWRIGHT_VERSION
FROM mcr.microsoft.com/playwright:v${PLAYWRIGHT_VERSION}-noble
ARG NODE_VERSION
RUN [ "$(node --version)" = "v${NODE_VERSION}" ] || npx --yes n@10.2.0 "${NODE_VERSION}"
# Java and DynamoDB Local for the server store's tests (src/test/server). The archive's sha256 is the
# one the tests pin (src/test/server/dynamoLocal.ts); in CI the tests fail rather than skip without it.
ARG DYNAMODB_LOCAL_SHA256=55b425a9a42cfc728436eaf0e4ae64d688b64d177c99c4f4c4d7e3dbb3ac6c09
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl default-jre-headless \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /opt/dynamodb-local \
  && curl -fsSL https://d1ni2b6xgvw0s0.cloudfront.net/dynamodb_local_latest.tar.gz -o /tmp/ddb.tgz \
  && echo "${DYNAMODB_LOCAL_SHA256}  /tmp/ddb.tgz" | sha256sum -c - \
  && tar xzf /tmp/ddb.tgz -C /opt/dynamodb-local && rm /tmp/ddb.tgz
ENV DYNAMODB_LOCAL_HOME=/opt/dynamodb-local
WORKDIR /game
COPY package.json package-lock.json ./
COPY infra/package.json infra/package-lock.json infra/
COPY packages packages/
RUN npm ci --no-audit --no-fund && npm ci --prefix infra --no-audit --no-fund
