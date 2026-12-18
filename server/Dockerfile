ARG NODE_VERSION=lts
FROM node:${NODE_VERSION}-slim AS base

WORKDIR /app

ARG NODE_VERSION
ARG NPM_VERSION
RUN test "$(node -v)" = "v$NODE_VERSION" && test -n "$NPM_VERSION" && npm install --global "npm@$NPM_VERSION"

COPY package.json package-lock.json ./

FROM base AS build

RUN npm ci

COPY tsconfig.json index.ts ./

RUN npm run build

FROM base

ENV NODE_ENV=production

RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist

CMD ["node", "dist/index.js"]
