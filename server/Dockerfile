FROM node:26.14.0-slim AS base

WORKDIR /app

RUN npm install -g corepack@latest
RUN corepack enable

COPY package.json pnpm-lock.yaml ./

FROM base AS build

RUN pnpm install --frozen-lockfile

COPY tsconfig.json index.ts ./

RUN pnpm build

FROM base

ENV NODE_ENV=production

RUN pnpm install --frozen-lockfile --prod

COPY --from=build /app/dist ./dist

CMD ["node", "dist/index.js"]
