# KeyRelay API and worker image. One image, two commands:
#   docker run keyrelay-server                      -> API
#   docker run keyrelay-server node dist/worker/index.js -> background worker
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY server/package.json server/
COPY web/package.json web/
# The build stage installs everything: the TypeScript compiler lives at the workspace root.
RUN npm ci
COPY server server
RUN npm run build -w server

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
RUN npm ci --workspace server --omit=dev --include-workspace-root=false && npm cache clean --force
COPY --from=build /app/server/dist server/dist
WORKDIR /app/server
USER node
EXPOSE 4000
CMD ["node", "dist/index.js"]
