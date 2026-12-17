FROM node:26.15.1-slim AS base

WORKDIR /app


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
