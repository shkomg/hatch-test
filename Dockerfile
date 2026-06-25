FROM node:22-slim

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-workspace.yaml tsconfig.base.json eslint.config.mjs vitest.config.ts ./
COPY packages ./packages
COPY apps ./apps

RUN pnpm install && pnpm build

CMD ["node", "apps/api/dist/main.js"]