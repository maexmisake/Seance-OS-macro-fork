FROM oven/bun:1 AS bundle
WORKDIR /app

# Both internal dependencies come from the workspace, so no registry token is needed.
COPY . .
RUN bun -e 'for (const dir of require("./package.json").workspaces.packages) { \
  const path = dir + "/package.json"; \
  if (!require("node:fs").existsSync(path)) throw Error("Include " + path + " in docker/lexical-service.local.Dockerfile.dockerignore"); \
}'
RUN bun install --frozen-lockfile --filter lexical-service

WORKDIR /app/services/lexical_service
RUN mkdir -p node_modules/@macro-inc \
  && ln -sfn /app/packages/lexical-core node_modules/@macro-inc/lexical-core \
  && ln -sfn /app/packages/email-renderer node_modules/@macro-inc/email-renderer

# Bundling resolves the circular Lexical imports. Keep the WASM and
# relative data files in the installed packages for runtime loading.
RUN bun run bundle --outfile=/app/server.bundle.js

FROM oven/bun:1-slim
WORKDIR /app
COPY --from=bundle /app/server.bundle.js ./
# The bundle leaves Loro's WASM and css-tree's data on disk.
COPY --from=bundle /app/node_modules/loro-crdt node_modules/loro-crdt
COPY --from=bundle /app/node_modules/css-tree node_modules/css-tree
COPY --from=bundle /app/node_modules/mdn-data node_modules/mdn-data
COPY --from=bundle /app/node_modules/source-map-js node_modules/source-map-js

EXPOSE 8096

CMD ["bun", "/app/server.bundle.js"]
