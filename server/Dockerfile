FROM node:26.14.0-slim

WORKDIR /app

ENV NODE_ENV=production

RUN npm install -g corepack@latest
RUN corepack enable

COPY package.json .
COPY pnpm-lock.yaml .

RUN pnpm install

COPY . .

CMD ["node_modules/.bin/tsx", "index.ts"]
