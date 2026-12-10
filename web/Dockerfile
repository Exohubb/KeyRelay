# KeyRelay web image: builds the static app and serves it with nginx, proxying /api and /gateway to the API.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY server/package.json server/
COPY web/package.json web/
# The build stage installs everything: the TypeScript compiler lives at the workspace root.
RUN npm ci
COPY web web
# One server file is shared with the web tests (they check the landing page's permission table against
# it), and `tsc` type-checks the tests, so the build needs it too.
COPY server/src/shared/permissions.ts server/src/shared/permissions.ts
RUN npm run build -w web

FROM nginx:1.27-alpine
COPY web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist /usr/share/nginx/html
EXPOSE 80
